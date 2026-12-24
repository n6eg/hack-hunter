const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

function uuid() {
  return uuidv4();
}

function nowIso() {
  return new Date().toISOString();
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

// Human-friendly license key: HH-XXXX-XXXX-XXXX-XXXX (base32-ish, no ambiguous chars)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomBlock(len = 4) {
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function generateLicenseKey(prefix = 'HH') {
  return `${prefix}-${randomBlock(4)}-${randomBlock(4)}-${randomBlock(4)}-${randomBlock(4)}`;
}

function generateScanId() {
  // Short readable scan id: SCN-<date>-<random>
  const d = new Date();
  const ymd = [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0')].join('');
  return `SCN-${ymd}-${randomBlock(4)}${randomBlock(2)}`;
}

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

module.exports = {
  uuid,
  nowIso,
  sha256Buffer,
  sha256Text,
  generateLicenseKey,
  generateScanId,
  timingSafeEqual,
};
