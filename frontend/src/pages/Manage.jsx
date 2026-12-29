import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { PageHeader } from '../components/ui.jsx';
import { formatDate } from '../status.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

// ---------------- Team: area admins, their workload, create / edit / disable ----------------
function NewAdminForm({ areas, onCreated }) {
  const empty = { name: '', email: '', password: '', area_id: '' };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!form.name.trim() || !form.email.trim()) return setErr('Name and email are required.');
    if (form.password.length < 8) return setErr('Password must be at least 8 characters.');
    if (!form.area_id) return setErr('Choose a district.');
    setBusy(true);
    try {
      await api.createAdmin({ ...form, area_id: Number(form.area_id) });
      setForm(empty);
      onCreated(`Admin ${form.email} created. Give them their email and password.`);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card grid gap-3 p-5 md:grid-cols-5 md:items-end">
      <h2 className="font-semibold text-slate-900 md:col-span-5">Add an area admin</h2>
      <label className="block"><span className="label">Name</span><input className="input" value={form.name} onChange={set('name')} maxLength={100} /></label>
      <label className="block"><span className="label">Email</span><input className="input" type="email" value={form.email} onChange={set('email')} maxLength={150} /></label>
      <label className="block"><span className="label">Temporary password</span><input className="input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" placeholder="min 8 characters" /></label>
      <label className="block"><span className="label">District</span>
        <select className="input" value={form.area_id} onChange={set('area_id')}>
          <option value="">Choose…</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></label>
      <button disabled={busy} className="btn-primary h-11">{busy ? 'Creating…' : 'Create admin'}</button>
      {err && <p className="alert-error md:col-span-5">{err}</p>}
    </form>
  );
}

