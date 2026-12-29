// Every call to the backend goes through this file.
// If VITE_API_URL is empty, a fake in-browser backend is used instead.
import * as seed from './fakeData.js';

const BASE = import.meta.env.VITE_API_URL;
export const USING_FAKE = !BASE;

// ---------- real backend ----------
async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = localStorage.getItem('token');
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // The session is no longer valid: tell the app so it can log out.
    if (token && path !== '/auth/login' && (res.status === 401 || data?.error === 'Account disabled')) {
      window.dispatchEvent(new CustomEvent('auth:expired', { detail: data?.error }));
    }
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

const qs = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString();
  return q ? `?${q}` : '';
};

// The backend names differ from the fake backend the pages were built on.
const toReport = (r) => ({ ...r, user_name: r.reporter_name, updates: r.history ?? [] });

const real = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  register: (name, email, password) => request('/auth/register', { method: 'POST', body: { name, email, password } }),
  categories: () => request('/categories'),
  reports: (filters = {}) => {
    const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    return request(`/reports${q ? `?${q}` : ''}`).then((list) => list.map(toReport));
  },
  report: (id) => request(`/reports/${id}`).then(toReport),
  createReport: (formData) => request('/reports', { method: 'POST', form: formData }).then(toReport),
  updateStatus: (id, status, note) => request(`/reports/${id}/status`, { method: 'PATCH', body: { status, note } }),
  deleteReport: (id) => request(`/reports/${id}`, { method: 'DELETE' }),
  stats: (filters = {}) =>
    // The backend uses snake_case keys; the pages expect the camelCase shape of the fake backend.
    request(`/stats${qs(filters)}`).then((s) => ({
      areaId: s.area_id,
      byStatus: s.by_status,
      byCategory: s.by_category,
      byDay: s.per_day,
      byMonth: s.by_month,
      byArea: s.by_area,
    })),

  // ----- Phase 2b: roles, areas, admins, escalations, audit -----
  me: () => request('/auth/me'),
  areas: () => request('/areas'),
  detectArea: (lat, lng, hint, state) => request(`/areas/detect${qs({ lat, lng, hint, state })}`),
  createArea: (body) => request('/areas', { method: 'POST', body }),
  updateArea: (id, body) => request(`/areas/${id}`, { method: 'PATCH', body }),
  deleteArea: (id) => request(`/areas/${id}`, { method: 'DELETE' }),
  managedReports: (filters = {}) => request(`/reports${qs({ ...filters, managed: 'true' })}`).then((list) => list.map(toReport)),
  assignReport: (id, area_id, assigned_to) => request(`/reports/${id}/assign`, { method: 'PATCH', body: { area_id, assigned_to: assigned_to || null } }),
  admins: () => request('/admins'),
  createAdmin: (body) => request('/admins', { method: 'POST', body }),
  updateAdmin: (id, body) => request(`/admins/${id}`, { method: 'PATCH', body }),
  adminStats: () => request('/stats/admins'),
  publicStats: () => request('/stats/public'),
  // ----- cleaners -----
  cleaners: (filters = {}) => request(`/cleaners${qs(filters)}`),
  createCleaner: (body) => request('/cleaners', { method: 'POST', body }),
  updateCleaner: (id, body) => request(`/cleaners/${id}`, { method: 'PATCH', body }),
  assignCleaner: (id, cleanerId, note) => request(`/reports/${id}/cleaner`, { method: 'PATCH', body: { cleaner_id: cleanerId, note } }).then(toReport),
  sendBack: (id, note) => request(`/reports/${id}/send-back`, { method: 'PATCH', body: { note } }),
  jobs: () => request('/jobs').then((list) => list.map(toReport)),
  availableJobs: () => request('/jobs/available').then((list) => list.map(toReport)),
  takeJob: (id) => request(`/jobs/${id}/take`, { method: 'POST' }).then(toReport),
  locationConsent: () => request('/jobs/consent'),
  giveLocationConsent: () => request('/jobs/consent', { method: 'POST' }),
  withdrawLocationConsent: () => request('/jobs/consent', { method: 'DELETE' }),
  registerCleaner: (body) => request('/auth/register-cleaner', { method: 'POST', body }),
  approveCleaner: (id, approve) => request(`/cleaners/${id}/approval`, { method: 'PATCH', body: { approve } }),
  finishJob: (id, formData) => request(`/jobs/${id}/done`, { method: 'POST', form: formData }).then(toReport),
  escalations: (filters = {}) => request(`/escalations${qs(filters)}`),
  escalation: (id) => request(`/escalations/${id}`),
  createEscalation: (body) => request('/escalations', { method: 'POST', body }),
  answerEscalation: (id, body) => request(`/escalations/${id}`, { method: 'PATCH', body }),
  audit: (filters = {}) => request(`/audit${qs(filters)}`),
};

