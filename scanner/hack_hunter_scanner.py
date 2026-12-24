import base64
import codecs
import ctypes
import datetime as dt
import getpass
import hashlib
import json
import os
import platform
import queue
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
import winreg
import zipfile
import tkinter as tk

import customtkinter as ctk
from PIL import Image

APP_TITLE = "Hack Hunter | Forensic Scanner"
APP_VERSION = "2.5.0 • DeepEngine"
DEFAULT_SERVER = "http://localhost:4000"
CONFIG_MAGIC = b"HHCFG1:"

# Complete user-specified suspicious keywords
SUSPICIOUS_KEYWORDS = [
    "hack", "cheat", "aimbot", "silentaim", "silent aim", "triggerbot",
    "magicbullet", "magic bullet", "stamina", "weapon", "recoil",
    "norecoil", "nospread", "pedaccuracy", "weaponanimations", "infiniteammo",
    "noreload", "rapidfire", "firerate", "wallbang", "menu", "mod",
    "damage", "damageboost", "crack", "explosiveammo", "electricammo", "hitbox",
    "loader", "bypass", "injector", "inject", "executor", "godmode",
    "semigodmode", "esp", "wallhack", "radar", "config", "lua", "spoofer",
    "engine", "noclip", "freecam", "speedhack", "superjump", "teleport",
    "invisible", "infiniteoxygen", "fastswim", "fastclimb", "infinite stamina",
    "eulen", "redengine", "red engine", "tiago", "lambda", "lynx", "brutan",
    "susano", "skript", "keyser", "phaze", "vortex", "pulse", "absolute",
    "lumia", "tzproject", "tz project", "hxsoftwares", "falcon", "ambani",
    "midnight", "xanware", "hammafia", "goofball", "skivs", "typhon",
    "desudo", "ezilax", "gosth", "manualmapper", "kdmapper", "xenos",
    "processhacker", "systeminformer", "dopamine", "luxury", "phoenix",
    "impulse", "hydro", "bobmenu", "modmenu", "mod menu", "lua executor",
    "unknowncheats", "mpgh", "guidedhacking", "cheatengine",
]

HIGH_RISK_KEYWORDS = {
    "eulen", "redengine", "red engine", "susano", "skript", "tzproject",
    "tz project", "hxsoftwares", "desudo", "ezilax", "gosth", "manualmapper",
    "kdmapper", "xenos", "aimbot", "silentaim", "silent aim", "triggerbot",
    "magicbullet", "magic bullet", "injector", "executor", "bypass", "spoofer",
    "crack", "wallhack", "esp", "cheat", "processhacker", "systeminformer",
    "godmode", "semigodmode", "noclip", "speedhack", "explosiveammo",
    "unknowncheats", "mpgh", "guidedhacking", "cheatengine",
}

SUSPICIOUS_EXTS = {
    ".rpf", ".meta", ".dll", ".lua", ".exe", ".sys", ".asi", ".ini",
    ".cfg", ".json", ".bat", ".cmd", ".ps1", ".zip", ".rar", ".7z",
}
CONTENT_SCAN_EXTS = {".lua", ".meta", ".ini", ".cfg", ".bat", ".cmd", ".ps1"}
ARCHIVE_EXTS = {".zip", ".rar", ".7z"}
BINARY_EXTS = {".exe", ".dll", ".asi", ".sys"}

SKIP_DIR_NAMES = {
    "cache_data", "code cache", "gpucache", "shader cache", "node_modules",
    ".git", "__pycache__", "windows", "winsxs", "system32", "syswow64",
    "installer", "packages", "thumbnails", "service worker", "indexeddb",
}

MODULES = [
    ("system_info", "معلومات النظام والعتاد"),
    ("processes", "تحليل العمليات النشطة"),
    ("startup", "برامج بدء التشغيل"),
    ("services", "تحليل خدمات النظام"),
    ("scheduled_tasks", "المهام المجدولة"),
    ("file_integrity", "الفحص العميق للملفات والأرشيفات"),
    ("fivem_forensics", "تحليل ملفات وملحقات FiveM"),
    ("recent_activity", "سجل التشغيل والنشاط الحديث"),
    ("usb_history", "سجل أجهزة USB"),
]

# Theme palette — Deep Emerald Slate (clean, sleek, unified with web dashboard)
PAL = {
    "bg": "#0A1110",
    "surface": "#0F1A18",
    "card": "#132220",
    "card_hi": "#182B28",
    "border": "#203833",
    "border_hi": "#2F544C",
    "accent": "#2DD4A8",
    "accent_hi": "#5EEAD4",
    "accent_soft": "#102B25",
    "accent_text": "#04201A",
    "text": "#EAF6F3",
    "muted": "#8AA8A2",
    "dim": "#5A7670",
    "warn": "#F5B84B",
    "err": "#F87171",
}


def asset_path(filename):
    bases = []
    if getattr(sys, "_MEIPASS", None):
        bases.append(sys._MEIPASS)
    if getattr(sys, "frozen", False):
        bases.append(os.path.dirname(sys.executable))
    bases.append(os.path.dirname(os.path.abspath(__file__)))
    for b in bases:
        p = os.path.join(b, filename)
        if os.path.exists(p):
            return p
    return None


def read_embedded_config():
    exe_dir = os.path.dirname(sys.executable) if getattr(sys, "frozen", False) else os.path.dirname(os.path.abspath(__file__))
    for name in ("scan-config.json", "scanner-config.json"):
        p = os.path.join(exe_dir, name)
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8-sig") as f:
                    return json.load(f)
            except Exception:
                pass
    target = sys.executable if getattr(sys, "frozen", False) else os.path.abspath(__file__)
    try:
        with open(target, "rb") as f:
            data = f.read()
        idx = data.rfind(CONFIG_MAGIC)
        if idx != -1:
            raw = data[idx + len(CONFIG_MAGIC):].strip()
            try:
                return json.loads(base64.b64decode(raw).decode("utf-8"))
            except Exception:
                return json.loads(raw.decode("utf-8", errors="ignore"))
    except Exception:
        pass
    return {}


def get_device_session_id():
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    d = os.path.join(base, "HackHunter")
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "device-session.txt")
    if os.path.exists(p):
        try:
            v = open(p, "r", encoding="utf-8").read().strip()
            if len(v) >= 8:
                return v
        except Exception:
            pass
    v = uuid.uuid4().hex
    with open(p, "w", encoding="utf-8") as f:
        f.write(v)
    return v


def run_ps(script, timeout=25):
    try:
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        r = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
            capture_output=True, text=True, timeout=timeout, startupinfo=si,
            encoding="utf-8", errors="ignore",
        )
        return r.stdout.strip()
    except Exception:
        return ""


def run_ps_json(script, timeout=25):
    out = run_ps(script, timeout=timeout)
    if not out:
        return []
    try:
        data = json.loads(out)
        return data if isinstance(data, list) else [data]
    except Exception:
        return []


def file_sha256(path, max_bytes=64 * 1024 * 1024):
    try:
        if os.path.getsize(path) > max_bytes:
            return None
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(131072), b""):
                h.update(chunk)
        return h.hexdigest()
    except Exception:
        return None


def is_archive_encrypted(file_path):
    ext = os.path.splitext(file_path.lower())[1]
    if ext not in ARCHIVE_EXTS:
        return False, None
    try:
        if ext == ".zip":
            with zipfile.ZipFile(file_path, "r") as zf:
                for info in zf.infolist():
                    if info.flag_bits & 0x1:
                        return True, "أرشيف ZIP محمي بكلمة مرور (لا يمكن فحص محتواه بدون الرمز)"
        elif ext == ".rar":
            with open(file_path, "rb") as f:
                head = f.read(512)
            if head.startswith(b"Rar!\x1a\x07\x01\x00"):
                if b"\x04\x03" in head[8:64] or b"\x04\x02" in head[8:64]:
                    return True, "أرشيف RAR5 محمي بكلمة مرور (لا يمكن فحص محتواه بدون الرمز)"
            elif head.startswith(b"Rar!\x1a\x07\x00") and len(head) >= 14:
                flags = int.from_bytes(head[10:12], "little")
                if flags & 0x0080:
                    return True, "أرشيف RAR محمي بكلمة مرور (لا يمكن فحص محتواه بدون الرمز)"
        elif ext == ".7z":
            with open(file_path, "rb") as f:
                data = f.read(4096)
            if data.startswith(b"7z\xbc\xaf\x27\x1c") and b"\x06\xf1\x07\x01" in data:
                return True, "أرشيف 7Z محمي بكلمة مرور / مشفر (لا يمكن فحص محتواه بدون الرمز)"
    except RuntimeError as e:
        if "password" in str(e).lower() or "encrypted" in str(e).lower():
            return True, f"أرشيف محمي بكلمة مرور ({ext})"
    except Exception:
        pass
    return False, None


