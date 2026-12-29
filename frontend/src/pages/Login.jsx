import { homeFor } from '../roles.js';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { USING_FAKE } from '../api.js';
import AuthLayout from '../components/AuthLayout.jsx';
import { Spinner } from '../components/ui.jsx';

export default function Login() {
  const { login, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!email || !password) return setError('Please enter your email and password.');
    setLoading(true);
    try {
      const user = await login(email, password);
      navigate(location.state?.from || homeFor(user), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const fill = (e, p) => { setEmail(e); setPassword(p); };

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to report and track waste problems.">
      <form onSubmit={submit} className="space-y-4">
        {location.state?.registered && <p className="alert-success">Account created. Please log in.</p>}
        {notice && !error && <p className="alert-error">{notice}</p>}
        {error && <p className="alert-error">{error}</p>}
        <label className="block"><span className="label">Email</span>
          <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" /></label>
        <label className="block"><span className="label">Password</span>
          <input type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••••" /></label>
        <button disabled={loading} className="btn-primary w-full py-3">{loading && <Spinner />}{loading ? 'Logging in…' : 'Log in'}</button>
        <p className="text-center text-sm text-slate-500">No account? <Link to="/register" className="font-semibold text-brand-700 hover:underline">Sign up</Link></p>
        {USING_FAKE && (
          <div className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-600">
            <p className="mb-2 font-semibold">Demo accounts (click to fill)</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-lg bg-slate-100 px-2.5 py-1 hover:bg-slate-200" onClick={() => fill('admin@test.com', 'admin123')}>👮 Admin</button>
              <button type="button" className="rounded-lg bg-slate-100 px-2.5 py-1 hover:bg-slate-200" onClick={() => fill('resident@test.com', 'resident123')}>🏠 Resident</button>
            </div>
          </div>
        )}
      </form>
    </AuthLayout>
  );
}