// ---------- fake backend (localStorage) ----------
const KEY = 'fakeDb_v3';
const wait = (v) => new Promise((r) => setTimeout(() => r(v), 250));
const fail = (msg) => new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), 250));

function db() {
  const saved = localStorage.getItem(KEY);
  if (saved) return JSON.parse(saved);
  const fresh = { users: seed.users, reports: seed.reports, updates: seed.reportUpdates };
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}
const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
const currentUser = () => JSON.parse(localStorage.getItem('user') || 'null');
const publicUser = ({ password, ...u }) => u;

function withNames(r, d) {
  return {
    ...r,
    category_name: seed.categories.find((c) => c.id === r.category_id)?.name,
    user_name: d.users.find((u) => u.id === r.user_id)?.name,
  };
}

// Shrink photos so they fit in localStorage.
function fileToSmallDataUrl(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 800 / img.width);
      const c = document.createElement('canvas');
      c.width = img.width * scale;
      c.height = img.height * scale;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => resolve(null);
    img.src = URL.createObjectURL(file);
  });
}

// from/to are YYYY-MM-DD; `to` is exclusive. Dates compared in local time.
const localDay = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const inRange = (list, from, to) =>
  list.filter((r) => (!from || localDay(r.created_at) >= from) && (!to || localDay(r.created_at) < to));

