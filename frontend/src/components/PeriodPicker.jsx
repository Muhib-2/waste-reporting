import { MONTHS, thisMonth, lastMonth } from '../period.js';

const same = (a, b) => a.year === b.year && a.month === b.month;

export default function PeriodPicker({ value, onChange }) {
  const now = new Date().getFullYear();
  const years = Array.from({ length: 4 }, (_, i) => now - i);
  const quick = [
    ['This month', thisMonth()],
    ['Last month', lastMonth()],
    ['This year', { year: now, month: '' }],
    ['All time', { year: '', month: '' }],
  ];

  return (
    <div className="card flex flex-wrap items-center gap-2 p-3">
      <span className="text-sm font-medium text-slate-600">Period:</span>
      {quick.map(([label, p]) => (
        <button key={label} onClick={() => onChange(p)}
          className={`rounded-full px-3 py-1 text-sm ${same(value, p) ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
          {label}
        </button>
      ))}
      <span className="mx-1 hidden h-6 border-l sm:inline-block" />
      <select className="select py-1.5" value={value.year}
        onChange={(e) => onChange({ year: e.target.value ? Number(e.target.value) : '', month: e.target.value ? value.month : '' })}>
        <option value="">All years</option>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <select className="select py-1.5" value={value.month} disabled={!value.year}
        onChange={(e) => onChange({ ...value, month: e.target.value ? Number(e.target.value) : '' })}>
        <option value="">Whole year</option>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
    </div>
  );
}
