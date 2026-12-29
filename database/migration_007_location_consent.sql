-- Records when a cleaner agreed to share their live location with their district admin.
-- NULL = no consent: the server ignores that cleaner's location messages.
-- Additive and safe to run more than once. Existing cleaners get NULL and are asked on their next visit.
ALTER TABLE users ADD COLUMN IF NOT EXISTS location_consent_at timestamptz;
