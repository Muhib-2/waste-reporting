import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import MapPicker from '../components/MapPicker.jsx';
import { validateReport } from '../validation.js';
import { reverseGeocode } from '../geocode.js';
import { isInKedah } from '../components/mapIcons.js';

export default function SubmitReport() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState({ category_id: '', area_id: '', title: '', description: '', address_text: '' });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [location, setLocation] = useState(null);
  const [flyTo, setFlyTo] = useState(null);
  const [gpsMsg, setGpsMsg] = useState('');
  const [error, setError] = useState('');
  const [addrStatus, setAddrStatus] = useState('');
  // District routing: found automatically from the pin, the resident can still change it.
  const [detected, setDetected] = useState(null); // { id, name, main_town, method }
  const [areaMsg, setAreaMsg] = useState('');
  const [outside, setOutside] = useState(false);
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    api.categories().then(setCategories).catch((e) => setError(e.message));
    api.areas().then(setAreas).catch((e) => setError(e.message));
  }, []);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  // Whenever the pin moves: fill the address, then find the district so the report
  // goes to that district's admin. The address lookup gives the district name and state;
  // if it fails, the backend picks the district whose main town is nearest.
  useEffect(() => {
    if (!location) return;
    const ctrl = new AbortController();
    setAddrStatus('Looking up address…');
    setAreaMsg('Finding the district…');
    setOutside(false);

    const detect = (hint = '', state = '') =>
      api.detectArea(location.lat, location.lng, hint, state)
        .then((area) => {
          if (ctrl.signal.aborted) return;
          setDetected(area);
          setForm((f) => ({ ...f, area_id: String(area.id) }));
          setAreaMsg('');
        })
        .catch((e) => {
          if (ctrl.signal.aborted) return;
          setDetected(null);
          setForm((f) => ({ ...f, area_id: '' }));
          if (/outside Kedah/i.test(e.message)) {
            setOutside(true);
            setAreaMsg('This place is outside Kedah. Move the pin to a location in Kedah.');
          } else {
            setAreaMsg('Could not find the district automatically. Please choose it below.');
          }
        });

    reverseGeocode(location.lat, location.lng, ctrl.signal)
      .then(({ address, district, state }) => {
        setForm((f) => ({ ...f, address_text: address }));
        setAddrStatus(address ? '' : 'No address found here. Please type a landmark.');
        return detect(district, state);
      })
      .catch((e) => {
        if (e.name === 'AbortError') return;
        setAddrStatus('Could not look up the address. Please type it.');
        return detect();
      });
    return () => ctrl.abort();
  }, [location]);

  const chosenArea = areas.find((a) => String(a.id) === form.area_id);

  function pickPhoto(e) {
    const file = e.target.files[0] || null;
    setPhoto(file);
    setPreview(file ? URL.createObjectURL(file) : '');
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setGpsMsg('GPS not available. Tap the map instead.');
    setGpsMsg('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!isInKedah(p)) return setGpsMsg('You are outside Kedah. This service only covers Kedah, so tap the map to place the pin.');
        setLocation(p);
        setFlyTo(p);
        setGpsMsg('');
      },
      () => setGpsMsg('Could not get your location. Tap the map to place the pin.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function submit(e) {
    e.preventDefault();
    const problem = validateReport({ ...form, location, photo })
      || (outside ? 'This place is outside Kedah. Move the pin to a location in Kedah.' : '')
      || (!form.area_id ? 'Please choose the district.' : '');
    if (problem) return setError(problem);
    setError('');
    setLoading(true);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    fd.append('latitude', location.lat);
    fd.append('longitude', location.lng);
    if (photo) fd.append('photo', photo);
    try {
      const created = await api.createReport(fd);
      navigate(`/reports/${created.id}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto max-w-2xl space-y-5 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Report a waste problem</h1>
        <p className="mt-1 text-sm text-slate-500">Fields marked * are required. It takes about a minute.</p>
      </div>

      <label className="block"><span className="label">Category *</span>
        <select className="input" value={form.category_id} onChange={set('category_id')}>
          <option value="">Choose…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>

      <label className="block"><span className="label">Title *</span>
        <input className="input" value={form.title} onChange={set('title')} maxLength={120} placeholder="e.g. Rubbish dumped beside the drain" /></label>

      <label className="block"><span className="label">Description</span>
        <textarea className="input" rows={3} value={form.description} onChange={set('description')} /></label>

      <div>
        <span className="label">Photo (JPG or PNG, max 5 MB)</span>
        <input type="file" accept="image/jpeg,image/png" capture="environment" onChange={pickPhoto}
          className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700 hover:file:bg-brand-100" />
        {preview && <img src={preview} alt="Preview" className="mt-3 max-h-56 rounded-xl border" />}
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="label">Location in Kedah * — tap the map</span>
          <button type="button" onClick={useMyLocation} className="btn-secondary py-1.5">
            📍 Use my current location
          </button>
        </div>
        {gpsMsg && <p className="mb-1 text-sm text-orange-600">{gpsMsg}</p>}
        <MapPicker value={location} onChange={setLocation} flyKey={flyTo} />
        {location && <p className="mt-1 text-xs text-slate-500">Pinned at {location.lat.toFixed(5)}, {location.lng.toFixed(5)}</p>}
      </div>

      <div className={`rounded-xl border p-4 ${outside ? 'border-red-200 bg-red-50' : 'border-brand-100 bg-brand-50'}`}>
        <span className="label">District *</span>
        {!location && <p className="mt-1 text-sm text-slate-600">Place the pin on the map and the district is found for you.</p>}
        {areaMsg && <p className={`mt-1 text-sm ${outside ? 'text-red-700' : 'text-slate-600'}`}>{areaMsg}</p>}
        {chosenArea && (
          <p className="mt-1 text-sm text-slate-800">
            📍 <strong>{chosenArea.name}</strong>{chosenArea.main_town && chosenArea.main_town !== chosenArea.name ? ` (${chosenArea.main_town})` : ''}
            {' '}· your report goes to the <strong>{chosenArea.name} district admin</strong>.
            {detected && String(detected.id) === form.area_id && <span className="text-xs text-slate-500"> Found from the map.</span>}
          </p>
        )}
        {location && !outside && (
          <label className="mt-2 block text-xs text-slate-600">Wrong district? Change it:
            <select className="select ml-2 py-1" value={form.area_id} onChange={set('area_id')}>
              <option value="">Choose…</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}{a.main_town && a.main_town !== a.name ? ` (${a.main_town})` : ''}</option>)}
            </select>
          </label>
        )}
      </div>

      <label className="block"><span className="label">Address or landmark <span className="font-normal text-slate-500">(filled from the map, you can edit it)</span></span>
        <input className="input" value={form.address_text} onChange={set('address_text')} maxLength={200} placeholder="Place the pin and the address appears here" />
        {addrStatus && <span className="mt-1 block text-xs text-slate-500">{addrStatus}</span>}</label>

      {error && <p className="alert-error">{error}</p>}
      <button disabled={loading} className="btn-primary w-full py-3">{loading ? 'Submitting…' : 'Submit report'}</button>
    </form>
  );
}
