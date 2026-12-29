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

const { allowedOrigins } = require('./lib/origins');

const app = express();

app.use(helmet());
app.use(cors({ origin: (origin, cb) => cb(null, !origin || allowedOrigins().includes(origin.replace(/\/+$/, '')) ? origin || true : false) }));
app.use(express.json());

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
  console.error(err.message);
  res.status(500).json({ error: 'Server error' });
});

module.exports = app;
