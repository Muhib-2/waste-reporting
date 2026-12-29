-- Remove cleaner location tracking (on duty / last position). Under Malaysian
-- work and personal data rules (PDPA 2010) we do not track workers' locations.
-- The admin map now shows job locations (from reports) instead.
ALTER TABLE users DROP COLUMN IF EXISTS on_duty;
ALTER TABLE users DROP COLUMN IF EXISTS last_lat;
ALTER TABLE users DROP COLUMN IF EXISTS last_lng;
ALTER TABLE users DROP COLUMN IF EXISTS last_seen_at;
