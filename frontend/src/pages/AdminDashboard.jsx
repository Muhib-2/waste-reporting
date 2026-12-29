import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Chart as ChartJS, ArcElement, BarElement, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend } from 'chart.js';
import { Doughnut, Bar, Line } from 'react-chartjs-2';
import { api } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import Filters from '../components/Filters.jsx';
import { STATUSES, STATUS_INFO, formatDate } from '../status.js';
import PeriodPicker from '../components/PeriodPicker.jsx';
import { downloadExcel } from '../exportExcel.js';
import { useAuth } from '../auth.jsx';
import { periodRange, periodLabel, previousPeriod, thisMonth, trendSeries } from '../period.js';
import { isSuperadmin } from '../roles.js';
import { refreshNotifications } from '../hooks/useNotifications.js';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);
ChartJS.defaults.font.family = 'Inter, ui-sans-serif, system-ui, sans-serif';
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = '#777d89';
ChartJS.defaults.borderColor = '#f0f0f5';
Object.assign(ChartJS.defaults.plugins.tooltip, {
  backgroundColor: '#ffffff', titleColor: '#121212', bodyColor: '#687080', borderColor: '#ececf1', borderWidth: 1,
  padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true,
});
ChartJS.defaults.plugins.legend.labels.usePointStyle = true;
ChartJS.defaults.plugins.legend.labels.pointStyle = 'circle';

const PURPLE = '#8066dc';
const AXES = { grid: { color: '#f0f0f5' }, border: { display: false } };
const NO_GRID = { grid: { display: false }, border: { display: false } };

