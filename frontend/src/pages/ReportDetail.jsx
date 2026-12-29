import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { isAdmin } from '../roles.js';
import StatusBadge from '../components/StatusBadge.jsx';
import { pinIcon, KEDAH_MAP_PROPS } from '../components/mapIcons.js';
import { STATUS_INFO, formatDate } from '../status.js';

const STEPS = [
  ['submitted', 'Submitted', '📝'],
  ['verified', 'Approved', '✔️'],
  ['in_progress', 'In progress', '🔧'],
  ['resolved', 'Resolved', '✅'],
];

// What the admin should do next, for each status.
const NEXT = {
  submitted: {
    hint: 'Check the photo and the location. Is this a real problem in your district?',
    main: { to: 'verified', label: '✔ Approve report', tone: 'bg-blue-600 hover:bg-blue-700' },
    notes: ['Checked, the problem is real.', 'Seen on site.'],
  },
  verified: {
    hint: 'Give this job to a cleaner from "My work", or start the work yourself.',
    main: { to: 'in_progress', label: '🔧 Start work', tone: 'bg-orange-600 hover:bg-orange-700' },
    notes: ['Team sent to the location.', 'Cleaning scheduled for tomorrow.'],
  },
  in_progress: {
    hint: 'When the place is clean, mark the report as resolved.',
    main: { to: 'resolved', label: '✅ Mark as resolved', tone: 'bg-green-600 hover:bg-green-700' },
    notes: ['Area cleaned.', 'Rubbish collected.', 'Drain cleared.'],
  },
  resolved: {
    hint: 'This report is finished. Reopen it only if the problem came back.',
    main: { to: 'in_progress', label: '↺ Reopen', tone: 'bg-slate-600 hover:bg-slate-700' },
    notes: ['The problem came back.'],
  },
  rejected: {
    hint: 'This report was rejected. Reopen it if it was a mistake.',
    main: { to: 'submitted', label: '↺ Reopen', tone: 'bg-slate-600 hover:bg-slate-700' },
    notes: ['Rejected by mistake.'],
  },
};
const REJECT_REASONS = ['Duplicate report.', 'Not in our district.', 'Not a waste problem.', 'Could not find the problem.'];

function canManage(user, report) {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  return user.role === 'admin' && user.area_id != null && user.area_id === report.area_id;
}

