import { useCallback, useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker } from 'react-leaflet';
import { pinIcon, KEDAH_MAP_PROPS } from '../components/mapIcons.js';
import { KEDAH_CENTER } from '../components/MapPicker.jsx';
import { api } from '../api.js';
import { useDuty } from '../live.js';
import { roadTimesFrom, km, mins } from '../osrm.js';
import { useAuth } from '../auth.jsx';
import { CATEGORY_ICON } from '../components/ui.jsx';
import { formatDate } from '../status.js';

// The cleaner's page, made for a phone: see the job, go there, clean, take an "after" photo.
const TABS = [
  ['available', 'Available', '📢'],
  ['todo', 'My jobs', '🧹'],
  ['check', 'Waiting for check', '⏳'],
  ['done', 'Finished', '✅'],
];
const tabOf = (r) => (r.status === 'resolved' ? 'done' : r.cleaner_done_at ? 'check' : 'todo');

function FinishForm({ job, onDone, onCancel }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = (f) => {
    setError('');
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) { setError('The photo must be JPG or PNG.'); return; }
    if (f.size > 5 * 1024 * 1024) { setError('The photo must be 5 MB or smaller.'); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!file) { setError('Take an "after" photo first.'); return; }
    setBusy(true); setError('');
    const form = new FormData();
    form.append('photo', file);
    if (note.trim()) form.append('note', note.trim());
    try { await api.finishJob(job.id, form); onDone(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-green-50 p-3">
      <p className="text-sm font-semibold text-green-800">📸 Take a photo of the clean place</p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">Before</p>
          {job.photo_url
            ? <img src={job.photo_url} alt="Before" className="h-28 w-full rounded-lg object-cover" />
            : <div className="flex h-28 items-center justify-center rounded-lg bg-white text-xs text-slate-400">No photo</div>}
        </div>
        <label className="block cursor-pointer">
          <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">After</p>
          {preview
            ? <img src={preview} alt="After" className="h-28 w-full rounded-lg object-cover ring-2 ring-green-500" />
            : <div className="flex h-28 flex-col items-center justify-center rounded-lg border-2 border-dashed border-green-400 bg-white text-sm font-semibold text-green-700">📷<span>Tap to take photo</span></div>}
          <input type="file" accept="image/jpeg,image/png" capture="environment" className="hidden" onChange={(e) => pick(e.target.files[0])} />
        </label>
      </div>
      <input className="input" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional), e.g. 3 bags collected" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy} onClick={submit} className="flex-1 rounded-xl bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700 disabled:opacity-50">
          {busy ? 'Sending…' : '✅ Send, job done'}
        </button>
        <button disabled={busy} onClick={onCancel} className="rounded-xl border border-slate-200 bg-white px-4 py-3 font-semibold text-slate-600">Cancel</button>
      </div>
    </div>
  );
}

