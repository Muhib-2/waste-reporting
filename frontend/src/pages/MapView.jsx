import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { isAdmin } from '../roles.js';
import { pinIcon, KEDAH_MAP_PROPS } from '../components/mapIcons.js';
import { KEDAH_CENTER } from '../components/MapPicker.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Filters from '../components/Filters.jsx';
import { STATUS_INFO } from '../status.js';

export default function MapView() {
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [filters, setFilters] = useState({ status: '', category: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // Visitors see the map only; residents see their own pins, admins their area.
    if (!user) { setReports([]); setLoading(false); return; }
    setLoading(true);
    api.reports(isAdmin(user) ? filters : { ...filters, mine: true }).then(setReports).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [filters, user]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{!user ? 'Kedah map' : isAdmin(user) ? 'Reports map' : 'My reports map'}</h1><p className="mt-1 text-sm text-slate-500">{!user ? 'Log in to see your reports on the map.' : `${reports.length} reports shown`}</p></div>
        {user && <Filters value={filters} onChange={setFilters} />}
      </div>
      <div className="card flex flex-wrap gap-4 px-4 py-2.5 text-xs text-slate-600">
        {Object.entries(STATUS_INFO).map(([k, v]) => (
          <span key={k} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: v.color }} /> {v.label}
          </span>
        ))}
      </div>
      {error && <p className="alert-error">{error}</p>}
      <div className="relative h-[70vh] overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        {loading && <div className="absolute right-2 top-2 z-[1000] rounded bg-white px-2 py-1 text-xs shadow">Loading…</div>}
        <MapContainer center={KEDAH_CENTER} zoom={9} {...KEDAH_MAP_PROPS}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {reports.map((r) => (
            <Marker key={r.id} position={[r.latitude, r.longitude]} icon={pinIcon(STATUS_INFO[r.status]?.color)}>
              <Popup>
                <div className="w-48 space-y-1">
                  {r.photo_url && <img src={r.photo_url} alt="" className="h-24 w-full rounded object-cover" />}
                  <strong className="block">{r.title}</strong>
                  <span className="block text-slate-600">{r.category_name}</span>
                  <StatusBadge status={r.status} />
                  <Link to={`/reports/${r.id}`} className="block font-semibold text-brand-700">View details →</Link>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      {user && !loading && reports.length === 0 && <p className="text-center text-slate-500">No reports match these filters.</p>}
    </div>
  );
}
