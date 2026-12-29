import { STATUS_INFO } from '../status.js';

export default function StatusBadge({ status }) {
  const info = STATUS_INFO[status] ?? { label: status, badge: 'bg-gray-100 text-gray-700', color: '#6b7280' };
  return (
    <span className={`inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium ${info.badge}`}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: info.color }} />
      {info.label}
    </span>
  );
}
