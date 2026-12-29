const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const authRoutes = require('./routes/auth');
const categoryRoutes = require('./routes/categories');
const reportRoutes = require('./routes/reports');
const statsRoutes = require('./routes/stats');
const areaRoutes = require('./routes/areas');
const adminRoutes = require('./routes/admins');
const auditRoutes = require('./routes/audit');
const escalationRoutes = require('./routes/escalations');

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { allowedOrigins } = require('./lib/origins');

const app = express();

// Behind a hosting proxy (Render, Vercel) the client IP is in X-Forwarded-For. TRUST_PROXY says how many
// proxy hops to trust (Render: 1). Unset = trust none (local), so the header cannot be spoofed.
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(v) ? Number(v) : v);
}

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const tooMany = { error: 'Too many requests. Please wait a few minutes and try again.' };
const limiter = (opts) => rateLimit({ standardHeaders: 'draft-7', legacyHeaders: false, message: tooMany, ...opts });
// Counters live in memory per server instance (see docs: limitation with several instances).
const generalLimit = limiter({ windowMs: 15 * 60 * 1000, limit: num(process.env.RATE_LIMIT_MAX, 600), skip: (req) => req.path === '/health' });
// Brute-force protection: only FAILED logins count, per IP and per e-mail address.
const loginByIp = limiter({ windowMs: 15 * 60 * 1000, limit: num(process.env.LOGIN_RATE_LIMIT_MAX, 10), skipSuccessfulRequests: true });
const loginByEmail = limiter({
  windowMs: 15 * 60 * 1000, limit: num(process.env.LOGIN_RATE_LIMIT_MAX, 10), skipSuccessfulRequests: true,
  // The e-mail is in the JSON body; a request without one falls back to the address.
  keyGenerator: (req) => { const e = String((req.body || {}).email || '').trim().toLowerCase(); return e ? `email:${e}` : ipKeyGenerator(req.ip); },
});
const signupLimit = limiter({ windowMs: 60 * 60 * 1000, limit: num(process.env.SIGNUP_RATE_LIMIT_MAX, 20) });

app.use(helmet());
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins().includes(origin.replace(/\/+$/, '')) ? origin || true : false),
  exposedHeaders: ['X-Total-Count', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
}));
app.use(express.json({ limit: '100kb' }));
app.use('/api', generalLimit);
app.use('/api/auth/login', loginByIp, loginByEmail);
app.use(['/api/auth/register', '/api/auth/register-cleaner'], signupLimit);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/areas', areaRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/escalations', escalationRoutes);
app.use('/api/cleaners', require('./routes/cleaners'));
app.use('/api/jobs', require('./routes/jobs'));

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err.message);
  res.status(500).json({ error: 'Server error' });
});

module.exports = app;
