const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { EMAIL_RE, toInt } = require('../lib/validate');

// Cleaners of a district. An area admin manages only their own district's
// cleaners; the administrator manages all of them.
const router = express.Router();
router.use(requireAuth, requireAdmin);

const PHONE_RE = /^[0-9+\- ]{7,20}$/;
const CLEANER_SELECT = `
  SELECT u.id, u.name, u.email, u.phone, u.area_id, a.name AS area_name, u.is_active, u.created_at,
         u.approval_status,
         (SELECT COUNT(*)::int FROM reports r WHERE r.cleaner_id = u.id AND r.status = 'in_progress' AND r.cleaner_done_at IS NULL) AS open_jobs,
         (SELECT COUNT(*)::int FROM reports r WHERE r.cleaner_id = u.id AND r.status = 'resolved') AS finished_jobs
  FROM users u LEFT JOIN areas a ON a.id = u.area_id`;

const myArea = (user) => (user.role === 'admin' ? user.area_id ?? -1 : null);

// GET /api/cleaners?area_id=
router.get('/', async (req, res, next) => {
  try {
    let areaId = myArea(req.user);
    if (areaId === null && req.query.area_id !== undefined) {
      areaId = toInt(req.query.area_id);
      if (!areaId) return res.status(400).json({ error: 'Invalid area_id filter' });
    }
    const { rows } = await pool.query(
      `${CLEANER_SELECT} WHERE u.role = 'cleaner' AND ($1::int IS NULL OR u.area_id = $1::int)
       ORDER BY (u.approval_status = 'pending') DESC, u.is_active DESC, a.name, u.name`,
      [areaId]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/cleaners  {name, email, password, phone, area_id (administrator only)}
router.post('/', async (req, res, next) => {
  try {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
    const areaId = req.user.role === 'admin' ? req.user.area_id : toInt(b.area_id);

    if (!name || name.length > 100) return res.status(400).json({ error: 'Name is required (max 100 characters)' });
    if (!EMAIL_RE.test(email) || email.length > 150) return res.status(400).json({ error: 'A valid email is required' });
    if (typeof b.password !== 'string' || b.password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (phone && !PHONE_RE.test(phone)) return res.status(400).json({ error: 'Phone must be 7 to 20 digits' });
    if (!areaId) return res.status(400).json({ error: 'A district is required' });
    const area = await pool.query('SELECT 1 FROM areas WHERE id = $1', [areaId]);
    if (area.rowCount === 0) return res.status(400).json({ error: 'District does not exist' });

    const hash = await bcrypt.hash(b.password, 10);
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role, area_id, phone) VALUES ($1, $2, $3, 'cleaner', $4, $5) RETURNING id",
      [name, email, hash, areaId, phone || null]
    );
    await logAction(req.user.id, 'cleaner_created', 'user', rows[0].id, { email, area_id: areaId });
    const created = await pool.query(`${CLEANER_SELECT} WHERE u.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email is already registered' });
    next(err);
  }
});

// PATCH /api/cleaners/:id/approval  {approve: true|false}
// The district admin approves (or refuses) a cleaner who signed up.
router.patch('/:id/approval', async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Cleaner not found' });
    if (typeof (req.body || {}).approve !== 'boolean') return res.status(400).json({ error: 'approve must be true or false' });
    const target = await pool.query("SELECT id, area_id, approval_status FROM users WHERE id = $1 AND role = 'cleaner'", [id]);
    const cleaner = target.rows[0];
    const area = myArea(req.user);
    if (!cleaner || (area !== null && cleaner.area_id !== area)) return res.status(404).json({ error: 'Cleaner not found' });
    if (cleaner.approval_status !== 'pending') return res.status(400).json({ error: 'This cleaner is not waiting for approval' });

    const approve = req.body.approve;
    await pool.query('UPDATE users SET approval_status = $1, is_active = $2 WHERE id = $3', [approve ? 'approved' : 'rejected', approve, id]);
    await logAction(req.user.id, approve ? 'cleaner_approved' : 'cleaner_refused', 'user', id, {});
    const updated = await pool.query(`${CLEANER_SELECT} WHERE u.id = $1`, [id]);
    res.json(updated.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/cleaners/:id  {name, phone, is_active}
router.patch('/:id', async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Cleaner not found' });
    const target = await pool.query("SELECT id, area_id, is_active, approval_status FROM users WHERE id = $1 AND role = 'cleaner'", [id]);
    const cleaner = target.rows[0];
    const area = myArea(req.user);
    if (!cleaner || (area !== null && cleaner.area_id !== area)) return res.status(404).json({ error: 'Cleaner not found' });
    if (cleaner.approval_status !== 'approved' && req.body?.is_active !== undefined) {
      return res.status(400).json({ error: 'Approve or refuse this cleaner first' });
    }

    const b = req.body || {};
    const changes = {};
    if (b.name !== undefined) {
      const n = typeof b.name === 'string' ? b.name.trim() : '';
      if (!n || n.length > 100) return res.status(400).json({ error: 'Name must be 1 to 100 characters' });
      changes.name = n;
    }
    if (b.phone !== undefined) {
      const p = typeof b.phone === 'string' ? b.phone.trim() : '';
      if (p && !PHONE_RE.test(p)) return res.status(400).json({ error: 'Phone must be 7 to 20 digits' });
      changes.phone = p;
    }
    if (b.is_active !== undefined) {
      if (typeof b.is_active !== 'boolean') return res.status(400).json({ error: 'is_active must be true or false' });
      changes.is_active = b.is_active;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ error: 'Send at least one of name, phone, is_active' });

    await pool.query(
      `UPDATE users SET name = COALESCE($1, name), phone = CASE WHEN $2::text IS NULL THEN phone ELSE NULLIF($2::text, '') END,
              is_active = COALESCE($3, is_active)
       WHERE id = $4`,
      [changes.name ?? null, changes.phone ?? null, changes.is_active ?? null, id]
    );
    await logAction(req.user.id, changes.is_active === false ? 'cleaner_deactivated' : 'cleaner_updated', 'user', id, changes);
    const updated = await pool.query(`${CLEANER_SELECT} WHERE u.id = $1`, [id]);
    res.json(updated.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
