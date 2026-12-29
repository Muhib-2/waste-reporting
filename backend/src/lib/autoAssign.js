// Automatic job giving: an approved report goes to the nearest working cleaner of its district.
// "Working" = sharing a live location (lib/live.js). Free cleaners come first, then the shortest
// road time from the free OSRM server; if OSRM does not answer, straight-line distance is used.
const pool = require('../db');
const { logAction } = require('./audit');
const live = require('./live');

const OSRM = 'https://router.project-osrm.org';
const pt = (p) => `${Number(p.lng).toFixed(6)},${Number(p.lat).toFixed(6)}`;

function straightLine(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function roadTimes(origins, dest) {
  try {
    const coords = [dest, ...origins].map(pt).join(';');
    const sources = origins.map((_, i) => i + 1).join(';');
    const res = await fetch(`${OSRM}/table/v1/driving/${coords}?sources=${sources}&destinations=0&annotations=duration,distance`,
      { signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    if (data.code !== 'Ok') throw new Error('osrm');
    return origins.map((_, i) => ({ duration: data.durations?.[i]?.[0] ?? null, distance: data.distances?.[i]?.[0] ?? null, road: true }));
  } catch {
    // Rough fallback: straight line at about 30 km/h.
    return origins.map((o) => { const d = straightLine(o, dest); return { distance: d, duration: d / 8.3, road: false }; });
  }
}

// The best working cleaner for a report, or null if none is online in its district.
async function pickNearest(report) {
  const online = live.onlineCleaners(report.area_id);
  if (!online.length) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.name,
            (SELECT COUNT(*) FROM reports j WHERE j.cleaner_id = u.id AND j.status = 'in_progress' AND j.cleaner_done_at IS NULL)::int AS open_jobs
       FROM users u
      WHERE u.id = ANY($1::int[]) AND u.role = 'cleaner' AND u.is_active = true
        AND u.approval_status = 'approved' AND u.area_id = $2`,
    [online.map((c) => c.id), report.area_id]
  );
  if (!rows.length) return null;
  const cands = rows.map((r) => ({ ...r, ...online.find((c) => c.id === r.id) }));
  const times = await roadTimes(cands, { lat: report.latitude, lng: report.longitude });
  const ranked = cands
    .map((c, i) => ({ ...c, ...times[i] }))
    .filter((c) => c.duration != null)
    .sort((a, b) => (a.open_jobs > 0) - (b.open_jobs > 0) || a.duration - b.duration);
  return ranked[0] || null;
}

const describe = (c) => `${(c.distance / 1000).toFixed(1)} km · ${Math.max(1, Math.round(c.duration / 60))} min${c.road ? '' : ' (straight line)'}`;

// Gives one approved, unassigned report to the nearest cleaner. adminId is recorded as the actor
// (the admin who approved it). Returns { cleaner_id, cleaner_name, distance_text } or null.
async function autoAssign(reportId, adminId) {
  const { rows } = await pool.query(
    "SELECT id, area_id, latitude, longitude FROM reports WHERE id = $1 AND status = 'verified' AND cleaner_id IS NULL",
    [reportId]
  );
  if (!rows.length) return null;
  const best = await pickNearest(rows[0]);
  if (!best) return null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Only if nobody (cleaner or admin) took it meanwhile.
    const upd = await client.query(
      `UPDATE reports SET status = 'in_progress', cleaner_id = $1, cleaner_assigned_at = now(),
              cleaner_done_at = NULL, after_photo_url = NULL, cleaner_note = NULL, updated_at = now()
        WHERE id = $2 AND status = 'verified' AND cleaner_id IS NULL`,
      [best.id, reportId]
    );
    if (upd.rowCount === 0) { await client.query('ROLLBACK'); return null; }
    const text = `Given automatically to the nearest cleaner, ${best.name} (${describe(best)}). Cleaner is on the way.`;
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [reportId, adminId, 'verified', 'in_progress', text]
    );
    await logAction(adminId, 'report_cleaner_auto_assigned', 'report', reportId,
      { cleaner_id: best.id, distance_m: Math.round(best.distance), duration_s: Math.round(best.duration), road: best.road }, client);
    await client.query('COMMIT');
    return { cleaner_id: best.id, cleaner_name: best.name, distance_text: describe(best) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Every minute: approved reports still waiting get a cleaner as soon as one is working nearby.
let running = false;
async function sweep() {
  if (running) return;
  running = true;
  try {
    const areas = live.onlineAreas();
    if (!areas.length) return;
    const { rows } = await pool.query(
      `SELECT r.id,
              (SELECT u.admin_id FROM report_updates u WHERE u.report_id = r.id AND u.new_status = 'verified'
                ORDER BY u.created_at DESC LIMIT 1) AS admin_id
         FROM reports r
        WHERE r.status = 'verified' AND r.cleaner_id IS NULL AND r.area_id = ANY($1::int[])
        ORDER BY r.updated_at LIMIT 20`,
      [areas]
    );
    for (const r of rows) if (r.admin_id) await autoAssign(r.id, r.admin_id).catch((e) => console.error('auto-assign:', e.message));
  } catch (err) {
    console.error('auto-assign sweep:', err.message);
  } finally {
    running = false;
  }
}

function start() {
  const t = setInterval(sweep, 60000);
  t.unref();
}

module.exports = { autoAssign, pickNearest, start, sweep };
