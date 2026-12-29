import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { isSuperadmin } from '../roles.js';
import { formatDate } from '../status.js';
import { PageHeader, EmptyState } from '../components/ui.jsx';
import { refreshNotifications } from '../hooks/useNotifications.js';

const ESC_STATUS = {
  open: { label: 'Open', badge: 'bg-orange-100 text-orange-700' },
  reviewed: { label: 'Reviewed', badge: 'bg-blue-100 text-blue-700' },
  closed: { label: 'Closed', badge: 'bg-green-100 text-green-700' },
};

function EscBadge({ status }) {
  const info = ESC_STATUS[status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${info.badge}`}>{info.label}</span>;
}

// Area admin: write to the administrator, optionally about one report of their district.
function NewEscalation({ reportId, onCreated }) {
  const [reports, setReports] = useState([]);
  const [form, setForm] = useState({ subject: '', message: '', report_id: reportId || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { api.managedReports().then(setReports).catch(() => {}); }, []);

  async function submit(e) {
    e.preventDefault();
    setErr(''); setOk('');
    if (form.subject.trim().length < 3) return setErr('Subject must be at least 3 characters.');
    if (!form.message.trim()) return setErr('Please write a message.');
    setBusy(true);
    try {
      await api.createEscalation({ subject: form.subject, message: form.message, report_id: form.report_id ? Number(form.report_id) : null });
      setForm({ subject: '', message: '', report_id: '' });
      setOk('Sent to the administrator.');
      onCreated();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-5">
      <h2 className="font-semibold text-slate-900">Escalate to the administrator</h2>
      <p className="text-sm text-slate-500">Use this when you need help you cannot give yourself: more trucks, a hazardous dump, a report from another district, and so on.</p>
      <label className="block"><span className="label">Subject *</span>
        <input className="input" maxLength={120} value={form.subject} onChange={set('subject')} placeholder="e.g. Need an extra truck this week" /></label>
      <label className="block"><span className="label">Message *</span>
        <textarea className="input" rows={4} maxLength={5000} value={form.message} onChange={set('message')} /></label>
      <label className="block"><span className="label">About a report (optional)</span>
        <select className="input" value={form.report_id} onChange={set('report_id')}>
          <option value="">No specific report</option>
          {reports.map((r) => <option key={r.id} value={r.id}>#{r.id} · {r.title}</option>)}
        </select></label>
      {err && <p className="alert-error">{err}</p>}
      {ok && <p className="alert-success">{ok}</p>}
      <button disabled={busy} className="btn-primary">{busy ? 'Sending…' : 'Send escalation'}</button>
    </form>
  );
}

// Administrator: reply and change the status.
function ReplyBox({ esc, onSaved }) {
  const [response, setResponse] = useState(esc.response || '');
  const [status, setStatus] = useState(esc.status === 'open' ? 'reviewed' : esc.status);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    try {
      await api.answerEscalation(esc.id, { status, response: response.trim() || undefined });
      onSaved();
      refreshNotifications();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <textarea className="input" rows={3} maxLength={5000} placeholder="Your reply to the area admin" value={response} onChange={(e) => setResponse(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <select className="select py-1.5" value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(ESC_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <button disabled={busy} onClick={save} className="btn-primary py-1.5">{busy ? 'Saving…' : 'Save reply'}</button>
        {err && <span className="text-xs text-red-600">{err}</span>}
      </div>
    </div>
  );
}

export default function Escalations() {
  const { user } = useAuth();
  const superadmin = isSuperadmin(user);
  const [params] = useSearchParams();
  const [list, setList] = useState([]);
  const [statusFilter, setStatusFilter] = useState(superadmin ? 'open' : '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    api.escalations({ status: statusFilter })
      .then(setList)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(load, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={superadmin ? 'Escalation inbox' : 'Escalations'}
        subtitle={superadmin ? 'Messages from area admins that need your decision.' : `Your messages to the administrator${user?.area_name ? ` · ${user.area_name}` : ''}.`}
      >
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All</option>
          {Object.entries(ESC_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </PageHeader>

      {error && <p className="alert-error">{error}</p>}

      <div className={superadmin ? '' : 'grid gap-5 md:grid-cols-5'}>
        {!superadmin && (
          <div className="md:col-span-2">
            <NewEscalation reportId={params.get('report')} onCreated={load} />
          </div>
        )}
        <div className={`space-y-3 ${superadmin ? '' : 'md:col-span-3'}`}>
          {loading && <p className="text-slate-500">Loading…</p>}
          {!loading && list.length === 0 && (
            <EmptyState icon="📭" title="No escalations" text={superadmin ? 'Nothing waiting for you with this filter.' : 'You have not sent any with this filter.'} />
          )}
          {list.map((e) => (
            <div key={e.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{e.subject}</p>
                  <p className="text-xs text-slate-500">
                    {superadmin && <>{e.admin_name}{e.area_name ? ` · ${e.area_name}` : ''} · </>}
                    {formatDate(e.created_at)}
                    {e.report_id && <> · <Link to={`/reports/${e.report_id}`} className="text-brand-700 hover:underline">Report #{e.report_id}{e.report_title ? `: ${e.report_title}` : ''}</Link></>}
                  </p>
                </div>
                <EscBadge status={e.status} />
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{e.message}</p>
              {e.response && (
                <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm">
                  <p className="text-xs font-semibold text-brand-700">Reply from {e.handled_by_name || 'the administrator'} · {formatDate(e.updated_at)}</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-800">{e.response}</p>
                </div>
              )}
              {superadmin && <ReplyBox key={e.updated_at} esc={e} onSaved={load} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