function Progress({ status }) {
  const rejected = status === 'rejected';
  const at = STEPS.findIndex(([k]) => k === status);
  return (
    <div className="card p-5">
      <h2 className="mb-4 font-semibold text-slate-900">Progress</h2>
      {rejected ? (
        <div className="flex items-center gap-3 rounded-xl bg-red-50 p-3 text-red-700">
          <span className="text-2xl">✕</span>
          <span className="font-semibold">This report was rejected. See the reason in the timeline.</span>
        </div>
      ) : (
        <ol className="flex items-start">
          {STEPS.map(([key, label, icon], k) => {
            const done = k <= at;
            return (
              <li key={key} className="relative flex flex-1 flex-col items-center text-center">
                {k > 0 && <span className={`absolute right-1/2 top-5 h-1 w-full -translate-y-1/2 ${k <= at ? 'bg-brand-500' : 'bg-slate-200'}`} />}
                <span className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full text-lg ring-4 ring-white ${done ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-400'} ${k === at ? 'scale-110 shadow-lg' : ''}`}>
                  {done ? icon : k + 1}
                </span>
                <span className={`mt-2 text-xs font-semibold ${done ? 'text-slate-900' : 'text-slate-400'}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function AdminActions({ report, onDone }) {
  const step = NEXT[report.status];
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (to) => {
    if (to === 'rejected' && !note.trim()) { setError('Please give a reason for rejecting.'); return; }
    setBusy(true); setError('');
    try {
      const r = await api.updateStatus(report.id, to, note.trim() || undefined);
      setNote(''); setRejecting(false);
      if (r?.auto_assigned) window.alert(`🤖 Approved and given to the nearest cleaner: ${r.auto_assigned.cleaner_name} (${r.auto_assigned.distance_text}).`);
      onDone();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const chips = rejecting ? REJECT_REASONS : step.notes;
  return (
    <div className="card border-2 border-brand-100 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">{rejecting ? 'Reject this report' : 'Next step'}</h2>
        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">Admin</span>
      </div>
      <p className="mt-1 text-sm text-slate-600">{rejecting ? 'Tell the resident why. They will see this reason.' : step.hint}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        {chips.map((c) => (
          <button key={c} type="button" onClick={() => setNote(c)}
            className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700">
            {c}
          </button>
        ))}
      </div>
      <textarea className="input mt-2" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={rejecting ? 'Reason (required)' : 'Note for the resident (optional)'} />
      {error && <p className="alert-error mt-2">{error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {rejecting ? (
          <>
            <button disabled={busy} onClick={() => send('rejected')} className="flex-1 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700 disabled:opacity-50">✕ Confirm reject</button>
            <button disabled={busy} onClick={() => { setRejecting(false); setNote(''); setError(''); }} className="rounded-xl border border-slate-200 px-4 py-3 font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
          </>
        ) : (
          <>
            <button disabled={busy} onClick={() => send(step.main.to)} className={`flex-1 rounded-xl px-4 py-3 font-semibold text-white disabled:opacity-50 ${step.main.tone}`}>
              {busy ? 'Saving…' : step.main.label}
            </button>
            {['submitted', 'verified'].includes(report.status) && (
              <button disabled={busy} onClick={() => { setRejecting(true); setNote(''); setError(''); }} className="rounded-xl border border-red-200 px-4 py-3 font-semibold text-red-600 hover:bg-red-50">✕ Reject</button>
            )}
          </>
        )}
      </div>
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${report.latitude},${report.longitude}`} target="_blank" rel="noreferrer"
        className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">🧭 Get directions to this place</a>
    </div>
  );
}

export default function ReportDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => { api.report(id).then(setReport).catch((e) => setError(e.message)); }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="alert-error">{error}</p>;
  if (!report) return <p className="p-8 text-center text-slate-500">Loading…</p>;

  const timeline = [
    { key: 'created', status: 'submitted', note: 'Report submitted', created_at: report.created_at },
    ...report.updates.map((u) => ({ key: u.id, status: u.new_status, note: u.note, created_at: u.created_at, by: u.admin_name })),
  ];

  return (
    <div className="space-y-4">
      {isAdmin(user)
        ? <Link to="/reports" className="text-sm font-semibold text-brand-700 hover:underline">← All reports</Link>
        : <Link to="/my-reports" className="text-sm font-semibold text-brand-700 hover:underline">← My reports</Link>}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card space-y-4 p-6">
          <div className="flex items-start justify-between gap-2">
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-slate-900">{report.title}</h1>
            <span className="shrink-0"><StatusBadge status={report.status} /></span>
          </div>
          <p className="text-sm text-slate-600">{report.category_name} · {formatDate(report.created_at)} · by {report.user_name}</p>
          {report.photo_url
            ? <img src={report.photo_url} alt={report.title} className="w-full rounded-xl" />
            : <div className="flex h-44 items-center justify-center rounded-xl bg-gradient-to-br from-brand-50 to-slate-100 text-sm text-slate-400">No photo</div>}
          {report.description && <p className="break-words">{report.description}</p>}
          {report.area_name && <p className="text-sm text-slate-600">🏛️ {report.area_name} district</p>}
          {report.cleaner_name && (
            <div className="rounded-xl bg-orange-50 p-3 text-sm">
              <p className="font-semibold text-orange-900">🧹 Cleaner: {report.cleaner_name}</p>
              <p className="text-orange-800">
                {report.status === 'resolved' ? 'The place was cleaned.' : report.cleaner_done_at ? 'Finished, waiting for the admin to check.' : `Working on it since ${formatDate(report.cleaner_assigned_at)}.`}
              </p>
            </div>
          )}
          {report.after_photo_url && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase text-green-700">After cleaning</p>
              <img src={report.after_photo_url} alt="After cleaning" className="w-full rounded-xl ring-2 ring-green-500" />
              {report.cleaner_note && <p className="mt-1 break-words text-sm text-slate-600">💬 {report.cleaner_note}</p>}
            </div>
          )}
          {report.address_text && <p className="text-sm text-slate-600">📍 {report.address_text}</p>}
        </div>
        <div className="space-y-4">
          <Progress status={report.status} />
          {canManage(user, report) && <AdminActions report={report} onDone={load} />}
          <div className="h-64 overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            <MapContainer center={[report.latitude, report.longitude]} zoom={15} {...KEDAH_MAP_PROPS}>
              <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <Marker position={[report.latitude, report.longitude]} icon={pinIcon(STATUS_INFO[report.status]?.color)} />
            </MapContainer>
          </div>
          <div className="card p-6">
            <h2 className="mb-4 font-semibold text-slate-900">Status timeline</h2>
            <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
              {timeline.map((t) => (
                <li key={t.key} className="relative">
                  <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full" style={{ background: STATUS_INFO[t.status]?.color }} />
                  <div className="flex items-center gap-2"><StatusBadge status={t.status} /><span className="text-xs text-slate-500">{formatDate(t.created_at)}</span></div>
                  {t.note && <p className="mt-1 break-words text-sm">{t.note}</p>}
                  {t.by && <p className="text-xs text-slate-500">by {t.by}</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
