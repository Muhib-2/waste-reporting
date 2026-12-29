// Live cleaner locations over WebSocket (path /ws).
// - A client first sends {type:'auth', token}. The user is loaded from the database.
// - An approved, on-duty cleaner sends {type:'location', lat, lng} (and {type:'off'} to stop).
// - Admins receive {type:'snapshot', cleaners:[...]} on connect and {type:'cleaner', ...} / {type:'cleaner_off', id}
//   for the cleaners of their own district; the administrator receives all districts.
// Positions are kept in memory only and are removed when the cleaner goes off duty or disconnects.
const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { originAllowed } = require('./origins');

const positions = new Map(); // cleanerId -> { id, name, area_id, lat, lng, at }
const clients = new Set(); // authenticated sockets: ws.user = { id, name, role, area_id }
const MAX_AGE_MS = 10 * 60 * 1000; // drop a position not updated for 10 minutes

const seesArea = (user, areaId) => user.role === 'superadmin' || (user.role === 'admin' && user.area_id === areaId);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function broadcast(areaId, msg) {
  for (const ws of clients) if (ws.user && seesArea(ws.user, areaId)) send(ws, msg);
}

function removeCleaner(id) {
  const p = positions.get(id);
  if (!p) return;
  positions.delete(id);
  broadcast(p.area_id, { type: 'cleaner_off', id });
}

async function authenticate(token) {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const { rows } = await pool.query(
      'SELECT id, name, role, area_id, is_active, approval_status, location_consent_at FROM users WHERE id = $1', [payload.id]
    );
    const u = rows[0];
    // Only active, approved accounts may connect.
    if (!u || !u.is_active || u.approval_status !== 'approved') return null;
    return { id: u.id, name: u.name, role: u.role, area_id: u.area_id, consent: !!u.location_consent_at };
  } catch {
    return null;
  }
}

function attach(server) {
  const wss = new WebSocketServer({
    server, path: '/ws', maxPayload: 4 * 1024,
    // Browsers always send Origin: refuse pages of other sites (cross-site WebSocket hijacking).
    verifyClient: ({ origin }, done) => done(originAllowed(origin), 403, 'Origin not allowed'),
  });

  wss.on('connection', (ws) => {
    ws.user = null;
    // Without a listener, a protocol error (for example a message over the size limit) would be an
    // uncaught exception and stop the whole server. The socket is closed by the library; just ignore the event.
    ws.on('error', () => {});
    // Close sockets that never authenticate.
    const authTimer = setTimeout(() => { if (!ws.user) ws.close(4001, 'Not authenticated'); }, 10000);

    ws.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'auth') {
        if (ws.user || typeof msg.token !== 'string') return;
        const user = await authenticate(msg.token);
        if (!user) return ws.close(4001, 'Not authenticated');
        clearTimeout(authTimer);
        ws.user = user;
        clients.add(ws);
        send(ws, { type: 'ready', role: user.role });
        if (user.role === 'admin' || user.role === 'superadmin') {
          send(ws, { type: 'snapshot', cleaners: [...positions.values()].filter((p) => seesArea(user, p.area_id)) });
        }
        return;
      }
      if (!ws.user || ws.user.role !== 'cleaner') return;

      if (msg.type === 'location') {
        // No recorded consent, no sharing.
        if (!ws.user.consent) return send(ws, { type: 'consent_required' });
        // Real numbers only: Number(null), Number('') and Number(true) would otherwise become 0 or 1.
        if (typeof msg.lat !== 'number' || typeof msg.lng !== 'number') return;
        const lat = msg.lat;
        const lng = msg.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
        const p = { id: ws.user.id, name: ws.user.name, area_id: ws.user.area_id, lat, lng, at: new Date().toISOString() };
        positions.set(p.id, p);
        broadcast(p.area_id, { type: 'cleaner', ...p });
      } else if (msg.type === 'off') {
        removeCleaner(ws.user.id);
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      clients.delete(ws);
      // A cleaner who closes the app is no longer shown, unless still connected on another device.
      if (ws.user?.role === 'cleaner' && ![...clients].some((c) => c.user?.id === ws.user.id)) removeCleaner(ws.user.id);
    });
  });

  // Housekeeping: stale positions and dead sockets.
  const timer = setInterval(() => {
    sweepStale();
    for (const ws of clients) {
      if (ws.alive === false) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30000);
  wss.on('connection', (ws) => { ws.alive = true; ws.on('pong', () => { ws.alive = true; }); });
  wss.on('close', () => clearInterval(timer));
  return wss;
}

// Drops positions that were not refreshed for MAX_AGE_MS.
function sweepStale(now = Date.now()) {
  for (const p of [...positions.values()]) if (now - new Date(p.at).getTime() > MAX_AGE_MS) removeCleaner(p.id);
}

// A cleaner gave or withdrew consent: update their open sockets, and stop showing them at once on withdrawal.
function setConsent(userId, consent) {
  for (const ws of clients) if (ws.user?.id === userId) ws.user.consent = consent;
  if (!consent) removeCleaner(userId);
}

// Working cleaners of one district (for automatic job giving).
const onlineCleaners = (areaId) => [...positions.values()].filter((p) => p.area_id === areaId);
const onlineAreas = () => [...new Set([...positions.values()].map((p) => p.area_id).filter((a) => a != null))];

module.exports = { attach, onlineCleaners, onlineAreas, sweepStale, setConsent, MAX_AGE_MS };
