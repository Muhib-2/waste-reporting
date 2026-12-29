import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useLiveCleaners } from '../live.js';
import { useAuth } from '../auth.jsx';
import { isSuperadmin } from '../roles.js';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap } from 'react-leaflet';
import { KEDAH_MAP_PROPS } from '../components/mapIcons.js';
import { KEDAH_CENTER } from '../components/MapPicker.jsx';

const minutesAgo = (iso) => Math.round((Date.now() - new Date(iso).getTime()) / 60000);
const seen = (iso) => {
  if (!iso) return 'never';
  const m = minutesAgo(iso);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
// A round marker with the cleaner's first letter, placed on the job they are working on.
const jobIcon = (name, done, live) => L.divIcon({
  className: '',
  html: `<div style="background:${live ? '#2563eb' : done ? '#16a34a' : '#ea580c'};color:#fff;width:30px;height:30px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px">${(name || '?')[0].toUpperCase()}</div>`,
  iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14],
});

// Zooms the map so every job and every working cleaner is on screen.
function FitAll({ points }) {
  const map = useMap();
  const key = points.map((p) => p.join()).join('|');
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 13);
    else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// Where the team is working: the location of every job a cleaner has now.
// The pins are the job locations. Cleaners' own live positions are shown separately, only while they share them.
function JobsMap({ jobs, live = [] }) {
  const center = jobs.length
    ? [jobs.reduce((n, r) => n + r.latitude, 0) / jobs.length, jobs.reduce((n, r) => n + r.longitude, 0) / jobs.length]
    : KEDAH_CENTER;
  return (
    <div className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="font-semibold text-slate-900">🗺️ Where the team is working</h2>
        <span className="text-xs text-slate-500">
          <span className="mr-3 inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-orange-600" /> working on it</span>
          <span className="mr-3 inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-green-600" /> finished, check it</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-blue-600" /> cleaner working now (live)</span>
        </span>
      </div>
      <div className="h-80">
        <MapContainer key={center.join()} center={center} zoom={jobs.length ? 11 : 9} {...KEDAH_MAP_PROPS} className="h-full w-full">
          <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <FitAll points={[...jobs.map((r) => [r.latitude, r.longitude]), ...live.map((c) => [c.lat, c.lng])]} />
          {jobs.map((r) => (
            <Marker key={r.id} position={[r.latitude, r.longitude]} icon={jobIcon(r.cleaner_name, r.cleaner_done_at)}>
              <Popup>
                <strong>{r.cleaner_name}</strong><br />
                #{r.id} {r.title}<br />
                {r.cleaner_done_at ? 'Finished, waiting for your check' : `Working since ${seen(r.cleaner_assigned_at)}`}<br />
                <Link to={`/reports/${r.id}`}>Open report →</Link>
              </Popup>
            </Marker>
          ))}
          {live.map((c) => (
            <Marker key={`live-${c.id}`} position={[c.lat, c.lng]} icon={jobIcon(c.name, false, true)} zIndexOffset={1000}>
              <Tooltip direction="bottom" offset={[0, 14]} permanent>{c.name.split(' ')[0]} · {seen(c.at)}</Tooltip>
              <Popup><strong>{c.name}</strong><br />Working · last seen {seen(c.at)}</Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <p className="px-4 py-2 text-xs text-slate-500">
        {jobs.length ? `${jobs.length} job${jobs.length > 1 ? 's' : ''} with a cleaner right now.` : 'No cleaner has a job right now.'} {live.length ? `${live.length} cleaner${live.length > 1 ? 's' : ''} working now, updated live.` : 'No cleaner is sharing their location right now.'}
      </p>
    </div>
  );
}

export default function Cleaners() {
  const { user } = useAuth();
  const superadmin = isSuperadmin(user);
  const [list, setList] = useState(null);
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', area_id: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [jobs, setJobs] = useState([]);
  const live = Object.values(useLiveCleaners());
  const load = useCallback(() => {
    api.cleaners().then(setList).catch((e) => setError(e.message));
    api.managedReports({ status: 'in_progress' }).then((l) => setJobs(l.filter((r) => r.cleaner_id))).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000); // keep the map fresh
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (superadmin) api.areas().then(setAreas).catch(() => {});
  }, [superadmin]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const create = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setMsg('');
    try {
      const body = { name: form.name, email: form.email, password: form.password, phone: form.phone };
      if (superadmin) body.area_id = Number(form.area_id);
      const c = await api.createCleaner(body);
      setMsg(`Account created for ${c.name}. Give them the email and password so they can log in.`);
      setForm({ name: '', email: '', password: '', phone: '', area_id: '' });
      setShowForm(false);
      load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const decide = async (c, approve) => {
    setError(''); setMsg('');
    try {
      await api.approveCleaner(c.id, approve);
      setMsg(approve ? `${c.name} is approved and can log in now.` : `${c.name} was not approved.`);
      load();
    } catch (err) { setError(err.message); }
  };
  const pending = (list ?? []).filter((c) => c.approval_status === 'pending');
  const team = (list ?? []).filter((c) => c.approval_status === 'approved');

  const toggle = async (c) => {
    setError('');
    try { await api.updateCleaner(c.id, { is_active: !c.is_active }); load(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Cleaners</h1>
          <p className="mt-1 text-sm text-slate-500">
            {superadmin ? 'Cleaning teams in all districts.' : `Your cleaning team${user?.area_name ? ` in ${user.area_name}` : ''}.`} Cleaners can sign up themselves; you approve them here.
          </p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary">{showForm ? 'Close' : '+ Add cleaner'}</button>
      </div>

      {msg && <p className="rounded-xl bg-green-50 px-4 py-2 text-sm font-medium text-green-800">{msg}</p>}
      {error && <p className="alert-error">{error}</p>}

      {showForm && (
        <form onSubmit={create} className="card grid gap-3 p-5 md:grid-cols-2">
          <input className="input" required maxLength={100} placeholder="Full name" value={form.name} onChange={set('name')} />
          <input className="input" required type="email" maxLength={150} placeholder="Email (used to log in)" value={form.email} onChange={set('email')} />
          <input className="input" required type="password" minLength={8} placeholder="Password (at least 8 characters)" value={form.password} onChange={set('password')} />
          <input className="input" maxLength={20} placeholder="Phone (optional), e.g. 012-3456789" value={form.phone} onChange={set('phone')} />
          {superadmin && (
            <select className="input" required value={form.area_id} onChange={set('area_id')}>
              <option value="">Choose district</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <button disabled={busy} className="btn-primary md:col-span-2">{busy ? 'Creating…' : 'Create cleaner account'}</button>
        </form>
      )}

      {pending.length > 0 && (
        <div className="card border-2 border-amber-200 p-0">
          <h2 className="border-b border-amber-100 bg-amber-50 px-4 py-3 font-semibold text-amber-900">⏳ Waiting for your approval ({pending.length})</h2>
          <ul className="divide-y divide-slate-100">
            {pending.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{c.name}</p>
                  <p className="truncate text-xs text-slate-500">{c.email}{c.phone ? ` · 📞 ${c.phone}` : ''}{superadmin && c.area_name ? ` · ${c.area_name}` : ''} · signed up {seen(c.created_at)}</p>
                </div>
                <div className="flex gap-2">
                  {c.phone && <a href={`tel:${c.phone}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">📞 Call</a>}
                  <button onClick={() => decide(c, true)} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">✔ Approve</button>
                  <button onClick={() => decide(c, false)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">✕ Refuse</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {list !== null && <JobsMap jobs={jobs} live={live} />}

      {list === null ? <p className="p-8 text-center text-slate-500">Loading…</p>
        : team.length === 0 ? <div className="card p-10 text-center text-slate-500">No cleaners yet. Click "+ Add cleaner" to create the first account.</div>
        : (
          <ul className="card divide-y divide-slate-100 p-0">
            {team.map((c) => (
              <li key={c.id} className={`flex flex-col gap-3 p-4 md:flex-row md:items-center ${c.is_active ? '' : 'opacity-60'}`}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">{c.name[0].toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{c.name} {!c.is_active && <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Turned off</span>}</p>
                  <p className="truncate text-xs text-slate-500">{c.email}{c.phone ? ` · 📞 ${c.phone}` : ''}{superadmin && c.area_name ? ` · ${c.area_name}` : ''}</p>
                </div>
                <div className="flex gap-4 text-center text-xs">
                  <div><p className="text-lg font-bold text-orange-600">{c.open_jobs}</p><p className="text-slate-500">jobs now</p></div>
                  <div><p className="text-lg font-bold text-green-600">{c.finished_jobs}</p><p className="text-slate-500">finished</p></div>
                </div>
                <div className="flex gap-2">
                  {c.phone && <a href={`tel:${c.phone}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">📞 Call</a>}
                  <button onClick={() => toggle(c)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${c.is_active ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-green-200 text-green-700 hover:bg-green-50'}`}>
                    {c.is_active ? 'Turn off' : 'Turn on'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
