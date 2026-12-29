// Starts the HTTP server, the live-location WebSocket and the auto-assign sweep.
// The Express app itself lives in app.js so the tests can import it without listening.
// Refuse to start with a missing or weak signing secret (tokens could be forged).
const secret = process.env.JWT_SECRET || require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true }).parsed?.JWT_SECRET;
if (!secret || secret.length < 32) {
  console.error('JWT_SECRET is missing or shorter than 32 characters. Set a long random value.');
  process.exit(1);
}
const app = require('./app');

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
// Live cleaner locations (WebSocket on /ws).
require('./lib/live').attach(server);
require('./lib/autoAssign').start();
