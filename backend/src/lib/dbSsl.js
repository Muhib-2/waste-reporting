// TLS settings for every PostgreSQL connection (app, scripts, tests).
// Supabase signs its database certificates with its own root CA ("Supabase Root 2021 CA"), which is
// not in the public trust store, so the CA file is shipped in backend/certs/ and verification is ON
// (certificate chain AND host name). SHA-256 fingerprint of the shipped file:
// 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
// Compare it with the file from Supabase dashboard -> Database -> SSL configuration -> Download certificate.
const fs = require('fs');
const path = require('path');

const DEFAULT_CA = path.join(__dirname, '..', '..', 'certs', 'supabase-prod-ca-2021.crt');

// DATABASE_SSL: "verify" (default) | "no-verify" (local experiments only; refused in production)
// DATABASE_CA_CERT: the PEM text itself (handy on hosts without files), or DATABASE_CA_CERT_PATH: a file.
function sslConfig() {
  const mode = (process.env.DATABASE_SSL || 'verify').toLowerCase();
  if (mode === 'no-verify') {
    if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_SSL=no-verify is not allowed when NODE_ENV=production');
    console.warn('WARNING: database TLS certificate verification is OFF (DATABASE_SSL=no-verify)');
    return { rejectUnauthorized: false };
  }
  if (mode !== 'verify') throw new Error(`Unknown DATABASE_SSL value: ${mode}`);
  const ca = process.env.DATABASE_CA_CERT || fs.readFileSync(process.env.DATABASE_CA_CERT_PATH || DEFAULT_CA, 'utf8');
  return { ca, rejectUnauthorized: true };
}

module.exports = { sslConfig };