function AdminRow({ admin, stat, areas, onChanged, onError }) {
  const [areaId, setAreaId] = useState(String(admin.area_id ?? ''));
  const [busy, setBusy] = useState(false);

  async function update(body) {
    setBusy(true);
    try { await api.updateAdmin(admin.id, body); onChanged(); }
    catch (e) { onError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <tr className={`border-t align-top ${admin.is_active ? '' : 'bg-slate-50 text-slate-400'}`}>
      <td className="p-3">
        <p className="font-semibold text-slate-900">{admin.name}</p>
        <p className="text-xs text-slate-500">{admin.email}</p>
        {!admin.is_active && <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Disabled</span>}
      </td>
      <td className="p-3">
        <div className="flex gap-1">
          <select className="select py-1.5" value={areaId} onChange={(e) => setAreaId(e.target.value)} disabled={busy}>
            {!admin.area_id && <option value="">No district</option>}
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button className="btn-secondary py-1.5" disabled={busy || !areaId || areaId === String(admin.area_id ?? '')}
            onClick={() => update({ area_id: Number(areaId) })}>Move</button>
        </div>
      </td>
      <td className="p-3 text-center">{stat?.status_changes ?? 0}</td>
      <td className="p-3 text-center">{stat?.reports_resolved ?? 0}</td>
      <td className="p-3 text-center">
        <span className={(stat?.open_reports_in_area ?? 0) > 10 ? 'font-bold text-orange-600' : ''}>{stat?.open_reports_in_area ?? 0}</span>
      </td>
      <td className="whitespace-nowrap p-3 text-xs">{when(stat?.last_activity)}</td>
      <td className="p-3">
        {admin.is_active ? (
          <button disabled={busy} className="text-sm text-red-600 hover:underline"
            onClick={() => confirm(`Disable ${admin.name}? They will be logged out and cannot log in.`) && update({ is_active: false })}>Disable</button>
        ) : (
          <button disabled={busy} className="text-sm text-brand-700 hover:underline" onClick={() => update({ is_active: true })}>Enable</button>
        )}
      </td>
    </tr>
  );
}

function TeamTab({ areas }) {
  const [admins, setAdmins] = useState([]);
  const [stats, setStats] = useState([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    Promise.all([api.admins(), api.adminStats()])
      .then(([a, s]) => { setAdmins(a); setStats(s); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const areaAdmins = admins.filter((a) => a.role === 'admin');
  const supers = admins.filter((a) => a.role === 'superadmin');
  const covered = new Set(areaAdmins.filter((a) => a.is_active).map((a) => a.area_id));
  const uncovered = areas.filter((a) => !covered.has(a.id));

  return (
    <div className="space-y-4">
      <NewAdminForm areas={areas} onCreated={(m) => { setMsg(m); load(); }} />
      {msg && <p className="alert-success">{msg}</p>}
      {error && <p className="alert-error">{error}</p>}
      {uncovered.length > 0 && (
        <p className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-sm text-orange-800">
          <strong>{uncovered.length} district(s) have no active admin:</strong> {uncovered.map((a) => a.name).join(', ')}. Their reports only reach you.
        </p>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className="p-3">Area admin</th><th className="p-3">District</th>
              <th className="p-3 text-center">Status changes</th><th className="p-3 text-center">Resolved</th>
              <th className="p-3 text-center">Open in district</th><th className="p-3">Last active</th><th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {areaAdmins.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-slate-500">No area admins yet. Add one above.</td></tr>}
            {areaAdmins.map((a) => (
              <AdminRow key={`${a.id}-${a.area_id}-${a.is_active}`} admin={a} stat={stats.find((s) => s.id === a.id)} areas={areas}
                onChanged={() => { setMsg(''); load(); }} onError={setError} />
            ))}
          </tbody>
        </table>
      </div>
      {supers.length > 0 && (
        <p className="text-xs text-slate-500">Administrators: {supers.map((s) => `${s.name} (${s.email})`).join(', ')}</p>
      )}
    </div>
  );
}

// ---------------- Districts ----------------
function AreasTab({ areas, reloadAreas }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');
  const [error, setError] = useState('');

  async function run(fn) {
    setError('');
    try { await fn(); reloadAreas(); } catch (e) { setError(e.message); }
  }

  return (
    <div className="space-y-4">
      <form className="card flex flex-wrap items-end gap-2 p-5"
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(async () => { await api.createArea({ name }); setName(''); }); }}>
        <label className="block flex-1"><span className="label">New district</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="District name" /></label>
        <button className="btn-primary h-11">Add</button>
      </form>
      {error && <p className="alert-error">{error}</p>}
      <div className="card divide-y">
        {areas.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            {editing === a.id ? (
              <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.updateArea(a.id, { name: editName }); setEditing(null); }); }}>
                <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={80} autoFocus />
                <button className="btn-primary">Save</button>
                <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <span><span className="font-medium text-slate-900">{a.name}</span> <span className="text-xs text-slate-500">· {a.state}</span></span>
                <span className="flex gap-3 text-sm">
                  <button className="text-brand-700 hover:underline" onClick={() => { setEditing(a.id); setEditName(a.name); }}>Rename</button>
                  <button className="text-red-600 hover:underline" onClick={() => confirm(`Delete ${a.name}?`) && run(() => api.deleteArea(a.id))}>Delete</button>
                </span>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">A district that still has reports or admins cannot be deleted.</p>
    </div>
  );
}

// ---------------- Audit log ----------------
const ACTIONS = ['login', 'report_status_changed', 'report_deleted', 'report_assigned', 'admin_created', 'admin_updated',
  'admin_deactivated', 'area_created', 'area_updated', 'area_deleted', 'escalation_created', 'escalation_updated'];
const PAGE = 25;

function describe(row) {
  const d = row.details || {};
  switch (row.action) {
    case 'login': return 'Logged in';
    case 'report_status_changed': return `Report #${row.target_id}: ${d.old_status} → ${d.new_status}`;
    case 'report_deleted': return `Deleted report #${row.target_id}${d.title ? ` (${d.title})` : ''}`;
    case 'report_assigned': return `Assigned report #${row.target_id}`;
    case 'admin_created': return `Created admin ${d.email || `#${row.target_id}`}`;
    case 'admin_updated': return `Updated admin #${row.target_id}`;
    case 'admin_deactivated': return `Disabled admin #${row.target_id}`;
    case 'area_created': return `Added district ${d.name || ''}`;
    case 'area_updated': return `Changed district #${row.target_id}`;
    case 'area_deleted': return `Deleted district ${d.name || ''}`;
    case 'escalation_created': return `Escalation: ${d.subject || `#${row.target_id}`}`;
    case 'escalation_updated': return `Answered escalation #${row.target_id}${d.status ? ` (${d.status})` : ''}`;
    default: return row.action;
  }
}

function AuditTab() {
  const [filters, setFilters] = useState({ action: '', from: '', to: '' });
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState({ total: 0, rows: [] });
  const [error, setError] = useState('');

  useEffect(() => {
    api.audit({ ...filters, limit: PAGE, offset }).then(setData).catch((e) => setError(e.message));
  }, [filters, offset]);

  const set = (k) => (e) => { setOffset(0); setFilters({ ...filters, [k]: e.target.value }); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block"><span className="label">Action</span>
          <select className="select mt-1 block" value={filters.action} onChange={set('action')}>
            <option value="">All actions</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>)}
          </select></label>
        <label className="block"><span className="label">From</span><input type="date" className="select mt-1 block" value={filters.from} onChange={set('from')} /></label>
        <label className="block"><span className="label">Before</span><input type="date" className="select mt-1 block" value={filters.to} onChange={set('to')} /></label>
      </div>
      {error && <p className="alert-error">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line">
            <tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">What</th></tr>
          </thead>
          <tbody>
            {data.rows.length === 0 && <tr><td colSpan={3} className="p-6 text-center text-slate-500">No activity for these filters.</td></tr>}
            {data.rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="whitespace-nowrap p-3 text-xs">{when(r.created_at)}</td>
                <td className="p-3">{r.actor_name || 'Deleted user'} <span className="text-xs text-slate-500">· {r.actor_role === 'superadmin' ? 'administrator' : r.actor_role}</span></td>
                <td className="p-3">{describe(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-600">
        <span>{data.total ? `${offset + 1}–${Math.min(offset + PAGE, data.total)} of ${data.total}` : ''}</span>
        <span className="flex gap-2">
          <button className="btn-secondary py-1.5" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</button>
          <button className="btn-secondary py-1.5" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Older</button>
        </span>
      </div>
    </div>
  );
}

// ---------------- Page ----------------
const TABS = [['team', 'Team'], ['areas', 'Districts'], ['audit', 'Audit log']];

export default function Manage() {
  const [tab, setTab] = useState('team');
  const [areas, setAreas] = useState([]);
  const [error, setError] = useState('');
  const reloadAreas = useCallback(() => { api.areas().then(setAreas).catch((e) => setError(e.message)); }, []);
  useEffect(reloadAreas, [reloadAreas]);

  return (
    <div className="space-y-5">
      <PageHeader title="Manage" subtitle={`Area admins, districts and the activity log · ${formatDate(new Date().toISOString())}`} />
      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium ${tab === key ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-brand-700'}`}>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="alert-error">{error}</p>}
      {tab === 'team' && <TeamTab areas={areas} />}
      {tab === 'areas' && <AreasTab areas={areas} reloadAreas={reloadAreas} />}
      {tab === 'audit' && <AuditTab />}
    </div>
  );
}