function JobCard({ job, onDone }) {
  const [finishing, setFinishing] = useState(false);
  const tab = tabOf(job);
  return (
    <li className="card overflow-hidden p-0">
      {job.photo_url && <img src={tab === 'todo' ? job.photo_url : job.after_photo_url || job.photo_url} alt="" className="h-40 w-full object-cover" />}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 break-words text-lg font-bold text-slate-900">{CATEGORY_ICON[job.category_name] ?? '🗑️'} {job.title}</h2>
          <span className="shrink-0 text-xs text-slate-400">#{job.id}</span>
        </div>
        <p className="mt-1 text-sm text-slate-600">📍 {job.address_text || `${Number(job.latitude).toFixed(5)}, ${Number(job.longitude).toFixed(5)}`}</p>
        {job.description && <p className="mt-1 break-words text-sm text-slate-500">{job.description}</p>}
        <p className="mt-1 text-xs text-slate-400">Given to you {formatDate(job.cleaner_assigned_at)}</p>

        {tab === 'todo' && !finishing && (
          <div className="mt-3 flex gap-2">
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${job.latitude},${job.longitude}`} target="_blank" rel="noreferrer"
              className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-center font-semibold text-slate-700 hover:bg-slate-50">🧭 Go there</a>
            <button onClick={() => setFinishing(true)} className="flex-1 rounded-xl bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700">✅ I finished</button>
          </div>
        )}
        {tab === 'todo' && finishing && <FinishForm job={job} onDone={() => { setFinishing(false); onDone(); }} onCancel={() => setFinishing(false)} />}
        {tab === 'check' && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-800">⏳ Sent {formatDate(job.cleaner_done_at)}. Waiting for the admin to check your photo.</p>}
        {tab === 'done' && <p className="mt-3 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800">✅ Approved by the admin. Good work!</p>}
      </div>
    </li>
  );
}

function AvailableList({ jobs, pos, onTake, busyId }) {
  const center = pos ? [pos.lat, pos.lng] : jobs[0] ? [jobs[0].latitude, jobs[0].longitude] : KEDAH_CENTER;
  // Road distance and time from where the cleaner is now (free OSRM server).
  const [times, setTimes] = useState({});
  const posKey = pos ? `${pos.lat.toFixed(3)},${pos.lng.toFixed(3)}` : '';
  const jobKey = jobs.map((j) => j.id).join(',');
  useEffect(() => {
    if (!pos || !jobs.length) { setTimes({}); return; }
    let live = true;
    roadTimesFrom(pos, jobs.map((j) => ({ lat: j.latitude, lng: j.longitude })))
      .then((r) => { if (live) setTimes(Object.fromEntries(jobs.map((j, i) => [j.id, r[i]]))); })
      .catch(() => { if (live) setTimes({}); });
    return () => { live = false; };
  }, [posKey, jobKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nearest by road first; without a location, oldest approved first.
  const sorted = [...jobs].sort((a, b) => (times[a.id]?.duration ?? Infinity) - (times[b.id]?.duration ?? Infinity));
  return (
    <div className="space-y-4">
      <div className="h-72 overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        <MapContainer key={center.join()} center={center} zoom={12} {...KEDAH_MAP_PROPS} className="h-full w-full">
          <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {pos && <CircleMarker center={[pos.lat, pos.lng]} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}><Popup>You are here</Popup></CircleMarker>}
          {jobs.map((j) => (
            <Marker key={j.id} position={[j.latitude, j.longitude]} icon={pinIcon('#2563eb')}>
              <Popup>
                <strong>{j.title}</strong><br />{j.category_name}<br />
                <button className="mt-1 font-semibold text-green-700" onClick={() => onTake(j)}>✋ Take this job</button>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      {sorted.length === 0 ? <div className="card p-10 text-center text-slate-500">No approved jobs waiting right now. You will get a notification 🔔 when the admin approves one.</div> : (
        <ul className="space-y-3">
          {sorted.map((j, i) => {
            const t = times[j.id];
            return (
              <li key={j.id} className="card flex gap-3 p-3">
                {j.photo_url ? <img src={j.photo_url} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                  : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-3xl">{CATEGORY_ICON[j.category_name] ?? '🗑️'}</span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{j.title}</p>
                  <p className="truncate text-xs text-slate-500">📍 {j.address_text || 'See map'}</p>
                  {t && <p className="mt-1 text-xs font-semibold text-blue-700">🚗 {km(t.distance)} · {mins(t.duration)}{i === 0 && sorted.length > 1 ? ' · ⭐ closest to you' : ''}</p>}
                  <div className="mt-2 flex gap-2">
                    <button disabled={busyId === j.id} onClick={() => onTake(j)} className="flex-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                      {busyId === j.id ? 'Taking…' : '✋ Take this job'}
                    </button>
                    <a href={`https://www.google.com/maps/dir/?api=1&destination=${j.latitude},${j.longitude}`} target="_blank" rel="noreferrer"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600">🧭 Navigate</a>
                    <a href={`https://waze.com/ul?ll=${j.latitude},${j.longitude}&navigate=yes`} target="_blank" rel="noreferrer"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600">Waze</a>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function Jobs() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState(null);
  const [tab, setTab] = useState('available');
  const [error, setError] = useState('');
  const [available, setAvailable] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState('');
  const duty = useDuty();

  const load = useCallback(() => {
    api.jobs().then(setJobs).catch((e) => setError(e.message));
    api.availableJobs().then(setAvailable).catch(() => {});
  }, []);
  const take = async (job) => {
    setBusyId(job.id); setError(''); setMsg('');
    try {
      await api.takeJob(job.id);
      setMsg(`The job "${job.title}" is yours. Go there and clean it, then press "I finished".`);
      setTab('todo');
      load();
    } catch (e) { setError(e.message); load(); } finally { setBusyId(null); }
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // new jobs appear without refreshing
    return () => clearInterval(t);
  }, [load]);

  const list = (jobs ?? []).filter((j) => tabOf(j) === tab);
  const count = (key) => (key === 'available' ? available.length : (jobs ?? []).filter((j) => tabOf(j) === key).length);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hi {user?.name?.split(' ')[0]} 👋</h1>
        <p className="text-sm text-slate-500">Your cleaning jobs{user?.area_name ? ` in ${user.area_name}` : ''}.</p>
      </div>
      {duty.consent === false && (
        <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <span>Share your location with your district admin while this page is open, so they can give you nearby jobs. Your location is never saved. You can stop at any time.</span>
          <button onClick={() => duty.agree().catch((e) => setError(e.message))} className="btn-primary h-9 shrink-0 py-0">I agree</button>
        </div>
      )}
      {duty.consent === true && (
        <button onClick={() => duty.stop().catch((e) => setError(e.message))} className="self-start text-xs text-slate-500 underline hover:text-slate-700">Stop sharing my location</button>
      )}
      {duty.problem && <p className="rounded-xl bg-red-50 px-4 py-2 text-xs text-red-700">{duty.problem}</p>}
      {msg && <p className="rounded-xl bg-green-50 px-4 py-2 text-sm font-medium text-green-800">{msg}</p>}
      <div className="grid grid-cols-4 gap-2">
        {TABS.map(([key, label, icon]) => {
          const n = count(key);
          return (
            <button key={key} onClick={() => setTab(key)}
              className={`rounded-xl px-1 py-3 text-center text-xs font-semibold transition sm:text-sm ${tab === key ? 'bg-brand-600 text-white shadow' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
              <span className="block text-xl">{icon}</span>{label}<span className="block text-lg font-extrabold">{n}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="alert-error">{error}</p>}
      {tab === 'available' ? <AvailableList jobs={available} pos={duty.pos} onTake={take} busyId={busyId} />
        : jobs === null ? <p className="p-8 text-center text-slate-500">Loading…</p>
        : list.length === 0 ? <div className="card p-10 text-center text-slate-500">{tab === 'todo' ? '🎉 No jobs right now. Well done!' : 'Nothing here yet.'}</div>
        : <ul className="space-y-4">{list.map((j) => <JobCard key={j.id} job={j} onDone={load} />)}</ul>}
    </div>
  );
}
