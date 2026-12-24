const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config');

/**
 * Simple WS hub.
 * - Admin clients connect to /ws?token=<adminJwt> and receive all scan events.
 * - Agent clients connect to /ws?token=<scanJwt> and receive nothing but can be observed (we don't need agent->ws, agent uses REST).
 * Messages are JSON: { type, payload }
 */
class Hub {
  constructor() {
    this.wss = null;
    this.adminClients = new Set();
  }

  attach(server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws, req) => {
      try {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const token = url.searchParams.get('token');
        if (!token) {
          ws.close(4001, 'Missing token');
          return;
        }
        const payload = jwt.verify(token, config.jwtSecret);
        if (payload.type !== 'admin') {
          ws.close(4003, 'Admin token required');
          return;
        }
        ws._admin = { id: payload.sub, role: payload.role, email: payload.email };
        this.adminClients.add(ws);
        ws.send(JSON.stringify({ type: 'hello', payload: { ok: true, ts: new Date().toISOString() } }));
        ws.on('close', () => this.adminClients.delete(ws));
        ws.on('error', () => this.adminClients.delete(ws));
        // simple ping/pong keepalive
        ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; });
      } catch (err) {
        try { ws.close(4002, 'Invalid token'); } catch (_) {}
      }
    });

    // heartbeat
    setInterval(() => {
      if (!this.wss) return;
      for (const ws of this.adminClients) {
        if (ws.isAlive === false) { ws.terminate(); this.adminClients.delete(ws); continue; }
        ws.isAlive = false;
        try { ws.ping(); } catch (_) {}
      }
    }, 30000).unref();
  }

  broadcast(type, payload) {
    const msg = JSON.stringify({ type, payload, ts: new Date().toISOString() });
    for (const ws of this.adminClients) {
      if (ws.readyState === ws.OPEN) {
        try { ws.send(msg); } catch (_) {}
      }
    }
  }
}

const hub = new Hub();
module.exports = hub;
