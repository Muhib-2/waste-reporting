import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { validateRegister } from '../validation.js';
import AuthLayout from '../components/AuthLayout.jsx';
import { Spinner } from '../components/ui.jsx';

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', phone: '', area_id: '' });
  const [consent, setConsent] = useState(false);
  const [kind, setKind] = useState('resident'); // resident | cleaner
  const [areas, setAreas] = useState([]);
  const [pending, setPending] = useState(null);
  useEffect(() => { if (kind === 'cleaner' && !areas.length) api.areas().then(setAreas).catch(() => {}); }, [kind, areas.length]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const problem = validateRegister(form);
    if (problem) return setError(problem);
    setError('');
    if (kind === 'cleaner') {
      if (!/^[0-9+\- ]{7,20}$/.test(form.phone.trim())) return setError('Enter your phone number.');
      if (!form.area_id) return setError('Choose the district where you work.');
      if (!consent) return setError('Please agree to share your location while working.');
    }
    setLoading(true);
    try {
      if (kind === 'cleaner') {
        const r = await api.registerCleaner({ name: form.name.trim(), email: form.email.trim(), password: form.password, phone: form.phone.trim(), area_id: Number(form.area_id), location_consent: true });
        setPending(r);
        return;
      }
      await api.register(form.name.trim(), form.email.trim(), form.password);
      navigate('/login', { state: { registered: true } });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (pending) {
    return (
      <AuthLayout title="Account created" subtitle="One more step.">
        <div className="space-y-4 text-center">
          <p className="text-5xl">⏳</p>
          <p className="text-slate-700">Thank you, <strong>{pending.name}</strong>. Your cleaner account is waiting for approval by the <strong>{pending.area_name}</strong> district admin.</p>
          <p className="text-sm text-slate-500">You can log in as soon as the admin approves you.</p>
          <Link to="/login" className="btn-primary w-full py-3">Go to log in</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="It is free and takes less than a minute.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          {[['resident', '🏠 I am a resident'], ['cleaner', '🧹 I am a cleaner']].map(([k, label]) => (
            <button key={k} type="button" onClick={() => { setKind(k); setError(''); }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${kind === k ? 'bg-white text-brand-700 shadow' : 'text-slate-500'}`}>{label}</button>
          ))}
        </div>
        {kind === 'cleaner' && <p className="rounded-xl bg-orange-50 px-3 py-2 text-xs text-orange-800">Cleaners work for one district. Your district admin must approve your account before you can log in.</p>}
        {error && <p className="alert-error">{error}</p>}
        <label className="block"><span className="label">Full name</span>
          <input className="input" value={form.name} onChange={set('name')} autoComplete="name" placeholder="Your name" /></label>
        <label className="block"><span className="label">Email</span>
          <input type="email" className="input" value={form.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" /></label>
        {kind === 'cleaner' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="label">Phone</span>
              <input className="input" value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder="012-3456789" maxLength={20} /></label>
            <label className="block"><span className="label">District</span>
              <select className="input" value={form.area_id} onChange={set('area_id')}>
                <option value="">Choose district</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select></label>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Password</span>
            <input type="password" className="input" value={form.password} onChange={set('password')} autoComplete="new-password" placeholder="Min. 8 characters" /></label>
          <label className="block"><span className="label">Confirm</span>
            <input type="password" className="input" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" placeholder="Repeat password" /></label>
        </div>
        {kind === 'cleaner' && (
          <label className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree that my location is shared with my district admin while I have the jobs page open, so they can give me nearby jobs. My location is never saved, only the fact that I agreed. I can stop sharing at any time.</span>
          </label>
        )}
        <button disabled={loading} className="btn-primary w-full py-3">{loading && <Spinner />}{loading ? 'Creating…' : kind === 'cleaner' ? 'Sign up as cleaner' : 'Create account'}</button>
        <p className="text-center text-sm text-slate-500">Already registered? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Log in</Link></p>
      </form>
    </AuthLayout>
  );
}
