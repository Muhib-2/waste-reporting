// Real HTTP + WebSocket server on a random port, and a small WebSocket test client.
const http = require('http');
const WebSocket = require('ws');
const h = require('./helpers');
const live = require('../../src/lib/live');

async function startServer() {
  const server = http.createServer(h.app);
  const wss = live.attach(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, close: () => new Promise((r) => { wss.clients.forEach((c) => c.terminate()); wss.close(); server.close(r); }) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000, step = 50) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(step); }
  return null;
}

function client(port, { origin } = {}) {
  const headers = origin ? { Origin: origin } : {};
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
  const c = { ws, msgs: [], closed: null, rejected: null };
  ws.on('message', (d) => c.msgs.push(JSON.parse(d.toString())));
  ws.on('close', (code) => { c.closed = code; });
  ws.on('unexpected-response', (_req, res) => { c.rejected = res.statusCode; });
  ws.on('error', () => {});
  c.open = () => new Promise((res) => { ws.once('open', () => res(true)); ws.once('close', () => res(false)); ws.once('unexpected-response', () => res(false)); });
  c.send = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  c.auth = async (user) => { await c.open(); c.send({ type: 'auth', token: user.token }); return until(() => c.msgs.find((m) => m.type === 'ready') || c.closed !== null, 4000); };
  c.of = (type) => c.msgs.filter((m) => m.type === type);
  c.close = () => ws.terminate();
  return c;
}

module.exports = { startServer, client, until, sleep, live };
