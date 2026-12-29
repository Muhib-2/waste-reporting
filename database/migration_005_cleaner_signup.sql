-- Phase 2d: cleaners sign up themselves and wait for their district admin's
-- approval; on-duty cleaners share their location so the admin can see them on a map.
ALTER TABLE users ADD COLUMN approval_status VARCHAR(10) NOT NULL DEFAULT 'approved'
  CHECK (approval_status IN ('pending','approved','rejected'));
ALTER TABLE users ADD COLUMN on_duty BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN last_lat DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN last_lng DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ;
CREATE INDEX idx_users_role_area ON users(role, area_id);
