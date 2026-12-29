import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ReportCard from '../components/ReportCard.jsx';
import { PageHeader, EmptyState, CardSkeleton } from '../components/ui.jsx';
import { STATUS_INFO } from '../status.js';

export default function MyReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.reports({ mine: 'true' }).then(setReports).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const count = (s) => reports.filter((r) => r.status === s).length;
  const open = reports.length - count('resolved') - count('rejected');

  return (
    <div>
      <PageHeader title="My reports" subtitle="Everything you have reported and where it stands.">
        <Link to="/submit" className="btn-primary">+ New report</Link>
      </PageHeader>
      {!loading && reports.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-3">
          {[['Total', reports.length, '#64748b'], ['Open', open, STATUS_INFO.in_progress.color], ['Resolved', count('resolved'), STATUS_INFO.resolved.color]].map(([l, v, c]) => (
            <div key={l} className="card p-4" style={{ borderLeft: `4px solid ${c}` }}>
              <p className="text-xs text-slate-500">{l}</p><p className="text-2xl font-bold text-slate-900">{v}</p>
            </div>
          ))}
        </div>
      )}
      {error && <p className="alert-error mb-4">{error}</p>}
      {loading ? <CardSkeleton count={4} />
        : reports.length === 0 ? (
          <EmptyState icon="📝" title="No reports yet" text="When you spot a waste problem, report it here and follow its progress."
            action={<Link to="/submit" className="btn-primary">Report your first problem</Link>} />
        ) : <div className="grid gap-3 md:grid-cols-2">{reports.map((r) => <ReportCard key={r.id} report={r} />)}</div>}
    </div>
  );
}
