const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireCleaner } = require('../middleware/role');
const uploadPhoto = require('../middleware/upload');
const { supabase, BUCKET } = require('../lib/supabase');
const { signedPhotos, removeObjects } = require('../lib/photos');
const live = require('../lib/live');
const { logAction } = require('../lib/audit');
const { REPORT_SELECT } = require('../lib/reportSelect');
const { toInt, optionalText } = require('../lib/validate');

// A cleaner's own jobs: the reports their district admin gave them.
const router = express.Router();
router.use(signedPhotos);
router.use(requireAuth, requireCleaner);

// Location sharing consent. Positions are only accepted over the WebSocket for cleaners who agreed.
// GET /api/jobs/consent -> { consented, at }
router.get('/consent', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT location_consent_at FROM users WHERE id = $1', [req.user.id]);
    res.json({ consented: !!rows[0]?.location_consent_at, at: rows[0]?.location_consent_at ?? null });
  } catch (err) { next(err); }
});
// POST /api/jobs/consent -> the cleaner agrees (the time is recorded; locations themselves are never stored)
router.post('/consent', async (req, res, next) => {
  try {
    await pool.query('UPDATE users SET location_consent_at = COALESCE(location_consent_at, now()) WHERE id = $1', [req.user.id]);
    await logAction(req.user.id, 'location_consent_given', 'user', req.user.id);
    live.setConsent(req.user.id, true);
    res.json({ consented: true });
  } catch (err) { next(err); }
});
// DELETE /api/jobs/consent -> the cleaner withdraws; they disappear from the admin map at once
router.delete('/consent', async (req, res, next) => {
  try {
    await pool.query('UPDATE users SET location_consent_at = NULL WHERE id = $1', [req.user.id]);
    await logAction(req.user.id, 'location_consent_withdrawn', 'user', req.user.id);
    live.setConsent(req.user.id, false);
    res.json({ consented: false });
  } catch (err) { next(err); }
});

// GET /api/jobs  -> open jobs first, then the ones waiting for the admin's check, then finished.
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `${REPORT_SELECT}
       WHERE r.cleaner_id = $1 AND r.status IN ('in_progress', 'resolved')
       ORDER BY (r.status = 'in_progress' AND r.cleaner_done_at IS NULL) DESC,
                (r.status = 'in_progress') DESC,
                r.cleaner_assigned_at DESC
       LIMIT 100`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/jobs/available  -> reports the admin approved in my district that no cleaner has taken yet.
router.get('/available', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `${REPORT_SELECT}
       WHERE r.area_id = $1 AND r.status = 'verified' AND r.cleaner_id IS NULL
       ORDER BY r.updated_at ASC LIMIT 100`,
      [req.user.area_id ?? -1]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/jobs/:id/take  -> the first cleaner to take an approved job gets it.
router.post('/:id/take', async (req, res, next) => {
  const id = toInt(req.params.id);
  if (!id) return res.status(404).json({ error: 'Job not found' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const upd = await client.query(
      `UPDATE reports SET status = 'in_progress', cleaner_id = $1, cleaner_assigned_at = now(),
              cleaner_done_at = NULL, after_photo_url = NULL, cleaner_note = NULL, updated_at = now()
       WHERE id = $2 AND area_id = $3 AND status = 'verified' AND cleaner_id IS NULL`,
      [req.user.id, id, req.user.area_id ?? -1]
    );
    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Sorry, this job was already taken or is no longer open' });
    }
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, 'verified', 'in_progress', `Cleaner ${req.user.name} took the job and is on the way.`]
    );
    await logAction(req.user.id, 'job_taken', 'report', id, {}, client);
    await client.query('COMMIT');
    const job = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    res.json(job.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/jobs/:id/done  multipart: photo (required, the "after" photo), note
router.post('/:id/done', uploadPhoto, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Job not found' });
    if (!req.file) return res.status(400).json({ error: 'Take an "after" photo to show the place is clean' });
    const note = optionalText((req.body || {}).note, 1000);
    if (note.error) return res.status(400).json({ error: 'Note must be text, at most 1000 characters' });

    const job = await pool.query('SELECT id, status, cleaner_id, cleaner_done_at, after_photo_url FROM reports WHERE id = $1', [id]);
    const r = job.rows[0];
    if (!r || r.cleaner_id !== req.user.id) return res.status(404).json({ error: 'Job not found' });
    if (r.status !== 'in_progress' || r.cleaner_done_at) return res.status(400).json({ error: 'This job is not open' });

    const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
    const objectPath = `after/${id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(objectPath, req.file.buffer, {
      contentType: req.file.mimetype,
      upsert: false,
    });
    if (error) throw new Error(`Photo upload failed: ${error.message}`);
    const photoUrl = objectPath; // private bucket: signed by the API when sent out

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE reports SET cleaner_done_at = now(), after_photo_url = $1, cleaner_note = $2, updated_at = now()
         WHERE id = $3 AND cleaner_id = $4 AND status = 'in_progress' AND cleaner_done_at IS NULL`,
        [photoUrl, note.value, id, req.user.id]
      );
      if (upd.rowCount === 0) {
        await client.query('ROLLBACK');
        await removeObjects([photoUrl]);
        return res.status(400).json({ error: 'This job is not open' });
      }
      await client.query(
        'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
        [id, req.user.id, 'in_progress', 'in_progress', `Cleaning finished, waiting for the admin's check.${note.value ? ` ${note.value}` : ''}`]
      );
      await logAction(req.user.id, 'job_done', 'report', id, {}, client);
      // A photo from an earlier attempt is replaced on the report but kept in storage as evidence.
      if (r.after_photo_url) await logAction(req.user.id, 'after_photo_superseded', 'report', id, { photo: r.after_photo_url }, client);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      await removeObjects([photoUrl]); // the new photo is not referenced by anything
      throw err;
    } finally {
      client.release();
    }
    const done = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    res.json(done.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