const KPI = {
  total:       { bg: 'bg-brand-100', fg: 'text-brand-700', d: 'M4 20V10m6 10V4m6 16v-7m4 7H2' },
  submitted:   { bg: 'bg-[#F0F1F5]', fg: 'text-[#555D70]', d: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9 14h6M9 17h4' },
  verified:    { bg: 'bg-[#DDEEFF]', fg: 'text-[#245CA8]', d: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM9 12l2 2 4-4' },
  in_progress: { bg: 'bg-[#FFF0D6]', fg: 'text-[#975500]', d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2' },
  resolved:    { bg: 'bg-[#DCF8EC]', fg: 'text-[#127A53]', d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12l2.5 2.5 4.5-5' },
  rejected:    { bg: 'bg-[#FFE2E5]', fg: 'text-[#B72E43]', d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9l-6 6M9 9l6 6' },
};

function KpiIcon({ k }) {
  return (
    <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${KPI[k].bg} ${KPI[k].fg}`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={KPI[k].d} /></svg>
    </span>
  );
}

function ChartCard({ title, children, empty, className = '' }) {
  return (
    <div className={`card p-5 md:p-6 ${className}`}>
      <h2 className="mb-4 text-base font-semibold text-ink">{title}</h2>
      {empty ? (
        <div className="flex h-60 flex-col items-center justify-center gap-2 text-sm text-ink-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-500">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 20V10m6 10V4m6 16v-7m4 7H2" /></svg>
          </span>
          No reports in this period.
        </div>
      ) : children}
    </div>
  );
}

function StatusEditor({ report, onSaved }) {
  const [status, setStatus] = useState(report.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    try { await api.updateStatus(report.id, status, note); setNote(''); onSaved(); refreshNotifications(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center">
      <select className="select py-1.5" value={status} onChange={(e) => setStatus(e.target.value)}>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_INFO[s].label}</option>)}
      </select>
      <input className="select py-1.5" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <button disabled={busy || status === report.status} onClick={save}
        className="btn-primary py-1.5">Save</button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}

// Administrator only: move a report to another district and/or give it to one area admin.
function AssignEditor({ report, areas, admins, onSaved }) {
  const [areaId, setAreaId] = useState(report.area_id ? String(report.area_id) : '');
  const [adminId, setAdminId] = useState(report.assigned_to ? String(report.assigned_to) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const choices = admins.filter((a) => a.role === 'admin' && a.is_active && String(a.area_id) === areaId);
  const changed = areaId !== (report.area_id ? String(report.area_id) : '') || adminId !== (report.assigned_to ? String(report.assigned_to) : '');

  async function save() {
    setBusy(true); setErr('');
    try { await api.assignReport(report.id, Number(areaId), adminId ? Number(adminId) : null); onSaved(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-1">
      <select className="select py-1.5" value={areaId} onChange={(e) => { setAreaId(e.target.value); setAdminId(''); }}>
        <option value="">No district</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <select className="select py-1.5" value={adminId} onChange={(e) => setAdminId(e.target.value)} disabled={!areaId}>
        <option value="">{choices.length ? 'Any admin of the district' : 'No admin in this district'}</option>
        {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button disabled={busy || !areaId || !changed} onClick={save} className="btn-secondary py-1.5">Assign</button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const superadmin = isSuperadmin(user);
  const [reports, setReports] = useState([]);
  const [stats, setStats] = useState(null);
  const [areas, setAreas] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [areaFilter, setAreaFilter] = useState('');
  const [filters, setFilters] = useState({ status: '', category: '' });
  const [period, setPeriod] = useState(thisMonth);
  const [prevTotal, setPrevTotal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const range = periodRange(period);
    const prev = previousPeriod(period);
    const area = superadmin ? { area_id: areaFilter } : {};
    Promise.all([
      api.managedReports({ ...filters, ...range, ...area }),
      api.stats({ ...range, ...area }),
      prev ? api.stats({ ...periodRange(prev), ...area }) : Promise.resolve(null),
    ])
      .then(([r, s, p]) => {
        setReports(r);
        setStats(s);
        setPrevTotal(p ? p.byStatus.reduce((n, x) => n + x.count, 0) : null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [filters, period, areaFilter, superadmin]);

  useEffect(load, [load]);

  useEffect(() => {
    if (!superadmin) return;
    api.areas().then(setAreas).catch(() => {});
    api.admins().then(setAdmins).catch(() => {});
  }, [superadmin]);

  // Charts are drawn at screen width; redraw them at paper width when printing.
  useEffect(() => {
    const redraw = () => Object.values(ChartJS.instances).forEach((c) => c.resize());
    window.addEventListener('beforeprint', redraw);
    window.addEventListener('afterprint', redraw);
    return () => {
      window.removeEventListener('beforeprint', redraw);
      window.removeEventListener('afterprint', redraw);
    };
  }, []);

  async function remove(id) {
    if (!confirm('Delete this report? This cannot be undone.')) return;
    try { await api.deleteReport(id); load(); refreshNotifications(); } catch (e) { setError(e.message); }
  }

  const total = stats?.byStatus.reduce((n, s) => n + s.count, 0) ?? 0;
  const countOf = (s) => stats?.byStatus.find((x) => x.status === s)?.count ?? 0;
  const trend = stats ? trendSeries(period, stats) : null;
  const scopeLabel = superadmin
    ? (areas.find((a) => String(a.id) === areaFilter)?.name || 'All districts')
    : (user?.area_name || 'No district assigned');
  const slug = (t) => t.toLowerCase().replace(/\s+/g, '-');
  const fileName = `kedah-waste-reports-${slug(scopeLabel)}-${slug(periodLabel(period))}.xlsx`;
  const [exporting, setExporting] = useState(false);
  async function exportExcel() {
    setExporting(true);
    try { await downloadExcel({ reports, periodLabel: periodLabel(period), adminName: user?.name }, fileName); }
    catch (e) { setError('Could not create the Excel file: ' + e.message); }
    finally { setExporting(false); }
  }
  const resolvedRate = total ? Math.round((countOf('resolved') / total) * 100) : 0;
  const prev = previousPeriod(period); // null for 'All time'
  const diff = prev && prevTotal !== null ? total - prevTotal : null;

  return (
    <div className="space-y-6">
      {/* Only on paper */}
      <div className="hidden border-b-2 border-brand-600 pb-3 print:block">
        <p className="text-lg font-bold">♻ Kedah Waste Report — Waste Report Summary</p>
        <p className="text-sm">District: <strong>{scopeLabel}</strong> · Period: <strong>{periodLabel(period)}</strong>
          {(filters.status || filters.category) && ' (filtered)'} · Printed {new Date().toLocaleString('en-MY')} by {user?.name}</p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink md:text-[30px]">{superadmin ? 'Administrator dashboard' : 'Area dashboard'}</h1>
          <p className="text-gradient mt-1.5 w-fit text-sm font-medium md:text-[15px]">{scopeLabel} · {periodLabel(period)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportExcel} disabled={!reports.length || exporting} className="btn-secondary"
            title="Download the reports for this period as a formatted Excel file">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>
            {exporting ? 'Preparing…' : 'Export to Excel'}
          </button>
          <button onClick={() => window.print()} disabled={loading} className="btn-primary">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z" /></svg>
            Print report
          </button>
        </div>
      </div>
      <div className="card flex flex-wrap items-end gap-3 p-4 print:hidden">
        <PeriodPicker value={period} onChange={setPeriod} />
        {superadmin && (
          <label className="block"><span className="label">District</span>
            <select className="select mt-1 block" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
              <option value="">All districts</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {!superadmin && !user?.area_id && (
        <p className="alert-error">Your account has no district yet, so there are no reports to manage. Ask the administrator to assign you one.</p>
      )}
      {error && <p className="alert-error">{error}</p>}

      {stats && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6 print:grid-cols-6">
            <div className="card flex flex-col gap-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink-2">Total reports</p>
                <KpiIcon k="total" />
              </div>
              <p className="text-[30px] font-semibold leading-none tracking-tight text-ink">{total}</p>
              <div className="space-y-0.5">
                {diff !== null && (
                  <p className={`text-xs font-medium ${diff > 0 ? 'text-[#975500]' : diff < 0 ? 'text-[#127A53]' : 'text-ink-3'}`}>
                    {diff > 0 ? '▲' : diff < 0 ? '▼' : '='} {Math.abs(diff)} vs {periodLabel(prev)}
                  </p>
                )}
                <p className="text-xs text-ink-3">{resolvedRate}% resolved</p>
              </div>
            </div>
            {STATUSES.map((s) => (
              <div key={s} className="card flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-ink-2">{STATUS_INFO[s].label}</p>
                  <KpiIcon k={s} />
                </div>
                <p className="text-[30px] font-semibold leading-none tracking-tight text-ink">{countOf(s)}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3 print:grid-cols-3 print:break-inside-avoid">
            <ChartCard title="By status" empty={!total}>
              <div className="relative h-60"><Doughnut options={{ maintainAspectRatio: false, cutout: '68%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 8, padding: 14 } } } }} data={{
                labels: stats.byStatus.map((s) => STATUS_INFO[s.status]?.label ?? s.status),
                datasets: [{ data: stats.byStatus.map((s) => s.count), backgroundColor: stats.byStatus.map((s) => STATUS_INFO[s.status]?.color), borderColor: '#fff', borderWidth: 3, hoverOffset: 4 }],
              }} /></div>
            </ChartCard>
            <ChartCard title="By category" empty={!stats.byCategory.length}>
              <div className="relative h-60"><Bar options={{ maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ...AXES, ticks: { precision: 0 } }, y: NO_GRID } }} data={{
                labels: stats.byCategory.map((c) => c.category),
                datasets: [{ data: stats.byCategory.map((c) => c.count), backgroundColor: PURPLE, hoverBackgroundColor: '#6046be', borderRadius: 6, barThickness: 14 }],
              }} /></div>
            </ChartCard>
            <ChartCard title={trend.title}>
              <div className="relative h-60"><Line options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: NO_GRID, y: { ...AXES, ticks: { precision: 0 }, beginAtZero: true } } }} data={{
                labels: trend.labels,
                datasets: [{
                  data: trend.values, borderColor: PURPLE, borderWidth: 2.5, tension: 0.4, fill: true, pointRadius: 0, pointHoverRadius: 5,
                  pointBackgroundColor: PURPLE,
                  backgroundColor: (ctx) => {
                    const { chart } = ctx; const area = chart.chartArea;
                    if (!area) return 'rgba(128,102,220,0.1)';
                    const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
                    g.addColorStop(0, 'rgba(128,102,220,0.18)'); g.addColorStop(1, 'rgba(54,214,194,0.02)');
                    return g;
                  },
                }],
              }} /></div>
            </ChartCard>
          </div>
          {superadmin && stats.byArea && !areaFilter && (
            <ChartCard title="Reports by district" className="print:break-inside-avoid">
              <div className="relative h-72"><Bar options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: NO_GRID, y: { ...AXES, ticks: { precision: 0 }, beginAtZero: true } } }} data={{
                labels: stats.byArea.map((a) => a.area),
                datasets: [{ data: stats.byArea.map((a) => a.count), backgroundColor: '#48bcd0', hoverBackgroundColor: PURPLE, borderRadius: 8, maxBarThickness: 36 }],
              }} /></div>
            </ChartCard>
          )}
        </>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-semibold text-ink">Reports — {periodLabel(period)} <span className="font-normal text-ink-3">({reports.length})</span></h2>
          <div className="print:hidden"><Filters value={filters} onChange={setFilters} /></div>
        </div>
        {loading && <p className="text-ink-3">Loading…</p>}
        {!loading && reports.length === 0 && <p className="py-6 text-center text-ink-3">No reports in {periodLabel(period)} for these filters.</p>}
        <div className="card overflow-x-auto print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr><th className="px-5 py-3.5">Report</th><th className="hidden px-5 py-3.5 print:table-cell">Location</th><th className="px-5 py-3.5">Date</th><th className="px-5 py-3.5">Status</th><th className="px-5 py-3.5 print:hidden">Change status</th>{superadmin && <th className="px-5 py-3.5 print:hidden">District / assign</th>}<th className="px-5 py-3.5 print:hidden"></th></tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="px-5 py-4"><Link to={`/reports/${r.id}`} className="font-medium text-ink transition-colors hover:text-brand-700">{r.title}</Link>
                    <p className="mt-0.5 text-xs text-ink-3">{r.category_name} · {r.user_name}{r.area_name ? ` · ${r.area_name}` : ' · no district'}</p>
                    {r.assigned_name && <p className="text-xs text-brand-700">Assigned to {r.assigned_name}</p>}</td>
                  <td className="hidden px-5 py-4 text-xs print:table-cell">{r.address_text}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-ink-2">{formatDate(r.created_at)}</td>
                  <td className="px-5 py-4"><StatusBadge status={r.status} /></td>
                  <td className="px-5 py-4 print:hidden"><StatusEditor key={r.status} report={r} onSaved={load} /></td>
                  {superadmin && <td className="px-5 py-4 print:hidden"><AssignEditor key={`${r.area_id}-${r.assigned_to}`} report={r} areas={areas} admins={admins} onSaved={load} /></td>}
                  <td className="space-y-1 px-5 py-4 print:hidden">
                    {!superadmin && <Link to={`/admin/escalations?report=${r.id}`} className="block whitespace-nowrap text-sm font-medium text-brand-700 hover:underline">Escalate</Link>}
                    <button onClick={() => remove(r.id)} className="text-sm font-medium text-[#B72E43] hover:underline">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
