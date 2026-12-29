// Starts the backend for the browser tests, against the TEST Supabase project only.
// setup-env refuses to continue unless backend/.env.test points at a separate test project.
require('../backend/test/setup-env');
process.env.PORT = '5055';
process.env.FRONTEND_URL = 'http://localhost:5199';
require('../backend/src/server');
