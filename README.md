# Hack Hunter — FiveM Forensic Scanning Platform

Hack Hunter is a consent-based forensic scanning platform for FiveM community administration. It consists of:

- **`backend/`** — Node.js/Express API + WebSocket server + SQLite database + PDF report generation
- **`dashboard/`** — React (Vite + TypeScript) admin dashboard
- **`desktop/`** — Windows desktop scanner (C# / .NET 8 / WPF)

> **Important:** This project is designed for **authorized, consent-based** forensic checks only. It does **not** include stealth persistence, remote control, password/credential theft, browser data extraction, personal document collection, file deletion/modification, or security-bypass features.

---

## Features

### Web Dashboard
- Dark/red professional UI (responsive)
- Overview metrics + charts (scan activity, risk distribution)
- Live active scan monitoring (WebSocket)
- Scan management: create scan, generate Scan ID + one-time license key, expiration, revoke
- Scan detail view: modules, findings, evidence, event timeline, device info
- Reports: JSON export + PDF export
- Administration: admin accounts/roles, audit logs, config view

### Desktop Scanner (Windows)
- License key activation (validated by backend)
- Explicit consent confirmation before scanning
- Shows local device info
- Modular scan progress UI + activity log
- Uploads results to backend over HTTPS/HTTP API
- Generates a local JSON + HTML report copy

### Forensic Modules (metadata-only)
- System information & installed software inventory
- Process analysis (path, signer, metadata, suspicious-name indicators)
- Startup analysis (Run keys + Startup folders)
- Services analysis
- Scheduled tasks analysis
- File integrity (SHA-256 + signature/metadata for relevant files)
- FiveM forensics (installation/plugins/log-crash metadata, suspicious filename indicators)
- Recent activity metadata (Recent items/UserAssist/Prefetch where accessible)
- USB history metadata (registry)

### Security / Privacy Guardrails
- Consent required before scan activation
- One-time license key bound to a device session
- Expiring licenses
- No file deletion/modification
- No credential/browser/password collection
- No personal document uploads
- Risk scoring is conservative and **never labels a user a cheater based on a single indicator**

---

## Project Structure

```text
hack-hunter/
  backend/                 # Express API + WS + SQLite + PDF reports
    src/
      db/                  # SQLite schema/init
      middleware/          # Admin + scan-token auth
      routes/              # auth, scans, admin, agent APIs
      services/            # scan/risk/report logic
      ws/                  # WebSocket hub for live dashboard updates
      utils/               # crypto/audit helpers
    .env.example
  dashboard/               # React/Vite admin console
    src/
      api/                 # API client
      components/          # layout/ui
      context/             # auth context
      hooks/               # live websocket hook
      pages/               # Overview/Scans/Live/Reports/Admin
    .env.example
  desktop/
    HackHunter.Client/     # WPF .NET 8 desktop scanner
      Models/
      Services/
      Scanners/
  docs/
  README.md
```

---

## Quick Start (Development)

### Prerequisites
- **Node.js 18+** (Node 20+ recommended)
- **npm**
- **Windows 10/11** for the desktop scanner
- **.NET 8 SDK** (or Visual Studio 2022 with .NET desktop workload) to build/run the WPF app
  - The machine used to author this project had the .NET 8 runtime installed but **not** the .NET SDK, so the desktop app source is included but was not compiled here.

### 1) Backend

```powershell
cd backend
copy .env.example .env
npm install
npm run dev
```

Backend starts on `http://localhost:4000`.

On first run it bootstraps an owner admin from `.env`:
- Email: `admin@hackhunter.local`
- Password: `ChangeMe!123`

**Change this password immediately** (and change `JWT_SECRET` in `.env`).

### 2) Dashboard

```powershell
cd dashboard
copy .env.example .env
npm install
npm run dev
```

Dashboard starts on `http://localhost:5173` (Vite default).

Log in with the bootstrap admin credentials.

### 3) Desktop Scanner (Windows)

The ready-to-run EXE is `backend/data/downloads/HackHunter-Scanner.exe`.

Download endpoints:
- `GET /api/download/scanner` — generic EXE
- `GET /api/download/scanner/:scanId/:downloadToken` — private EXE for one scan/user (shown in the dashboard)
- `GET /api/download/scanner/zip` — optional backup ZIP

From the dashboard, create a scan then use the private **exe** button/link for that scan. The downloaded EXE is pre-configured with the server URL, Scan ID and one-time license key. The user only needs to:
1. Run the EXE (no install)
2. Check the consent box
3. Click **Start Scan**

The EXE checks the server, activates the license, scans FiveM-related paths plus common user folders for suspicious file/process indicators, uploads module results, completes the scan and writes a local report under `%LOCALAPPDATA%\HackHunter\reports\<scan-id>`.

For a custom build (Python + PyInstaller):
```powershell
python -m PyInstaller --noconsole --onefile --icon scanner/hh-logo.ico --name HackHunter-Scanner --distpath backend/data/downloads --workpath scanner/build/work --specpath scanner/build/spec scanner/hack_hunter_scanner.py
```

The original C# WPF source remains available in `desktop/HackHunter.Client/` and can be built with .NET 8 SDK if desired.

The app uploads progress/results to the backend and saves a local report to:

```text
%LOCALAPPDATA%\HackHunter\Reports\<SCAN_ID>\
```

---

## Typical Workflow

1. Admin logs into the dashboard.
2. Admin creates a scan for a Discord user (username + numeric Discord ID).
3. Dashboard generates a **Scan ID** and a **single-use License Key** (with expiration).
4. Admin gives the license key to the device owner.
5. Device owner runs the desktop scanner, validates the key, and gives explicit consent.
6. Scanner runs modules and streams progress/events to the backend.
7. Dashboard shows live progress and final report/risk summary.
8. Admin exports PDF/JSON report if needed.

---

## API Overview (Backend)

### Admin/Auth
- `POST /api/auth/login` — admin login
- `GET /api/auth/me` — current admin
- `POST /api/auth/change-password`

### Scans (admin, Bearer admin JWT)
- `GET /api/scans/stats`
- `GET /api/scans` (filters: `status`, `q`)
- `POST /api/scans` (create scan + license key)
- `GET /api/scans/:id`
- `POST /api/scans/:id/revoke`
- `GET /api/scans/:id/report`
- `GET /api/scans/:id/report.pdf`
- `GET /api/scans/:id/export.json`

### Admin (role-restricted)
- `GET /api/admin/admins`
- `POST /api/admin/admins` (owner)
- `PATCH /api/admin/admins/:id` (owner)
- `GET /api/admin/audit`
- `GET /api/admin/config`

### Agent (desktop scanner, scan token)
- `POST /api/agent/activate` — validate license + consent + bind device session, returns scan token
- `GET /api/agent/me`
- `POST /api/agent/events`
- `POST /api/agent/modules/start`
- `POST /api/agent/modules/complete`
- `POST /api/agent/complete`
- `POST /api/agent/fail`

### WebSocket
- `ws://localhost:4000/ws?token=<adminJwt>`
- Broadcasts scan creation/updates/module progress/events for live dashboard updates.

---

## Data & Reports

- SQLite DB: `backend/data/hackhunter.db` (created automatically)
- Generated PDFs: `backend/data/reports/`
- Desktop local reports: `%LOCALAPPDATA%\HackHunter\Reports\<SCAN_ID>\`

Report/risk logic is conservative:
- Findings are aggregated across modules
- Single-indicator conclusions are avoided
- Risk levels: `informational`, `low`, `medium`, `high`, `critical`

---

## Configuration

### Backend (`backend/.env`)
See `backend/.env.example`:

- `PORT` (default `4000`)
- `JWT_SECRET` (**change in production**)
- `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` (first-run owner)
- `DB_PATH`
- `CORS_ORIGINS`
- `DEFAULT_SCAN_TTL_MINUTES`
- `LICENSE_KEY_PREFIX`

### Dashboard (`dashboard/.env`)
- `VITE_API_BASE` (default `http://localhost:4000`)

---

## Production Notes

This repo is a complete working foundation, but for real production deployment you should also:

- Run backend behind HTTPS (reverse proxy)
- Set strong `JWT_SECRET` and rotate bootstrap credentials
- Restrict CORS origins
- Use a managed DB (PostgreSQL) if you need multi-instance scaling
- Add structured logging/monitoring and backup strategy
- Add rate limiting / WAF rules at the edge (basic rate limiting is included)
- Review and harden role permissions for your org
- Code-sign the Windows desktop executable

---

## Legal / Ethical Use

Hack Hunter is intended for legitimate, consent-based forensic investigations by community staff or authorized administrators. Do not use it for unauthorized surveillance or data collection. Always obtain explicit permission from the device owner before scanning.
