import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { STATUSES, STATUS_INFO } from '../status.js';

export default function Filters({ value, onChange }) {
  const [categories, setCategories] = useState([]);
  useEffect(() => { api.categories().then(setCategories).catch(() => {}); }, []);
  return (
    <div className="flex flex-wrap gap-2">
      <select className="select" value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value })}>
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_INFO[s].label}</option>)}
      </select>
      <select className="select" value={value.category} onChange={(e) => onChange({ ...value, category: e.target.value })}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );
}