# Compiled word-boundary patterns so short tokens like "esp", "mod", "lua"
# do NOT falsely match "desktop", "response", "module", "mode", "evaluate", etc.
CONTENT_CHEAT_SIGNATURES = [
    "setplayerinvincible", "setentityinvincible", "setpedinfiniteammo",
    "setpedinfiniteammoclip", "setweapondamagemodifier", "setplayerweapondamagemodifier",
    "setsuperjumpthisframe", "setpedmoverateoverride", "setrunsprintmultiplierforplayer",
    "setswimmultiplierforplayer", "setentityvisible", "setentitycollision",
    "setentitycoords", "explosiveammo", "electricammo", "silentaim",
    "magicbullet", "triggerbot", "norecoil", "nospread", "wallbang", "aimbot",
    "eulen", "redengine", "susano", "skript", "tzproject", "hxsoftwares",
    "desudo", "ezilax", "gosth", "manualmapper", "kdmapper", "lua executor",
]

GENERIC_NOISE_WORDS = {
    "mod", "menu", "config", "lua", "engine", "weapon", "damage",
    "stamina", "radar", "pulse", "absolute", "falcon", "midnight",
    "loader", "crack", "inject", "hitbox", "recoil", "firerate",
    "teleport", "invisible",
}

_KW_PATTERNS = [
    (kw, re.compile(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])", re.IGNORECASE))
    for kw in SUSPICIOUS_KEYWORDS
]


def scan_text_content(file_path):
    """Inspect small text/script/config files for known cheat signatures & FiveM natives."""
    try:
        if os.path.getsize(file_path) > 1024 * 1024 * 1.5:
            return []
        with open(file_path, "rb") as f:
            raw = f.read(1024 * 1024)
        text = raw.decode("utf-8", errors="ignore").lower()
        hits = []
        for sig in CONTENT_CHEAT_SIGNATURES:
            if sig in text:
                hits.append(sig)
                if len(hits) >= 6:
                    break
        return hits
    except Exception:
        return []


def collect_device_info():
    ram_gb = 0.0
    try:
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]
        m = MEMORYSTATUSEX()
        m.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        ram_gb = round(m.ullTotalPhys / (1024 ** 3), 1)
    except Exception:
        pass
    ip_local = ""
    try:
        ip_local = socket.gethostbyname(socket.gethostname())
    except Exception:
        pass
    return {
        "hostname": platform.node() or "unknown",
        "username": getpass.getuser() or "unknown",
        "osVersion": f"{platform.system()} {platform.release()}",
        "osBuild": platform.version(),
        "architecture": platform.machine(),
        "cpu": (platform.processor() or "")[:120],
        "ramGb": ram_gb,
        "ipLocal": ip_local,
        "agentVersion": APP_VERSION,
    }


def match_keywords(text):
    """Accurate word-boundary matching to eliminate substring false positives."""
    if not text:
        return []
    hits = []
    for kw, pat in _KW_PATTERNS:
        if pat.search(text):
            hits.append(kw)
            if len(hits) >= 8:
                break
    return hits


def kw_severity(hits):
    if any(k in HIGH_RISK_KEYWORDS for k in hits):
        return "high"
    return "medium"


class ApiClient:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip("/")
        self.token = None

    def _req(self, method, path, body=None, timeout=20):
        url = self.base_url + path
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="ignore")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", errors="ignore")
            try:
                msg = json.loads(raw).get("error") or raw
            except Exception:
                msg = raw or str(e)
            raise RuntimeError(msg)
        except Exception as e:
            raise RuntimeError(f"تعذّر الاتصال بالخادم: {e}")

    def activate(self, license_key, device_session_id, consent, device_info):
        res = self._req("POST", "/api/agent/activate", {
            "licenseKey": license_key,
            "deviceSessionId": device_session_id,
            "consent": bool(consent),
            "consentTextVersion": "v2",
            "deviceInfo": device_info,
        })
        self.token = res.get("token")
        return res

    def event(self, level, category, message, data=None):
        try:
            self._req("POST", "/api/agent/events", {
                "level": level, "category": category, "message": message[:950], "data": data,
            })
        except Exception:
            pass

    def start_module(self, key):
        try:
            self._req("POST", "/api/agent/modules/start", {"moduleKey": key})
        except Exception:
            pass

    def complete_module(self, key, status, summary, findings):
        # Cap findings payload cleanly so server stays responsive
        trimmed = findings[:200]
        try:
            self._req("POST", "/api/agent/modules/complete", {
                "moduleKey": key, "status": status, "summary": summary, "findings": trimmed,
            }, timeout=30)
        except Exception:
            pass

    def complete_scan(self, device_info):
        return self._req("POST", "/api/agent/complete", {"deviceInfo": device_info}, timeout=30)

    def fail_scan(self, reason):
        try:
            self._req("POST", "/api/agent/fail", {"reason": reason[:450]})
        except Exception:
            pass


# -------------------- Deep Forensic Modules --------------------

