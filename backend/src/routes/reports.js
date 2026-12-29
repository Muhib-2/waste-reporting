const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin, requireSuperadmin, requireResident, isAdminRole } = require('../middleware/role');
const uploadPhoto = require('../middleware/upload');
const { supabase, BUCKET } = require('../lib/supabase');
const { signedPhotos, removeObjects } = require('../lib/photos');
const { logAction } = require('../lib/audit');
const { detectArea, inKedah, areaMatchesPoint } = require('../lib/districts');
const { toInt, toNum, optionalText, parseDate } = require('../lib/validate');

const router = express.Router();
router.use(signedPhotos);
const STATUSES = ['submitted', 'verified', 'in_progress', 'resolved', 'rejected'];

const { REPORT_SELECT } = require('../lib/reportSelect');
const { autoAssign } = require('../lib/autoAssign');
const { checkTransition, ASSIGNABLE } = require('../lib/statusFlow');

// An area admin may act only on reports in their own area; the administrator on any.
function canManage(user, report) {
  if (user.role === 'superadmin') return true;
  return user.role === 'admin' && user.area_id != null && report.area_id === user.area_id;
}

// POST /api/reports
router.post('/', requireAuth, requireResident, uploadPhoto, async (req, res, next) => {
  try {
    const b = req.body || {};
    const categoryId = toInt(b.category_id);
    let areaId = b.area_id === undefined || b.area_id === '' ? null : toInt(b.area_id);
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const lat = toNum(b.latitude);
    const lng = toNum(b.longitude);
    const description = optionalText(b.description, 2000);
    const address = optionalText(b.address_text, 200);

    if (!categoryId) return res.status(400).json({ error: 'category_id is required' });
    if (b.area_id !== undefined && b.area_id !== '' && !areaId) return res.status(400).json({ error: 'area_id must be an area id' });
    if (title.length < 3 || title.length > 120) return res.status(400).json({ error: 'Title must be 3 to 120 characters' });
    if (lat === null || lat < -90 || lat > 90) return res.status(400).json({ error: 'Latitude must be between -90 and 90' });
    if (lng === null || lng < -180 || lng > 180) return res.status(400).json({ error: 'Longitude must be between -180 and 180' });
    // The pin must be inside Kedah whatever district the client claims.
    if (!inKedah(lat, lng)) return res.status(400).json({ error: 'This location is outside Kedah, so no district can handle it' });
    // No district chosen: work it out from the map pin, so the report reaches the right admin.
    if (!areaId) {
      const detected = await detectArea(lat, lng);
      if (!detected) return res.status(400).json({ error: 'This location is outside Kedah, so no district can handle it' });
      areaId = detected.id;
    }
    // A district chosen by the client must be one of the districts nearest to the pin.
    else if (!(await areaMatchesPoint(areaId, lat, lng))) {
      return res.status(400).json({ error: 'The chosen district does not match the map pin' });
    }
    if (description.error) return res.status(400).json({ error: 'Description must be at most 2000 characters' });
    if (address.error) return res.status(400).json({ error: 'Address must be at most 200 characters' });

    const check = await pool.query(
      'SELECT EXISTS (SELECT 1 FROM categories WHERE id = $1) AS cat, EXISTS (SELECT 1 FROM areas WHERE id = $2) AS area',
      [categoryId, areaId]
    );
    if (!check.rows[0].cat) return res.status(400).json({ error: 'Category does not exist' });
    if (!check.rows[0].area) return res.status(400).json({ error: 'Area does not exist' });

    let photoUrl = null;
    if (req.file) {
      const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
      const objectPath = `${req.user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(objectPath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });
      if (error) throw new Error(`Photo upload failed: ${error.message}`);
      photoUrl = objectPath; // the bucket is private; the API signs it on the way out
    }

    let rows;
    try {
      ({ rows } = await pool.query(
        `INSERT INTO reports (user_id, category_id, area_id, title, description, latitude, longitude, address_text, photo_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [req.user.id, categoryId, areaId, title, description.value, lat, lng, address.value, photoUrl]
      ));
    } catch (dbErr) {
      // The report was not saved: do not leave the uploaded photo behind.
      if (photoUrl) await removeObjects([photoUrl]).then((r) => r.error && console.error('orphan photo cleanup failed:', r.error));
      throw dbErr;
    }
    const created = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports?status=&category=&mine=true&managed=true&area_id=&from=&to=
// Who sees what: a resident only their own reports, an area admin only
// their area, the administrator every report. Visitors see none.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };

    if (q.status !== undefined) {
      if (!STATUSES.includes(q.status)) return res.status(400).json({ error: 'Invalid status filter' });
      add('r.status = ?', q.status);
    }
    if (q.category !== undefined) {
      const categoryId = toInt(q.category);
      if (!categoryId) return res.status(400).json({ error: 'Invalid category filter' });
      add('r.category_id = ?', categoryId);
    }
    const from = parseDate(q.from);
    const to = parseDate(q.to);
    if (from.error) return res.status(400).json({ error: 'from must be a date in YYYY-MM-DD format' });
    if (to.error) return res.status(400).json({ error: 'to must be a date in YYYY-MM-DD format' });
    if (from.value) add('r.created_at >= ?::date', from.value);
    if (to.value) add('r.created_at < ?::date', to.value);
    if (q.mine === 'true' || !isAdminRole(req.user.role)) {
      add('r.user_id = ?', req.user.id);
    }

    let areaFilter = null;
    if (q.area_id !== undefined) {
      areaFilter = toInt(q.area_id);
      if (!areaFilter) return res.status(400).json({ error: 'Invalid area_id filter' });
    }
    if (q.managed === 'true' && !isAdminRole(req.user.role)) {
      return res.status(403).json({ error: 'Admins only' });
    }
    // An area admin always sees only their own area, whatever area_id says.
    if (req.user.role === 'admin' && q.mine !== 'true') areaFilter = req.user.area_id ?? -1;
    if (areaFilter !== null) add('r.area_id = ?', areaFilter);

    // Optional pagination: ?limit=&offset=. Without limit the full list is returned as before, so no
    // existing screen silently loses reports. With limit, X-Total-Count gives the full number of matches.
    const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    let page = '';
    if (q.limit !== undefined || q.offset !== undefined) {
      const limit = q.limit === undefined ? 50 : toInt(q.limit);
      const offset = q.offset === undefined ? 0 : Number(q.offset);
      if (!limit || limit > 200) return res.status(400).json({ error: 'limit must be between 1 and 200' });
      if (!Number.isInteger(offset) || offset < 0) return res.status(400).json({ error: 'offset must be 0 or more' });
      const total = await pool.query(`SELECT count(*)::int AS n FROM reports r${whereSql}`, params);
      res.set('X-Total-Count', String(total.rows[0].n));
      page = ` LIMIT ${limit} OFFSET ${offset}`;
    }
    const sql = `${REPORT_SELECT}${whereSql} ORDER BY r.created_at DESC, r.id DESC${page}`;
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/:id
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });

    const report = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    if (report.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    // Only the reporter and the admins who manage it may open a report.
    const r = report.rows[0];
    if (r.user_id !== req.user.id && r.cleaner_id !== req.user.id && !canManage(req.user, r)) {
      return res.status(404).json({ error: 'Report not found' });
    }

    const history = await pool.query(
      `SELECT ru.id, ru.old_status, ru.new_status, ru.note, ru.created_at, u.name AS admin_name
       FROM report_updates ru JOIN users u ON u.id = ru.admin_id
       WHERE ru.report_id = $1 ORDER BY ru.created_at ASC, ru.id ASC`,
      [id]
    );
    res.json({ ...report.rows[0], history: history.rows });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/reports/:id/status
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
  const id = toInt(req.params.id);
  if (!id) return res.status(404).json({ error: 'Report not found' });
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(', ')}` });
  const note = optionalText(req.body.note, 1000);
  if (note.error) return res.status(400).json({ error: 'Note must be text, at most 1000 characters' });
  if (status === 'rejected' && !note.value) return res.status(400).json({ error: 'Give a reason when rejecting a report' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT status, area_id, cleaner_id, cleaner_done_at, after_photo_url FROM reports WHERE id = $1 FOR UPDATE', [id]);
    if (current.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Report not found' });
    }
    if (!canManage(req.user, current.rows[0])) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'This report is not in your area' });
    }
    const oldStatus = current.rows[0].status;
    const flow = checkTransition(oldStatus, status, current.rows[0]);
    if (!flow.ok) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: flow.error });
    }
    await client.query('UPDATE reports SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
    // Reopening a finished job sends it back to the cleaner to do again.
    if (status === 'in_progress' && oldStatus === 'resolved') {
      await client.query('UPDATE reports SET cleaner_done_at = NULL WHERE id = $1', [id]);
    }
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, oldStatus, status, note.value]
    );
    await logAction(req.user.id, 'report_status_changed', 'report', id, { old_status: oldStatus, new_status: status }, client);
    await client.query('COMMIT');
    // Approved: give it straight to the nearest working cleaner of the district, if any.
    let auto = null;
    if (status === 'verified') {
      auto = await autoAssign(id, req.user.id).catch((e) => { console.error('auto-assign:', e.message); return null; });
    }
    res.json({ id, old_status: oldStatus, status: auto ? 'in_progress' : status, auto_assigned: auto });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// PATCH /api/reports/:id/assign  {area_id, assigned_to}
router.patch('/:id/assign', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });
    const b = req.body || {};
    const areaId = toInt(b.area_id);
    if (!areaId) return res.status(400).json({ error: 'area_id is required' });
    let assignedTo = null;
    if (b.assigned_to !== undefined && b.assigned_to !== null) {
      assignedTo = toInt(b.assigned_to);
      if (!assignedTo) return res.status(400).json({ error: 'assigned_to must be a user id or null' });
    }

    const area = await pool.query('SELECT 1 FROM areas WHERE id = $1', [areaId]);
    if (area.rowCount === 0) return res.status(400).json({ error: 'Area does not exist' });
    if (assignedTo) {
      const admin = await pool.query(
        "SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND is_active = true AND area_id = $2",
        [assignedTo, areaId]
      );
      if (admin.rowCount === 0) return res.status(400).json({ error: 'assigned_to must be an active admin of that area' });
    }

    const updated = await pool.query(
      'UPDATE reports SET area_id = $1, assigned_to = $2, updated_at = now() WHERE id = $3 RETURNING id',
      [areaId, assignedTo, id]
    );
    if (updated.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    await logAction(req.user.id, 'report_assigned', 'report', id, { area_id: areaId, assigned_to: assignedTo });
    const report = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    res.json(report.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/reports/:id/cleaner  {cleaner_id, note}
// The district admin gives the job to one of their cleaners; work starts.
router.patch('/:id/cleaner', requireAuth, requireAdmin, async (req, res, next) => {
  const id = toInt(req.params.id);
  if (!id) return res.status(404).json({ error: 'Report not found' });
  const cleanerId = toInt((req.body || {}).cleaner_id);
  if (!cleanerId) return res.status(400).json({ error: 'cleaner_id is required' });
  const note = optionalText((req.body || {}).note, 1000);
  if (note.error) return res.status(400).json({ error: 'Note must be text, at most 1000 characters' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT status, area_id, after_photo_url FROM reports WHERE id = $1 FOR UPDATE', [id]);
    const report = current.rows[0];
    if (!report) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Report not found' }); }
    if (!canManage(req.user, report)) { await client.query('ROLLBACK'); return res.status(403).json({ error: 'This report is not in your area' }); }
    if (!ASSIGNABLE.includes(report.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only open reports can be given to a cleaner' });
    }
    const cleaner = await client.query(
      "SELECT id, name FROM users WHERE id = $1 AND role = 'cleaner' AND is_active = true AND area_id = $2",
      [cleanerId, report.area_id]
    );
    if (cleaner.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Choose an active cleaner from the same district' });
    }
    await client.query(
      `UPDATE reports SET status = 'in_progress', cleaner_id = $1, cleaner_assigned_at = now(),
              cleaner_done_at = NULL, after_photo_url = NULL, cleaner_note = NULL, updated_at = now()
       WHERE id = $2`,
      [cleanerId, id]
    );
    const text = `Cleaner ${cleaner.rows[0].name} is on the way.${note.value ? ` ${note.value}` : ''}`;
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, report.status, 'in_progress', text]
    );
    await logAction(req.user.id, 'report_cleaner_assigned', 'report', id, { cleaner_id: cleanerId }, client);
    // The previous cleaner's "after" photo is no longer shown, but the file is kept as evidence.
    if (report.after_photo_url) await logAction(req.user.id, 'after_photo_superseded', 'report', id, { photo: report.after_photo_url }, client);
    await client.query('COMMIT');
    const updated = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    res.json(updated.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// PATCH /api/reports/:id/send-back  {note}
// The admin is not happy with the cleaner's work: the job goes back to them.
router.patch('/:id/send-back', requireAuth, requireAdmin, async (req, res, next) => {
  const id = toInt(req.params.id);
  if (!id) return res.status(404).json({ error: 'Report not found' });
  const note = optionalText((req.body || {}).note, 1000);
  if (note.error) return res.status(400).json({ error: 'Note must be text, at most 1000 characters' });
  if (!note.value) return res.status(400).json({ error: 'Tell the cleaner what is still wrong' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT status, area_id, cleaner_done_at FROM reports WHERE id = $1 FOR UPDATE', [id]);
    const report = current.rows[0];
    if (!report) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Report not found' }); }
    if (!canManage(req.user, report)) { await client.query('ROLLBACK'); return res.status(403).json({ error: 'This report is not in your area' }); }
    if (report.status !== 'in_progress' || !report.cleaner_done_at) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only a job the cleaner has finished can be sent back' });
    }
    await client.query('UPDATE reports SET cleaner_done_at = NULL, updated_at = now() WHERE id = $1', [id]);
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, 'in_progress', 'in_progress', `Sent back to the cleaner: ${note.value}`]
    );
    await logAction(req.user.id, 'report_sent_back', 'report', id, {}, client);
    await client.query('COMMIT');
    res.json({ id, sent_back: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// DELETE /api/reports/:id
router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });

    const current = await pool.query('SELECT area_id, title FROM reports WHERE id = $1', [id]);
    if (current.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    if (!canManage(req.user, current.rows[0])) return res.status(403).json({ error: 'This report is not in your area' });

    const { rows } = await pool.query('DELETE FROM reports WHERE id = $1 RETURNING photo_url, after_photo_url', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Report not found' });

    // The report is gone, so both of its photos are removed (a report that still exists keeps all its evidence).
    const gone = await removeObjects([rows[0].photo_url, rows[0].after_photo_url]);
    if (gone.error) console.error(`Photo delete failed for report ${id}: ${gone.error}`);
    const photoDeleted = !gone.error && gone.removed > 0;
    await logAction(req.user.id, 'report_deleted', 'report', id, { title: current.rows[0].title, area_id: current.rows[0].area_id });
    res.json({ deleted: id, photo_deleted: photoDeleted });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
