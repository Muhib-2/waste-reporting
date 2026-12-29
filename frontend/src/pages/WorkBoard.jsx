import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useLiveCleaners } from '../live.js';
import { roadTimes, route, km, mins } from '../osrm.js';
import { MapContainer, TileLayer, Marker, Polyline, Popup } from 'react-leaflet';
import L from 'leaflet';
import { pinIcon, KEDAH_MAP_PROPS } from '../components/mapIcons.js';
import { useAuth } from '../auth.jsx';
import { CATEGORY_ICON } from '../components/ui.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

// The admin's work list: one tab per step, and every action on the row itself.
// "To do" = only what needs the admin: new reports to check and cleaners' finished work to confirm.
const needsCheck = (r) => r.status === 'in_progress' && Boolean(r.cleaner_done_at);
const TABS = [
  { key: 'todo', title: 'To do', icon: '📝', match: (r) => r.status === 'submitted' || needsCheck(r) },
  { key: 'submitted', status: 'submitted', title: 'New', icon: '📥', match: (r) => r.status === 'submitted' },
  { key: 'verified', status: 'verified', title: 'Waiting for cleaner', icon: '⏳', match: (r) => r.status === 'verified' },
  { key: 'in_progress', status: 'in_progress', title: 'With cleaner', icon: '🧹', match: (r) => r.status === 'in_progress' },
  { key: 'resolved', status: 'resolved', title: 'Finished', icon: '✅', match: (r) => r.status === 'resolved' },
  { key: 'rejected', status: 'rejected', title: 'Rejected', icon: '✕', match: (r) => r.status === 'rejected' },
];
const tabOf = (key) => TABS.find((t) => t.key === key);

// The main next step for each status, with ready-made notes.
const NEXT = {
  submitted: { to: 'verified', label: '✔ Approve', tone: 'bg-blue-600 hover:bg-blue-700', notes: ['Checked, the problem is real.', 'Seen on site.'] },
  verified: { to: 'in_progress', label: '🔧 Start work', tone: 'bg-orange-600 hover:bg-orange-700', notes: ['Team sent to the location.', 'Cleaning scheduled for tomorrow.'] },
  in_progress: { to: 'resolved', label: '✅ Resolve', tone: 'bg-green-600 hover:bg-green-700', notes: ['Area cleaned.', 'Rubbish collected.', 'Drain cleared.'] },
  resolved: { to: 'in_progress', label: '↺ Reopen', tone: 'bg-slate-600 hover:bg-slate-700', notes: ['The problem came back.'] },
  rejected: { to: 'submitted', label: '↺ Reopen', tone: 'bg-slate-600 hover:bg-slate-700', notes: ['Rejected by mistake.'] },
};
const REJECT_REASONS = ['Duplicate report.', 'Not in our district.', 'Not a waste problem.', 'Could not find the problem.'];

// A report waiting longer than this (in days) is flagged as late.
const LATE_DAYS = { submitted: 2, verified: 3, in_progress: 7 };
const daysSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
const isLate = (r) => LATE_DAYS[r.status] != null && daysSince(r.updated_at || r.created_at) >= LATE_DAYS[r.status];
const ago = (iso) => {
  const d = daysSince(iso);
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

const liveIcon = (name, chosen) => L.divIcon({
  className: '',
  html: `<div style="background:${chosen ? '#ea580c' : '#2563eb'};color:#fff;width:28px;height:28px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px">${name[0].toUpperCase()}</div>`,
  iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -12],
});

// Road distance and arrival time (OSRM) from every on-duty cleaner of the team to the report,
// the nearest available cleaner, and the route of the chosen one.
function useNearest(report, team, live, active) {
  const [times, setTimes] = useState({});
  const [state, setState] = useState('idle'); // idle | loading | ok | error
  const onDuty = team.filter((c) => live[c.id]);
  const key = onDuty.map((c) => `${c.id}:${live[c.id].lat.toFixed(4)},${live[c.id].lng.toFixed(4)}`).join('|');
  useEffect(() => {
    if (!active || !onDuty.length) { setTimes({}); setState('idle'); return undefined; }
    let cancelled = false;
    setState('loading');
    roadTimes(onDuty.map((c) => live[c.id]), { lat: report.latitude, lng: report.longitude })
      .then((list) => { if (!cancelled) { setTimes(Object.fromEntries(onDuty.map((c, i) => [c.id, list[i]]))); setState('ok'); } })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key, report.id]);
  // Free cleaners (no job now) first, then by travel time.
  const ranked = onDuty.filter((c) => times[c.id]).sort((a, b) => (a.open_jobs > 0) - (b.open_jobs > 0) || times[a.id].duration - times[b.id].duration);
  return { times, state, nearest: ranked[0] ?? null, onDuty };
}

