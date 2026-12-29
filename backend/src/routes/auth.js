const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { isAdminRole } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { EMAIL_RE, toInt } = require('../lib/validate');

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!cleanName || cleanName.length > 100) return res.status(400).json({ error: 'Name is required (max 100 characters)' });
    if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 150) return res.status(400).json({ error: 'A valid email is required' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [cleanEmail]);
    if (existing.rowCount > 0) return res.status(400).json({ error: 'Email is already registered' });

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'resident') RETURNING id, name, email, role",
      [cleanName, cleanEmail, hash]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email is already registered' });
    next(err);
  }
});

// POST /api/auth/register-cleaner  {name, email, password, phone, area_id}
// A cleaner signs up for one district and waits for that district admin's approval.
router.post('/register-cleaner', async (req, res, next) => {
  try {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
    const areaId = toInt(b.area_id);

    if (b.location_consent !== true) return res.status(400).json({ error: 'You must agree to share your location with your district admin while working' });
    if (!name || name.length > 100) return res.status(400).json({ error: 'Name is required (max 100 characters)' });
    if (!EMAIL_RE.test(email) || email.length > 150) return res.status(400).json({ error: 'A valid email is required' });
    if (typeof b.password !== 'string' || b.password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!/^[0-9+\- ]{7,20}$/.test(phone)) return res.status(400).json({ error: 'A phone number is required (7 to 20 digits)' });
    if (!areaId) return res.status(400).json({ error: 'Choose your district' });
    const area = await pool.query('SELECT name FROM areas WHERE id = $1', [areaId]);
    if (area.rowCount === 0) return res.status(400).json({ error: 'District does not exist' });

    const hash = await bcrypt.hash(b.password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, area_id, phone, is_active, approval_status, location_consent_at)
       VALUES ($1, $2, $3, 'cleaner', $4, $5, false, 'pending', now()) RETURNING id`,
      [name, email, hash, areaId, phone]
    );
    await logAction(rows[0].id, 'cleaner_signed_up', 'user', rows[0].id, { area_id: areaId });
    res.status(201).json({ id: rows[0].id, name, area_name: area.rows[0].name, approval_status: 'pending' });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email is already registered' });
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string') return res.status(401).json({ error: 'Wrong email or password' });

    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.area_id, a.name AS area_name, u.is_active, u.approval_status, u.password_hash
       FROM users u LEFT JOIN areas a ON a.id = u.area_id WHERE u.email = $1`,
      [cleanEmail]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    if (user.approval_status === 'pending') {
      return res.status(403).json({ error: `Your cleaner account is waiting for approval by the ${user.area_name ?? 'district'} admin` });
    }
    if (user.approval_status === 'rejected') return res.status(403).json({ error: 'Your cleaner account was not approved' });
    if (!user.is_active) return res.status(403).json({ error: 'Account disabled' });

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d', algorithm: 'HS256' });
    if (isAdminRole(user.role)) await logAction(user.id, 'login', 'user', user.id, { role: user.role });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, area_id: user.area_id, area_name: user.area_name },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.area_id, a.name AS area_name, u.is_active, u.created_at
       FROM users u LEFT JOIN areas a ON a.id = u.area_id WHERE u.id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
