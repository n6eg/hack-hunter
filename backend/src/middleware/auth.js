const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');

function signAdmin(admin) {
  return jwt.sign(
    { sub: admin.id, role: admin.role, email: admin.email, type: 'admin' },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

async function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing authorization token' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.type !== 'admin') return res.status(401).json({ error: 'Invalid token type' });
    const admin = await db.get('SELECT id, email, name, role, active FROM admins WHERE id = ?', [payload.sub]);
    if (!admin || (!admin.active && admin.active !== 1)) return res.status(401).json({ error: 'Account disabled or not found' });
    // normalize boolean
    admin.active = !!admin.active;
    req.admin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.admin) return res.status(401).json({ error: 'Not authenticated' });
    if (!roles.includes(req.admin.role)) return res.status(403).json({ error: 'Insufficient permissions' });
    next();
  };
}

function signScanToken(scan) {
  return jwt.sign(
    { sub: scan.id, type: 'scan', sid: scan.device_session_id || null },
    config.jwtSecret,
    { expiresIn: '6h' }
  );
}

async function requireScanToken(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing scan token' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.type !== 'scan') return res.status(401).json({ error: 'Invalid token type' });
    const scan = await db.get('SELECT * FROM scans WHERE id = ?', [payload.sub]);
    if (!scan) return res.status(401).json({ error: 'Scan not found' });
    req.scan = scan;
    req.scanToken = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired scan token' });
  }
}

module.exports = { signAdmin, requireAdmin, requireRole, signScanToken, requireScanToken };
