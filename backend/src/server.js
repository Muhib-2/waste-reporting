// Starts the HTTP server, the live-location WebSocket and the auto-assign sweep.
// The Express app itself lives in app.js so the tests can import it without listening.
const app = require('./app');

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
// Live cleaner locations (WebSocket on /ws).
require('./lib/live').attach(server);
require('./lib/autoAssign').start();