function RouteMap({ report, cleaner, live }) {
  const [path, setPath] = useState(null);
  const from = cleaner && live[cleaner.id];
  useEffect(() => {
    setPath(null);
    if (!from) return undefined;
    let cancelled = false;
    route(from, { lat: report.latitude, lng: report.longitude }).then((r) => { if (!cancelled) setPath(r); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleaner?.id, from?.lat, from?.lng, report.id]);
  const target = [report.latitude, report.longitude];
  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-orange-200">
      <div className="h-56">
        <MapContainer center={target} zoom={13} {...KEDAH_MAP_PROPS} className="h-full w-full">
          <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Marker position={target} icon={pinIcon('#dc2626')}><Popup>#{report.id} {report.title}</Popup></Marker>
          {Object.values(live).map((c) => (
            <Marker key={c.id} position={[c.lat, c.lng]} icon={liveIcon(c.name, cleaner?.id === c.id)}><Popup>{c.name}</Popup></Marker>
          ))}
          {path && <Polyline positions={path.points} pathOptions={{ color: '#ea580c', weight: 5, opacity: 0.8 }} />}
        </MapContainer>
      </div>
      {path && <p className="bg-white px-3 py-1.5 text-xs text-slate-600">🚗 {cleaner.name}: {km(path.distance)} by road · about {mins(path.duration)}</p>}
    </div>
  );
}

function Row({ report, cleaners, live = {}, onSend, onAssign, onSendBack, busy }) {
  const [mode, setMode] = useState(null); // null | 'note' | 'reject' | 'cleaner' | 'back'
  const [note, setNote] = useState('');
  const [cleanerId, setCleanerId] = useState('');
  const [error, setError] = useState('');
  const late = isLate(report);
  const canReject = ['submitted', 'verified'].includes(report.status);
  const working = report.status === 'in_progress';
  const finished = working && report.cleaner_done_at;
  const team = cleaners.filter((c) => c.is_active && c.area_id === report.area_id);
  const near = useNearest(report, team, live, mode === 'cleaner');
  // Pre-select the nearest available cleaner once the road times arrive.
  useEffect(() => {
    if (mode === 'cleaner' && near.nearest) setCleanerId(String(near.nearest.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, near.nearest?.id]);

  // Pick the main button for this report.
  let main = NEXT[report.status];
  if (report.status === 'verified' || (working && !report.cleaner_id)) main = { mode: 'cleaner', label: '🧹 Give to cleaner', tone: 'bg-orange-600 hover:bg-orange-700' };
  if (finished) main = { ...NEXT.in_progress, label: '✅ Approve & resolve', notes: ['Checked the photo, good work.'] };
  const next = NEXT[report.status];

  const reset = () => { setMode(null); setNote(''); setError(''); };
  const open = (m) => { setMode(mode === m ? null : m); setNote(''); setError(''); if (m === 'cleaner') setCleanerId(team[0] ? String(team[0].id) : ''); };
  const done = (ok) => { if (ok) reset(); };

  const confirm = async () => {
    setError('');
    if (mode === 'reject') {
      if (!note.trim()) return setError('Please give a reason for rejecting.');
      return done(await onSend(report, 'rejected', note.trim()));
    }
    if (mode === 'back') {
      if (!note.trim()) return setError('Tell the cleaner what is still wrong.');
      return done(await onSendBack(report, note.trim()));
    }
    if (mode === 'cleaner') {
      if (!cleanerId) return setError('Choose a cleaner.');
      return done(await onAssign(report, Number(cleanerId), note.trim() || undefined));
    }
    return done(await onSend(report, main.to, note.trim() || undefined));
  };

  const chips = mode === 'reject' ? REJECT_REASONS
    : mode === 'back' ? ['The place is not fully clean.', 'The photo is not clear.', 'Wrong place in the photo.']
    : mode === 'cleaner' ? ['Please go today.', 'Urgent, please go now.', 'Bring a bigger truck.']
    : main.notes ?? next.notes;
  const titles = {
    note: `Note for the resident, sent with "${(main.label || '').replace(/^\S+\s/, '')}"`,
    reject: 'Why are you rejecting it? The resident will see this.',
    cleaner: 'Which cleaner should go? They will see this job on their phone.',
    back: 'What is still wrong? The cleaner will see this and go again.',
  };
  const confirmLabel = { reject: '✕ Confirm reject', back: '↩ Send back', cleaner: '🧹 Give job' }[mode] ?? main.label;
  const boxTone = mode === 'reject' || mode === 'back' ? 'bg-red-50' : mode === 'cleaner' ? 'bg-orange-50' : 'bg-slate-50';

  return (
    <li className={`bg-white p-4 ${late ? 'border-l-4 border-l-red-500' : finished ? 'border-l-4 border-l-green-500' : ''}`}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <Link to={`/reports/${report.id}`} className="flex min-w-0 flex-1 gap-3">
          {report.photo_url
            ? <img src={report.photo_url} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
            : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl">{CATEGORY_ICON[report.category_name] ?? '🗑️'}</span>}
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate font-semibold text-slate-900 hover:text-brand-700">{report.title}</span>
              {late && <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">⏰ {daysSince(report.updated_at || report.created_at)} days</span>}
            </span>
            <span className="block truncate text-xs text-slate-500">
              #{report.id} · {report.category_name}{report.area_name ? ` · ${report.area_name}` : ''} · {ago(report.created_at)} · by {report.user_name}
            </span>
            <span className="block truncate text-xs text-slate-500">📍 {report.address_text || `${Number(report.latitude).toFixed(4)}, ${Number(report.longitude).toFixed(4)}`}</span>
            {report.status === 'verified' && (
              <span className="mt-1 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">📢 Cleaners can see it · waiting for one to take it</span>
            )}
            {report.cleaner_name && working && (
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${finished ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'}`}>
                {finished ? `🧹 ${report.cleaner_name} finished · please check` : `🧹 With ${report.cleaner_name} · ${ago(report.cleaner_assigned_at)}`}
              </span>
            )}
          </span>
        </Link>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button disabled={busy} onClick={() => (main.mode ? open(main.mode) : onSend(report, main.to))}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${main.tone}`}>
            {busy ? 'Saving…' : main.label}
          </button>
          {finished && (
            <button disabled={busy} onClick={() => open('back')}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === 'back' ? 'border-red-500 bg-red-50 text-red-700' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>↩ Send back</button>
          )}
          {working && report.cleaner_id && !finished && (
            <button disabled={busy} onClick={() => open('cleaner')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">🔁 Change cleaner</button>
          )}
          {!main.mode && (
            <button disabled={busy} onClick={() => open('note')} title="Add a note with this step"
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === 'note' ? 'border-brand-500 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>💬 Note</button>
          )}
          {canReject && (
            <button disabled={busy} onClick={() => open('reject')}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === 'reject' ? 'border-red-500 bg-red-50 text-red-700' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>✕ Reject</button>
          )}
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${report.latitude},${report.longitude}`} target="_blank" rel="noreferrer"
            title="Open directions in Google Maps" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">🧭 Directions</a>
        </div>
      </div>

      {finished && (
        <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
          <figure>
            <figcaption className="mb-1 text-[11px] font-semibold uppercase text-slate-500">Before</figcaption>
            {report.photo_url ? <img src={report.photo_url} alt="Before" className="h-28 w-full rounded-lg object-cover" />
              : <div className="flex h-28 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">No photo</div>}
          </figure>
          <figure>
            <figcaption className="mb-1 text-[11px] font-semibold uppercase text-green-700">After</figcaption>
            <a href={report.after_photo_url} target="_blank" rel="noreferrer"><img src={report.after_photo_url} alt="After" className="h-28 w-full rounded-lg object-cover ring-2 ring-green-500" /></a>
          </figure>
          {report.cleaner_note && <p className="col-span-2 text-sm text-slate-600">💬 {report.cleaner_name}: {report.cleaner_note}</p>}
        </div>
      )}

      {mode && (
        <div className={`mt-3 rounded-xl p-3 ${boxTone}`}>
          <p className="text-xs font-semibold text-slate-600">{titles[mode]}</p>
          {mode === 'cleaner' && (
            team.length === 0
              ? <p className="mt-2 text-sm text-orange-800">No active cleaners in this district yet. <Link to="/admin/cleaners" className="font-semibold underline">Add a cleaner</Link> first.</p>
              : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {team.map((c) => (
                    <button key={c.id} type="button" onClick={() => setCleanerId(String(c.id))}
                      className={`rounded-xl border px-3 py-2 text-left text-sm ${String(c.id) === cleanerId ? 'border-orange-500 bg-white ring-2 ring-orange-200' : 'border-slate-200 bg-white hover:border-orange-300'}`}>
                      <span className="block font-semibold text-slate-800">
                        {c.name} {near.nearest?.id === c.id && <span className="ml-1 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-700">⭐ Nearest available</span>}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {c.open_jobs} job{c.open_jobs === 1 ? '' : 's'} now
                        {live[c.id] ? (near.times[c.id] ? ` · 🚗 ${km(near.times[c.id].distance)} · ${mins(near.times[c.id].duration)}` : ' · 🟢 on duty') : ' · off duty'}
                      </span>
                    </button>
                  ))}
                </div>
              )
          )}
          {mode === 'cleaner' && team.length > 0 && (
            near.onDuty.length === 0
              ? <p className="mt-2 text-xs text-slate-500">No cleaner of this district is on duty right now, so road distance cannot be shown. You can still give the job.</p>
              : <>
                  {near.state === 'loading' && <p className="mt-2 text-xs text-slate-500">Finding the nearest cleaner by road…</p>}
                  {near.state === 'error' && <p className="mt-2 text-xs text-red-600">The free route service did not answer. Choose a cleaner yourself.</p>}
                  <RouteMap report={report} cleaner={team.find((c) => String(c.id) === cleanerId)} live={Object.fromEntries(near.onDuty.map((c) => [c.id, live[c.id]]))} />
                </>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => setNote(c)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700">{c}</button>
            ))}
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input className="input flex-1" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={mode === 'reject' || mode === 'back' ? 'Reason (required)' : 'Write a note (optional)'} />
            <button disabled={busy || (mode === 'cleaner' && team.length === 0)} onClick={confirm}
              className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${mode === 'reject' || mode === 'back' ? 'bg-red-600 hover:bg-red-700' : mode === 'cleaner' ? 'bg-orange-600 hover:bg-orange-700' : main.tone}`}>
              {confirmLabel}
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </div>
      )}
    </li>
  );
}

export default function WorkBoard() {
  const { user } = useAuth();
  const [reports, setReports] = useState(null);
  const [tab, setTab] = useState('todo');
  const picked = useRef(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [cleaners, setCleaners] = useState([]);
  const live = useLiveCleaners();

  const load = useCallback(() => {
    api.managedReports().then(setReports).catch((e) => setError(e.message));
    api.cleaners().then(setCleaners).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  // Never open on an empty list: on first load go to the first tab that has something.
  useEffect(() => {
    if (!reports || picked.current) return;
    picked.current = true;
    const first = TABS.find((t) => reports.some(t.match));
    if (first) setTab(first.key);
  }, [reports]);

  const flash = (text) => { setToast(text); setTimeout(() => setToast(''), 2500); };
  const run = async (report, fn, text) => {
    setBusyId(report.id); setError('');
    try { await fn(); flash(text); load(); return true; } catch (e) { setError(e.message); return false; } finally { setBusyId(null); }
  };
  const assign = (report, cleanerId, note) => run(report, () => api.assignCleaner(report.id, cleanerId, note),
    `#${report.id} given to ${cleaners.find((c) => c.id === cleanerId)?.name ?? 'the cleaner'}`);
  const sendBack = (report, note) => run(report, () => api.sendBack(report.id, note), `#${report.id} sent back to ${report.cleaner_name}`);

  const send = async (report, to, note) => {
    setBusyId(report.id); setError('');
    try {
      const r = await api.updateStatus(report.id, to, note);
      const auto = r?.auto_assigned;
      setToast(auto
        ? `🤖 #${report.id} approved and given to the nearest cleaner, ${auto.cleaner_name} (${auto.distance_text})`
        : to === 'verified'
          ? `#${report.id} approved. No cleaner is working nearby yet: it goes to the nearest one as soon as someone is online.`
          : `#${report.id} moved to ${TABS.find((t) => t.status === to)?.title ?? to}`);
      setTimeout(() => setToast(''), auto || to === 'verified' ? 5000 : 2500);
      load();
      return true;
    } catch (e) { setError(e.message); return false; } finally { setBusyId(null); }
  };

  const q = search.trim().toLowerCase();
  const all = (reports ?? []).filter((r) => !q || `${r.title} ${r.address_text ?? ''} ${r.category_name} #${r.id}`.toLowerCase().includes(q));
  // Late reports first, then the oldest first, so the most urgent work is on top.
  const list = all.filter(tabOf(tab).match).sort((a, b) =>
    (Boolean(b.cleaner_done_at) - Boolean(a.cleaner_done_at)) || (isLate(b) - isLate(a)) || (['resolved', 'rejected'].includes(tab)
      ? new Date(b.updated_at) - new Date(a.updated_at)
      : new Date(a.created_at) - new Date(b.created_at)));
  const lateCount = all.filter(isLate).length;
  const count = (key) => all.filter(tabOf(key).match).length;
  const summary = [
    { key: 'submitted', text: 'to check', icon: '🆕', n: count('submitted') },
    { key: 'todo', text: 'to confirm', icon: '✅', n: all.filter(needsCheck).length },
    { key: 'in_progress', text: 'with cleaners', icon: '🧹', n: all.filter((r) => r.status === 'in_progress' && !r.cleaner_done_at).length },
    { key: 'verified', text: 'waiting for a cleaner', icon: '⏳', n: count('verified') },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">My work</h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.role === 'admin' ? `Reports in ${user.area_name ?? 'your district'}` : 'Reports in all districts'} · the most urgent are on top.
          </p>
        </div>
        <input className="input max-w-xs" placeholder="Search title, place or #id" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {reports !== null && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-slate-600">
          {summary.map((s, i) => (
            <span key={s.text} className="inline-flex items-center">
              {i > 0 && <span className="mx-2 text-slate-300">·</span>}
              <button onClick={() => setTab(s.key)} className={`rounded-lg px-1.5 py-0.5 hover:bg-slate-100 ${s.n ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>
                {s.icon} {s.n} {s.text}
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const n = all.filter(t.match).length;
          const late = all.filter((r) => t.match(r) && isLate(r)).length;
          const on = tab === t.key;
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${on ? 'bg-brand-600 text-white shadow' : t.key === 'todo' && n ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {t.icon} {t.title}
              <span className={`rounded-full px-2 py-0.5 text-xs ${on ? 'bg-white/25' : 'bg-slate-100'}`}>{n}</span>
              {late > 0 && <span className="h-2 w-2 rounded-full bg-red-500" title={`${late} late`} />}
            </button>
          );
        })}
      </div>

      {lateCount > 0 && (
        <p className="rounded-xl bg-red-50 px-4 py-2 text-sm font-medium text-red-700">⏰ {lateCount} report{lateCount > 1 ? 's are' : ' is'} waiting too long (red line on the left).</p>
      )}
      {error && <p className="alert-error">{error}</p>}

      {reports === null ? <p className="p-8 text-center text-slate-500">Loading…</p>
        : list.length === 0 ? (
          <div className="card p-10 text-center text-slate-500">
            {tab === 'todo' || tab === 'submitted' ? (
              <>
                <p className="text-lg font-semibold text-slate-700">🎉 All done, nothing needs you right now.</p>
                {count('in_progress') > 0 && (
                  <button onClick={() => setTab('in_progress')} className="mt-2 text-sm font-semibold text-brand-700 hover:underline">
                    {count('in_progress')} job{count('in_progress') > 1 ? 's are' : ' is'} with cleaners →
                  </button>
                )}
              </>
            ) : tab === 'verified' ? 'No report is waiting: approved reports go to the nearest cleaner automatically.'
              : 'Nothing in this list.'}
          </div>
        ) : (
          <ul className="card divide-y divide-slate-100 overflow-hidden p-0">
            {list.map((r) => <Row key={r.id} report={r} cleaners={cleaners} live={live} onSend={send} onAssign={assign} onSendBack={sendBack} busy={busyId === r.id} />)}
          </ul>
        )}

      <p className="text-center text-xs text-slate-400">
        Steps: <StatusBadge status="submitted" /> → <StatusBadge status="verified" /> → <StatusBadge status="in_progress" /> → <StatusBadge status="resolved" />
      </p>

      {toast && <div className="fixed bottom-6 left-1/2 z-[2000] -translate-x-1/2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg">{toast}</div>}
    </div>
  );
}