const fake = {
  login(email, password) {
    const u = db().users.find((x) => x.email === email && x.password === password);
    return u ? wait({ token: `fake-${u.id}`, user: publicUser(u) }) : fail('Wrong email or password');
  },
  register(name, email, password) {
    const d = db();
    if (d.users.some((u) => u.email === email)) return fail('Email already registered');
    const u = { id: Date.now(), name, email, password, role: 'resident' };
    d.users.push(u);
    save(d);
    return wait(publicUser(u));
  },
  categories: () => wait(seed.categories),
  reports({ status, category, mine, from, to } = {}) {
    const d = db();
    const me = currentUser();
    let list = inRange(d.reports, from, to);
    if (status) list = list.filter((r) => r.status === status);
    if (category) list = list.filter((r) => r.category_id === Number(category));
    if (mine && me) list = list.filter((r) => r.user_id === me.id);
    list = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return wait(list.map((r) => withNames(r, d)));
  },
  report(id) {
    const d = db();
    const r = d.reports.find((x) => x.id === Number(id));
    if (!r) return fail('Report not found');
    const updates = d.updates
      .filter((u) => u.report_id === r.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((u) => ({ ...u, admin_name: d.users.find((x) => x.id === u.admin_id)?.name }));
    return wait({ ...withNames(r, d), updates });
  },
  async createReport(formData) {
    const me = currentUser();
    if (!me) return fail('Please log in');
    const photo = formData.get('photo');
    const d = db();
    const r = {
      id: Date.now(),
      user_id: me.id,
      category_id: Number(formData.get('category_id')),
      title: formData.get('title'),
      description: formData.get('description'),
      latitude: Number(formData.get('latitude')),
      longitude: Number(formData.get('longitude')),
      address_text: formData.get('address_text'),
      photo_url: photo && photo.size ? await fileToSmallDataUrl(photo) : null,
      status: 'submitted',
      created_at: new Date().toISOString(),
    };
    d.reports.push(r);
    try { save(d); } catch { return fail('Browser storage full; clear fake data'); }
    return wait(withNames(r, d));
  },
  updateStatus(id, status, note) {
    const me = currentUser();
    if (me?.role !== 'admin') return fail('Admins only');
    const d = db();
    const r = d.reports.find((x) => x.id === Number(id));
    if (!r) return fail('Report not found');
    d.updates.push({ id: Date.now(), report_id: r.id, admin_id: me.id, old_status: r.status, new_status: status, note: note || null, created_at: new Date().toISOString() });
    r.status = status;
    save(d);
    return wait(withNames(r, d));
  },
  deleteReport(id) {
    if (currentUser()?.role !== 'admin') return fail('Admins only');
    const d = db();
    d.reports = d.reports.filter((r) => r.id !== Number(id));
    d.updates = d.updates.filter((u) => u.report_id !== Number(id));
    save(d);
    return wait(null);
  },
  publicStats() {
    const list = db().reports;
    const now = new Date();
    const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const thisMonth = ym(now);
    const thisYear = String(now.getFullYear());
    const months = Array.from({ length: 12 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    const inMonth = (r) => r.created_at.slice(0, 7) === thisMonth;
    const inYear = (r) => r.created_at.slice(0, 4) === thisYear;
    const done = (r) => r.status === 'resolved';
    return wait({
      total: list.length,
      this_month: list.filter(inMonth).length,
      this_year: list.filter(inYear).length,
      resolved: list.filter(done).length,
      resolved_this_month: list.filter((r) => done(r) && inMonth(r)).length,
      resolved_this_year: list.filter((r) => done(r) && inYear(r)).length,
      active: list.filter((r) => ['submitted', 'verified', 'in_progress'].includes(r.status)).length,
      districts: 12,
      by_month: months.map((m) => ({
        month: m,
        count: list.filter((r) => r.created_at.slice(0, 7) === m).length,
        resolved: list.filter((r) => done(r) && r.created_at.slice(0, 7) === m).length,
      })),
    });
  },
  stats({ from, to } = {}) {
    const d = db();
    const list = inRange(d.reports, from, to);
    const count = (keyFn) => {
      const m = {};
      list.forEach((r) => { const k = keyFn(r); m[k] = (m[k] || 0) + 1; });
      return Object.entries(m);
    };
    return wait({
      byStatus: count((r) => r.status).map(([status, count]) => ({ status, count })),
      byCategory: count((r) => seed.categories.find((c) => c.id === r.category_id)?.name).map(([category, count]) => ({ category, count })),
      byDay: count((r) => localDay(r.created_at)).sort().map(([day, count]) => ({ day, count })),
      byMonth: count((r) => localDay(r.created_at).slice(0, 7)).sort().map(([month, count]) => ({ month, count })),
    });
  },
};

// Demo mode only knows the original features. Areas are listed so the report form works;
// the role-hierarchy features need the real backend.
const DEMO_AREAS = ['Baling', 'Bandar Baharu', 'Kota Setar', 'Kuala Muda', 'Kubang Pasu', 'Kulim', 'Langkawi',
  'Padang Terap', 'Pendang', 'Pokok Sena', 'Sik', 'Yan'].map((name, i) => ({ id: i + 1, name, state: 'Kedah' }));
const needsBackend = () => fail('This feature needs the real backend (set VITE_API_URL).');
Object.assign(fake, {
  me: () => wait(currentUser()),
  areas: () => wait(DEMO_AREAS),
  detectArea: (lat, lng, hint) => {
    const a = DEMO_AREAS.find((x) => hint && hint.toLowerCase().includes(x.name.toLowerCase()));
    return a ? wait({ ...a, method: 'address' }) : fail('Could not detect the district');
  },
  managedReports: (filters) => fake.reports(filters),
  escalations: () => wait([]),
  createArea: needsBackend, updateArea: needsBackend, deleteArea: needsBackend, assignReport: needsBackend,
  admins: needsBackend, createAdmin: needsBackend, updateAdmin: needsBackend, adminStats: needsBackend,
  escalation: needsBackend, createEscalation: needsBackend, answerEscalation: needsBackend, audit: needsBackend,
  cleaners: () => wait([]), createCleaner: needsBackend, updateCleaner: needsBackend, assignCleaner: needsBackend,
  sendBack: needsBackend, jobs: () => wait([]), finishJob: needsBackend,
  availableJobs: () => wait([]), takeJob: needsBackend,
  locationConsent: () => wait({ consented: false }), giveLocationConsent: needsBackend, withdrawLocationConsent: needsBackend,
  registerCleaner: needsBackend, approveCleaner: needsBackend,
});

export const api = USING_FAKE ? fake : real;
export const resetFakeData = () => localStorage.removeItem(KEY);
// Clean up older demo databases.
['fakeDb', 'fakeDb_v2'].forEach((k) => localStorage.removeItem(k));
