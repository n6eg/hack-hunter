const db = require('../db');
const { nowIso } = require('./crypto');

async function audit({ actorAdminId = null, actorType = 'system', action, targetType = null, targetId = null, ip = null, details = null }) {
  try {
    await db.run(
      `INSERT INTO audit_logs (ts, actor_admin_id, actor_type, action, target_type, target_id, ip, details_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [nowIso(), actorAdminId, actorType, action, targetType, targetId, ip, details ? JSON.stringify(details) : null]
    );
  } catch (err) {
    console.error('[audit] failed to write audit log', err.message);
  }
}

module.exports = { audit };
