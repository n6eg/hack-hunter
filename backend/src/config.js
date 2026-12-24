const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

const config = {
  port: parseInt(env('PORT', '4000'), 10),
  nodeEnv: env('NODE_ENV', 'development'),
  jwtSecret: env('JWT_SECRET', 'dev-secret-change-me'),
  jwtExpiresIn: env('JWT_EXPIRES_IN', '8h'),
  bootstrapAdminEmail: env('BOOTSTRAP_ADMIN_EMAIL', 'admin@hackhunter.local'),
  bootstrapAdminPassword: env('BOOTSTRAP_ADMIN_PASSWORD', 'ChangeMe!123'),
  dbPath: path.resolve(__dirname, '..', env('DB_PATH', './data/hackhunter.db')),
  databaseUrl: env('DATABASE_URL', ''),
  corsOrigins: env('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  defaultScanTtlMinutes: parseInt(env('DEFAULT_SCAN_TTL_MINUTES', '120'), 10),
  licenseKeyPrefix: env('LICENSE_KEY_PREFIX', 'HH'),
  publicAppUrl: env('PUBLIC_APP_URL', ''), // optional; used to generate landing links
};

module.exports = config;
