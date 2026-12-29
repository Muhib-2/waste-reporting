import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge.jsx';
import { formatDate } from '../status.js';
import { CATEGORY_ICON } from './ui.jsx';

export default function ReportCard({ report }) {
  return (
    <Link to={`/reports/${report.id}`}
      className="card group flex gap-4 p-3 transition hover:-translate-y-0.5 hover:border-brand-100 hover:shadow-md">
      {report.photo_url ? (
        <img src={report.photo_url} alt="" className="h-24 w-24 flex-none rounded-xl object-cover" />
      ) : (
        <div className="flex h-24 w-24 flex-none items-center justify-center rounded-xl bg-gradient-to-br from-brand-50 to-slate-100 text-3xl">
          {CATEGORY_ICON[report.category_name] ?? '🗑️'}
        </div>
      )}
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-brand-700">{report.title}</h3>
          <StatusBadge status={report.status} />
        </div>
        <p className="mt-1 text-sm text-slate-600">{report.category_name}</p>
        <p className="mt-1 truncate text-xs text-slate-500">📍 {report.address_text || 'No address'} · {formatDate(report.created_at)}</p>
      </div>
    </Link>
  );
}
