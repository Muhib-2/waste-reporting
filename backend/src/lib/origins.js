// Browser origins allowed to call the API and open the WebSocket.
// FRONTEND_URL may hold several origins separated by commas (for example the Vercel URL and a preview URL).
const clean = (o) => String(o).trim().replace(/\/+$/, '');
const allowedOrigins = () => (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map(clean).filter(Boolean);
// A request with no Origin header (curl, server-to-server, tests) is not a browser cross-site request.
const originAllowed = (origin) => !origin || allowedOrigins().includes(clean(origin));
module.exports = { allowedOrigins, originAllowed };
