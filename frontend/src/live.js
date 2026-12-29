// Live cleaner locations over the backend WebSocket (/ws).
import { useEffect, useRef, useState } from 'react';
import { USING_FAKE, api } from './api.js';

const WS_URL = (import.meta.env.VITE_API_URL || '').replace(/^http/, 'ws').replace(/\/api\/?$/, '') + '/ws';

// Opens an authenticated socket and reconnects if it drops.
function connect(onMessage, onOpen) {
  let ws;
  let stopped = false;
  let retry;
  const open = () => {
    const token = localStorage.getItem('token');
    if (stopped || !token || USING_FAKE) return;
    ws = new WebSocket(WS_URL);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }));
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'ready') onOpen?.(ws);
      onMessage?.(msg);
    };
    ws.onclose = () => { if (!stopped) retry = setTimeout(open, 5000); };
  };
  open();
  return {
    send: (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); },
    close: () => { stopped = true; clearTimeout(retry); ws?.close(); },
  };
}

// Admin side: the on-duty cleaners of my district (all districts for the administrator), updated live.
export function useLiveCleaners(enabled = true) {
  const [cleaners, setCleaners] = useState({});
  useEffect(() => {
    if (!enabled) return undefined;
    const conn = connect((msg) => {
      if (msg.type === 'snapshot') setCleaners(Object.fromEntries(msg.cleaners.map((c) => [c.id, c])));
      else if (msg.type === 'cleaner') setCleaners((m) => ({ ...m, [msg.id]: msg }));
      else if (msg.type === 'cleaner_off') setCleaners((m) => { const n = { ...m }; delete n[msg.id]; return n; });
    });
    return () => conn.close();
  }, [enabled]);
  return cleaners;
}

const SEND_EVERY_MS = 15000;

// Cleaner side: the "On duty" switch. While on, the phone's GPS position is sent
// over the socket; switching off (or closing the app) removes it at once.
export function useDuty() {
  // No on/off switch: cleaners work different shifts, so the location is shared
  // whenever they have their jobs page open.
  const [consent, setConsent] = useState(null); // null = not known yet, false = not agreed, true = agreed
  const onDuty = consent === true;
  const setOnDuty = () => {};
  const [pos, setPos] = useState(null);
  const [problem, setProblem] = useState('');
  const conn = useRef(null);
  const last = useRef({ at: 0, pos: null });

  useEffect(() => {
    let alive = true;
    api.locationConsent().then((c) => { if (alive) setConsent(!!c.consented); }).catch(() => { if (alive) setConsent(false); });
    return () => { alive = false; };
  }, []);
  const agree = async () => { await api.giveLocationConsent(); setConsent(true); };
  const stop = async () => { await api.withdrawLocationConsent(); setConsent(false); };

  useEffect(() => {
    localStorage.removeItem('onDuty');
    if (!onDuty) { setPos(null); return undefined; }
    if (!navigator.geolocation) { setProblem('This device cannot share its location.'); return undefined; }
    const pushLast = (ws) => { if (last.current.pos) ws.send(JSON.stringify({ type: 'location', ...last.current.pos })); };
    conn.current = connect(null, pushLast);
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const here = { lat: p.coords.latitude, lng: p.coords.longitude };
        setPos(here); setProblem('');
        last.current.pos = here;
        if (Date.now() - last.current.at >= SEND_EVERY_MS) {
          last.current.at = Date.now();
          conn.current?.send({ type: 'location', ...here });
        }
      },
      () => setProblem('Allow location access so your admin can see you on the map and give you nearby jobs.'),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      conn.current?.send({ type: 'off' });
      conn.current?.close();
      conn.current = null;
    };
  }, [onDuty]);

  return { onDuty, setOnDuty, pos, problem, consent, agree, stop };
}
