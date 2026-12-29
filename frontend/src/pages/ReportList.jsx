import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ReportCard from '../components/ReportCard.jsx';
import Filters from '../components/Filters.jsx';
import { PageHeader, EmptyState, CardSkeleton } from '../components/ui.jsx';

export default function ReportList() {
  const [reports, setReports] = useState([]);
  const [filters, setFilters] = useState({ status: '', category: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api.reports(filters).then(setReports).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [filters]);

  return (
    <div>
      <PageHeader title="All reports" subtitle={loading ? 'Loading…' : `${reports.length} reports across Kedah`}>
        <Filters value={filters} onChange={setFilters} />
      </PageHeader>
      {error && <p className="alert-error mb-4">{error}</p>}
      {loading ? <CardSkeleton count={6} />
        : reports.length === 0 ? <EmptyState icon="🔍" title="No reports found" text="Try a different status or category." />
        : <div className="grid gap-3 md:grid-cols-2">{reports.map((r) => <ReportCard key={r.id} report={r} />)}</div>}
    </div>
  );
}
