-- Phase 2c: cleaners. A cleaner belongs to one district, gets jobs from
-- that district's admin, and must upload an "after" photo to finish a job.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('resident','admin','superadmin','cleaner'));
ALTER TABLE users ADD COLUMN phone VARCHAR(20);
ALTER TABLE reports ADD COLUMN cleaner_id INT REFERENCES users(id);
ALTER TABLE reports ADD COLUMN cleaner_assigned_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN cleaner_done_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN after_photo_url TEXT;
ALTER TABLE reports ADD COLUMN cleaner_note TEXT;
CREATE INDEX idx_reports_cleaner ON reports(cleaner_id);