def mod_system_info(cb):
    findings = []
    sw_count = 0
    installed = []
    reg_paths = [
        (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
    ]
    for root, sub in reg_paths:
        try:
            with winreg.OpenKey(root, sub) as k:
                i = 0
                while True:
                    try:
                        sk_name = winreg.EnumKey(k, i)
                        i += 1
                    except OSError:
                        break
                    try:
                        with winreg.OpenKey(k, sk_name) as sk:
                            dn, _ = winreg.QueryValueEx(sk, "DisplayName")
                            if not dn:
                                continue
                            sw_count += 1
                            cb(1, "حصر البرامج المثبتة")
                            installed.append(str(dn))
                            hits = match_keywords(str(dn))
                            if any(h in HIGH_RISK_KEYWORDS for h in hits):
                                findings.append({
                                    "severity": "high",
                                    "code": "SUSPICIOUS_SOFTWARE",
                                    "title": f"برنامج مثبّت يحتوي مؤشر مشبوه: {dn}",
                                    "description": f"تم رصد الكلمات المفتاحية التالية في اسم البرنامج المثبّت: {', '.join(hits[:6])}",
                                    "evidence": {"displayName": str(dn), "matchedKeywords": hits},
                                })
                    except OSError:
                        continue
        except OSError:
            continue
    gpu = run_ps("(Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name)")
    return {"installedSoftwareCount": sw_count, "gpu": gpu or "unknown", "sampleCount": len(installed)}, findings


def mod_processes(cb, cancel_fn):
    findings = []
    procs = run_ps_json(
        "Get-CimInstance Win32_Process | Select-Object Name,ProcessId,ParentProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Depth 2 -Compress",
        timeout=30,
    )
    checked = 0
    for p in procs:
        if cancel_fn():
            break
        checked += 1
        cb(1, "تحليل العمليات النشطة")
        name = str(p.get("Name") or "")
        path = str(p.get("ExecutablePath") or "")
        cmd = str(p.get("CommandLine") or "")
        hay = f"{name} {path} {cmd}"
        hits = match_keywords(hay)
        if hits:
            sev = kw_severity(hits)
            # Only flag strong/high keywords or suspicious paths to cut noise
            if sev == "high" or any(x in path.lower() for x in ("\\temp\\", "\\downloads\\", "\\desktop\\", "\\appdata\\local\\temp")):
                findings.append({
                    "severity": sev,
                    "code": "SUSPICIOUS_PROCESS",
                    "title": f"عملية نشطة مشبوهة: {name}",
                    "description": f"تطابق مؤشرات ({', '.join(hits[:6])}) في العملية النشطة.",
                    "evidence": {
                        "name": name, "pid": p.get("ProcessId"), "ppid": p.get("ParentProcessId"),
                        "path": path, "sha256": file_sha256(path) if path and os.path.isfile(path) else None,
                        "matchedKeywords": hits,
                    },
                })
        elif path and os.path.isfile(path) and any(x in path.lower() for x in ("\\temp\\", "\\$recycle.bin\\")):
            findings.append({
                "severity": "medium",
                "code": "TEMP_EXECUTING_PROCESS",
                "title": f"عملية تعمل من مسار مؤقت: {name}",
                "description": "تشغيل برنامج من مجلد Temp أو سلة المحذوفات مؤشر يستحق المراجعة.",
                "evidence": {"name": name, "pid": p.get("ProcessId"), "path": path, "sha256": file_sha256(path)},
            })
    return {"processCount": checked, "flaggedCount": len(findings)}, findings


def mod_startup(cb):
    findings = []
    count = 0
    keys = [
        (winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run"),
        (winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\RunOnce"),
        (winreg.HKEY_LOCAL_MACHINE, r"Software\Microsoft\Windows\CurrentVersion\Run"),
        (winreg.HKEY_LOCAL_MACHINE, r"Software\Microsoft\Windows\CurrentVersion\RunOnce"),
    ]
    for root, sub in keys:
        try:
            with winreg.OpenKey(root, sub) as k:
                i = 0
                while True:
                    try:
                        name, val, _ = winreg.EnumValue(k, i)
                        i += 1
                    except OSError:
                        break
                    count += 1
                    cb(1, "فحص بدء التشغيل")
                    hits = match_keywords(f"{name} {val}")
                    if any(h in HIGH_RISK_KEYWORDS for h in hits):
                        findings.append({
                            "severity": "high",
                            "code": "SUSPICIOUS_STARTUP",
                            "title": f"عنصر بدء تشغيل مشبوه: {name}",
                            "description": f"تم رصد كلمات مشبوهة في مفتاح التشغيل التلقائي: {', '.join(hits[:6])}",
                            "evidence": {"name": name, "command": str(val), "key": sub, "matchedKeywords": hits},
                        })
        except OSError:
            continue
    return {"startupEntries": count, "flaggedCount": len(findings)}, findings


def mod_services(cb, cancel_fn):
    findings = []
    svcs = run_ps_json(
        "Get-CimInstance Win32_Service | Select-Object Name,DisplayName,State,StartMode,PathName | ConvertTo-Json -Depth 2 -Compress",
        timeout=30,
    )
    for s in svcs:
        if cancel_fn():
            break
        cb(1, "تحليل خدمات Windows")
        hay = f"{s.get('Name','')} {s.get('DisplayName','')} {s.get('PathName','')}"
        hits = match_keywords(hay)
        if any(h in HIGH_RISK_KEYWORDS for h in hits):
            findings.append({
                "severity": "high",
                "code": "SUSPICIOUS_SERVICE",
                "title": f"خدمة نظام مشبوهة: {s.get('DisplayName') or s.get('Name')}",
                "description": f"تطابق مؤشرات ({', '.join(hits[:6])}) في تعريف الخدمة.",
                "evidence": dict(s, matchedKeywords=hits),
            })
    return {"servicesCount": len(svcs), "flaggedCount": len(findings)}, findings


def mod_scheduled_tasks(cb, cancel_fn):
    findings = []
    tasks = run_ps_json(
        "Get-ScheduledTask | Where-Object {$_.TaskPath -notlike '\\Microsoft\\*'} | ForEach-Object { [PSCustomObject]@{Name=$_.TaskName;Path=$_.TaskPath;State=$_.State.ToString();Exec=($_.Actions.Execute -join ';');Args=($_.Actions.Arguments -join ' ')} } | ConvertTo-Json -Depth 2 -Compress",
        timeout=30,
    )
    for t in tasks:
        if cancel_fn():
            break
        cb(1, "تحليل المهام المجدولة")
        hay = f"{t.get('Name','')} {t.get('Exec','')} {t.get('Args','')}"
        hits = match_keywords(hay)
        if any(h in HIGH_RISK_KEYWORDS for h in hits):
            findings.append({
                "severity": "high",
                "code": "SUSPICIOUS_TASK",
                "title": f"مهمة مجدولة مشبوهة: {t.get('Name')}",
                "description": f"تطابق مؤشرات ({', '.join(hits[:6])}) في المهمة المجدولة.",
                "evidence": dict(t, matchedKeywords=hits),
            })
    return {"tasksCount": len(tasks), "flaggedCount": len(findings)}, findings


def deep_walk_roots(roots, module_code, cb, cancel_fn, max_files=25000, inspect_content=True):
    findings = []
    scanned = 0
    encrypted_count = 0
    for root_path in roots:
        if cancel_fn() or scanned >= max_files:
            break
        if not root_path or not os.path.exists(root_path):
            continue
        for base, dirs, files in os.walk(root_path):
            if cancel_fn() or scanned >= max_files:
                break
            dirs[:] = [d for d in dirs if d.lower() not in SKIP_DIR_NAMES]
            for name in files:
                if cancel_fn() or scanned >= max_files:
                    break
                scanned += 1
                if scanned % 25 == 0:
                    cb(25, f"فحص الملفات: {os.path.basename(base)[:24]}")
                full = os.path.join(base, name)
                ext = os.path.splitext(name.lower())[1]
                if ext not in SUSPICIOUS_EXTS:
                    continue

                # 1. Encrypted / password-protected archive check (read-only)
                if ext in ARCHIVE_EXTS:
                    is_enc, reason = is_archive_encrypted(full)
                    if is_enc:
                        encrypted_count += 1
                        findings.append({
                            "severity": "high",
                            "code": "ENCRYPTED_ARCHIVE",
                            "title": f"ملف مضغوط محمي بكلمة مرور: {name}",
                            "description": reason or "ملف مضغوط مشفر لا يمكن فحص محتواه بدون الرمز.",
                            "evidence": {
                                "path": full, "fileName": name, "extension": ext,
                                "size": os.path.getsize(full) if os.path.exists(full) else None,
                                "sha256": file_sha256(full),
                            },
                        })
                        continue

                # 2. Accurate filename/path keyword matching (exclude generic noise words unless paired)
                hits = match_keywords(name) + [k for k in match_keywords(os.path.basename(base)) if k not in GENERIC_NOISE_WORDS]
                hits = list(dict.fromkeys(hits))
                strong_hits = [k for k in hits if k in HIGH_RISK_KEYWORDS]
                specific_hits = [k for k in hits if k not in GENERIC_NOISE_WORDS]
                content_hits = []
                if inspect_content and ext in CONTENT_SCAN_EXTS and not strong_hits:
                    content_hits = scan_text_content(full)

                if strong_hits or content_hits or (len(specific_hits) >= 2):
                    all_hits = list(dict.fromkeys(strong_hits + content_hits + specific_hits))
                    sev = "critical" if (content_hits and ext in {".lua", ".meta"}) else (kw_severity(all_hits))
                    findings.append({
                        "severity": sev,
                        "code": "CONTENT_SIGNATURE_MATCH" if content_hits else module_code,
                        "title": f"مؤشر غش/تعديل مشبوه: {name}",
                        "description": (
                            f"تم رصد توقيعات مشبوهة داخل محتوى الملف: {', '.join(content_hits[:6])}"
                            if content_hits
                            else f"تطابق مؤشرات دقيقة في اسم أو مسار الملف: {', '.join(all_hits[:6])}"
                        ),
                        "evidence": {
                            "path": full, "fileName": name, "extension": ext,
                            "size": os.path.getsize(full) if os.path.exists(full) else None,
                            "sha256": file_sha256(full) if ext in (BINARY_EXTS | ARCHIVE_EXTS | {".lua", ".meta", ".rpf"}) else None,
                            "matchedKeywords": all_hits[:10],
                            "contentMatch": bool(content_hits),
                        },
                    })
    cb(scanned % 25, "اكتمال الفحص")
    return {"filesScanned": scanned, "encryptedArchives": encrypted_count, "flaggedCount": len(findings)}, findings


def mod_file_integrity(cb, cancel_fn):
    home = os.path.expanduser("~")
    roots = [
        os.path.join(home, "Downloads"),
        os.path.join(home, "Desktop"),
        os.path.join(home, "Documents"),
        os.path.join(home, "Videos"),
        os.environ.get("TEMP") or "",
        os.path.join(os.environ.get("LOCALAPPDATA") or "", "Temp"),
    ]
    return deep_walk_roots(roots, "SUSPICIOUS_FILE", cb, cancel_fn, max_files=30000, inspect_content=True)


def mod_fivem_forensics(cb, cancel_fn):
    local = os.environ.get("LOCALAPPDATA") or ""
    roam = os.environ.get("APPDATA") or ""
    roots = [
        os.path.join(local, "FiveM"),
        os.path.join(roam, "CitizenFX"),
        r"C:\Program Files\Rockstar Games\Grand Theft Auto V",
        r"C:\Program Files (x86)\Steam\steamapps\common\Grand Theft Auto V",
        r"D:\SteamLibrary\steamapps\common\Grand Theft Auto V",
        r"E:\SteamLibrary\steamapps\common\Grand Theft Auto V",
    ]
    return deep_walk_roots(roots, "FIVEM_SUSPECT_ARTIFACT", cb, cancel_fn, max_files=35000, inspect_content=True)


def extract_lnk_target_paths(lnk_path):
    """Read-only extraction of embedded Windows paths from a .lnk shortcut file."""
    paths = []
    try:
        with open(lnk_path, "rb") as f:
            data = f.read(65536)
        # ASCII paths like C:\Users\...\file.ext
        for m in re.findall(rb"[A-Za-z]:\\[^\x00-\x1f\"<>|]{3,240}", data):
            s = m.decode("latin-1", errors="ignore").strip()
            if s not in paths:
                paths.append(s)
        # UTF-16LE paths
        for m in re.findall(rb"(?:[A-Za-z]\x00:\x00\\\x00)(?:[^\x00]\x00){3,200}", data):
            s = m.decode("utf-16le", errors="ignore").strip()
            if s not in paths:
                paths.append(s)
    except Exception:
        pass
    return paths[:6]


def mod_recent_activity(cb, cancel_fn):
    findings = []
    seen_targets = set()
    count = 0
    # 1. All Recent folders (.lnk shortcut names + embedded target paths)
    recent_dirs = []
    ap = os.path.join(os.environ.get("APPDATA") or "", r"Microsoft\Windows\Recent")
    up = os.path.join(os.path.expanduser("~"), "Recent")
    for rd in (ap, up):
        if rd and os.path.isdir(rd) and os.path.normcase(os.path.realpath(rd)) not in {os.path.normcase(os.path.realpath(x)) for x in recent_dirs}:
            recent_dirs.append(rd)

    for recent_dir in recent_dirs:
        try:
            entries = os.listdir(recent_dir)
        except OSError:
            continue
        for name in entries:
            if cancel_fn():
                break
            count += 1
            cb(1, "تحليل النشاط الحديث (Recent)")
            full_lnk = os.path.join(recent_dir, name)
            targets = extract_lnk_target_paths(full_lnk) if name.lower().endswith(".lnk") else []
            combined_text = name + " " + " ".join(targets)
            hits = match_keywords(combined_text)
            strong_hits = [h for h in hits if h in HIGH_RISK_KEYWORDS]
            existing_target = next((t for t in targets if os.path.isfile(t)), None)

            if strong_hits:
                dedup_key = os.path.normcase(name)
                if dedup_key not in seen_targets:
                    seen_targets.add(dedup_key)
                    findings.append({
                        "severity": "high",
                        "code": "RECENT_SUSPICIOUS_ITEM",
                        "title": f"ملف حديث يحتوي مؤشر غش: {name}",
                        "description": f"سجل الملفات المفتوحة مؤخراً (Recent) يشير إلى: {', '.join(strong_hits[:6])}",
                        "evidence": {
                            "name": name,
                            "source": "Recent",
                            "shortcutPath": full_lnk,
                            "targetPath": existing_target or (targets[0] if targets else None),
                            "sha256": file_sha256(existing_target) if existing_target else None,
                            "matchedKeywords": hits,
                        },
                    })
            elif existing_target:
                ext = os.path.splitext(existing_target.lower())[1]
                if ext in ARCHIVE_EXTS:
                    is_enc, enc_reason = is_archive_encrypted(existing_target)
                    if is_enc:
                        dedup_key = os.path.normcase(existing_target)
                        if dedup_key not in seen_targets:
                            seen_targets.add(dedup_key)
                            findings.append({
                                "severity": "high",
                                "code": "ENCRYPTED_RECENT_ARCHIVE",
                                "title": f"أرشيف حديث محمي بكلمة مرور: {os.path.basename(existing_target)}",
                                "description": enc_reason or "ملف مضغوط في سجل Recent محمي بكلمة مرور ولا يمكن فحص محتواه.",
                                "evidence": {
                                    "name": name,
                                    "source": "Recent",
                                    "targetPath": existing_target,
                                    "sha256": file_sha256(existing_target),
                                },
                            })
    # 2. UserAssist ROT13 decoded executable history
    ua_root = r"Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist"
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, ua_root) as k:
            i = 0
            while True:
                try:
                    guid = winreg.EnumKey(k, i)
                    i += 1
                except OSError:
                    break
                try:
                    with winreg.OpenKey(k, f"{guid}\\Count") as ck:
                        j = 0
                        while True:
                            try:
                                enc_name, _, _ = winreg.EnumValue(ck, j)
                                j += 1
                            except OSError:
                                break
                            dec = codecs.decode(enc_name, "rot_13")
                            count += 1
                            if count % 10 == 0:
                                cb(10, "تحليل سجل UserAssist")
                            hits = match_keywords(dec)
                            if any(h in HIGH_RISK_KEYWORDS for h in hits):
                                findings.append({
                                    "severity": "high",
                                    "code": "USERASSIST_EXECUTION",
                                    "title": f"أثر تشغيل برنامج مشبوه: {os.path.basename(dec)}",
                                    "description": f"سجل UserAssist يوضح تشغيل مسار يحتوي مؤشرات ({', '.join(hits[:6])}).",
                                    "evidence": {"path": dec, "source": "UserAssist", "matchedKeywords": hits},
                                })
                except OSError:
                    continue
    except OSError:
        pass
    # 3. Prefetch metadata (when accessible)
    pf_dir = r"C:\Windows\Prefetch"
    if os.path.isdir(pf_dir):
        try:
            for name in os.listdir(pf_dir):
                count += 1
                hits = match_keywords(name)
                if any(h in HIGH_RISK_KEYWORDS for h in hits):
                    findings.append({
                        "severity": "high",
                        "code": "PREFETCH_EXECUTION",
                        "title": f"أثر تنفيذ (Prefetch): {name}",
                        "description": f"ملف Prefetch يشير إلى أداة تحتوي مؤشرات ({', '.join(hits[:6])}).",
                        "evidence": {"fileName": name, "source": "Prefetch", "matchedKeywords": hits},
                    })
        except PermissionError:
            pass
    return {"activityItemsChecked": count, "flaggedCount": len(findings)}, findings


def mod_usb_history(cb):
    devices = []
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Enum\USBSTOR") as k:
            i = 0
            while True:
                try:
                    dev_cls = winreg.EnumKey(k, i)
                    i += 1
                    cb(1, "قراءة سجل USB")
                    devices.append(dev_cls)
                except OSError:
                    break
    except OSError:
        pass
    return {"usbDevicesCount": len(devices), "devices": devices[:30]}, []


# -------------------- Modern CustomTkinter 4-Step UI --------------------

class HackHunterApp(ctk.CTk):
    def __init__(self):
        super().__init__()
        ctk.set_appearance_mode("dark")
        self.title(APP_TITLE)
        self.geometry("880x620")
        self.minsize(820, 580)
        self.configure(fg_color=PAL["bg"])

        ico = asset_path("hh-logo.ico")
        if ico:
            try:
                self.iconbitmap(ico)
            except Exception:
                pass

        self.cfg = read_embedded_config() or {}
        self.server_url = str(self.cfg.get("serverUrl") or DEFAULT_SERVER)
        self.api = ApiClient(self.server_url)
        self.device_session_id = get_device_session_id()
        self.device_info = collect_device_info()

        self.license_var = ctk.StringVar(value="")
        self.key_visible = False
        self.consent_var = ctk.BooleanVar(value=False)
        self.status_text = ctk.StringVar(value="بانتظار إدخال رمز الجلسة")
        self.scan_id = "—"
        self.discord_user = "—"
        self.files_checked = 0
        self.progress = 0.0
        self.display_progress = 0.0
        self.target_progress = 0.0
        self.current_mod_idx = 0
        self.stage_index = 0
        self.scan_running = False
        self.cancel_flag = False
        self.start_time = None
        self.ui_queue = queue.Queue()
        self.current_step = 0

        self._build_shell()
        self._show_step(0)
        self.after(100, self._drain_queue)
        self.after(30, self._animate_ring)

    def _build_shell(self):
        # Top Header Bar
        header = ctk.CTkFrame(self, fg_color=PAL["surface"], corner_radius=0, height=58)
        header.pack(fill="x")
        header.pack_propagate(False)

        left = ctk.CTkFrame(header, fg_color="transparent")
        left.pack(side="left", padx=18, pady=8)
        png = asset_path("hh-logo.png")
        if png:
            try:
                pil_img = Image.open(png).resize((36, 36), Image.Resampling.LANCZOS)
                self._logo_img = ctk.CTkImage(light_image=pil_img, dark_image=pil_img, size=(36, 36))
                ctk.CTkLabel(left, image=self._logo_img, text="").pack(side="left", padx=(0, 10))
            except Exception:
                pass
        ctk.CTkLabel(left, text="HACK HUNTER", font=("Segoe UI", 15, "bold"), text_color=PAL["text"]).pack(side="left")

        badge = ctk.CTkFrame(header, fg_color=PAL["card"], corner_radius=8, border_width=1, border_color=PAL["border"])
        badge.pack(side="right", padx=18)
        ctk.CTkLabel(badge, text=APP_VERSION, font=("Consolas", 11), text_color=PAL["muted"]).pack(padx=10, pady=4)

        # Clean Banner Strip
        banner = ctk.CTkFrame(self, fg_color="#0D1816", corner_radius=12, height=74, border_width=1, border_color=PAL["border"])
        banner.pack(fill="x", padx=20, pady=(12, 8))
        banner.pack_propagate(False)
        ctk.CTkLabel(banner, text="HACK HUNTER", font=("Segoe UI", 22, "bold"), text_color=PAL["text"]).pack(side="right", padx=(8, 22))
        ctk.CTkLabel(banner, text="FORENSIC SCANNER", font=("Segoe UI", 12, "bold"), text_color=PAL["accent"]).pack(side="right", padx=(0, 10), pady=(6, 0))
        ctk.CTkLabel(banner, text="نظام الفحص الجنائي العميق — بموافقة المستخدم فقط", font=("Segoe UI", 12), text_color=PAL["muted"]).pack(side="left", padx=22)

        # 4-Step Underline Tab Bar (RTL order: 01 right -> 04 left)
        tabs_wrap = ctk.CTkFrame(self, fg_color="transparent", height=40)
        tabs_wrap.pack(fill="x", padx=20)
        tabs_wrap.grid_columnconfigure((0, 1, 2, 3), weight=1)
        self.tab_labels = []
        self.tab_lines = []
        step_defs = [("04", "التقرير"), ("03", "الفحص"), ("02", "النطاق"), ("01", "الجلسة")]
        for col, (num, title) in enumerate(step_defs):
            cell = ctk.CTkFrame(tabs_wrap, fg_color="transparent")
            cell.grid(row=0, column=col, sticky="ew")
            lbl = ctk.CTkLabel(cell, text=f"{title}  {num}", font=("Segoe UI", 12, "bold"), text_color=PAL["dim"])
            lbl.pack(pady=(6, 6))
            line = ctk.CTkFrame(cell, fg_color=PAL["border"], height=2, corner_radius=0)
            line.pack(fill="x")
            self.tab_labels.append((int(num) - 1, lbl))
            self.tab_lines.append((int(num) - 1, line))

        # Content area
        self.content = ctk.CTkFrame(self, fg_color="transparent")
        self.content.pack(fill="both", expand=True, padx=20, pady=14)

        # Build step frames
        self.steps = [
            self._build_step_session(),
            self._build_step_scope(),
            self._build_step_scan(),
            self._build_step_done(),
        ]

        # Bottom Action Bar
        self.footer = ctk.CTkFrame(self, fg_color=PAL["surface"], corner_radius=0, height=62)
        self.footer.pack(fill="x", side="bottom")
        self.footer.pack_propagate(False)
        ctk.CTkFrame(self.footer, fg_color=PAL["border"], height=1).pack(fill="x")

        f_inner = ctk.CTkFrame(self.footer, fg_color="transparent")
        f_inner.pack(fill="both", expand=True, padx=20)

        self.status_dot = ctk.CTkLabel(f_inner, text="●", font=("Segoe UI", 13), text_color=PAL["accent"])
        self.status_dot.pack(side="right", padx=(6, 0))
        ctk.CTkLabel(f_inner, textvariable=self.status_text, font=("Segoe UI", 12), text_color=PAL["muted"]).pack(side="right")

        self.btn_primary = ctk.CTkButton(
            f_inner, text="التحقق من الرمز", fg_color=PAL["accent"], hover_color=PAL["accent_hi"],
            text_color=PAL["accent_text"], font=("Segoe UI", 13, "bold"), corner_radius=10,
            height=38, width=156, command=self._on_primary,
        )
        self.btn_primary.pack(side="left", padx=(0, 10))

        self.btn_secondary = ctk.CTkButton(
            f_inner, text="إغلاق", fg_color=PAL["card"], hover_color=PAL["card_hi"],
            text_color=PAL["text"], border_width=1, border_color=PAL["border_hi"],
            font=("Segoe UI", 13), corner_radius=10, height=38, width=100, command=self._on_secondary,
        )
        self.btn_secondary.pack(side="left")

    def _build_step_session(self):
        frame = ctk.CTkFrame(self.content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=2)
        frame.grid_columnconfigure(1, weight=3)
        frame.grid_rowconfigure(0, weight=1)

        # Left info card ("تحكمك محفوظ")
        info = ctk.CTkFrame(frame, fg_color=PAL["card"], corner_radius=14, border_width=1, border_color=PAL["border"])
        info.grid(row=0, column=0, sticky="nsew", padx=(0, 10))
        hdr = ctk.CTkFrame(info, fg_color="transparent")
        hdr.pack(fill="x", padx=20, pady=(24, 10))
        badge = ctk.CTkFrame(hdr, fg_color=PAL["accent_soft"], corner_radius=8, border_width=1, border_color=PAL["accent"], width=30, height=30)
        badge.pack(side="left")
        badge.pack_propagate(False)
        ctk.CTkLabel(badge, text="✓", text_color=PAL["accent"], font=("Segoe UI", 14, "bold")).pack(expand=True)
        ctk.CTkLabel(hdr, text="تحكمك محفوظ", font=("Segoe UI", 15, "bold"), text_color=PAL["text"]).pack(side="right")

        ctk.CTkLabel(
            info,
            text="لا يمكن بدء أي فحص بدون رمز جلسة\nصالح صادر من المشرف.\n\nتُرسل المؤشرات التقنية للوحة المشرف\nفقط ولا تُعرض النتائج داخل التطبيق.",
            font=("Segoe UI", 12), text_color=PAL["muted"], justify="right", anchor="e",
        ).pack(fill="x", padx=20, pady=(6, 16))

        # Right key input card
        card = ctk.CTkFrame(frame, fg_color=PAL["card"], corner_radius=14, border_width=1, border_color=PAL["border"])
        card.grid(row=0, column=1, sticky="nsew", padx=(10, 0))
        ctk.CTkLabel(card, text="جلسة التفتيش", font=("Segoe UI", 22, "bold"), text_color=PAL["text"], anchor="e").pack(fill="x", padx=26, pady=(28, 4))
        ctk.CTkLabel(card, text="أدخل أو الصق رمز الجلسة (License Key) الذي استلمته من المشرف.", font=("Segoe UI", 12), text_color=PAL["muted"], anchor="e").pack(fill="x", padx=26, pady=(0, 20))
        ctk.CTkLabel(card, text="رمز التفتيش", font=("Segoe UI", 12, "bold"), text_color=PAL["muted"], anchor="e").pack(fill="x", padx=26, pady=(0, 6))

        key_row = ctk.CTkFrame(card, fg_color="transparent")
        key_row.pack(fill="x", padx=26)

        self.key_entry = ctk.CTkEntry(
            key_row, textvariable=self.license_var, show="•", height=44,
            fg_color=PAL["surface"], border_color=PAL["border_hi"], border_width=1,
            text_color=PAL["text"], font=("Consolas", 14), corner_radius=10, justify="center",
            placeholder_text="HH-XXXX-XXXX-XXXX",
        )
        self.key_entry.pack(side="right", fill="x", expand=True)

        # Fix Ctrl+V / Ctrl+C / Ctrl+X / Ctrl+A on Arabic & English keyboard layouts
        self.key_entry.bind("<Control-KeyPress>", self._on_entry_ctrl)
        self.key_entry.bind("<Return>", lambda _e: self._verify_key())
        self.key_entry.bind("<Button-3>", self._show_entry_menu)
        try:
            self.key_entry._entry.bind("<Control-KeyPress>", self._on_entry_ctrl)
            self.key_entry._entry.bind("<Button-3>", self._show_entry_menu)
            self.key_entry._entry.bind("<Return>", lambda _e: self._verify_key())
        except Exception:
            pass

        # Action buttons next to input: Paste + Show/Hide
        btn_row = ctk.CTkFrame(card, fg_color="transparent")
        btn_row.pack(fill="x", padx=26, pady=(10, 0))
        ctk.CTkButton(
            btn_row, text="لصق الرمز", fg_color=PAL["accent_soft"], hover_color=PAL["card_hi"],
            text_color=PAL["accent"], border_width=1, border_color=PAL["border_hi"],
            font=("Segoe UI", 12, "bold"), corner_radius=8, height=32, width=104,
            command=self._paste_license,
        ).pack(side="right")

        self.btn_toggle_key = ctk.CTkButton(
            btn_row, text="إظهار", fg_color=PAL["surface"], hover_color=PAL["card_hi"],
            text_color=PAL["muted"], border_width=1, border_color=PAL["border"],
            font=("Segoe UI", 12), corner_radius=8, height=32, width=78,
            command=self._toggle_key_visibility,
        )
        self.btn_toggle_key.pack(side="right", padx=(0, 8))

        ctk.CTkButton(
            btn_row, text="مسح", fg_color="transparent", hover_color=PAL["card_hi"],
            text_color=PAL["dim"], font=("Segoe UI", 12), corner_radius=8, height=32, width=60,
            command=lambda: (self.license_var.set(""), self.session_err.configure(text="")),
        ).pack(side="right", padx=(0, 4))

        self.entry_menu = tk.Menu(self, tearoff=0, bg=PAL["card"], fg=PAL["text"], activebackground=PAL["accent"], activeforeground=PAL["accent_text"], bd=0)
        self.entry_menu.add_command(label="لصق (Paste)", command=self._paste_license)
        self.entry_menu.add_command(label="نسخ (Copy)", command=self._copy_license)
        self.entry_menu.add_command(label="تحديد الكل", command=self._select_all_license)
        self.entry_menu.add_separator()
        self.entry_menu.add_command(label="مسح", command=lambda: self.license_var.set(""))

        self.session_err = ctk.CTkLabel(card, text="", font=("Segoe UI", 12), text_color=PAL["err"], anchor="e")
        self.session_err.pack(fill="x", padx=26, pady=(10, 0))
        return frame

    def _on_entry_ctrl(self, event):
        code = getattr(event, "keycode", 0)
        if code == 86:  # Ctrl+V (works even with Arabic layout)
            self._paste_license()
            return "break"
        if code == 67:  # Ctrl+C
            self._copy_license()
            return "break"
        if code == 65:  # Ctrl+A
            self._select_all_license()
            return "break"
        if code == 88:  # Ctrl+X
            self._copy_license()
            self.license_var.set("")
            return "break"
        return None

    def _paste_license(self):
        try:
            text = self.clipboard_get().strip()
            if text:
                self.license_var.set(text)
                self.session_err.configure(text="")
                try:
                    self.key_entry._entry.icursor("end")
                except Exception:
                    pass
        except Exception:
            self.session_err.configure(text="الحافظة فارغة أو تعذّر قراءتها.")

    def _copy_license(self):
        val = self.license_var.get()
        if val:
            self.clipboard_clear()
            self.clipboard_append(val)

    def _select_all_license(self):
        try:
            self.key_entry._entry.select_range(0, "end")
            self.key_entry._entry.icursor("end")
        except Exception:
            pass

    def _toggle_key_visibility(self):
        self.key_visible = not self.key_visible
        self.key_entry.configure(show="" if self.key_visible else "•")
        self.btn_toggle_key.configure(text="إخفاء" if self.key_visible else "إظهار")

    def _show_entry_menu(self, event):
        try:
            self.entry_menu.tk_popup(event.x_root, event.y_root)
        finally:
            self.entry_menu.grab_release()

    def _build_step_scope(self):
        frame = ctk.CTkFrame(self.content, fg_color="transparent")
        card = ctk.CTkFrame(frame, fg_color=PAL["card"], corner_radius=14, border_width=1, border_color=PAL["border"])
        card.pack(fill="both", expand=True)

        ctk.CTkLabel(card, text="نطاق الفحص العميق والموافقة", font=("Segoe UI", 20, "bold"), text_color=PAL["text"], anchor="e").pack(fill="x", padx=26, pady=(24, 4))
        self.scope_meta = ctk.CTkLabel(card, text="", font=("Segoe UI", 12), text_color=PAL["accent"], anchor="e")
        self.scope_meta.pack(fill="x", padx=26, pady=(0, 14))

        grid = ctk.CTkFrame(card, fg_color="transparent")
        grid.pack(fill="x", padx=26, pady=(0, 16))
        grid.grid_columnconfigure((0, 1, 2), weight=1)
        for idx, (_key, label) in enumerate(MODULES):
            pill = ctk.CTkFrame(grid, fg_color=PAL["surface"], corner_radius=10, border_width=1, border_color=PAL["border"])
            pill.grid(row=idx // 3, column=idx % 3, sticky="ew", padx=5, pady=5)
            ctk.CTkLabel(pill, text=f"●  {label}", font=("Segoe UI", 11.5), text_color=PAL["text"]).pack(padx=12, pady=10, anchor="e")

        consent_box = ctk.CTkFrame(card, fg_color=PAL["accent_soft"], corner_radius=10, border_width=1, border_color=PAL["border_hi"])
        consent_box.pack(fill="x", padx=26, pady=(4, 10))
        ctk.CTkCheckBox(
            consent_box,
            text="أوافق صراحةً على إجراء الفحص الجنائي العميق وإرسال المؤشرات التقنية للوحة المشرف فقط.",
            variable=self.consent_var, font=("Segoe UI", 12, "bold"),
            text_color=PAL["text"], fg_color=PAL["accent"], hover_color=PAL["accent_hi"],
            checkmark_color=PAL["accent_text"], border_color=PAL["border_hi"],
        ).pack(padx=16, pady=14, anchor="e")
        self.scope_err = ctk.CTkLabel(card, text="", font=("Segoe UI", 12), text_color=PAL["err"], anchor="e")
        self.scope_err.pack(fill="x", padx=26)
        return frame

    def _build_step_scan(self):
        frame = ctk.CTkFrame(self.content, fg_color="transparent")
        card = ctk.CTkFrame(frame, fg_color=PAL["card"], corner_radius=14, border_width=1, border_color=PAL["border"])
        card.pack(fill="both", expand=True, pady=(0, 12))

        top = ctk.CTkFrame(card, fg_color="transparent")
        top.pack(fill="both", expand=True, padx=26, pady=18)

        # Circular progress ring on the right
        self.ring = tk.Canvas(top, width=170, height=170, bg=PAL["card"], highlightthickness=0)
        self.ring.pack(side="right", padx=(24, 10))

        # Status text + pills on the left
        info = ctk.CTkFrame(top, fg_color="transparent")
        info.pack(side="right", fill="both", expand=True, pady=24)
        ctk.CTkLabel(info, text="جاري الفحص", font=("Segoe UI", 26, "bold"), text_color=PAL["text"], anchor="e").pack(fill="x")
        self.scan_sub = ctk.CTkLabel(info, text="تهيئة محرك الفحص العميق...", font=("Segoe UI", 13), text_color=PAL["muted"], anchor="e")
        self.scan_sub.pack(fill="x", pady=(6, 16))

        self.scan_bar = ctk.CTkProgressBar(
            info, height=8, corner_radius=4,
            fg_color=PAL["surface"], progress_color=PAL["accent"],
        )
        self.scan_bar.pack(fill="x", pady=(0, 14))
        self.scan_bar.set(0)

        pills = ctk.CTkFrame(info, fg_color="transparent")
        pills.pack(anchor="e")
        self.pill_mod = ctk.CTkLabel(pills, text=f"0 / {len(MODULES)}", fg_color=PAL["accent_soft"], corner_radius=8, font=("Consolas", 12, "bold"), text_color=PAL["accent"], padx=12, pady=6)
        self.pill_mod.pack(side="right", padx=(8, 0))
        self.pill_files = ctk.CTkLabel(pills, text="0 ملف / عنصر", fg_color=PAL["surface"], corner_radius=8, font=("Consolas", 12), text_color=PAL["text"], padx=14, pady=6)
        self.pill_files.pack(side="right", padx=(8, 0))
        self.pill_time = ctk.CTkLabel(pills, text="00:00", fg_color=PAL["surface"], corner_radius=8, font=("Consolas", 12), text_color=PAL["text"], padx=14, pady=6)
        self.pill_time.pack(side="right")

        # 3-column stage pills
        stages_row = ctk.CTkFrame(frame, fg_color="transparent")
        stages_row.pack(fill="x")
        stages_row.grid_columnconfigure((0, 1, 2), weight=1)
        self.stage_cards = []
        stage_names = [
            (2, "رفع التقرير للمشرف"),
            (1, "التحليل العميق للمؤشرات"),
            (0, "حصر ملفات النظام و FiveM"),
        ]
        for col, (idx, text) in enumerate(stage_names):
            sc = ctk.CTkFrame(stages_row, fg_color=PAL["card"], corner_radius=10, border_width=1, border_color=PAL["border"], height=46)
            sc.grid(row=0, column=col, sticky="ew", padx=5)
            sc.pack_propagate(False)
            lbl = ctk.CTkLabel(sc, text=f"●  {text}", font=("Segoe UI", 12, "bold"), text_color=PAL["dim"])
            lbl.pack(expand=True)
            self.stage_cards.append((idx, sc, lbl))

        self._draw_ring(0)
        return frame

    def _build_step_done(self):
        frame = ctk.CTkFrame(self.content, fg_color="transparent")
        card = ctk.CTkFrame(frame, fg_color=PAL["card"], corner_radius=14, border_width=1, border_color=PAL["border"])
        card.pack(fill="both", expand=True)

        badge = ctk.CTkFrame(card, fg_color=PAL["accent_soft"], corner_radius=40, border_width=2, border_color=PAL["accent"], width=74, height=74)
        badge.pack(pady=(52, 16))
        badge.pack_propagate(False)
        ctk.CTkLabel(badge, text="✓", font=("Segoe UI", 34, "bold"), text_color=PAL["accent"]).pack(expand=True)

        ctk.CTkLabel(card, text="اكتمل الفحص وتم إرسال التقرير", font=("Segoe UI", 22, "bold"), text_color=PAL["text"]).pack()
        ctk.CTkLabel(
            card,
            text="تم رفع جميع المؤشرات التقنية بشكل آمن إلى لوحة المشرف.\nلا تُعرض النتائج داخل التطبيق — يمكن للمشرف الاطلاع عليها من الموقع فقط.",
            font=("Segoe UI", 13), text_color=PAL["muted"], justify="center",
        ).pack(pady=(10, 22))

        self.done_meta = ctk.CTkLabel(card, text="", fg_color=PAL["surface"], corner_radius=10, font=("Consolas", 12), text_color=PAL["accent"], padx=22, pady=12)
        self.done_meta.pack()
        return frame

    def _draw_ring(self, pct):
        c = self.ring
        c.delete("all")
        x0, y0, x1, y1 = 14, 14, 156, 156
        c.create_oval(x0, y0, x1, y1, outline=PAL["border_hi"], width=11)
        if pct > 0:
            c.create_arc(x0, y0, x1, y1, start=90, extent=-(360 * min(pct, 100) / 100.0), style="arc", outline=PAL["accent"], width=11)
        c.create_text(85, 76, text=f"{int(pct)}%", fill=PAL["accent"], font=("Segoe UI", 28, "bold"))
        c.create_text(85, 106, text="تقدم الفحص", fill=PAL["muted"], font=("Segoe UI", 10))

    def _update_stage_pills(self, active_idx):
        for idx, sc, lbl in self.stage_cards:
            if idx == active_idx:
                sc.configure(fg_color=PAL["accent_soft"], border_color=PAL["accent"])
                lbl.configure(text_color=PAL["text"])
            elif idx < active_idx:
                sc.configure(fg_color=PAL["card"], border_color=PAL["border_hi"])
                lbl.configure(text_color=PAL["accent"])
            else:
                sc.configure(fg_color=PAL["card"], border_color=PAL["border"])
                lbl.configure(text_color=PAL["dim"])

    def _show_step(self, step):
        self.current_step = step
        for i, fr in enumerate(self.steps):
            fr.pack_forget()
            if i == step:
                fr.pack(fill="both", expand=True)
        for idx, lbl in self.tab_labels:
            lbl.configure(text_color=PAL["accent"] if idx == step else (PAL["muted"] if idx < step else PAL["dim"]))
        for idx, line in self.tab_lines:
            line.configure(fg_color=PAL["accent"] if idx == step else PAL["border"])

        if step == 0:
            self.btn_primary.configure(text="التحقق من الرمز", state="normal")
            self.btn_secondary.configure(text="إغلاق", state="normal")
            self.status_text.set("بانتظار إدخال رمز الجلسة")
        elif step == 1:
            self.btn_primary.configure(text="بدء الفحص", state="normal")
            self.btn_secondary.configure(text="رجوع", state="normal")
            self.status_text.set("بانتظار الموافقة على نطاق الفحص")
        elif step == 2:
            self.btn_primary.configure(text="جاري الفحص...", state="disabled")
            self.btn_secondary.configure(text="إلغاء الفحص", state="normal")
            self.status_text.set("تُرفع النتائج للوحة المشرف فقط")
        elif step == 3:
            self.btn_primary.configure(text="إنهاء", state="normal")
            self.btn_secondary.configure(text="إغلاق", state="normal")
            self.status_text.set("تم إرسال التقرير للمشرف بنجاح")

    def _on_primary(self):
        if self.current_step == 0:
            self._verify_key()
        elif self.current_step == 1:
            self._start_scan()
        elif self.current_step == 3:
            self.destroy()

    def _on_secondary(self):
        if self.current_step == 0 or self.current_step == 3:
            self.destroy()
        elif self.current_step == 1:
            self._show_step(0)
        elif self.current_step == 2:
            self.cancel_flag = True
            self.status_text.set("جاري إيقاف الفحص...")

    def _verify_key(self):
        key = self.license_var.get().strip().upper()
        if len(key) < 8:
            self.session_err.configure(text="الرجاء إدخال رمز جلسة صحيح.")
            return
        self.session_err.configure(text="")
        self.btn_primary.configure(state="disabled", text="جاري التحقق...")
        self.status_text.set("جاري التحقق من الرمز مع الخادم...")

        def worker():
            try:
                res = self.api.activate(key, self.device_session_id, True, self.device_info)
                scan = res.get("scan") or {}
                self.scan_id = scan.get("id") or "—"
                self.discord_user = scan.get("discordUsername") or "—"
                self.ui_queue.put(("key_ok", None))
            except Exception as e:
                self.ui_queue.put(("key_err", str(e)))

        threading.Thread(target=worker, daemon=True).start()

    def _start_scan(self):
        if not self.consent_var.get():
            self.scope_err.configure(text="يجب الموافقة صراحةً قبل بدء الفحص.")
            return
        self.scope_err.configure(text="")
        self.files_checked = 0
        self.progress = 0.0
        self.display_progress = 0.0
        self.target_progress = 2.0
        self.current_mod_idx = 0
        self.cancel_flag = False
        self.scan_running = True
        self.start_time = time.time()
        self._draw_ring(0)
        self._show_step(2)
        self._update_stage_pills(0)
        self.after(500, self._tick_timer)
        threading.Thread(target=self._run_scan_pipeline, daemon=True).start()

    def _animate_ring(self):
        if self.scan_running or self.display_progress < self.target_progress - 0.1:
            diff = self.target_progress - self.display_progress
            if abs(diff) > 0.08:
                self.display_progress += diff * 0.18
                self._draw_ring(self.display_progress)
                if hasattr(self, "scan_bar"):
                    self.scan_bar.set(max(0.0, min(1.0, self.display_progress / 100.0)))
            elif self.display_progress != self.target_progress:
                self.display_progress = self.target_progress
                self._draw_ring(self.display_progress)
                if hasattr(self, "scan_bar"):
                    self.scan_bar.set(max(0.0, min(1.0, self.display_progress / 100.0)))
        self.after(25, self._animate_ring)

    def _wait_then_show_done(self):
        if self.display_progress < 99.4:
            self.after(40, self._wait_then_show_done)
            return
        self.display_progress = 100.0
        self._draw_ring(100)
        if hasattr(self, "scan_bar"):
            self.scan_bar.set(1.0)
        self.after(380, lambda: self._show_step(3))

    def _tick_timer(self):
        if not self.scan_running:
            return
        secs = int(time.time() - self.start_time)
        self.pill_time.configure(text=f"{secs // 60:02d}:{secs % 60:02d}")
        self.after(500, self._tick_timer)

    def _run_scan_pipeline(self):
        def cb(delta, subtitle):
            self.files_checked += int(delta)
            self.ui_queue.put(("progress_tick", (self.files_checked, subtitle)))

        try:
            total = len(MODULES)
            for idx, (key, label) in enumerate(MODULES):
                if self.cancel_flag:
                    self.api.fail_scan("تم إلغاء الفحص من قبل المستخدم")
                    self.ui_queue.put(("cancelled", None))
                    return
                stage = 0 if idx < 2 else (1 if idx < 8 else 2)
                self.ui_queue.put(("module", (idx, total, label, stage)))
                self.api.start_module(key)
                self.api.event("info", key, f"بدأ الفحص العميق: {label}")

                summary, findings = {}, []
                if key == "system_info":
                    summary, findings = mod_system_info(cb)
                elif key == "processes":
                    summary, findings = mod_processes(cb, lambda: self.cancel_flag)
                elif key == "startup":
                    summary, findings = mod_startup(cb)
                elif key == "services":
                    summary, findings = mod_services(cb, lambda: self.cancel_flag)
                elif key == "scheduled_tasks":
                    summary, findings = mod_scheduled_tasks(cb, lambda: self.cancel_flag)
                elif key == "file_integrity":
                    summary, findings = mod_file_integrity(cb, lambda: self.cancel_flag)
                elif key == "fivem_forensics":
                    summary, findings = mod_fivem_forensics(cb, lambda: self.cancel_flag)
                elif key == "recent_activity":
                    summary, findings = mod_recent_activity(cb, lambda: self.cancel_flag)
                elif key == "usb_history":
                    summary, findings = mod_usb_history(cb)

                self.api.complete_module(key, "done", summary, findings)
                pct = ((idx + 1) / total) * 95.0
                self.ui_queue.put(("pct", pct))

            # Finalize & upload report
            self.ui_queue.put(("module", (total - 1, total, "رفع التقرير النهائي للوحة المشرف...", 2)))
            self.api.complete_scan(self.device_info)
            self.ui_queue.put(("done", None))
        except Exception as e:
            self.api.fail_scan(str(e))
            self.ui_queue.put(("scan_err", str(e)))

    def _drain_queue(self):
        try:
            while True:
                kind, val = self.ui_queue.get_nowait()
                if kind == "key_ok":
                    self.scope_meta.configure(text=f"معرّف الجلسة: {self.scan_id}   |   Discord: {self.discord_user}")
                    self._show_step(1)
                elif kind == "key_err":
                    self.session_err.configure(text=val)
                    self.btn_primary.configure(state="normal", text="التحقق من الرمز")
                    self.status_text.set("فشل التحقق من الرمز")
                elif kind == "module":
                    idx, total, label, stage = val
                    self.current_mod_idx = idx
                    self.scan_sub.configure(text=label)
                    if hasattr(self, "pill_mod"):
                        self.pill_mod.configure(text=f"{idx + 1} / {total}")
                    self._update_stage_pills(stage)
                    base_pct = (idx / total) * 95.0
                    if base_pct > self.target_progress:
                        self.target_progress = base_pct
                elif kind == "progress_tick":
                    cnt, subtitle = val
                    self.pill_files.configure(text=f"{cnt:,} ملف / عنصر")
                    if subtitle:
                        self.scan_sub.configure(text=subtitle)
                    # Smoothly advance within current module slice
                    slice_cap = ((self.current_mod_idx + 0.92) / len(MODULES)) * 95.0
                    if self.target_progress < slice_cap:
                        self.target_progress = min(slice_cap, self.target_progress + 0.15)
                elif kind == "pct":
                    if val > self.target_progress:
                        self.target_progress = val
                elif kind == "done":
                    self.scan_running = False
                    self.target_progress = 100.0
                    elapsed = int(time.time() - (self.start_time or time.time()))
                    self.done_meta.configure(text=f"SCAN ID: {self.scan_id}   |   FILES: {self.files_checked:,}   |   TIME: {elapsed // 60:02d}:{elapsed % 60:02d}")
                    self.scan_sub.configure(text="اكتمل الفحص — جاري تجهيز التقرير النهائي...")
                    self._update_stage_pills(3)
                    self._wait_then_show_done()
                elif kind == "cancelled":
                    self.scan_running = False
                    self._show_step(0)
                    self.session_err.configure(text="تم إلغاء الفحص.")
                elif kind == "scan_err":
                    self.scan_running = False
                    self._show_step(0)
                    self.session_err.configure(text=f"خطأ أثناء الفحص: {val}")
        except queue.Empty:
            pass
        self.after(100, self._drain_queue)


def main():
    app = HackHunterApp()
    app.mainloop()


if __name__ == "__main__":
    main()
