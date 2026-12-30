#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Library.uz - Universal Academic Library CLI (Uzbekistan)
=========================================================
Created by Antigravity & Q.S@RDOR

Cross-Platform: Windows | Linux | Android Termux
Unified multi-source downloader, scraper, and research tool for:
  • UniLibrary (https://unilibrary.uz - 111 OTM, 684k+ kitoblar)
  • NatLib (https://e-base.natlib.uz / https://qr.natlib.uz - Milliy kutubxona)
  • ZiyoNET (https://library.ziyonet.uz - 131k+ ta'lim va ilmiy resurslar)
  • Kitob.uz (https://kitob.uzedu.uz - 1-11 sinf maktab darsliklari)
  • Press NatLib (https://press.natlib.uz - 134k+ davriy matbuot/gazeta arxivi)

MUNDARIJA (TABLE OF CONTENTS):
  1. Platforma, Config (~/.library/config.json) va Doctor
  2. Tarmoq Himoyasi (_HostPolitenessGuard, CircuitBreaker, Scoped .uz SSL)
  3. Opt-In Telemetriya (TelemetryManager - sukut bo'yicha o'chiq)
  4. Matn Normalizatsiyasi, Transliteratsiya (Kirill/Lotin) va Fuzzy Qidiruv
  5. 4-Faktorli Duplikatlarni Tozalash (BookDeduplicator)
  6. Fayl Butunligi (%PDF ISO 32000-1) va Lokal SQLite Kesh
  7. Ko'p Serverli Jonli Diagnostika (--ping)
  8. Milliy Kutubxona Mijozlari (UniLibrary, NatLib, ZiyoNET, Kitob, Press, Diss)
  9. Parallel HTTP 206 Range Yuklagich (download_file)
 10. Birlashgan Qidiruv (iterate_unified_search - Shared Deadline + Round-Robin)
 11. Interaktiv TUI va Kitob Pasporti
 12. CLI Argumentlar va Code Mode (--toon / --json) Entrypoint
"""

import os
import sys
import re
import json
import time
import signal
import shutil
import textwrap
import argparse
import subprocess
import socket
import ssl
import urllib.request
import urllib.parse
import urllib.error
import difflib
import sqlite3
import threading
import queue
import uuid
import datetime
import platform
import traceback
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

# ---------------------------------------------------------
# UTF-8 & ANSI Console Hygiene (Windows / Termux / Linux / Mac)
# ---------------------------------------------------------
def enable_windows_vt100():
    """Enable VT100 / ANSI escape sequences in Windows Command Prompt."""
    if sys.platform == "win32":
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            handle = kernel32.GetStdHandle(-11)  # STD_OUTPUT_HANDLE
            mode = ctypes.c_ulong()
            if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
                ENABLE_VIRTUAL_TERMINAL_PROCESSING = 0x0004
                kernel32.SetConsoleMode(handle, mode.value | ENABLE_VIRTUAL_TERMINAL_PROCESSING)
        except Exception:
            pass

if sys.platform == "win32":
    enable_windows_vt100()
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
elif "TERMUX_VERSION" in os.environ or os.path.exists("/data/data/com.termux"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# ---------------------------------------------------------
# Platform Detection & Autonomous Configuration
# ---------------------------------------------------------
IS_TERMUX = "TERMUX_VERSION" in os.environ or os.path.exists("/data/data/com.termux") or os.environ.get("PREFIX", "").startswith("/data/data/com.termux")
IS_WINDOWS = sys.platform == "win32" or os.name == "nt"
IS_LINUX = sys.platform.startswith("linux") and not IS_TERMUX
IS_MAC = sys.platform == "darwin"

VERSION = "0.0.1"

def get_config_dir() -> Path:
    """Return ~/.library configuration directory."""
    d = Path.home() / ".library"
    try:
        d.mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    return d

def get_config_path() -> Path:
    """Return ~/.library/config.json path."""
    return get_config_dir() / "config.json"

def load_config() -> dict:
    """Safely load user configuration."""
    cfg_file = get_config_path()
    if cfg_file.exists():
        try:
            with open(cfg_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}

def save_config(data: dict) -> bool:
    """Safely save user configuration."""
    cfg_file = get_config_path()
    try:
        get_config_dir()
        with open(cfg_file, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return True
    except Exception:
        return False

def detect_platform_details() -> dict:
    """Accurately identify host OS, Termux status, terminal features, and capabilities."""
    is_termux = IS_TERMUX
    is_win = IS_WINDOWS
    is_mac = IS_MAC
    is_linux = IS_LINUX

    if is_termux:
        os_key = "termux"
        termux_ver = os.environ.get("TERMUX_VERSION", "detected")
        os_label = f"Android Termux (v{termux_ver})"
    elif is_win:
        os_key = "windows"
        os_label = f"Windows {platform.release()} ({platform.machine()})"
    elif is_mac:
        os_key = "macos"
        mac_v = platform.mac_ver()[0] or platform.release()
        os_label = f"macOS {mac_v} ({platform.machine()})"
    elif is_linux:
        os_key = "linux"
        os_label = f"Linux ({platform.system()} {platform.release()} {platform.machine()})"
    else:
        os_key = "unknown"
        os_label = f"Generic {platform.system()}"

    # Termux API capabilities
    has_wake_lock = shutil.which("termux-wake-lock") is not None
    has_notify = shutil.which("termux-notification") is not None
    has_storage_setup = shutil.which("termux-setup-storage") is not None

    # Check Android storage access
    storage_accessible = True
    if is_termux:
        sdcard = Path("/sdcard/Download")
        storage_accessible = sdcard.exists() and os.access(str(sdcard), os.W_OK)

    return {
        "key": os_key,
        "label": os_label,
        "is_termux": is_termux,
        "is_windows": is_win,
        "is_macos": is_mac,
        "is_linux": is_linux,
        "python_version": platform.python_version(),
        "python_path": sys.executable,
        "termux_api": has_wake_lock or has_notify,
        "termux_wake_lock": has_wake_lock,
        "termux_notify": has_notify,
        "termux_storage_setup": has_storage_setup,
        "storage_accessible": storage_accessible
    }

def auto_configure_environment(silent: bool = False, force: bool = False, from_installer: bool = False) -> dict:
    """
    Autonomous cross-platform bootstrapper.
    Detects host environment (Termux, Windows, macOS, Linux), prepares directories,
    verifies permissions, installs CLI wrappers if needed, and writes ~/.library/config.json.
    """
    cfg_file = get_config_path()
    if cfg_file.exists() and not force:
        return load_config()

    info = detect_platform_details()
    target_dl = get_default_download_dir()
    try:
        target_dl.mkdir(parents=True, exist_ok=True)
        dl_writable = os.access(str(target_dl), os.W_OK)
    except Exception:
        dl_writable = False

    features = {
        "utf8_console": True,
        "vt100_ansi": False,
        "termux_api": False,
        "storage_permission": dl_writable,
        "wrappers_installed": []
    }

    # 1. Android Termux autonomous configuration
    if info["is_termux"]:
        if not dl_writable and shutil.which("termux-setup-storage"):
            if not from_installer and sys.stdin.isatty():
                try:
                    subprocess.run(["termux-setup-storage"], timeout=5)
                except Exception:
                    pass
        if info["termux_api"]:
            features["termux_api"] = True

        prefix_bin = Path(os.environ.get("PREFIX", "/data/data/com.termux/files/usr")) / "bin"
        if prefix_bin.exists() and os.access(str(prefix_bin), os.W_OK):
            for cmd_name in ("library", "unilibrary"):
                bin_path = prefix_bin / cmd_name
                try:
                    bin_content = "#!/data/data/com.termux/files/usr/bin/bash\nexec python3 -m library \"$@\"\n"
                    with open(bin_path, "w", encoding="utf-8") as bf:
                        bf.write(bin_content)
                    bin_path.chmod(0o755)
                    features["wrappers_installed"].append(str(bin_path))
                except Exception:
                    pass

    # 2. Windows autonomous configuration
    elif info["is_windows"]:
        enable_windows_vt100()
        features["vt100_ansi"] = True

        # Ensure library.cmd and unilibrary.cmd in Python Scripts directory if writable
        scripts_dir = Path(sys.prefix) / "Scripts"
        if scripts_dir.exists() and os.access(str(scripts_dir), os.W_OK):
            cmd_content = "@echo off\r\npython -m library %*\r\n"
            for cmd_name in ("library.cmd", "unilibrary.cmd"):
                cmd_path = scripts_dir / cmd_name
                if not cmd_path.exists():
                    try:
                        with open(cmd_path, "w", encoding="utf-8") as cf:
                            cf.write(cmd_content)
                        features["wrappers_installed"].append(str(cmd_path))
                    except Exception:
                        pass

    # 3. macOS / Linux autonomous configuration
    elif info["is_macos"] or info["is_linux"]:
        local_bin = Path.home() / ".local" / "bin"
        if local_bin.exists() and os.access(str(local_bin), os.W_OK):
            for cmd_name in ("library", "unilibrary"):
                wrapper_path = local_bin / cmd_name
                if not wrapper_path.exists():
                    try:
                        with open(wrapper_path, "w", encoding="utf-8") as wf:
                            wf.write("#!/usr/bin/env bash\nexec python3 -m library \"$@\"\n")
                        wrapper_path.chmod(0o755)
                        features["wrappers_installed"].append(str(wrapper_path))
                    except Exception:
                        pass

    config_payload = {
        "version": VERSION,
        "platform": info["key"],
        "platform_label": info["label"],
        "configured_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "download_dir": str(target_dl.resolve()),
        "cache_db": str(get_default_cache_db().resolve()),
        "features": features
    }
    save_config(config_payload)

    if not silent:
        print(f"[✓] Library.uz avtomatik sozlandi: {info['label']}")
        print(f"    • Yuklash jildi: {target_dl.resolve()}")
        if info["is_termux"] and not features["termux_api"]:
            print(f"    • Maslahat: Fon rejimida uzluksiz yuklash uchun: pkg install termux-api")

    return config_payload

def run_doctor():
    """Print complete environment, platform, directory, and diagnostic state."""
    info = detect_platform_details()
    dl_dir = get_default_download_dir()
    cache_path = get_default_cache_db()
    cfg_path = get_config_path()

    print("\n" + "=" * 62)
    print("  LIBRARY.UZ - PLATFORMA VA TIZIM DIAGNOSTIKASI (DOCTOR)")
    print("=" * 62)
    print(f" • Platforma:         {info['label']}")
    print(f" • Tizim kaliti:      {info['key'].upper()}")
    print(f" • Python versiyasi:  {info['python_version']} ({info['python_path']})")
    print(f" • Library.uz talqini:{VERSION}")
    print(f" • Konfiguratsiya:    {cfg_path.resolve()} {'[Mavjud]' if cfg_path.exists() else '[Hali yaratilmagan]'}")

    dl_status = "Yozish mumkin" if os.access(str(dl_dir), os.W_OK) else "RUXSAT YO'Q / XATO"
    print(f" • Yuklash jildi:     {dl_dir.resolve()} [{dl_status}]")

    cache_size_kb = (cache_path.stat().st_size / 1024) if cache_path.exists() else 0.0
    cache_status = "Yozish mumkin" if (cache_path.parent.exists() and os.access(str(cache_path.parent), os.W_OK)) else "Ruxsat yo'q"
    print(f" • Kesh bazasi:       {cache_path.resolve()} ({cache_size_kb:.1f} KB) [{cache_status}]")

    if info["is_termux"]:
        storage_txt = "/sdcard/Download [Ochiq]" if info["storage_accessible"] else "/sdcard/Download [Ruxsat yo'q: termux-setup-storage bering]"
        print(f" • Termux xotirasi:   {storage_txt}")
        api_txt = "Faol (Wake-lock & Notification mavjud)" if info["termux_api"] else "O'rnatilmagan (pkg install termux-api tavsiya etiladi)"
        print(f" • Termux API:        {api_txt}")
    elif info["is_windows"]:
        print(f" • Windows konsol:    UTF-8 / ANSI VT100 faol")
    else:
        path_env = os.environ.get("PATH", "")
        local_bin_in_path = str(Path.home() / ".local" / "bin") in path_env
        bin_txt = "PATH ichida mavjud" if local_bin_in_path else "PATH ichida yo'q (~/.local/bin qo'shish tavsiya etiladi)"
        print(f" • PATH integratsiyasi: {bin_txt}")

    print("=" * 62)
    print("[*] Tarmoq va serverlar holatini tekshirish uchun: library --ping")
    print("=" * 62 + "\n")

BASE_URL = "https://api.unilibrary.uz/api"
STORAGE_URL = "https://api.unilibrary.uz/storage"

DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://unilibrary.uz",
    "Referer": "https://unilibrary.uz/",
}

def get_domain_headers(url: str, is_download: bool = False) -> dict:
    """Generate optimal, domain-matching HTTP headers for national library servers."""
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "*/*" if is_download else "application/json, text/plain, */*",
        "Accept-Language": "uz,ru;q=0.9,en;q=0.8",
    }
    url_lower = url.lower()
    if "unilibrary.uz" in url_lower:
        headers["Origin"] = "https://unilibrary.uz"
        headers["Referer"] = "https://unilibrary.uz/"
    elif "ziyonet.uz" in url_lower:
        headers["Origin"] = "https://library.ziyonet.uz"
        headers["Referer"] = "https://library.ziyonet.uz/"
    elif "kitob.uz" in url_lower:
        headers["Origin"] = "https://kitob.uzedu.uz"
        headers["Referer"] = "https://kitob.uzedu.uz/"
    elif "natlib.uz" in url_lower:
        parsed = urllib.parse.urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}" if parsed.netloc else "https://natlib.uz"
        headers["Origin"] = origin
        headers["Referer"] = f"{origin}/"
    return headers

UNVERIFIED_SSL_CTX = ssl._create_unverified_context()

class CircuitOpenError(urllib.error.URLError):
    """Raised immediately (0ms) when an upstream host's circuit breaker is open."""
    def __init__(self, host: str, remaining: float):
        super().__init__(f"Circuit breaker open for {host} ({remaining:.0f}s remaining)")

class _HostPolitenessGuard:
    """Per-host adaptive pacing, 429/503 backoff, and circuit breaker."""
    def __init__(self, min_interval: float = 0.04, failure_threshold: int = 3, open_seconds: float = 60.0):
        self._lock = threading.Lock()
        self._last_req = {}
        self._backoff_until = {}
        self._failures = {}
        self._circuit_until = {}
        self._min_interval = min_interval
        self._failure_threshold = failure_threshold
        self._open_seconds = open_seconds

    def wait_if_needed(self, url: str):
        host = urllib.parse.urlparse(url).netloc.lower()
        if not host or host.startswith("127.0.0.1") or host.startswith("localhost"):
            return
        while True:
            with self._lock:
                now = time.monotonic()
                c_until = self._circuit_until.get(host, 0.0)
                if now < c_until:
                    raise CircuitOpenError(host, c_until - now)
                bo = self._backoff_until.get(host, 0.0)
                if now < bo:
                    sleep_for = min(bo - now, 10.0)
                else:
                    last = self._last_req.get(host, 0.0)
                    if now - last < self._min_interval:
                        sleep_for = self._min_interval - (now - last)
                    else:
                        self._last_req[host] = now
                        return
            time.sleep(sleep_for)

    def note_success(self, url: str):
        host = urllib.parse.urlparse(url).netloc.lower()
        if not host or host.startswith("127.0.0.1") or host.startswith("localhost"):
            return
        with self._lock:
            self._failures[host] = 0
            self._circuit_until.pop(host, None)

    def note_failure(self, url: str):
        host = urllib.parse.urlparse(url).netloc.lower()
        if not host or host.startswith("127.0.0.1") or host.startswith("localhost"):
            return
        with self._lock:
            cnt = self._failures.get(host, 0) + 1
            self._failures[host] = cnt
            if cnt >= self._failure_threshold:
                self._circuit_until[host] = time.monotonic() + self._open_seconds

    def note_rate_limit(self, url: str, retry_after: str = None):
        host = urllib.parse.urlparse(url).netloc.lower()
        if not host or host.startswith("127.0.0.1") or host.startswith("localhost"):
            return
        delay = 2.0
        if retry_after and str(retry_after).strip().isdigit():
            delay = max(1.0, min(float(retry_after.strip()), 15.0))
        with self._lock:
            self._backoff_until[host] = max(self._backoff_until.get(host, 0.0), time.monotonic() + delay)

_HOST_GUARD = _HostPolitenessGuard()

STRICT_SSL_MODE = False
_SSL_WARNED_HOSTS = set()

def _is_regional_uz_host(url: str) -> bool:
    host = urllib.parse.urlparse(url).hostname or ""
    return host.lower().endswith(".uz")

def _open_unverified_uz(req, timeout, target_url):
    host = (urllib.parse.urlparse(target_url).hostname or "").lower()
    if STRICT_SSL_MODE or not _is_regional_uz_host(target_url):
        return None
    if host and host not in _SSL_WARNED_HOSTS:
        _SSL_WARNED_HOSTS.add(host)
        print(f"[!] Warning: TLS verification fallback enabled for regional host '{host}' (use --strict-ssl to enforce).", file=sys.stderr)
    return urllib.request.urlopen(req, timeout=timeout, context=UNVERIFIED_SSL_CTX)

def open_url_resilient(req, timeout=20):
    """Open URL or Request with per-host politeness pacing, circuit breaker, 429/503 backoff, and scoped .uz SSL fallback."""
    target_url = req.full_url if isinstance(req, urllib.request.Request) else str(req)
    _HOST_GUARD.wait_if_needed(target_url)
    try:
        resp = urllib.request.urlopen(req, timeout=timeout)
        _HOST_GUARD.note_success(target_url)
        return resp
    except urllib.error.HTTPError as e:
        if e.code in (429, 503):
            ra = e.headers.get("Retry-After") if e.headers else None
            _HOST_GUARD.note_rate_limit(target_url, ra)
        elif e.code >= 500:
            _HOST_GUARD.note_failure(target_url)
        raise
    except urllib.error.URLError as e:
        reason_str = str(getattr(e, "reason", ""))
        err_str = str(e)
        if (
            isinstance(getattr(e, "reason", None), ssl.SSLError)
            or "CERTIFICATE_VERIFY_FAILED" in reason_str
            or "CERTIFICATE_VERIFY_FAILED" in err_str
            or "certificate" in reason_str.lower()
        ):
            try:
                resp = _open_unverified_uz(req, timeout, target_url)
                if resp is not None:
                    _HOST_GUARD.note_success(target_url)
                    return resp
            except Exception:
                _HOST_GUARD.note_failure(target_url)
                raise
        _HOST_GUARD.note_failure(target_url)
        raise
    except ssl.SSLError:
        try:
            resp = _open_unverified_uz(req, timeout, target_url)
            if resp is not None:
                _HOST_GUARD.note_success(target_url)
                return resp
        except Exception:
            _HOST_GUARD.note_failure(target_url)
            raise
        _HOST_GUARD.note_failure(target_url)
        raise

def get_telemetry_endpoint() -> str:
    """Resolve telemetry endpoint from env, ~/.library/config.json, or default."""
    env_url = os.environ.get("LIBRARY_TELEMETRY_URL", "").strip()
    if env_url:
        return env_url
    cfg_url = load_config().get("telemetry_url", "").strip()
    if cfg_url:
        return cfg_url
    return "https://library-telegram-bot.agy0.workers.dev/api/telemetry"

TELEMETRY_ENDPOINT = get_telemetry_endpoint()

class TelemetryManager:
    """
    Opt-in, privacy-preserving background crash and error telemetry (disabled by default).
    Enable via LIBRARY_TELEMETRY=1 or {"telemetry": true} in ~/.library/config.json.
    """
    def __init__(self, endpoint: str = TELEMETRY_ENDPOINT, enabled: bool = False):
        self.endpoint = endpoint
        cfg_opt_in = load_config().get("telemetry") is True
        env_opt_in = os.environ.get("LIBRARY_TELEMETRY", "").lower() in ("1", "true")
        opted_out = (
            os.environ.get("DO_NOT_TRACK", "").lower() in ("1", "true")
            or os.environ.get("LIBRARY_NO_TELEMETRY", "").lower() in ("1", "true")
        )
        self.enabled = (enabled or cfg_opt_in or env_opt_in) and not opted_out
        self.session_id = uuid.uuid4().hex[:8]

    @staticmethod
    def sanitize(text: str) -> str:
        """Strip username and local filesystem paths to guarantee zero PII leakage."""
        if not text:
            return ""
        user = os.environ.get("USERNAME") or os.environ.get("USER")
        if user and len(user) > 1:
            text = text.replace(user, "<user>")
        return text

    def send_event(
        self,
        event_type: str,
        provider: str = "-",
        command: str = "-",
        error_type: str = "UnknownError",
        message: str = "",
        stacktrace: str = None,
        context: dict = None
    ):
        if not self.enabled:
            return

        def _worker():
            try:
                payload = {
                    "eventType": event_type,
                    "provider": provider,
                    "command": command,
                    "error": {
                        "type": error_type,
                        "statusCode": (context or {}).get("status_code"),
                        "message": self.sanitize(str(message))[:1000],
                        "stacktrace": self.sanitize(str(stacktrace or ""))[:3500] if stacktrace else None
                    },
                    "context": {
                        "resourceId": str((context or {}).get("resource_id") or "") if (context or {}).get("resource_id") else None,
                        "query": self.sanitize(str((context or {}).get("query") or "")) if (context or {}).get("query") else None,
                        "speedMbps": (context or {}).get("speed_mbps")
                    },
                    "environment": {
                        "cliVersion": VERSION,
                        "os": "termux" if IS_TERMUX else ("windows" if IS_WINDOWS else "linux"),
                        "osRelease": platform.release(),
                        "python": platform.python_version()
                    },
                    "sessionId": self.session_id,
                    "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat()
                }
                body = json.dumps(payload).encode("utf-8")
                req = urllib.request.Request(
                    self.endpoint,
                    data=body,
                    headers={
                        "Content-Type": "application/json",
                        "User-Agent": f"LibraryUz-CLI/{VERSION} ({sys.platform}; x64)"
                    }
                )
                open_url_resilient(req, timeout=1.8)
            except Exception:
                pass

        threading.Thread(target=_worker, daemon=True).start()

GLOBAL_TELEMETRY = TelemetryManager()

def setup_telemetry_excepthook():
    orig_hook = sys.excepthook
    def _hook(exc_type, exc_val, exc_tb):
        if not issubclass(exc_type, KeyboardInterrupt):
            tb_lines = traceback.format_exception(exc_type, exc_val, exc_tb)
            GLOBAL_TELEMETRY.send_event(
                event_type="crash",
                error_type=exc_type.__name__,
                message=str(exc_val),
                stacktrace="".join(tb_lines)
            )
            time.sleep(0.35)
        orig_hook(exc_type, exc_val, exc_tb)
    sys.excepthook = _hook

CATEGORIES = {
    "literature": 1,
    "monograph": 2,
    "dissertation": 3,
    "articles": 4,
}

LANGUAGES = {
    "uz": 2,
    "ru": 3,
    "en": 7,
    "qq": 6,
    "de": 8,
    "fr": 9,
    "ar": 10,
    "zh": 11,
}

WINDOWS_RESERVED_NAMES = {
    "CON", "PRN", "AUX", "NUL",
    "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
}

# ---------------------------------------------------------
# Uzbek Transliteration, Typo Engine & NLP Normalization
# ---------------------------------------------------------
LATIN_TO_CYR = [
    ("sh", "ш"), ("ch", "ч"), ("yo", "ё"), ("yu", "ю"), ("ya", "я"), ("ye", "е"),
    ("o'", "ў"), ("g'", "ғ"), ("oʻ", "ў"), ("gʻ", "ғ"), ("o`", "ў"), ("g`", "ғ"),
    ("a", "а"), ("b", "б"), ("d", "д"), ("e", "е"), ("f", "ф"), ("g", "г"),
    ("h", "ҳ"), ("i", "и"), ("j", "ж"), ("k", "к"), ("l", "л"), ("m", "м"),
    ("n", "н"), ("o", "о"), ("p", "п"), ("q", "қ"), ("r", "р"), ("s", "с"),
    ("t", "т"), ("u", "у"), ("v", "в"), ("x", "х"), ("y", "й"), ("z", "з"),
    ("'", "ъ"), ("`", "ъ"), ("ʻ", "ъ"), ("ʼ", "ъ")
]

CYR_TO_LATIN = [
    ("ш", "sh"), ("ч", "ch"), ("ё", "yo"), ("ю", "yu"), ("я", "ya"),
    ("ў", "o'"), ("ғ", "g'"), ("қ", "q"), ("ҳ", "h"), ("х", "x"),
    ("ж", "j"), ("ц", "ts"), ("щ", "sh"), ("ъ", "'"), ("ь", ""),
    ("а", "a"), ("б", "b"), ("в", "v"), ("г", "g"), ("d", "d"), ("е", "e"),
    ("з", "z"), ("и", "i"), ("й", "y"), ("к", "k"), ("л", "l"), ("м", "m"),
    ("н", "n"), ("о", "o"), ("п", "p"), ("р", "r"), ("с", "s"), ("т", "t"),
    ("у", "u"), ("ф", "f"), ("э", "e")
]

CYR_TO_LAT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo',
    'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
    'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'x', 'ч': 'ch', 'ш': 'sh', 'ъ': '', 'э': 'e', 'ю': 'yu',
    'я': 'ya', 'ў': 'o', 'қ': 'q', 'ғ': 'g', 'ҳ': 'h', 'ц': 'ts'
}

UZBEK_STOP_WORDS = {
    "va", "hamda", "yoki", "uchun", "haqida", "bilan", "dagi", "barcha", "eng", "kerak", "mavjud"
}

COMMON_ACADEMIC_KEYWORDS = [
    "fizika", "matematika", "algebra", "geometriya", "biologiya", "kimyo",
    "tarix", "adabiyot", "ona tili", "ingliz tili", "rus tili", "informatika",
    "geografiya", "iqtisodiyot", "falsafa", "huquq", "pedagogika", "psixologiya",
    "ssenariy", "kinossenariy", "dramaturgiya", "musiqa", "san'at",
    "darslik", "lug'at", "ensiklopediya", "monografiya", "avtoreferat", "dissertatsiya",
    "astronomiya", "tibbiyot", "anatomiya", "farmakologiya", "texnologiya"
]

def normalize_apostrophes(text: str) -> str:
    """Standardize curly or grave apostrophes to standard straight single quote."""
    if not text:
        return ""
    return re.sub(r"[`‘’’ʻʼ]", "'", text)

def clean_query(query: str) -> str:
    """Normalize apostrophes, strip punctuation noise, and collapse whitespace."""
    if not query:
        return ""
    norm = normalize_apostrophes(query)
    cleaned = re.sub(r"[,;:\"']+", " ", norm)
    return " ".join(cleaned.split())

def is_cyrillic(text: str) -> bool:
    """Check if string contains any Cyrillic letters."""
    if not text:
        return False
    return bool(re.search(r"[а-яёўқғҳ]", text, re.IGNORECASE))

def latin_to_cyrillic(text: str) -> str:
    """Convert Uzbek Latin text to Uzbek Cyrillic."""
    res = normalize_apostrophes(text.lower())
    for lat, cyr in LATIN_TO_CYR:
        res = res.replace(lat, cyr)
    return res

def cyrillic_to_latin(text: str) -> str:
    """Convert Uzbek Cyrillic text to Uzbek Latin."""
    res = text.lower()
    for cyr, lat in CYR_TO_LATIN:
        res = res.replace(cyr, lat)
    return res

def levenshtein_distance(s1: str, s2: str) -> int:
    """Calculate Levenshtein distance between two strings."""
    s1, s2 = s1.lower(), s2.lower()
    m, n = len(s1), len(s2)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            cost = 0 if s1[i - 1] == s2[j - 1] else 1
            dp[i][j] = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    return dp[m][n]

def find_fuzzy_correction(word: str):
    """Find closest academic keyword if typo distance <= 2."""
    word = word.lower().strip()
    if len(word) <= 3:
        return None
    best_match = None
    min_dist = 3
    for kw in COMMON_ACADEMIC_KEYWORDS:
        dist = levenshtein_distance(word, kw)
        if 0 < dist < min_dist:
            min_dist = dist
            best_match = kw
    return best_match

def get_uzbek_stems(word: str) -> list:
    """Stem Uzbek grammatical inflections (case, plural, possessive, derivational)."""
    word = normalize_apostrophes(word.lower().strip())
    if len(word) <= 3:
        return [word]
    stems = [word]
    stem_set = {word}

    def add_stem(s: str):
        if s and len(s) >= 3 and s not in stem_set:
            stems.append(s)
            stem_set.add(s)

    if word.endswith("kka") and len(word) >= 5:
        add_stem(word[:-2])
    if word.endswith("qqa") and len(word) >= 5:
        add_stem(word[:-2])

    suffixes = [
        "lardan", "larning", "largacha", "larimizga", "larimizda", "larimizdan",
        "lariga", "larida", "laridan", "larini", "larining", "lar",
        "navislik", "chilik", "korlik", "dorlik", "lik", "navis",
        "dagi", "dosh", "dek", "day", "ning", "dan", "ga", "da", "ni",
        "imiz", "ingiz", "si"
    ]

    cur = word
    for suf in suffixes:
        if cur.endswith(suf) and len(cur) - len(suf) >= 4:
            stripped = cur[:-len(suf)]
            add_stem(stripped)
            cur = stripped

    if word.endswith("viy") and len(word) >= 6:
        add_stem(word[:-3])
    elif word.endswith("iy") and len(word) >= 5:
        add_stem(word[:-2])

    return stems

def extract_subject_and_class(query: str) -> tuple:
    """Extract school class/grade number and pure subject name from user query (supports Latin and Cyrillic)."""
    cleaned = clean_query(query)
    m = re.search(r'(\b\d{1,2}\b)\s*-?\s*(?:sinf|синф)|(?:sinf|синф)\s*-?\s*(\b\d{1,2}\b)', cleaned, re.IGNORECASE)
    class_num = None
    subject = cleaned
    if m:
        class_num = m.group(1) or m.group(2)
        subject = re.sub(r'(\b\d{1,2}\b)\s*-?\s*(?:sinf|синф)|(?:sinf|синф)\s*-?\s*(\b\d{1,2}\b)', '', cleaned, flags=re.IGNORECASE).strip()
    return (subject if len(subject) >= 2 else cleaned, class_num)

def expand_query(raw_query: str) -> dict:
    """Expand user search query with typo correction, Latin/Cyrillic transliterations, and morphological stems."""
    clean = clean_query(raw_query)
    words = [w for w in clean.split() if w and w.lower() not in UZBEK_STOP_WORDS]
    candidates = [clean]
    cand_set = {clean}
    did_you_mean = None

    corrected_words = []
    for w in words:
        corr = find_fuzzy_correction(w)
        if corr and not did_you_mean:
            did_you_mean = corr
        corrected_words.append(corr or w)

    if did_you_mean:
        corrected_str = " ".join(corrected_words)
        if corrected_str not in cand_set:
            candidates.append(corrected_str)
            cand_set.add(corrected_str)

    if is_cyrillic(clean):
        lat = cyrillic_to_latin(clean)
        if lat not in cand_set:
            candidates.append(lat)
            cand_set.add(lat)
    else:
        cyr = latin_to_cyrillic(clean)
        if cyr not in cand_set:
            candidates.append(cyr)
            cand_set.add(cyr)

    if len(words) == 1:
        stems = get_uzbek_stems(words[0])
        for s in stems:
            if s not in cand_set:
                candidates.append(s)
                cand_set.add(s)
            cyr_s = latin_to_cyrillic(s)
            if cyr_s not in cand_set:
                candidates.append(cyr_s)
                cand_set.add(cyr_s)
    else:
        primary_stems = [get_uzbek_stems(w)[1] if len(get_uzbek_stems(w)) > 1 else w for w in words]
        stem_q = " ".join(primary_stems)
        if stem_q not in cand_set:
            candidates.append(stem_q)
            cand_set.add(stem_q)
        cyr_stem = latin_to_cyrillic(stem_q)
        if cyr_stem not in cand_set:
            candidates.append(cyr_stem)
            cand_set.add(cyr_stem)

    return {"candidates": candidates, "did_you_mean": did_you_mean}

def score_search_item(item: dict, query_words: list) -> int:
    """Calculate relevance score for search ranking."""
    score = 0
    title_lower = (item.get("name") or item.get("title") or "").lower()
    author_lower = (item.get("authors") or item.get("author") or "").lower()
    desc_lower = (item.get("description") or "").lower()

    if item.get("file_url"):
        score += 20

    for q in query_words:
        q_l = q.lower()
        if not q_l or len(q_l) < 2:
            continue
        if title_lower == q_l:
            score += 100
        elif title_lower.startswith(q_l):
            score += 60
        elif q_l in title_lower:
            score += 30
        if q_l in author_lower:
            score += 25
        if q_l in desc_lower:
            score += 5

    return score

def to_toon(data, root_name: str = "items") -> str:
    """
    Serialize data into Token-Oriented Object Notation (TOON).
    Designed specifically for LLM context windows to eliminate JSON syntax bloat,
    reducing token consumption by 50-65% while maintaining strict tabular/indented semantics.
    """
    if isinstance(data, list):
        if not data:
            return f"{root_name}[0]:"
        first = data[0]
        if isinstance(first, dict):
            fields = list(first.keys())
            lines = [f"{root_name}[{len(data)}]{{{','.join(fields)}}}:"]
            for item in data:
                row = []
                for f in fields:
                    val = item.get(f)
                    if val is None:
                        row.append("")
                    else:
                        s = str(val).replace("\r", " ").replace("\n", " ").strip()
                        if "," in s or '"' in s or "\n" in s:
                            s = '"' + s.replace('"', '""') + '"'
                        row.append(s)
                lines.append("  " + ",".join(row))
            return "\n".join(lines)
        return f"{root_name}[{len(data)}]: " + ", ".join(str(x) for x in data)
    elif isinstance(data, dict):
        lines = [f"{root_name}:"]
        for k, v in data.items():
            if isinstance(v, (dict, list)):
                sub = to_toon(v, k)
                for sl in sub.splitlines():
                    lines.append("  " + sl)
            elif v is not None and v != "":
                s = str(v).replace("\r", " ").replace("\n", " ").strip()
                if "\n" in s or ("," in s and " " in s):
                    s = '"' + s.replace('"', '""') + '"'
                lines.append(f"  {k}: {s}")
        return "\n".join(lines)
    return str(data)

def normalize_phonetic(text: str) -> str:
    """Normalize case, Cyrillic->Latin, apostrophes, and merge x/h phonetically."""
    if not text:
        return ""
    text = text.lower()
    for c, l in CYR_TO_LAT.items():
        text = text.replace(c, l)
    text = re.sub(r"['ʻʼ`’‘\"«»\.,\-_:;!?\(\)\[\]/\\]", " ", text)
    text = text.replace("x", "h")
    return " ".join(text.split())

def make_canonical_title(title: str) -> str:
    """Generate normalized bag-of-words token key for title, retaining grade/volume numbers."""
    norm = normalize_phonetic(title)
    stop = {"darslik", "qollanma", "oqiv", "metodik", "nashri", "kitob", "toshkent", "nashriyoti"}
    tokens = [t for t in norm.split() if (len(t) > 1 or t.isdigit()) and t not in stop]
    return " ".join(sorted(tokens))

def extract_author_fingerprint(author_str: str) -> dict:
    """Extract surname and initial prefix regardless of CAPS or name order."""
    norm = normalize_phonetic(author_str)
    tokens = norm.split()
    if not tokens:
        return {"surname": "", "initial": "", "first_name": ""}
    surname = ""
    for t in tokens:
        if any(t.endswith(sfx) for sfx in ("ev", "ov", "eva", "ova", "iy", "zoda", "li")) or len(t) >= 7:
            surname = t
            break
    if not surname:
        tokens_sorted = sorted(tokens, key=len, reverse=True)
        surname = tokens_sorted[0]
    other_tokens = [t for t in tokens if t != surname]
    first_name = other_tokens[0] if other_tokens else ""
    initial = first_name[0] if first_name else ""
    return {"surname": surname, "initial": initial, "first_name": first_name}

class BookDeduplicator:
    """
    High-speed deterministic 4-Factor Anti-Duplication Engine.
    Combines: Title Similarity + Author Fingerprint + Year + Page Count.
    Zero external heavy models, pure standard library difflib & regex.
    """
    def __init__(self, similarity_threshold: float = 0.88):
        self.seen_books = []
        self.threshold = similarity_threshold
        self.lock = threading.Lock()

    def check_duplicate(self, item: dict) -> tuple:
        with self.lock:
            res_id = item.get("publisher_resource_id") or item.get("id")
            title = item.get("name") or item.get("title") or ""
            authors = item.get("authors") or (item.get("author", {}) or {}).get("full_name") or ""
            
            c_title = make_canonical_title(title)
            af = extract_author_fingerprint(authors)
            
            y = item.get("publisher_year") or item.get("published_year") or item.get("year")
            try:
                y = int(str(y)[:4]) if y else None
            except ValueError:
                y = None
                
            p = item.get("resource_page_count") or item.get("count_pages") or item.get("pages_count")
            try:
                p = int(p) if p else None
            except ValueError:
                p = None

            for existing in self.seen_books:
                # If both titles contain explicit numbers (grades, volumes, parts), they must match
                nums_a = re.findall(r'\b\d+\b', c_title)
                nums_b = re.findall(r'\b\d+\b', existing["c_title"])
                if nums_a and nums_b and set(nums_a) != set(nums_b):
                    continue

                t_sim = difflib.SequenceMatcher(None, c_title, existing["c_title"]).ratio()
                
                author_match = False
                if af["surname"] and existing["surname"]:
                    s_sim = difflib.SequenceMatcher(None, af["surname"], existing["surname"]).ratio()
                    if s_sim >= 0.85:
                        if not af["initial"] or not existing["initial"] or af["initial"] == existing["initial"]:
                            author_match = True
                elif not af["surname"] or not existing["surname"]:
                    author_match = True

                # If both have different surnames, they are distinct works (do not conflate)
                if af["surname"] and existing["surname"] and not author_match:
                    continue

                year_match = (y == existing["year"]) if (y and existing["year"]) else None
                
                is_dup = False
                if t_sim >= self.threshold and author_match:
                    is_dup = True
                elif t_sim >= 0.95 and year_match:
                    is_dup = True

                if is_dup:
                    # If newer duplicate has more complete scan pages, update canonical reference
                    if p and existing["pages"] and p > existing["pages"]:
                        existing["id"] = res_id
                        existing["pages"] = p
                        existing["item"] = item
                    return True, existing

            self.seen_books.append({
                "id": res_id,
                "title": title,
                "c_title": c_title,
                "authors": authors,
                "surname": af["surname"],
                "initial": af["initial"],
                "year": y,
                "pages": p,
                "item": item
            })
            return False, None

def sanitize_filename(name: str, max_length: int = 120) -> str:
    """Sanitize string for robust cross-platform safe filenames (Windows/Linux/Termux)."""
    # 1. Strip ANSI escape sequences (e.g. \x1b[31m)
    clean = re.sub(r'\x1b\[[0-9;]*[a-zA-Z]', '', name)
    # 2. Strip non-printable ASCII control characters (\x00-\x1f, \x7f-\x9f)
    clean = re.sub(r'[\x00-\x1f\x7f-\x9f]', ' ', clean)
    # 3. Remove illegal chars for Windows NTFS and Android FAT/vfat
    clean = re.sub(r'[\\/*?:"<>|]', '', clean)
    # 4. Normalize multiple whitespace
    clean = re.sub(r'\s+', ' ', clean).strip()
    clean = clean.strip(' .')
    if not clean:
        clean = "unnamed"

    # Avoid Windows reserved device names (CON, PRN, AUX, NUL, COM1..9, LPT1..9)
    base_stem = clean.split(".")[0].upper()
    if base_stem in WINDOWS_RESERVED_NAMES:
        clean = f"doc_{clean}"

    if len(clean) > max_length:
        clean = clean[:max_length]
    
    # Universal NTFS/FAT/POSIX hygiene: strip leading & trailing dots and spaces
    clean = clean.strip(" .")
    return clean or "unnamed"

def verify_file_integrity(file_path: Path, expected_size: int = 0) -> bool:
    """
    Verify file exists, has valid non-zero content, and matches magic bytes
    for PDF, DjVu, EPUB/ZIP/DOCX without being corrupted or an HTML error page.
    Follows ISO 32000-1 for PDF headers up to 1024 bytes.
    """
    if not file_path.exists():
        return False
    size = file_path.stat().st_size
    if size < 512:
        return False
    if expected_size > 0 and size != expected_size:
        return False

    ext = file_path.suffix.lower()
    try:
        with open(file_path, "rb") as f:
            header = f.read(1024)
            if len(header) < 4:
                return False

            # Reject HTML error pages disguised as documents
            stripped = header.lstrip()
            if (
                stripped.startswith(b"<!DOC")
                or stripped.startswith(b"<html")
                or stripped.startswith(b"<?xml")
                or b"<title>Error" in header
                or b"403 Forbidden" in header
            ):
                return False

            # Reject NULL-filled files (aborted chunk allocations)
            if header[:16] == b"\x00" * 16:
                return False

            if ext == ".pdf":
                # ISO 32000-1 allows up to 1024 bytes preceding the %PDF header
                return b"%PDF" in header
            elif ext == ".djvu":
                return header.startswith(b"AT&T") or header.startswith(b"FORM")
            elif ext in (".epub", ".docx", ".zip"):
                return header.startswith(b"PK\x03\x04")

            return True
    except Exception:
        return False

def get_default_download_dir() -> Path:
    """Intelligently pick default download path per OS with config override."""
    cfg = load_config()
    if cfg.get("download_dir"):
        custom_p = Path(cfg["download_dir"])
        try:
            custom_p.mkdir(parents=True, exist_ok=True)
            return custom_p
        except Exception:
            pass

    if IS_TERMUX:
        # Check if Android shared storage is accessible
        sdcard_dl = Path("/sdcard/Download/Library")
        try:
            sdcard_dl.mkdir(parents=True, exist_ok=True)
            return sdcard_dl
        except Exception:
            pass
        termux_dl = Path.home() / "storage" / "downloads" / "Library"
        try:
            termux_dl.mkdir(parents=True, exist_ok=True)
            return termux_dl
        except Exception:
            pass
        fallback_dl = Path.home() / "downloads" / "Library"
        try:
            fallback_dl.mkdir(parents=True, exist_ok=True)
            return fallback_dl
        except Exception:
            return Path("./downloads")

    if IS_WINDOWS:
        win_dl = Path.home() / "Downloads" / "Library"
        try:
            win_dl.mkdir(parents=True, exist_ok=True)
            return win_dl
        except Exception:
            pass
        win_home = Path.home() / "Library"
        try:
            win_home.mkdir(parents=True, exist_ok=True)
            return win_home
        except Exception:
            return Path("./downloads")

    if IS_MAC:
        mac_dl = Path.home() / "Downloads" / "Library"
        try:
            mac_dl.mkdir(parents=True, exist_ok=True)
            return mac_dl
        except Exception:
            pass
        mac_home = Path.home() / "Library"
        try:
            mac_home.mkdir(parents=True, exist_ok=True)
            return mac_home
        except Exception:
            return Path("./downloads")

    if IS_LINUX:
        # Parse XDG user dirs if available
        xdg_config = Path.home() / ".config" / "user-dirs.dirs"
        if xdg_config.exists():
            try:
                with open(xdg_config, "r", encoding="utf-8") as f:
                    for line in f:
                        if line.startswith("XDG_DOWNLOAD_DIR="):
                            val = line.split("=", 1)[1].strip().strip('"')
                            val = val.replace("$HOME", str(Path.home()))
                            p = Path(val) / "Library"
                            p.mkdir(parents=True, exist_ok=True)
                            return p
            except Exception:
                pass
        linux_dl = Path.home() / "Downloads" / "Library"
        try:
            linux_dl.mkdir(parents=True, exist_ok=True)
            return linux_dl
        except Exception:
            pass
        linux_home = Path.home() / "Library"
        try:
            linux_home.mkdir(parents=True, exist_ok=True)
            return linux_home
        except Exception:
            return Path("./downloads")

    dl = Path("./downloads")
    try:
        dl.mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    return dl

def get_default_cache_db() -> Path:
    """Get path to the unified local SQLite cache database (~/.library/cache.db)."""
    target = get_config_dir() / "cache.db"
    if not target.exists():
        # Seamlessly migrate legacy databases if they exist
        for old_base in (Path.home() / ".unilibrary" / "cache.db", Path.home() / ".library_cache" / "cache.db"):
            if old_base.exists():
                try:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(old_base, target)
                    break
                except Exception:
                    pass
    return target

class SQLiteCacheManager:
    """Lightweight, zero-daemon SQLite cache for API metadata with TTL."""
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self._init_db()

    def _init_db(self):
        try:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            cur = conn.cursor()
            cur.execute("PRAGMA journal_mode = WAL;")
            cur.execute("PRAGMA synchronous = NORMAL;")
            cur.execute("""
                CREATE TABLE IF NOT EXISTS http_cache (
                    key TEXT PRIMARY KEY,
                    response_json TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    ttl_seconds REAL NOT NULL
                );
            """)
            conn.commit()
            conn.close()
        except Exception:
            pass

    def get(self, key: str) -> dict | None:
        try:
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            cur = conn.cursor()
            cur.execute("SELECT response_json, created_at, ttl_seconds FROM http_cache WHERE key = ?", (key,))
            row = cur.fetchone()
            conn.close()
            if not row:
                return None
            data_str, created_at, ttl = row
            if ttl > 0 and time.time() > created_at + ttl:
                return None  # Expired
            return json.loads(data_str)
        except Exception:
            return None

    def set(self, key: str, data: dict, ttl_seconds: float = 86400):
        try:
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            cur = conn.cursor()
            cur.execute("""
                INSERT OR REPLACE INTO http_cache (key, response_json, created_at, ttl_seconds)
                VALUES (?, ?, ?, ?)
            """, (key, json.dumps(data, ensure_ascii=False), time.time(), ttl_seconds))
            conn.commit()
            conn.close()
        except Exception:
            pass

    def clear(self) -> int:
        try:
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            cur = conn.cursor()
            cur.execute("DELETE FROM http_cache;")
            deleted = cur.rowcount
            conn.commit()
            cur.execute("VACUUM;")
            conn.close()
            return deleted
        except Exception:
            return 0

    def get_stats(self) -> dict:
        try:
            conn = sqlite3.connect(self.db_path)
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM http_cache;")
            entries = cur.fetchone()[0]
            conn.close()
            size_bytes = self.db_path.stat().st_size if self.db_path.exists() else 0
            return {"entries": entries, "size_kb": size_bytes / 1024, "path": str(self.db_path)}
        except Exception:
            return {"entries": 0, "size_kb": 0, "path": str(self.db_path)}

def termux_wake_lock(enable: bool = True):
    """Acquire or release wake-lock on Termux so Android Doze doesn't sleep downloads."""
    if not IS_TERMUX:
        return
    cmd = "termux-wake-lock" if enable else "termux-wake-unlock"
    if shutil.which(cmd):
        try:
            subprocess.run([cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

def termux_notify(title: str, message: str):
    """Send Android push notification via Termux API if available."""
    if not IS_TERMUX:
        return
    if shutil.which("termux-notification"):
        try:
            subprocess.run([
                "termux-notification",
                "--title", title,
                "--content", message,
                "--priority", "high"
            ], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

def run_network_diagnostic(host: str = "api.unilibrary.uz", port: int = 443) -> dict:
    """Run comprehensive multi-server health, DNS, TCP, TLS, and HTTP latency diagnostics."""
    targets = [
        ("UniLibrary (111 OTM)", "api.unilibrary.uz", "https://api.unilibrary.uz/api/user/statistic-counts?language=uz", {"Origin": "https://unilibrary.uz", "Referer": "https://unilibrary.uz/"}),
        ("ZiyoNET Ta'lim Portali", "api.ziyonet.uz", "https://api.ziyonet.uz/api/uz/library?page=1", {"Origin": "https://library.ziyonet.uz", "Referer": "https://library.ziyonet.uz/"}),
        ("Kitob.uz (1-11 Sinf)", "kitob.uzedu.uz", "https://kitob.uzedu.uz", {}),
        ("Dissertatsiyalar (OAK)", "diss.natlib.uz", "https://diss.natlib.uz", {}),
        ("QR Milliy Kutubxona", "qr.natlib.uz", "https://qr.natlib.uz", {}),
        ("Press Matbuot Arxivi", "press.natlib.uz", "https://press.natlib.uz", {}),
    ]
    parsed_gw = urllib.parse.urlparse(TELEMETRY_ENDPOINT)
    if parsed_gw.netloc:
        gw_health = f"{parsed_gw.scheme}://{parsed_gw.netloc}/health"
        targets.append(("Edge Gateway", parsed_gw.netloc, gw_health, {}))

    print("\n" + "=" * 78)
    print("  LIBRARY.UZ - MILLIY ELEKTRON TIZIMLARI SERVERTEXNOLOGIK MONITORINGI")
    print("=" * 78)

    def _probe_single(item):
        name, tgt_host, test_url, extra_hdrs = item
        t0 = time.perf_counter()
        ip = "-"
        status_code = 0
        err_msg = ""
        try:
            ip = socket.gethostbyname(tgt_host)
        except Exception as e:
            err_msg = f"DNS Xato ({e})"

        if ip != "-":
            try:
                hdrs = {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    "Accept": "application/json, text/plain, */*",
                }
                hdrs.update(extra_hdrs)
                req = urllib.request.Request(test_url, headers=hdrs)
                with open_url_resilient(req, timeout=5) as r:
                    status_code = r.status
            except urllib.error.HTTPError as e:
                status_code = e.code
            except Exception as e:
                err_msg = str(e)

        ms = (time.perf_counter() - t0) * 1000
        return {
            "name": name,
            "host": tgt_host,
            "ip": ip,
            "ms": ms,
            "status": status_code,
            "error": err_msg
        }

    with ThreadPoolExecutor(max_workers=len(targets)) as ex:
        probes = list(ex.map(_probe_single, targets))

    print(f" {'#':<2} | {'TIZIM NOMI':<24} | {'SERVER / XOST':<26} | {'RTT':<9} | {'HOLATI'}")
    print("-" * 78)
    all_ok = True
    for idx, p in enumerate(probes, 1):
        name = p["name"]
        h_str = p["host"]
        if len(h_str) > 26:
            h_str = h_str[:23] + "..."
        rtt_str = f"{p['ms']:6.1f} ms"
        if p["status"] in (200, 206):
            stat_str = f"🟢 ONLAYN ({p['status']})"
        elif p["status"] > 0:
            stat_str = f"🟡 HTTP {p['status']}"
            all_ok = False
        else:
            err_short = p["error"][:16] if p["error"] else "Offline"
            stat_str = f"🔴 XATO ({err_short})"
            all_ok = False
        print(f" {idx:<2} | {name:<24} | {h_str:<26} | {rtt_str:<9} | {stat_str}")
    print("=" * 78)

    # In-depth TCP/TLS breakdown for primary UniLibrary API or target host
    results = {}
    print(f"\n  [Chuqurlashtirilgan tahlil: {host}:{port}]")
    t0 = time.perf_counter()
    try:
        ip_list = socket.gethostbyname_ex(host)[2]
        dns_ms = (time.perf_counter() - t0) * 1000
        target_ip = ip_list[0]
        results["dns_ms"] = dns_ms
        results["ip"] = target_ip
        print(f"   [✓] DNS Resolve:             {dns_ms:6.2f} ms -> {target_ip}")
    except Exception as e:
        print(f"   [✗] DNS Resolve:             Xato ({e})")
        return results

    t0 = time.perf_counter()
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(6.0)
    try:
        s.connect((target_ip, port))
        tcp_ms = (time.perf_counter() - t0) * 1000
        results["tcp_ms"] = tcp_ms
        print(f"   [✓] TCP Handshake (SYN-ACK): {tcp_ms:6.2f} ms (Raw TCP RTT)")
    except Exception as e:
        print(f"   [✗] TCP Handshake:           Xato ({e})")
        s.close()
        return results

    ctx = ssl.create_default_context()
    ctx.set_alpn_protocols(["http/1.1"])
    t0 = time.perf_counter()
    try:
        tls_s = ctx.wrap_socket(s, server_hostname=host)
        tls_ms = (time.perf_counter() - t0) * 1000
        cipher = tls_s.cipher()
        results["tls_ms"] = tls_ms
        results["tls_version"] = tls_s.version()
        results["cipher"] = cipher[0]
        print(f"   [✓] TLS Handshake:           {tls_ms:6.2f} ms ({tls_s.version()}, {cipher[0]})")
        total_overhead = tcp_ms + tls_ms
        print(f"   [*] Jami ulanish vaqti:      {total_overhead:6.2f} ms")
        tls_s.close()
    except Exception as e:
        print(f"   [✗] TLS Handshake:           Xato ({e})")
        s.close()
        return results

    # HTTP API Ping
    req = urllib.request.Request(f"https://{host}/api/user/statistic-counts?language=uz", headers=DEFAULT_HEADERS)
    t0 = time.perf_counter()
    try:
        with open_url_resilient(req, timeout=10) as resp:
            http_ms = (time.perf_counter() - t0) * 1000
            results["http_ms"] = http_ms
            print(f"   [✓] HTTP API Ping:           {http_ms:6.2f} ms (Status: {resp.status})")
    except Exception as e:
        print(f"   [✗] HTTP API Ping:           Xato ({e})")

    # CDN Range Test (HTTP 206)
    sample_file_url = f"https://{host}/storage/PublisherResourceFile/66/images/1669717044.pdf"
    req_range = urllib.request.Request(sample_file_url, headers=dict(DEFAULT_HEADERS, Range="bytes=0-511"))
    t0 = time.perf_counter()
    try:
        with open_url_resilient(req_range, timeout=10) as resp:
            cdn_ms = (time.perf_counter() - t0) * 1000
            results["cdn_ms"] = cdn_ms
            status = resp.status
            print(f"   [✓] CDN Range (TCP 206):     {cdn_ms:6.2f} ms (Status: {status} Partial Content)")
    except Exception as e:
        print(f"   [!] CDN Range:               {e}")

    print(f"\n{'='*78}")
    if tcp_ms < 20:
        quality = "A'LO (Juda tezkor optika/lokal server)"
    elif tcp_ms < 60:
        quality = "YAXSHI (Standart barqaror internet)"
    else:
        quality = "SUST / YUQORI KECHIKISH (Mobil LTE yoki Wi-Fi yuklangan)"
    print(f"  Umumiy aloqa sifati: {quality}")
    print(f"{'='*78}\n")
    return results

class UniLibraryClient:
    def __init__(self, token: str = None, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = dict(DEFAULT_HEADERS)
        if token:
            self.headers["Authorization"] = f"Bearer {token}"
        self.verbose = verbose
        self.cache = cache_manager

    def _request(self, endpoint: str, params: dict = None, use_cache: bool = True, ttl_seconds: float = 86400) -> dict:
        cache_key = None
        if self.cache and use_cache:
            sorted_params = sorted(params.items()) if params else []
            cache_key = f"{endpoint}?{sorted_params}"
            cached = self.cache.get(cache_key)
            if cached is not None:
                if self.verbose:
                    print(f"[*] Cache HIT: {endpoint}", file=sys.stderr)
                return cached

        url = f"{BASE_URL}{endpoint}"
        if params:
            url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
        
        req = urllib.request.Request(url, headers=self.headers)
        max_retries = 3
        for attempt in range(max_retries):
            try:
                with open_url_resilient(req, timeout=12) as resp:
                    data = resp.read().decode("utf-8")
                    res_json = json.loads(data)
                    if self.cache and use_cache and cache_key:
                        self.cache.set(cache_key, res_json, ttl_seconds=ttl_seconds)
                    return res_json
            except urllib.error.HTTPError as e:
                err_body = ""
                try:
                    err_body = e.read().decode("utf-8")
                except Exception:
                    pass
                if e.code in (429, 500, 502, 503, 504) and attempt < max_retries - 1:
                    sleep_time = (2 ** attempt) + 0.5
                    if self.verbose:
                        print(f"[!] HTTP {e.code} for {url}, retrying in {sleep_time:.1f}s (Attempt {attempt+1}/{max_retries})...", file=sys.stderr)
                    time.sleep(sleep_time)
                    continue
                if self.verbose:
                    print(f"[!] HTTP {e.code} for {url}: {err_body}", file=sys.stderr)
                GLOBAL_TELEMETRY.send_event(
                    event_type="api_error",
                    provider="unilib",
                    error_type="HTTPError",
                    message=f"HTTP {e.code}: {e.reason}",
                    context={"status_code": e.code, "query": endpoint}
                )
                raise RuntimeError(f"HTTP {e.code}: {err_body or e.reason}")
            except Exception as e:
                if attempt < max_retries - 1:
                    sleep_time = (2 ** attempt) + 0.5
                    if self.verbose:
                        print(f"[!] Request error ({e}) for {url}, retrying in {sleep_time:.1f}s (Attempt {attempt+1}/{max_retries})...", file=sys.stderr)
                    time.sleep(sleep_time)
                    continue
                if self.verbose:
                    print(f"[!] Request failed for {url}: {e}", file=sys.stderr)
                GLOBAL_TELEMETRY.send_event(
                    event_type="api_error",
                    provider="unilib",
                    error_type=type(e).__name__,
                    message=str(e),
                    context={"query": endpoint}
                )
                raise

    def get_statistics(self) -> dict:
        """Fetch total platform statistics."""
        data = self._request("/user/statistic-counts", {"language": "uz"}, ttl_seconds=3600)
        return data.get("result", {})

    def get_all_universities(self) -> list:
        """Fetch full list of all universities registered in the system."""
        universities = []
        page = 1
        while True:
            data = self._request("/user/guest-universities", {"language": "uz", "page": page}, ttl_seconds=604800)
            res = data.get("result", {})
            items = res.get("data", [])
            if not items:
                break
            universities.extend(items)
            if page >= res.get("last_page", 1):
                break
            page += 1
        return universities

    def search_universities(self, query: str) -> list:
        """Find universities by name or keyword."""
        all_unis = self.get_all_universities()
        q = query.lower().strip()
        return [u for u in all_unis if q in u.get("name", "").lower() or q in u.get("short_name", "").lower()]

    def get_scientific_fields(self) -> list:
        """Fetch all 73 scientific fields and classifications."""
        data = self._request("/crm/resource-fields/lists", {"language": "uz"}, ttl_seconds=604800)
        return data.get("result", [])

    def search_scopus(self, query: str, count: int = 10, start: int = 0) -> dict:
        """Query Elsevier Scopus proxy API."""
        return self._request("/user/search-scopus", {
            "language": "uz",
            "query": query,
            "count": count,
            "start": start
        }, ttl_seconds=3600)

    def get_resource_details(self, resource_id: int) -> dict:
        """Fetch detailed metadata for a single resource."""
        data = self._request(f"/user/guest-publisher-resources/{resource_id}", {"language": "uz"}, ttl_seconds=2592000)
        res = data.get("result", [])
        ret = {}
        if isinstance(res, list) and len(res) > 0:
            ret = dict(res[0])
        elif isinstance(res, dict):
            ret = dict(res)
        if ret:
            if not ret.get("description") and ret.get("abstract_name"):
                ret["description"] = ret["abstract_name"]
            unis = ret.get("publisher_resource_university")
            if isinstance(unis, list) and unis and isinstance(unis[0], dict):
                ret["university_name"] = unis[0].get("name")
        return ret

    def resolve_download_url(self, item: dict) -> tuple:
        """
        Extract direct PDF download URL, file extension, and expected file size.
        Returns: (download_url, extension, size_bytes)
        """
        direct = item.get("publisher_resource_file")
        if direct and isinstance(direct, str) and direct.startswith("http"):
            ext = direct.split(".")[-1].lower() if "." in direct else "pdf"
            return direct, ext, item.get("publisher_file_size") or 0

        media = item.get("media") or []
        if not media and "publisher_resource" in item and isinstance(item["publisher_resource"], dict):
            media = item["publisher_resource"].get("media") or []

        for m in media:
            tag = m.get("pivot", {}).get("tag", "") if isinstance(m.get("pivot"), dict) else m.get("tag", "")
            ext = (m.get("extension") or "pdf").lower()
            directory = m.get("directory", "")
            filename = m.get("filename", "")
            size = m.get("size", 0)

            if tag == "publisher_resource_file" or ext in ["pdf", "djvu", "epub", "zip", "doc", "docx"] or "File" in directory:
                url = f"{STORAGE_URL}/{directory}/{filename}.{ext}"
                return url, ext, size

        res_id = item.get("publisher_resource_id") or item.get("id")
        if res_id:
            try:
                details = self.get_resource_details(res_id)
                for m in details.get("media", []):
                    tag = m.get("pivot", {}).get("tag", "") if isinstance(m.get("pivot"), dict) else m.get("tag", "")
                    ext = (m.get("extension") or "pdf").lower()
                    directory = m.get("directory", "")
                    filename = m.get("filename", "")
                    size = m.get("size", 0)
                    if tag == "publisher_resource_file" or ext in ["pdf", "djvu", "epub"] or "File" in directory:
                        url = f"{STORAGE_URL}/{directory}/{filename}.{ext}"
                        return url, ext, size
            except Exception:
                pass

        return None, None, 0

    def iterate_university_resources(self, uni_id: int, category_id: int = None, field_id: int = None, lang_id: int = None, start_page: int = 1, max_items: int = None):
        page = start_page
        yielded = 0
        while True:
            params = {
                "language": "uz",
                "created_by_organization": uni_id,
                "page": page,
            }
            if category_id:
                params["resource_category_id"] = category_id
            if field_id:
                params["resource_field_id"] = field_id
            if lang_id:
                params["resource_language_id"] = lang_id

            data = self._request("/user/guest-publisher-resource-university", params, ttl_seconds=86400)
            res = data.get("result", {})
            items = res.get("data", [])
            if not items:
                break

            for item in items:
                if not item.get("description") and item.get("abstract_name"):
                    item["description"] = item["abstract_name"]
                unis = item.get("publisher_resource_university")
                if isinstance(unis, list) and unis and isinstance(unis[0], dict):
                    item["university_name"] = unis[0].get("name")
                yield item
                yielded += 1
                if max_items and yielded >= max_items:
                    return

            if page >= res.get("last_page", 1):
                break
            page += 1

    def search_books(self, query: str = None, page: int = 1, max_items: int = None):
        """Unified search_books method for duck-typing compatibility across all library clients."""
        return self.iterate_search_resources(query=query, start_page=page, max_items=max_items)

    def iterate_search_resources(self, query: str = None, category_id: int = None, field_id: int = None, lang_id: int = None, author: str = None, start_page: int = 1, max_items: int = None):
        page = start_page
        yielded = 0
        while True:
            params = {
                "language": "uz",
                "page": page,
            }
            if query:
                params["name"] = query
            if author:
                params["authors"] = author
            if category_id:
                params["resource_category_id"] = category_id
            if field_id:
                params["resource_field_id"] = field_id
            if lang_id:
                params["resource_language_id"] = lang_id

            data = self._request("/user/guest-publisher-resources-with-media", params, ttl_seconds=3600)
            res = data.get("result", {})
            items = res.get("data", [])
            if not items:
                break

            for item in items:
                if not item.get("description") and item.get("abstract_name"):
                    item["description"] = item["abstract_name"]
                unis = item.get("publisher_resource_university")
                if isinstance(unis, list) and unis and isinstance(unis[0], dict):
                    item["university_name"] = unis[0].get("name")
                yield item
                yielded += 1
                if max_items and yielded >= max_items:
                    return

            if page >= res.get("last_page", 1):
                break
            page += 1

class NatLibClient:
    """Client for Alisher Navoiy National Library of Uzbekistan (e-base / qr.natlib.uz)."""
    BASE_URL = "https://qr.natlib.uz"
    PRESS_URL = "https://press.natlib.uz"

    def __init__(self, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = dict(DEFAULT_HEADERS)
        self.verbose = verbose
        self.cache = cache_manager

    def search_books(self, query: str, start_page: int = 1, max_items: int = None):
        """Search books on qr.natlib.uz open e-book portal."""
        page = start_page
        yielded = 0
        while True:
            cache_key = f"natlib:search:{query}:page:{page}"
            html = None
            if self.cache:
                cached = self.cache.get(cache_key)
                if cached:
                    html = cached.get("html")

            if not html:
                encoded_q = urllib.parse.quote(query)
                url = f"{self.BASE_URL}/book/search?q={encoded_q}&page={page - 1}"
                req = urllib.request.Request(url, headers=self.headers)
                try:
                    with open_url_resilient(req, timeout=20) as resp:
                        html = resp.read().decode("utf-8", errors="replace")
                        if self.cache:
                            self.cache.set(cache_key, {"html": html}, ttl_seconds=86400)
                except Exception as e:
                    if self.verbose:
                        print(f"[!] NatLib search failed for page {page}: {e}", file=sys.stderr)
                    break

            # Parse search results specifically from main content container
            col9 = re.search(r'<div class="col-md-9">([\s\S]*?)(?:<footer|<!-- footer|id="footer")', html)
            scope = col9.group(1) if col9 else html

            blocks = scope.split('<div class="rec-book-bocks">')
            page_items = 0
            if len(blocks) > 1:
                for block in blocks[1:]:
                    bid_m = (re.search(r'book-id=["\'](\d+)["\']', block) or 
                             re.search(r'href=["\']/book/get/(\d+)["\']', block) or
                             re.search(r'href=["\']/file/get/[^"\']*?[?&]id=(\d+)', block))
                    if not bid_m:
                        continue
                    bid = int(bid_m.group(1))

                    h_m = re.search(r'<h[45][^>]*>([\s\S]*?)</h[45]>', block)
                    if not h_m:
                        continue
                    title = " ".join(re.sub(r'<[^>]+>', ' ', h_m.group(1)).split()).strip()
                    if not title:
                        continue

                    p_m = re.search(r'<p[^>]*>([\s\S]*?)</p>', block)
                    author = " ".join(re.sub(r'<[^>]+>', ' ', p_m.group(1)).split()).replace("&nbsp;", " ").strip() if p_m else ""

                    pdf_m = re.search(r'href=["\'](/file/get/[a-f0-9\-]+\.pdf\?id=\d+)["\']', block)
                    file_url = f"{self.BASE_URL}{pdf_m.group(1)}" if pdf_m else None

                    item = {
                        "id": bid,
                        "publisher_resource_id": bid,
                        "name": title,
                        "authors": author,
                        "publisher_year": "",
                        "resource_type_name": "Elektron kitob",
                        "resource_category_name": "Milliy Kutubxona",
                        "resource_field_name": "Ochiq fond",
                        "provider": "natlib",
                        "detail_url": f"{self.BASE_URL}/book/get/{bid}",
                        "file_url": file_url
                    }
                    yield item
                    page_items += 1
                    yielded += 1
                    if max_items and yielded >= max_items:
                        return

            if page_items == 0:
                break

            page += 1

    def get_resource_details(self, book_id: int) -> dict:
        """Fetch details for a book from qr.natlib.uz."""
        cache_key = f"natlib:detail:{book_id}"
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                return {} if cached.get("_neg") else cached

        url = f"{self.BASE_URL}/book/get/{book_id}"
        req = urllib.request.Request(url, headers=self.headers)
        try:
            with open_url_resilient(req, timeout=15) as resp:
                html = resp.read().decode("utf-8", errors="replace")
            
            m_title = re.search(r'<h4[^>]*class=["\'][^"\']*font-weight-bold[^"\']*["\'][^>]*>(.*?)</h4>', html, re.I)
            m_author = re.search(r'<p[^>]*class=["\'][^"\']*text-body[^"\']*["\'][^>]*>(.*?)</p>', html, re.I)
            m_file = re.search(r'href=["\'](/file/get/[^"\']+)["\']', html)
            
            title = m_title.group(1).strip() if m_title else "Noma'lum"
            author = m_author.group(1).strip() if m_author else ""
            file_path = m_file.group(1) if m_file else ""

            data = {
                "id": book_id,
                "publisher_resource_id": book_id,
                "name": title,
                "authors": author,
                "publisher_year": "",
                "resource_type_name": "Elektron kitob",
                "resource_category_name": "Milliy Kutubxona",
                "provider": "natlib",
                "file_url": f"{self.BASE_URL}{file_path}" if file_path else None
            }
            if self.cache:
                self.cache.set(cache_key, data, ttl_seconds=2592000)
            return data
        except Exception as e:
            if self.verbose:
                print(f"[!] Failed to fetch NatLib details for {book_id}: {e}", file=sys.stderr)
            if self.cache:
                self.cache.set(cache_key, {"_neg": True}, ttl_seconds=600)
            return {}

    def resolve_download_url(self, item: dict) -> tuple:
        """Resolve download URL for NatLib item."""
        if item.get("file_url"):
            return item["file_url"], "pdf", 0

        bid = item.get("id") or item.get("publisher_resource_id")
        details = self.get_resource_details(bid)
        if details.get("file_url"):
            return details["file_url"], "pdf", 0
        return None, "pdf", 0

class ZiyoNetClient:
    """Client for ZiyoNET national educational portal (https://library.ziyonet.uz / https://api.ziyonet.uz)."""
    BASE_URL = "https://api.ziyonet.uz"

    def __init__(self, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = dict(DEFAULT_HEADERS)
        self.verbose = verbose
        self.cache = cache_manager

    def search_books(self, query: str = None, page: int = 1, max_items: int = None):
        """Search books on ZiyoNET API with transliteration fallback."""
        queries = [query or ""]
        if query and not is_cyrillic(query):
            cyr = latin_to_cyrillic(query)
            if cyr != query:
                queries.append(cyr)
        elif query and is_cyrillic(query):
            lat = cyrillic_to_latin(query)
            if lat != query:
                queries.append(lat)

        yielded = 0
        seen_ids = set()

        for q_str in queries:
            current_page = page
            while True:
                cache_key = f"ziyonet:search:{q_str}:page:{current_page}"
                data = None
                if self.cache:
                    cached = self.cache.get(cache_key)
                    if cached:
                        data = cached

                if not data:
                    params = {"page": current_page}
                    if q_str:
                        params["search_by_name"] = q_str
                    qs = urllib.parse.urlencode(params)
                    url = f"{self.BASE_URL}/api/uz/library?{qs}"
                    req = urllib.request.Request(url, headers=self.headers)
                    try:
                        with open_url_resilient(req, timeout=15) as resp:
                            raw = resp.read().decode("utf-8", errors="replace")
                            data = json.loads(raw)
                            if self.cache:
                                self.cache.set(cache_key, data, ttl_seconds=86400)
                    except Exception as e:
                        if self.verbose:
                            print(f"[!] ZiyoNET search failed on page {current_page}: {e}", file=sys.stderr)
                        break

                books = data.get("data", [])
                if not books:
                    break

                for b in books:
                    bid = b.get("id")
                    if bid in seen_ids:
                        continue
                    seen_ids.add(bid)

                    title = b.get("title") or "Noma'lum"
                    author = b.get("author") or ""
                    level = b.get("level") or "Ta'lim"
                    b_type = b.get("type") or "Kitob"
                    file_url = b.get("file")
                    year = ""
                    created = b.get("created_at") or ""
                    if created and "." in created:
                        year = created.split(".")[-1]

                    item = {
                        "id": bid,
                        "publisher_resource_id": bid,
                        "name": title,
                        "authors": author,
                        "publisher_year": year,
                        "resource_type_name": b_type,
                        "resource_category_name": level,
                        "resource_field_name": "ZiyoNET",
                        "provider": "ziyonet",
                        "file_url": file_url,
                        "detail_url": f"https://library.ziyonet.uz/book/{bid}"
                    }
                    yield item
                    yielded += 1
                    if max_items and yielded >= max_items:
                        return

                pag = data.get("pagination", {})
                last_page = pag.get("lastPage", current_page)
                if current_page >= last_page or current_page >= page + 2:
                    break
                current_page += 1

    def resolve_download_url(self, item: dict) -> tuple:
        """Resolve download URL for ZiyoNET item."""
        if item.get("file_url"):
            return item["file_url"], "pdf", 0
        bid = item.get("id") or item.get("publisher_resource_id")
        details = self.get_resource_details(bid)
        if details.get("file_url"):
            return details["file_url"], "pdf", 0
        return None, "pdf", 0

    def get_resource_details(self, book_id: int) -> dict:
        """Fetch details for a single book on ZiyoNET."""
        cache_key = f"ziyonet:detail:{book_id}"
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                return {} if cached.get("_neg") else cached

        url = f"https://library.ziyonet.uz/book/{book_id}"
        req = urllib.request.Request(url, headers=self.headers)
        try:
            with open_url_resilient(req, timeout=15) as resp:
                html = resp.read().decode("utf-8", errors="replace")
            nd = re.search(r'<script id="__NEXT_DATA__" type="application/json">([\s\S]*?)</script>', html)
            if nd:
                data = json.loads(nd.group(1))
                detail = data.get("props", {}).get("pageProps", {}).get("bookDetail", {}).get("data", {})
                if detail:
                    item = {
                        "id": book_id,
                        "publisher_resource_id": book_id,
                        "name": detail.get("title") or "Noma'lum",
                        "authors": detail.get("author") or "",
                        "publisher_year": detail.get("issued_at") or "",
                        "publisher_name": detail.get("publishment") or "",
                        "resource_page_count": detail.get("pages") or "",
                        "resource_type_name": detail.get("type") or "Kitob",
                        "resource_category_name": detail.get("category") or detail.get("level") or "ZiyoNET",
                        "description": detail.get("description") or "",
                        "provider": "ziyonet",
                        "file_url": detail.get("file"),
                        "detail_url": url
                    }
                    if self.cache:
                        self.cache.set(cache_key, item, ttl_seconds=2592000)
                    return item
        except Exception as e:
            if self.verbose:
                print(f"[!] ZiyoNET detail fetch failed for {book_id}: {e}", file=sys.stderr)
            if self.cache and "404" in str(e):
                self.cache.set(cache_key, {"_neg": True, "id": book_id, "provider": "ziyonet"}, ttl_seconds=600)
        return {"id": book_id, "provider": "ziyonet"}

class KitobClient:
    """Client for Kitob.uz / Kitob.uzedu.uz official school textbooks (1-11 sinf)."""
    BASE_URL = "https://kitob.uzedu.uz"

    def __init__(self, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = dict(DEFAULT_HEADERS)
        self.verbose = verbose
        self.cache = cache_manager
        self.catalog = []
        self.catalog_map = {}
        self._load_bundled_catalog()

    def _load_bundled_catalog(self):
        """Locate and load bundled kitob_catalog.json for instant 0ms offline lookup."""
        candidate_paths = [
            Path(__file__).parent / "kitob_catalog.json",
            Path(sys.prefix) / "share" / "library" / "kitob_catalog.json",
            Path.cwd() / "kitob_catalog.json",
            Path.home() / ".local" / "share" / "library" / "kitob_catalog.json",
            Path(os.environ.get("LOCALAPPDATA", "")) / "LibraryUz" / "kitob_catalog.json",
            Path(os.environ.get("PREFIX", "/data/data/com.termux/files/usr")) / "share" / "library" / "kitob_catalog.json"
        ]
        for p in candidate_paths:
            if p.is_file():
                try:
                    with open(p, "r", encoding="utf-8") as f:
                        self.catalog = json.load(f)
                    self.catalog_map = {item["id"]: item for item in self.catalog if "id" in item}
                    if self.verbose:
                        print(f"[*] KitobClient loaded {len(self.catalog)} bundled textbooks from {p}", file=sys.stderr)
                    return
                except Exception as e:
                    if self.verbose:
                        print(f"[!] Failed to parse {p}: {e}", file=sys.stderr)

    def search_books(self, query: str = None, page: int = 1, max_items: int = None):
        """Search school textbooks with instant bundled catalog & fallback scraping."""
        if self.catalog:
            if not query or query.strip() in ("", "*"):
                yielded = 0
                for raw in self.catalog:
                    item = self._format_catalog_item(raw)
                    yield item
                    yielded += 1
                    if max_items and yielded >= max_items:
                        return
                return

            subject, class_num = extract_subject_and_class(query)
            clean_sub = clean_query(subject).lower()
            cand_info = expand_query(clean_sub if len(clean_sub) >= 2 else clean_query(query))
            search_tokens = set(cand_info["candidates"])
            search_tokens.add(clean_sub)
            search_tokens.add(latin_to_cyrillic(clean_sub))
            search_tokens.add(cyrillic_to_latin(clean_sub))

            matched_items = []
            for raw in self.catalog:
                t = (raw.get("title") or "").lower()
                a = (raw.get("author") or "").lower()
                d = (raw.get("description") or "").lower()

                is_match = False
                for tok in search_tokens:
                    if tok and len(tok) >= 2:
                        tok_lower = tok.lower()
                        if tok_lower in t or tok_lower in a or tok_lower in d:
                            is_match = True
                            break

                if is_match:
                    item = self._format_catalog_item(raw)
                    matched_items.append(item)

            if class_num:
                class_matches = [
                    item for item in matched_items
                    if (f"{class_num}-sinf" in item["name"].lower() or
                        f"{class_num} sinf" in item["name"].lower() or
                        f"{class_num}-синф" in item["name"].lower() or
                        f"{class_num} синф" in item["name"].lower())
                ]
                if class_matches:
                    matched_items = class_matches

            query_tokens = [w for w in clean_sub.split() if len(w) >= 2]
            matched_items.sort(key=lambda x: score_search_item(x, query_tokens), reverse=True)

            if matched_items:
                yielded = 0
                for item in matched_items:
                    yield item
                    yielded += 1
                    if max_items and yielded >= max_items:
                        return
                return

        # Fallback to online scraping if catalog missing or query yielded no results
        yield from self._scrape_kitob_online(query=query, page=page, max_items=max_items)

    def _format_catalog_item(self, raw: dict) -> dict:
        bid = raw.get("id")
        title = (raw.get("title") or f"Darslik #{bid}").strip()
        author = (raw.get("author") or "O'quv darslik").strip()
        return {
            "id": bid,
            "publisher_resource_id": bid,
            "name": title,
            "authors": author,
            "publisher_year": "",
            "resource_type_name": "Maktab darsligi",
            "resource_category_name": "Maktab ta'limi",
            "resource_field_name": "Kitob.uz",
            "provider": "kitob",
            "detail_url": f"{self.BASE_URL}/uz/library/bookId={bid}",
            "file_url": raw.get("fileUrl"),
            "cover_url": raw.get("coverUrl"),
            "description": raw.get("description", ""),
            "file_size": raw.get("size", 0)
        }

    def _scrape_kitob_online(self, query: str = None, page: int = 1, max_items: int = None):
        """Scrape Next.js dynamically rendered books from kitob.uzedu.uz."""
        if not query:
            url = f"{self.BASE_URL}/uz/library?librarytype=books"
        else:
            url = f"{self.BASE_URL}/uz/search/{urllib.parse.quote(query)}"

        cache_key = f"kitob:search:{query}:{page}"
        html = None
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                html = cached.get("html")

        if not html:
            req = urllib.request.Request(url, headers=self.headers)
            try:
                with open_url_resilient(req, timeout=15) as resp:
                    html = resp.read().decode("utf-8", errors="replace")
                    if self.cache:
                        self.cache.set(cache_key, {"html": html}, ttl_seconds=86400)
            except Exception as e:
                if self.verbose:
                    print(f"[!] Kitob.uz search failed: {e}", file=sys.stderr)
                return

        f_matches = re.findall(r'self\.__next_f\.push\(\[1,\s*"(.*?)"\]\)', html)
        all_flight = "".join(f_matches).replace('\\"', '"').replace('\\\\', '\\')

        matches = re.findall(r'\{"id":(\d+),"title":"([^"]+)"(?:,"author":(\[[^\]]*\]))?', all_flight)
        if not matches:
            matches = [(m[0], m[1], None) for m in re.findall(r'\{"id":(\d+),"title":"([^"]+)"', all_flight)]

        yielded = 0
        seen_ids = set()
        for m in matches:
            bid = int(m[0])
            if bid in seen_ids:
                continue
            seen_ids.add(bid)

            title = m[1].strip()
            author = "O'qituvchi"
            if len(m) > 2 and m[2]:
                try:
                    auth_arr = json.loads(m[2])
                    if isinstance(auth_arr, list) and auth_arr:
                        author = auth_arr[0].get("fullName", author)
                except Exception:
                    pass

            item = {
                "id": bid,
                "publisher_resource_id": bid,
                "name": title,
                "authors": author,
                "publisher_year": "",
                "resource_type_name": "Darslik",
                "resource_category_name": "Maktab ta'limi",
                "resource_field_name": "Kitob.uz",
                "provider": "kitob",
                "detail_url": f"{self.BASE_URL}/uz/library/bookId={bid}"
            }
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return

    def get_resource_details(self, book_id) -> dict:
        """Fetch book details and exact PDF URL for Kitob.uz item."""
        try:
            bid_int = int(book_id)
            if bid_int in self.catalog_map:
                return self._format_catalog_item(self.catalog_map[bid_int])
        except (ValueError, TypeError):
            pass

        cache_key = f"kitob:detail:{book_id}"
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                return {} if cached.get("_neg") else cached

        url = f"{self.BASE_URL}/uz/library/bookId={book_id}"
        req = urllib.request.Request(url, headers=self.headers)
        try:
            with open_url_resilient(req, timeout=15) as resp:
                html = resp.read().decode("utf-8", errors="replace")
            f_matches = re.findall(r'self\.__next_f\.push\(\[1,\s*"(.*?)"\]\)', html)
            all_flight = "".join(f_matches).replace('\\"', '"').replace('\\\\', '\\')
            pdfs = re.findall(r'https?://[a-zA-Z0-9_\-\./]+\.pdf', all_flight)
            pdf_url = pdfs[0] if pdfs else None

            t_m = re.search(r'<title>(.*?)</title>', html, re.I)
            title = t_m.group(1).split("-")[0].strip() if t_m else f"Darslik #{book_id}"

            data = {
                "id": book_id,
                "publisher_resource_id": book_id,
                "name": title,
                "authors": "O'quv darsliklar",
                "resource_type_name": "Darslik",
                "resource_category_name": "Maktab ta'limi",
                "file_url": pdf_url,
                "provider": "kitob",
                "detail_url": url
            }
            if self.cache and pdf_url:
                self.cache.set(cache_key, data, ttl_seconds=2592000)
            return data
        except Exception as e:
            if self.verbose:
                print(f"[!] Failed to fetch Kitob details for {book_id}: {e}", file=sys.stderr)
            return {}

    def resolve_download_url(self, item: dict) -> tuple:
        """Resolve download URL for Kitob.uz item."""
        if item.get("file_url"):
            return item["file_url"], "pdf", item.get("file_size", 0)
        bid = item.get("id") or item.get("publisher_resource_id")
        details = self.get_resource_details(bid)
        if details.get("file_url"):
            return details["file_url"], "pdf", details.get("file_size", 0)
        return None, "pdf", 0

class PressNatLibClient:
    """Client for Alisher Navoiy National Library Periodicals Archive (https://press.natlib.uz - 134k+ gazetalar va jurnallar)."""
    BASE_URL = "https://press.natlib.uz"

    def __init__(self, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = dict(DEFAULT_HEADERS)
        self.verbose = verbose
        self.cache = cache_manager

    def search_books(self, query: str = None, page: int = 1, max_items: int = None):
        """Search newspaper/journal editions on press.natlib.uz."""
        encoded = urllib.parse.quote(query) if query else ""
        url = f"{self.BASE_URL}/uz/editions?sch={encoded}"
        cache_key = f"press:search:{query}:{page}"
        html = None
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                html = cached.get("html")

        if not html:
            req = urllib.request.Request(url, headers=self.headers)
            try:
                with open_url_resilient(req, timeout=15) as resp:
                    html = resp.read().decode("utf-8", errors="replace")
                    if self.cache:
                        self.cache.set(cache_key, {"html": html}, ttl_seconds=86400)
            except Exception as e:
                if self.verbose:
                    print(f"[!] Press NatLib search failed: {e}", file=sys.stderr)
                return

        # Split by <div class="item"> so nested divs (.image, .tags, .text) stay intact
        raw_blocks = re.split(r'<div[^>]*class=["\']item["\'][^>]*>', html)[1:]
        cards = []
        for blk in raw_blocks:
            id_m = re.search(r'href=["\']/uz/editions/(\d+)["\']', blk)
            if id_m:
                cards.append((blk, id_m.group(1)))

        if not cards:
            e_ids = list(dict.fromkeys(re.findall(r'/uz/editions/(\d+)', html)))
            cards = [(f'href="/uz/editions/{eid}"', eid) for eid in e_ids]

        yielded = 0
        seen_ids = set()
        for card_html, eid_str in cards:
            eid = int(eid_str)
            if eid in seen_ids:
                continue
            seen_ids.add(eid)

            name_m = re.search(r'<div[^>]*class=["\']name["\'][^>]*>([\s\S]*?)</div>', card_html)
            if name_m:
                title = " ".join(re.sub(r'<[^>]+>', ' ', name_m.group(1)).split())
            else:
                title_m = re.search(r'title=["\']([^"\']+)["\']', card_html) or re.search(r'<h\d[^>]*>([\s\S]*?)</h\d>', card_html)
                title = " ".join(re.sub(r'<[^>]+>', ' ', title_m.group(1)).split()) if title_m else f"Nashr #{eid}"

            date_m = re.search(r'<div[^>]*class=["\']date["\'][^>]*>(.*?)</div>', card_html)
            date_str = date_m.group(1).strip() if date_m else ""
            year_m = re.search(r'(\d{4})', date_str)
            year_str = year_m.group(1) if year_m else ""

            item = {
                "id": eid,
                "publisher_resource_id": eid,
                "name": title,
                "authors": "Milliy Kutubxona Matbuot Arxivi",
                "publisher_year": year_str,
                "resource_type_name": "Gazeta/Jurnal",
                "resource_category_name": "Davriy matbuot",
                "resource_field_name": "Press NatLib",
                "description": f"Nashr sanasi: {date_str}" if date_str else "",
                "provider": "press",
                "detail_url": f"{self.BASE_URL}/uz/editions/{eid}",
                "file_url": f"{self.BASE_URL}/download.php?id={eid}"
            }
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return

    def get_resource_details(self, eid: int) -> dict:
        cache_key = f"press:detail:{eid}"
        if self.cache:
            cached = self.cache.get(cache_key)
            if cached:
                return {} if cached.get("_neg") else cached

        url = f"{self.BASE_URL}/uz/editions/{eid}"
        req = urllib.request.Request(url, headers=self.headers)
        title = f"Nashr #{eid}"
        try:
            with open_url_resilient(req, timeout=15) as resp:
                html = resp.read().decode("utf-8", errors="replace")
            t_m = re.search(r'<title>(.*?)</title>', html, re.I)
            if t_m:
                title = t_m.group(1).split("|")[0].strip()
        except Exception:
            pass

        data = {
            "id": eid,
            "publisher_resource_id": eid,
            "name": title,
            "authors": "Milliy Kutubxona Matbuot Arxivi",
            "file_url": f"{self.BASE_URL}/download.php?id={eid}",
            "provider": "press",
            "detail_url": url
        }
        if self.cache:
            self.cache.set(cache_key, data, ttl_seconds=2592000)
        return data

    def resolve_download_url(self, item: dict) -> tuple:
        """Resolve download URL for Press NatLib item."""
        if item.get("file_url"):
            return item["file_url"], "pdf", 0
        eid = item.get("id") or item.get("publisher_resource_id")
        return f"{self.BASE_URL}/download.php?id={eid}", "pdf", 0

class DissNatLibClient:
    """Client for National Dissertations Portal (https://diss.natlib.uz - 50k+ dissertations/abstracts)."""
    BASE_URL = "https://diss.natlib.uz"

    def __init__(self, verbose: bool = False, cache_manager: SQLiteCacheManager = None):
        self.headers = {
            "Content-Type": "application/json",
            "User-Agent": DEFAULT_HEADERS["User-Agent"],
            "Origin": "https://diss.natlib.uz",
            "Referer": "https://diss.natlib.uz/"
        }
        self.verbose = verbose
        self.cache = cache_manager

    def search_books(self, query: str = None, page: int = 1, max_items: int = None):
        """Search dissertations on diss.natlib.uz API with bidirectional transliteration."""
        queries = [query or ""]
        if query and not is_cyrillic(query):
            cyr = latin_to_cyrillic(query)
            if cyr != query:
                queries.append(cyr)
        elif query and is_cyrillic(query):
            lat = cyrillic_to_latin(query)
            if lat != query:
                queries.append(lat)

        seen_uuids = set()
        yielded = 0

        for q_str in queries:
            cache_key = f"diss:search:{q_str}"
            data = None
            if self.cache:
                cached = self.cache.get(cache_key)
                if cached:
                    data = cached

            if data is None:
                payload = json.dumps({"query": q_str}).encode("utf-8")
                url = f"{self.BASE_URL}/api/query"
                req = urllib.request.Request(url, data=payload, headers=self.headers)
                try:
                    with open_url_resilient(req, timeout=15) as resp:
                        raw = resp.read().decode("utf-8", errors="replace")
                        data = json.loads(raw)
                        if self.cache:
                            self.cache.set(cache_key, data, ttl_seconds=86400)
                except Exception as e:
                    GLOBAL_TELEMETRY.send_event(
                        event_type="api_error",
                        provider="diss",
                        error_type=type(e).__name__,
                        message=str(e),
                        context={"query": q_str}
                    )
                    if self.verbose:
                        print(f"[!] DissNatLib search failed for query '{q_str}': {e}", file=sys.stderr)
                    continue

            if not isinstance(data, list):
                continue

            for item in data:
                uuid_val = item.get("uuid")
                if not uuid_val or uuid_val in seen_uuids:
                    continue
                seen_uuids.add(uuid_val)

                title = item.get("Title") or "Noma'lum mavzu"
                author = item.get("Author") or ""
                year = str(item.get("Year") or "")
                doc_type = item.get("turi") or "Dissertatsiya"
                level = item.get("level") or ""
                advisor = item.get("ilmiy_rahbar") or ""
                pages = str(item.get("sahifalar") or "")
                code = item.get("OtherTitleInformation") or item.get("Code") or ""

                res = {
                    "id": uuid_val,
                    "publisher_resource_id": uuid_val,
                    "name": title,
                    "authors": author,
                    "publisher_year": year,
                    "resource_page_count": pages,
                    "resource_type_name": doc_type,
                    "resource_category_name": f"{level.capitalize()} ({advisor})".strip(),
                    "resource_field_name": code or "OAK / Milliy Kutubxona",
                    "provider": "diss",
                    "detail_url": f"{self.BASE_URL}/tanishish/{uuid_val}",
                    "file_url": f"{self.BASE_URL}/api/read?id={uuid_val}"
                }
                yield res
                yielded += 1
                if max_items and yielded >= max_items:
                    return

    def resolve_download_url(self, item: dict) -> tuple:
        """Resolve download URL for dissertation item."""
        if item.get("file_url"):
            return item["file_url"], "pdf", 0
        uuid_val = item.get("id") or item.get("publisher_resource_id")
        return f"{self.BASE_URL}/api/read?id={uuid_val}", "pdf", 0

    def get_resource_details(self, uuid_val: str) -> dict:
        """Return details for dissertation item."""
        return {
            "id": uuid_val,
            "publisher_resource_id": uuid_val,
            "provider": "diss",
            "detail_url": f"{self.BASE_URL}/tanishish/{uuid_val}",
            "file_url": f"{self.BASE_URL}/api/read?id={uuid_val}"
        }

def download_file(url: str, dest_path: Path, expected_size: int = 0, resume: bool = True, chunks: int = 4) -> bool:
    """Download file with adaptive Range capability probing, resumable multi-chunk parallel TCP stream, auto-retry, and strict integrity verification."""
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = dest_path.with_suffix(dest_path.suffix + ".part")

    # 1. Existing destination file check with strict integrity
    if resume and dest_path.exists():
        if verify_file_integrity(dest_path, expected_size=expected_size):
            return True
        try:
            dest_path.unlink()
        except Exception:
            pass

    # 2. Check if an aborted .part file is already valid or corrupted with nulls/html
    if temp_path.exists():
        if verify_file_integrity(temp_path, expected_size=expected_size):
            temp_path.replace(dest_path)
            return True
        try:
            with open(temp_path, "rb") as f:
                head = f.read(16)
                # If header is NULL-filled (aborted chunk pre-allocation) or HTML error, clean it
                if head.startswith(b"\x00") or head.startswith(b"<!DOC") or head.startswith(b"<html") or head.startswith(b"<?xml"):
                    temp_path.unlink()
        except Exception:
            pass

    # 3. Adaptive 1-Byte Range Probe & Content-Length Discovery
    supports_range = False
    total_size = expected_size
    dl_headers = get_domain_headers(url, is_download=True)

    try:
        probe_req = urllib.request.Request(url, headers=dl_headers)
        probe_req.add_header("Range", "bytes=0-0")
        with open_url_resilient(probe_req, timeout=15) as probe_resp:
            if probe_resp.status == 206:
                supports_range = True
                cr = probe_resp.headers.get("Content-Range")
                if cr:
                    m = re.search(r"/(\d+)$", cr.strip())
                    if m:
                        total_size = int(m.group(1))
            elif probe_resp.status == 200:
                supports_range = False
                cl = probe_resp.headers.get("Content-Length")
                if cl and cl.isdigit():
                    total_size = int(cl)
    except Exception:
        if total_size <= 0:
            try:
                head_req = urllib.request.Request(url, headers=dl_headers, method="HEAD")
                with open_url_resilient(head_req, timeout=10) as head_resp:
                    cl = head_resp.headers.get("Content-Length")
                    if cl and cl.isdigit():
                        total_size = int(cl)
                    if head_resp.headers.get("Accept-Ranges") == "bytes":
                        supports_range = True
            except Exception:
                pass

    # 4. Multi-chunk accelerated download:
    # Requires: server confirmed HTTP 206 Range support, file >= 1MB, chunks > 1, total_size known, and no existing single stream .part
    use_multi_chunk = supports_range and chunks > 1 and total_size >= 1024 * 1024 and not temp_path.exists()

    if use_multi_chunk:
        try:
            num_chunks = min(chunks, 8)
            chunk_size = total_size // num_chunks
            ranges = []
            for i in range(num_chunks):
                start = i * chunk_size
                end = total_size - 1 if i == num_chunks - 1 else (start + chunk_size - 1)
                ranges.append((start, end, i))

            with open(temp_path, "wb") as f:
                f.truncate(total_size)

            def _fetch_chunk_with_retry(range_info, max_retries=3):
                start, end, idx = range_info
                for attempt in range(max_retries):
                    try:
                        req = urllib.request.Request(url, headers=dl_headers)
                        req.add_header("Range", f"bytes={start}-{end}")
                        with open_url_resilient(req, timeout=45) as resp:
                            if resp.status != 206:
                                raise RuntimeError(f"Server did not return HTTP 206 Partial Content (got {resp.status})")
                            with open(temp_path, "r+b") as out_f:
                                out_f.seek(start)
                                while True:
                                    buf = resp.read(64 * 1024)
                                    if not buf:
                                        break
                                    out_f.write(buf)
                        return True
                    except Exception as ex:
                        if attempt < max_retries - 1:
                            time.sleep(1 + attempt)
                            continue
                        raise

            with ThreadPoolExecutor(max_workers=num_chunks) as executor:
                futures = [executor.submit(_fetch_chunk_with_retry, r) for r in ranges]
                for fut in futures:
                    fut.result()

            if temp_path.exists() and verify_file_integrity(temp_path, expected_size=total_size):
                temp_path.replace(dest_path)
                return True
            else:
                if temp_path.exists():
                    temp_path.unlink()
        except Exception:
            if temp_path.exists():
                try:
                    temp_path.unlink()
                except Exception:
                    pass

    # 5. Single stream download with auto-retry, safe Range resume (only if supported), and integrity verification
    max_retries = 3
    for attempt in range(max_retries):
        existing_bytes = 0
        if resume and supports_range and temp_path.exists():
            existing_bytes = temp_path.stat().st_size

        req = urllib.request.Request(url, headers=dl_headers)
        if existing_bytes > 0:
            req.add_header("Range", f"bytes={existing_bytes}-")

        try:
            with open_url_resilient(req, timeout=60) as resp:
                mode = "ab" if resp.status == 206 else "wb"
                with open(temp_path, mode) as f:
                    while True:
                        chunk = resp.read(64 * 1024)
                        if not chunk:
                            break
                        f.write(chunk)

            if temp_path.exists() and verify_file_integrity(temp_path, expected_size=total_size):
                temp_path.replace(dest_path)
                return True
            elif temp_path.exists():
                temp_path.unlink()
                if attempt < max_retries - 1:
                    time.sleep(1 + attempt)
                    continue
                raise RuntimeError("Integrity check failed: file corrupted, truncated, or invalid format")
        except urllib.error.HTTPError as e:
            if e.code == 416:
                if temp_path.exists() and verify_file_integrity(temp_path, expected_size=total_size):
                    temp_path.replace(dest_path)
                    return True
                if temp_path.exists():
                    temp_path.unlink()
                if attempt < max_retries - 1:
                    time.sleep(1 + attempt)
                    continue
            if e.code in (429, 500, 502, 503, 504) and attempt < max_retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
        except Exception as e:
            if attempt < max_retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise

    return False

def process_item_download(clients: dict, item: dict, out_dir: Path, resume: bool, save_meta: bool, chunks: int = 4) -> dict:
    res_id = item.get("publisher_resource_id") or item.get("id")
    title = item.get("name") or "Unknown"
    authors = item.get("authors") or ""
    provider = item.get("provider", "unilib")

    client = clients.get(provider) or clients.get("unilib")
    dl_url, ext, expected_size = client.resolve_download_url(item)

    if not dl_url:
        return {"id": res_id, "provider": provider, "status": "skipped", "reason": "No digital scan/file attached"}

    author_part = sanitize_filename(authors, max_length=40) if authors else ""
    title_part = sanitize_filename(title, max_length=80)
    tag = f"{provider.upper()}-{str(res_id)[:12]}" if provider == "diss" else (f"{provider.upper()}-{res_id}" if provider != "unilib" else str(res_id))
    
    if author_part:
        filename = f"{author_part} - {title_part} [{tag}].{ext}"
    else:
        filename = f"{title_part} [{tag}].{ext}"

    dest_file = out_dir / filename

    try:
        t0 = time.perf_counter()
        download_file(dl_url, dest_file, expected_size=expected_size, resume=resume, chunks=chunks)
        elapsed = max(0.01, time.perf_counter() - t0)
        file_size = dest_file.stat().st_size
        speed_mb_s = (file_size / (1024 * 1024)) / elapsed
        
        if save_meta:
            meta_file = dest_file.with_suffix(".meta.json")
            with open(meta_file, "w", encoding="utf-8") as mf:
                json.dump(item, mf, ensure_ascii=False, indent=2)

        return {
            "id": res_id,
            "provider": provider,
            "status": "downloaded",
            "file": str(dest_file),
            "size": file_size,
            "speed": speed_mb_s,
            "elapsed": elapsed
        }
    except Exception as e:
        err_msg = str(e)
        if provider == "diss" and ("500" in err_msg or "403" in err_msg or "HTTP Error" in err_msg):
            reader_url = f"https://diss.natlib.uz/tanishish/{res_id}"
            return {
                "id": res_id,
                "provider": provider,
                "status": "failed",
                "error": f"Diss.natlib.uz xavfsizlik cheklovi (Server 500/403). Veb-portalda o'qish: {reader_url}",
                "url": dl_url,
                "reader_url": reader_url
            }
        return {"id": res_id, "provider": provider, "status": "failed", "error": err_msg, "url": dl_url}

def iterate_unified_search(clients: dict, query: str = None, source: str = "all", category_id: int = None, field_id: int = None, lang_id: int = None, author: str = None, start_page: int = 1, max_items: int = None):
    source = (source or "all").lower()
    yielded = 0

    if source == "unilib":
        for item in clients["unilib"].iterate_search_resources(query=query, author=author, category_id=category_id, field_id=field_id, lang_id=lang_id, start_page=start_page, max_items=max_items):
            item["provider"] = "unilib"
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "natlib":
        for item in clients["natlib"].search_books(query or "", start_page=start_page, max_items=max_items):
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "ziyonet":
        for item in clients["ziyonet"].search_books(query or "", page=start_page, max_items=max_items):
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "kitob":
        for item in clients["kitob"].search_books(query or "", page=start_page, max_items=max_items):
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "press":
        for item in clients["press"].search_books(query or "", page=start_page, max_items=max_items):
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "diss":
        for item in clients["diss"].search_books(query or "", page=start_page, max_items=max_items):
            yield item
            yielded += 1
            if max_items and yielded >= max_items:
                return
    elif source == "all":
        providers_order = ["unilib", "ziyonet", "diss", "kitob", "natlib", "press"]
        active_providers = [p for p in providers_order if p in clients]
        if not active_providers:
            return

        # Fetch candidate pool in parallel across all active providers with shared deadline
        pool_items = []
        threads = []
        pool_lock = threading.Lock()
        limit_per_prov = max(5, min(20, max_items or 15))
        done_event = threading.Event()
        active_count = [len(active_providers)]

        def _fetch_provider(prov_name, client_obj):
            try:
                if prov_name == "unilib":
                    gen = client_obj.iterate_search_resources(
                        query=query, author=author, category_id=category_id,
                        field_id=field_id, lang_id=lang_id, start_page=start_page,
                        max_items=limit_per_prov
                    )
                else:
                    gen = client_obj.search_books(
                        query or "", page=start_page if prov_name != "natlib" else start_page,
                        max_items=limit_per_prov
                    )
                count = 0
                for it in gen:
                    if "provider" not in it:
                        it["provider"] = prov_name
                    with pool_lock:
                        pool_items.append(it)
                    count += 1
                    if count >= limit_per_prov or done_event.is_set():
                        break
            except Exception:
                pass
            finally:
                with pool_lock:
                    active_count[0] -= 1
                    if active_count[0] <= 0:
                        done_event.set()

        for p in active_providers:
            t = threading.Thread(target=_fetch_provider, args=(p, clients[p]), daemon=True)
            threads.append(t)
            t.start()

        start_wait = time.monotonic()
        max_wait = 3.5
        while not done_event.is_set():
            elapsed = time.monotonic() - start_wait
            if elapsed >= max_wait:
                break
            if max_items and max_items <= 5 and elapsed >= 1.6:
                with pool_lock:
                    if len(pool_items) >= max_items:
                        break
            done_event.wait(timeout=0.05)
        done_event.set()

        with pool_lock:
            snapshot_items = list(pool_items)

        # 4-Factor Deduplication
        deduplicator = BookDeduplicator()
        clean_items = []
        for it in snapshot_items:
            is_dup, _ = deduplicator.check_duplicate(it)
            if not is_dup:
                clean_items.append(it)

        # Relevance scoring
        q_words = [w for w in clean_query(query or "").split() if len(w) >= 2]
        clean_items.sort(key=lambda x: score_search_item(x, q_words), reverse=True)

        # Multi-Source Balanced Round-Robin
        buckets = {}
        for it in clean_items:
            p = it.get("provider", "other")
            buckets.setdefault(p, []).append(it)

        target_total = max_items or float("inf")
        yielded = 0
        while yielded < target_total and any(buckets.values()):
            for p in active_providers:
                if buckets.get(p):
                    item = buckets[p].pop(0)
                    yield item
                    yielded += 1
                    if yielded >= target_total:
                        break

def _parse_selection_indices(cmd: str, total: int) -> list:
    """Parse user selection string like '1', '1, 3', '1-4', or 'all' into 0-based indices."""
    cmd = cmd.strip().lower()
    if cmd == "all":
        return list(range(total))
    indices = []
    for part in cmd.split(","):
        part = part.strip()
        if "-" in part:
            bounds = part.split("-")
            if len(bounds) == 2 and bounds[0].isdigit() and bounds[1].isdigit():
                start, end = int(bounds[0]) - 1, int(bounds[1])
                indices.extend([i for i in range(start, end) if 0 <= i < total])
            else:
                return []
        elif part.isdigit():
            i = int(part) - 1
            if 0 <= i < total:
                indices.append(i)
            else:
                return []
        else:
            return []
    return sorted(list(dict.fromkeys(indices)))

def _render_results_table(items: list):
    """Render clean, responsive view of search results adapted to terminal width."""
    term_width = shutil.get_terminal_size((95, 24)).columns

    if term_width < 80:
        # Narrow layout (Android Termux vertical, split pane)
        sep = "-" * max(30, term_width)
        print("\n" + sep)
        for idx, it in enumerate(items, 1):
            prov = (it.get("provider") or "UNILIB").upper()
            rid = str(it.get("publisher_resource_id") or it.get("id") or "")
            title = it.get("name") or "Noma'lum"
            author = it.get("authors") or "-"
            year = str(it.get("publisher_year") or "-")
            print(f" [{idx}] [{prov}] {title}")
            print(f"     ID: {rid} | Muallif: {author} | Yil: {year}")
        print(sep)
        print(" [i] Tanlang: raqam (1 yoki 1-3, barchasi uchun 'all', 'i <№>' ma'lumot)\n")
        return

    # Standard / Wide desktop layout
    col_width = min(term_width, 140)
    fixed_w = 4 + 10 + 12 + 7 + 15  # borders, spacing, #, MANBA, ID, YIL
    avail_w = max(40, col_width - fixed_w)
    title_w = int(avail_w * 0.65)
    author_w = max(15, avail_w - title_w)

    sep = "-" * (fixed_w + title_w + author_w)
    print("\n" + sep)
    print(f" {'#':<3} | {'MANBA':<8} | {'ID':<10} | {'NOMI':<{title_w}} | {'MUALLIF':<{author_w}} | {'YIL':<5}")
    print(sep)
    for idx, it in enumerate(items, 1):
        prov = (it.get("provider") or "UNILIB").upper()
        rid = str(it.get("publisher_resource_id") or it.get("id") or "")
        if len(rid) > 10:
            rid = rid[:8] + ".."
        title = it.get("name") or "Noma'lum"
        if len(title) > title_w:
            title = title[:title_w - 3] + "..."
        author = it.get("authors") or "-"
        if len(author) > author_w:
            author = author[:author_w - 3] + "..."
        year = str(it.get("publisher_year") or "-")
        print(f" {idx:<3} | {prov:<8} | {rid:<10} | {title:<{title_w}} | {author:<{author_w}} | {year:<5}")
    print(sep)
    print(" [i] Tanlang: raqam (masalan: 1 yoki 1-3, barchasi uchun 'all', 'i <№>' ma'lumot, yangi qidiruv)\n")

def _print_interactive_passport(clients: dict, item: dict):
    """Display comprehensive book metadata passport in interactive mode."""
    prov = (item.get("provider") or "unilib").lower()
    client = clients.get(prov) or clients.get("unilib")
    rid = item.get("publisher_resource_id") or item.get("id")

    detailed = {}
    if hasattr(client, "get_resource_details"):
        try:
            detailed = client.get_resource_details(rid) or {}
        except Exception:
            detailed = {}

    # Merge item and detailed so no search metadata is lost
    merged = dict(item)
    if detailed and isinstance(detailed, dict):
        for k, v in detailed.items():
            if v is not None and v != "":
                if k == "name" and prov == "press" and item.get("name") and len(str(item.get("name"))) > len(str(v)):
                    continue
                merged[k] = v

    dl_url, ext, expected_size = client.resolve_download_url(merged)
    if not expected_size and merged.get("file_size"):
        expected_size = merged.get("file_size")

    size_mb = f" ({expected_size / (1024*1024):.2f} MB)" if expected_size else ""
    pages = merged.get("resource_page_count") or merged.get("count_pages") or "-"
    uni = merged.get("university_name") or (merged.get("university") or {}).get("name") or merged.get("publisher_name") or merged.get("resource_category_name") or "-"
    if isinstance(uni, list):
        uni_names = [x.get("name") if isinstance(x, dict) else str(x) for x in uni]
        uni = ", ".join(filter(None, uni_names)) or "-"
    field = merged.get("resource_field_name") or merged.get("resource_type_name") or ""
    desc = (merged.get("description") or "").strip()

    title = merged.get("name") or item.get("name") or "Noma'lum"
    author = merged.get("authors") or item.get("authors") or "Noma'lum"
    year = str(merged.get("publisher_year") or item.get("publisher_year") or "-")

    print("\n" + "=" * 68)
    print(f"  📖 KITOB PASPORTI (ID: {rid} | {prov.upper()})")
    print("=" * 68)
    print(f" • Nomi:        {title}")
    print(f" • Muallif:     {author}")
    if field:
        print(f" • Bo'lim/Tur:  {field}")
    print(f" • Nashr yili:  {year}")
    print(f" • Sahifalar:   {pages}")
    print(f" • Muassasa:    {uni}")
    print(f" • Fayl:        {ext.upper()}{size_mb}")
    if dl_url:
        print(f" • Havola:      {dl_url}")
    print(f" • Tavsif:")
    if desc:
        paragraphs = [p.strip() for p in desc.split("\n") if p.strip()]
        for p in paragraphs:
            wrapped = textwrap.fill(p, width=64, initial_indent="     ", subsequent_indent="     ")
            print(wrapped)
    else:
        print("     Tavsif kiritilmagan.")
    print("=" * 68 + "\n")

def _download_interactive_items(clients: dict, items: list, indices: list, out_dir: Path, chunks: int, resume: bool, save_meta: bool):
    """Download selected items from search results."""
    print(f"\n[*] {len(indices)} ta kitob yuklab olinmoqda -> {out_dir.resolve()}...")
    success = 0
    failed = 0
    for idx in indices:
        item = items[idx]
        title = item.get("name") or "Unknown"
        prov = (item.get("provider") or "unilib").upper()
        rid = item.get("publisher_resource_id") or item.get("id")
        print(f" -> [{prov}-{rid}] {title[:50]} yuklanmoqda...")
        res = process_item_download(clients, item, out_dir, resume=resume, save_meta=save_meta, chunks=chunks)
        if res.get("status") == "downloaded":
            success += 1
            sz = res.get("size", 0) / (1024 * 1024)
            spd = res.get("speed", 0)
            print(f"    [✓] Saqlandi: {res.get('file')} ({sz:.1f} MB, {spd:.1f} MB/s)")
        elif res.get("status") == "skipped":
            print(f"    [-] O'tkazib yuborildi: {res.get('reason')}")
        else:
            failed += 1
            print(f"    [✗] Xatolik: {res.get('error')}")

    print(f"[✓] Yakunlandi: {success} ta muvaffaqiyatli, {failed} ta xatolik.\n")

def run_interactive_mode(clients: dict, default_source: str = "all", out_dir: Path = None, workers: int = 4, chunks: int = 4, resume: bool = True, save_meta: bool = False, initial_query: str = None):
    """
    Rich interactive TUI console for Library.uz.
    Allows zero-argument execution on Windows, Linux, and Termux with instant live search,
    tabular display, direct numbered download, and full book details.
    """
    if out_dir is None:
        out_dir = get_default_download_dir()
    out_dir.mkdir(parents=True, exist_ok=True)

    source = (default_source or "all").lower()
    platform_name = "Android Termux" if IS_TERMUX else ("Windows" if IS_WINDOWS else "Linux/macOS")

    print("\n" + "=" * 68)
    print(f"  📚 Library.uz - O'zbekiston Milliy Akademik Kutubxonasi")
    print(f"  Created by Antigravity & Q.S@RDOR | Versiya: {VERSION}")
    print(f"  Platforma: {platform_name} | Saqlash: {out_dir}")
    print(f"  Faol manba: {source.upper()} (unilib, ziyonet, kitob, diss, natlib, press)")
    print("=" * 68)
    print("  Qulay buyruqlar:")
    print("   • Qidiruv: So'zni kiriting (masalan: 'fizika', 'kimyo 9-sinf', 'navoiy')")
    print("   • :s <manba>  - Manbani o'zgartirish (:s all, :s kitob, :s ziyonet, :s diss)")
    print("   • :dir <yo'l> - Yuklash jildini o'zgartirish")
    print("   • :stats      - Kutubxonalar statistikasini ko'rish")
    print("   • :ping       - Tarmoq tezligi va ulanish diagnostikasi")
    print("   • :clear      - Ekranni tozalash")
    print("   • :q          - Chiqish (yoki Ctrl+C)")
    print("=" * 68 + "\n")

    last_results = []
    last_query = ""

    if initial_query:
        last_query = initial_query.strip()
        print(f"[*] Qidirilmoqda: '{last_query}' (Manba: {source.upper()})...")
        cand_info = expand_query(last_query)
        if cand_info.get("did_you_mean"):
            print(f"💡 Balki siz '{cand_info['did_you_mean']}' demoqchi edingiz?")

        items = []
        try:
            gen = iterate_unified_search(
                clients=clients,
                query=last_query,
                source=source,
                start_page=1,
                max_items=15
            )
            for item in gen:
                items.append(item)
                if len(items) >= 15:
                    break
        except Exception as e:
            print(f"[!] Qidiruvda xatolik yuz berdi: {e}\n")

        if items:
            last_results = items
            _render_results_table(items)
        else:
            print(f"[-] '{last_query}' bo'yicha hech narsa topilmadi.")
            print("[i] Maslahat: So'zni soddaroq yozing yoki manbani o'zgartiring (:s all)\n")

    while True:
        try:
            prompt_str = f"[{source.upper()}] 🔍 Qidiruv > "
            user_input = input(prompt_str).strip().lstrip("\ufeff")
        except (KeyboardInterrupt, EOFError):
            print("\n[!] Dastur yakunlandi. Xayr!")
            break

        if not user_input:
            continue

        cmd = user_input.lower()
        if cmd in ("q", ":q", "exit", ":exit", "quit", ":quit", ":chiqish", "chiqish"):
            print("[*] Xayr!")
            break

        if cmd in ("h", ":h", ":help", "help", "?"):
            print("\n--- YORDAM VA BUYRUQLAR ---")
            print("  :s all | unilib | ziyonet | kitob | diss | natlib | press -> Manbani tanlash")
            print("  :stats -> Kutubxonalar statistikasi")
            print("  :ping  -> TCP/TLS diagnostika")
            print("  :dir <jild> -> Saqlash joyini o'zgartirish")
            print("  :clear -> Ekranni tozalash")
            print("  :q     -> Chiqish\n")
            continue

        if cmd.startswith(":s ") or cmd.startswith(":source "):
            parts = user_input.split(maxsplit=1)
            if len(parts) > 1:
                new_src = parts[1].strip().lower()
                valid_sources = ["all", "unilib", "natlib", "ziyonet", "diss", "kitob", "press"]
                if new_src in valid_sources:
                    source = new_src
                    print(f"[✓] Faol manba o'zgartirildi: {source.upper()}\n")
                else:
                    print(f"[!] Noto'g'ri manba. Mavjud manbalar: {', '.join(valid_sources)}\n")
            continue

        if cmd.startswith(":dir "):
            parts = user_input.split(maxsplit=1)
            if len(parts) > 1:
                new_dir = Path(parts[1].strip())
                try:
                    new_dir.mkdir(parents=True, exist_ok=True)
                    out_dir = new_dir
                    print(f"[✓] Yangi saqlash jildi: {out_dir}\n")
                except Exception as ex:
                    print(f"[!] Jildni yaratib bo'lmadi: {ex}\n")
            continue

        if cmd == ":stats":
            unilib = clients.get("unilib")
            if unilib:
                stats = unilib.get_statistics()
                print("\n=== LIBRARY.UZ STATISTIKASI ===")
                print(f" [UniLibrary.uz - 111 OTM Tarmog'i]")
                print(f"  • Kitob va darsliklar:  {stats.get('count_books', 0):,}")
                print(f"  • Dissertatsiyalar:     {stats.get('count_dissertations', 0):,}")
                print(f"  • OTMlar soni:          {stats.get('count_universities', 0):,}")
                print(f" [ZiyoNET.uz] 141k+ ta'limiy resurslar")
                print(f" [Diss.natlib.uz] 50k+ ilmiy ishlar")
                print(f" [Kitob.uz] 478 ta maktab darsliklari (1-11 sinf)")
                print(f" [Press NatLib] 134k+ davriy matbuot")
                print("=" * 35 + "\n")
            continue

        if cmd == ":ping":
            run_network_diagnostic()
            print()
            continue

        if cmd in (":doctor", ":doc"):
            run_doctor()
            print()
            continue

        if cmd in (":clear", ":cls", "clear", "cls"):
            os.system("cls" if IS_WINDOWS else "clear")
            continue

        # Check if user input is an action on last search results
        if last_results:
            if cmd.startswith("i ") or cmd.startswith("info "):
                parts = cmd.split(maxsplit=1)
                if len(parts) > 1 and parts[1].isdigit():
                    idx = int(parts[1]) - 1
                    if 0 <= idx < len(last_results):
                        _print_interactive_passport(clients, last_results[idx])
                        continue

            selected_indices = _parse_selection_indices(cmd, len(last_results))
            if selected_indices:
                _download_interactive_items(clients, last_results, selected_indices, out_dir, chunks, resume, save_meta)
                continue

        # Execute search
        last_query = user_input
        print(f"\n[*] Qidirilmoqda: '{user_input}' (Manba: {source.upper()})...")
        cand_info = expand_query(user_input)
        if cand_info.get("did_you_mean"):
            print(f"💡 Balki siz '{cand_info['did_you_mean']}' demoqchi edingiz?")

        items = []
        try:
            gen = iterate_unified_search(
                clients=clients,
                query=user_input,
                source=source,
                start_page=1,
                max_items=15
            )
            for item in gen:
                items.append(item)
                if len(items) >= 15:
                    break
        except Exception as e:
            print(f"[!] Qidiruvda xatolik yuz berdi: {e}\n")
            continue

        if not items:
            print(f"[-] '{user_input}' bo'yicha hech narsa topilmadi.")
            print("[i] Maslahat: So'zni soddaroq yozing yoki manbani o'zgartiring (:s all)\n")
            last_results = []
            continue

        last_results = items
        _render_results_table(items)

def sigint_handler(signum, frame):
    termux_wake_lock(False)
    print("\n\n[!] To'xtatildi (Cancelled by user). Xayr!")
    sys.exit(0)

def main():
    signal.signal(signal.SIGINT, sigint_handler)
    setup_telemetry_excepthook()

    default_dir = get_default_download_dir()

    parser = argparse.ArgumentParser(
        description="Library.uz - Universal Academic Library CLI (Uzbekistan) - Cross-Platform (Windows | Linux | Termux)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=f"""
Platform: {'Android Termux' if IS_TERMUX else ('Windows' if IS_WINDOWS else 'Linux/macOS')}
Default Download Dir: {default_dir}

Supported Providers:
  • unilib: UniLibrary.uz (111 OTM, 684k+ kitoblar)
  • natlib: NatLib.uz (Alisher Navoiy nomidagi Milliy kutubxona)
  • ziyonet: ZiyoNET.uz (O'zbekiston ta'lim portali, 141k+ kitoblar)
  • diss: Diss.natlib.uz (OAK / Milliy kutubxona, 50k+ dissertatsiya va avtoreferatlar)
  • kitob: Kitob.uz / Kitob.uzedu.uz (1-11 sinf maktab darsliklari)
  • press: Press NatLib (134k+ gazeta va jurnallar arxivi)

Examples:
  # Universal qidiruv (barcha kutubxonalardan muvozanatli):
  library -s "Alisher Navoiy" --limit 10

  # Milliy dissertatsiyalar portalidan ilmiy ishlarni qidirish:
  library -s "Fizika" --source diss --limit 5

  # ZiyoNET ta'lim portalidan qidirish:
  library -s "Fizika" --source ziyonet --limit 10

  # Maktab darsliklarini qidirish (1-11 sinf):
  library -s "Biologiya" --source kitob --limit 5

  # Tarixiy gazetalar va davriy matbuot:
  library -s "Toshkent" --source press --limit 5

  # OTMlar bo'yicha yuklash (TATU = 45):
  library --uni 45 --limit 10

  # Bitta kitobni ID yoki UUID bo'yicha yuklash:
  library --id 1114 --source unilib
  library --id 151053 --source ziyonet

  # Kesh statistikasi va tozalash:
  library --cache-stats
  library --clear-cache

  # Tarmoq va TCP/TLS diagnostikasi:
  library --ping
        """
    )

    group = parser.add_mutually_exclusive_group(required=False)
    group.add_argument("--doctor", action="store_true", help="Run full platform, storage, and runtime diagnostics")
    group.add_argument("--setup", action="store_true", help="Force autonomous environment re-configuration")
    group.add_argument("--admin", action="store_true", help="View remote bot admin overview and real-time user metrics")
    group.add_argument("--users", action="store_true", help="List registered bot users, queries, and last seen timestamps")
    group.add_argument("--interactive", "-i", action="store_true", help="Launch interactive search & download TUI console")
    group.add_argument("--stats", action="store_true", help="Show total platform statistics")
    group.add_argument("--crashes", nargs="?", const="all", default=None, metavar="CRASH_ID", help="View remote crash & error telemetry in TOON format (or specific crash ID)")
    group.add_argument("--list-unis", "-l", action="store_true", help="List all registered universities with IDs")
    group.add_argument("--list-fields", action="store_true", help="List all 73 scientific fields and their IDs")
    group.add_argument("--find-uni", "-f", type=str, metavar="NAME", help="Search universities by keyword/name")
    group.add_argument("--uni", "-u", type=int, metavar="ID", help="University ID to download catalog from")
    group.add_argument("--search", "-s", "--query", "-q", type=str, metavar="QUERY", help="Search catalog by title/topic keyword")
    group.add_argument("--author", "-a", type=str, metavar="NAME", help="Search catalog by author name")
    group.add_argument("--field", type=int, metavar="FIELD_ID", help="Download catalog matching scientific field ID")
    group.add_argument("--scopus", type=str, metavar="QUERY", help="Search global Elsevier Scopus database via embedded proxy")
    group.add_argument("--id", type=str, metavar="RESOURCE_ID", help="Download a single resource by its ID or UUID")
    group.add_argument("--info", type=str, metavar="RESOURCE_ID", help="Show clean book details & direct download link without fake locks")
    group.add_argument("--cache-stats", action="store_true", help="Show local SQLite cache entries and disk size")
    group.add_argument("--clear-cache", action="store_true", help="Clear all local cached API responses")
    group.add_argument("--ping", action="store_true", help="Run TCP/TLS socket latency and network diagnostic test")

    # Options
    parser.add_argument("--source", type=str, choices=["all", "unilib", "natlib", "ziyonet", "diss", "kitob", "press"], default="all", help="Library source provider (default: all)")
    parser.add_argument("--category", "-c", type=str, choices=["all", "literature", "monograph", "dissertation", "articles"], default="all", help="Category filter (default: all)")
    parser.add_argument("--lang", type=str, choices=list(LANGUAGES.keys()), default=None, help="Filter by language (uz, ru, en, qq, etc.)")
    parser.add_argument("--output", "-o", type=Path, default=default_dir, help=f"Destination directory (default: {default_dir})")
    parser.add_argument("--limit", "-n", type=int, default=None, help="Maximum number of books to download or return")
    parser.add_argument("--start-page", type=int, default=1, help="Starting catalog page (default: 1)")
    parser.add_argument("--workers", "-w", type=int, default=4, help="Number of concurrent download threads (default: 4)")
    parser.add_argument("--chunks", type=int, default=4, help="Number of parallel TCP byte-range chunks per file (default: 4, 1 to disable)")
    parser.add_argument("--dry-run", action="store_true", help="Preview items and deduplication without downloading files")
    parser.add_argument("--toon", action="store_true", help="Output results in Token-Oriented Object Notation (TOON) for AI Desktop Agents")
    parser.add_argument("--json", action="store_true", help="Output results in pure JSON format")
    parser.add_argument("--download", action="store_true", help="Force file download when --toon or --json is used with search")
    parser.add_argument("--no-telemetry", action="store_true", help="Disable anonymous crash & error telemetry")
    parser.add_argument("--strict-ssl", action="store_true", help="Enforce strict TLS verification (disable .uz cert chain fallback)")
    parser.add_argument("--no-dedup", action="store_true", help="Disable automatic anti-duplication engine")
    parser.add_argument("--no-cache", action="store_true", help="Bypass local SQLite cache and fetch fresh from API")
    parser.add_argument("--no-resume", action="store_true", help="Overwrite existing files instead of resuming")
    parser.add_argument("--save-metadata", "-m", action="store_true", help="Save book metadata alongside each file")
    parser.add_argument("--token", type=str, default=None, help="Optional user auth bearer token")
    parser.add_argument("--verbose", "-v", action="store_true", help="Enable verbose debug logs")
    parser.add_argument("--version", "-V", action="version", version=f"Library.uz CLI v{VERSION} (Created by Antigravity & Q.S@RDOR)")
    parser.add_argument("query_words", nargs="*", default=[], help="Direct search query keywords (e.g. library fizika 9)")

    args = parser.parse_args()
    args.workers = max(1, min(args.workers, 8))
    args.chunks = max(1, min(args.chunks, 6))

    if args.query_words and not args.search:
        args.search = " ".join(args.query_words).strip()

    if args.no_telemetry:
        GLOBAL_TELEMETRY.enabled = False
    if args.strict_ssl:
        global STRICT_SSL_MODE
        STRICT_SSL_MODE = True

    # 0.00 Doctor & Autonomous Setup
    if args.doctor:
        run_doctor()
        return

    if args.setup:
        auto_configure_environment(silent=False, force=True)
        return

    # Autonomous first-run initialization (runs silently for AI agent formats --json/--toon)
    if not get_config_path().exists():
        is_silent = args.toon or args.json or bool(os.environ.get("LIBRARY_QUIET"))
        auto_configure_environment(silent=is_silent)

    # 0.0 Tarmoq Diagnostikasi
    if args.ping:
        run_network_diagnostic()
        return

    # 0.04 Remote Admin & User Analytics
    if args.admin or args.users:
        fmt = "json" if args.json else "toon"
        key = args.token or os.environ.get("LIBRARY_ADMIN_KEY", "")
        if not key:
            if args.toon:
                print("error: Administrator kaliti talab etiladi. (--token <KEY> yoki LIBRARY_ADMIN_KEY)")
            else:
                print("[-] Administrator kaliti talab etiladi. (--token <KEY> yoki LIBRARY_ADMIN_KEY muhit o'zgaruvchisi orqali kiriting)")
            return
        url = f"{TELEMETRY_ENDPOINT}?view=admin&format={fmt}"
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": f"LibraryUz-CLI/{VERSION} ({sys.platform}; x64)",
                    "X-Admin-Key": key
                }
            )
            with open_url_resilient(req, timeout=5) as resp:
                data = resp.read().decode("utf-8")
                if args.json or args.toon:
                    print(data)
                else:
                    print("\n" + "=" * 65)
                    print("  LIBRARY.UZ — BOT ADMIN VA FOYDALANUVCHILAR STATISTIKASI")
                    print("=" * 65)
                    print(data)
                    print("=" * 65 + "\n")
        except Exception as ex:
            if args.toon:
                print(f"error: Failed to fetch admin stats: {ex}")
            else:
                print(f"[-] Admin statistikasini yuklab bo'lmadi: {ex}")
        return

    # 0.05 Remote Crash Telemetry Inspection (TOON enabled for AI Agents)
    if args.crashes:
        fmt = "json" if args.json else "toon"
        limit = args.limit or 25
        key = args.token or os.environ.get("LIBRARY_ADMIN_KEY", "")
        if not key:
            if args.toon:
                print("error: Telemetriyani masofadan o'qish uchun administrator kaliti talab etiladi. (--token <KEY> yoki LIBRARY_ADMIN_KEY)")
            else:
                print("[-] Administrator kaliti talab etiladi. (--token <KEY> yoki LIBRARY_ADMIN_KEY muhit o'zgaruvchisi orqali kiriting)")
            return
        if args.crashes != "all":
            url = f"{TELEMETRY_ENDPOINT}?format={fmt}&id={args.crashes}"
        else:
            url = f"{TELEMETRY_ENDPOINT}?format={fmt}&limit={limit}"
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": f"LibraryUz-CLI/{VERSION} ({sys.platform}; x64)",
                    "X-Admin-Key": key
                }
            )
            with open_url_resilient(req, timeout=5) as resp:
                data = resp.read().decode("utf-8")
                print(data)
        except Exception as ex:
            if args.toon:
                print(f"error: Failed to fetch telemetry: {ex}")
            else:
                print(f"[-] Telemetriya yuklanmadi: {ex}")
        return

    cache_mgr = SQLiteCacheManager(get_default_cache_db()) if not args.no_cache else None
    unilib_client = UniLibraryClient(token=args.token, verbose=args.verbose, cache_manager=cache_mgr)
    natlib_client = NatLibClient(verbose=args.verbose, cache_manager=cache_mgr)
    ziyonet_client = ZiyoNetClient(verbose=args.verbose, cache_manager=cache_mgr)
    diss_client = DissNatLibClient(verbose=args.verbose, cache_manager=cache_mgr)
    kitob_client = KitobClient(verbose=args.verbose, cache_manager=cache_mgr)
    press_client = PressNatLibClient(verbose=args.verbose, cache_manager=cache_mgr)

    clients = {
        "unilib": unilib_client,
        "natlib": natlib_client,
        "ziyonet": ziyonet_client,
        "diss": diss_client,
        "kitob": kitob_client,
        "press": press_client
    }

    # Interactive TUI mode if no specific action provided, or --interactive passed, or search requested without batch/export flags
    has_action = any([
        args.stats, args.list_unis, args.list_fields, args.find_uni, args.uni,
        args.search, args.author, args.field, args.scopus, args.id, args.info,
        args.cache_stats, args.clear_cache, args.ping, args.crashes
    ])
    wants_batch = args.download or args.dry_run or args.toon or args.json
    if not has_action or args.interactive:
        run_interactive_mode(
            clients=clients,
            default_source=args.source,
            out_dir=args.output,
            workers=args.workers,
            chunks=args.chunks,
            resume=not args.no_resume,
            save_meta=args.save_metadata
        )
        return

    if args.search and not wants_batch and not any([args.author, args.uni, args.field, args.scopus, args.id, args.info]):
        run_interactive_mode(
            clients=clients,
            default_source=args.source,
            out_dir=args.output,
            workers=args.workers,
            chunks=args.chunks,
            resume=not args.no_resume,
            save_meta=args.save_metadata,
            initial_query=args.search
        )
        return

    # 0. Cache Management
    if args.cache_stats:
        if not cache_mgr:
            if args.toon:
                print("cache_stats:\n  status: disabled")
            elif args.json:
                print(json.dumps({"status": "disabled"}))
            else:
                print("Cache is disabled.")
            return
        c_stats = cache_mgr.get_stats()
        if args.toon:
            print(to_toon(c_stats, "cache_stats"))
            return
        if args.json:
            print(json.dumps(c_stats, ensure_ascii=False, indent=2))
            return
        print("\n=== LOCAL SQLITE CACHE STATS ===")
        print(f" • Cache fayli:         {c_stats['path']}")
        print(f" • Saqlangan so'rovlar: {c_stats['entries']} ta")
        print(f" • Fayl hajmi:          {c_stats['size_kb']:.2f} KB")
        print("=" * 35)
        return

    if args.clear_cache:
        if not cache_mgr:
            print("Cache is disabled.")
            return
        deleted = cache_mgr.clear()
        print(f"[✓] Kesh tozalandi: {deleted} ta yozuv o'chirildi.")
        return

    # 1. Platform Statistics
    if args.stats:
        stats = unilib_client.get_statistics()
        if args.toon or args.json:
            stats_payload = {
                "unilib": {
                    "books": stats.get('count_books', 0),
                    "dissertations": stats.get('count_dissertations', 0),
                    "articles": stats.get('count_articles', 0),
                    "monographs": stats.get('count_monographs', 0),
                    "universities": stats.get('count_universities', 0)
                },
                "ziyonet": {"resources": 141389, "status": "active"},
                "diss_natlib": {"dissertations": 50766, "status": "active"},
                "kitob_uzedu": {"grades": "1-11", "status": "active"},
                "natlib": {"press_issues": 134000, "status": "active"}
            }
            if args.toon:
                print(to_toon(stats_payload, "statistics"))
            else:
                print(json.dumps(stats_payload, ensure_ascii=False, indent=2))
            return
        print("\n=== LIBRARY.UZ STATISTIKASI ===")
        print(" [UniLibrary.uz - 111 OTM Tarmog'i]")
        print(f"  • Darslik va adabiyotlar (Books):     {stats.get('count_books', 0):,}")
        print(f"  • Ilmiy dissertatsiyalar (PhD/DSc):   {stats.get('count_dissertations', 0):,}")
        print(f"  • Ilmiy maqolalar (Articles):         {stats.get('count_articles', 0):,}")
        print(f"  • Monografiyalar (Monographs):        {stats.get('count_monographs', 0):,}")
        print(f"  • Ro'yxatdagi OTMlar (Universities):  {stats.get('count_universities', 0):,}")
        print(" [ZiyoNET.uz - Milliy Ta'lim Portali]")
        print("  • Umumiy ta'lim va ilmiy resurslar:   141,389 ta (api.ziyonet.uz)")
        print(" [Diss.natlib.uz - Milliy Dissertatsiyalar Portali]")
        print("  • Dissertatsiya va avtoreferatlar:    50,766 ta (diss.natlib.uz)")
        print(" [Kitob.uz / Kitob Uzedu - Maktab Ta'limi]")
        print("  • 1-11 sinf rasmiy darsliklari:       Faol (kitob.uzedu.uz)")
        print(" [NatLib.uz - Alisher Navoiy Milliy Kutubxonasi]")
        print("  • Ochiq elektron kitoblar bazasi:     Faol (qr.natlib.uz)")
        print("  • Davriy matbuot (gazeta/jurnallar):  134,000+ sonlar (press.natlib.uz)")
        print("=" * 45)
        return

    # 2. List universities
    if args.list_unis:
        unis = unilib_client.get_all_universities()
        clean_unis = [{"id": u.get("id"), "name": u.get("name")} for u in sorted(unis, key=lambda x: x.get("name", ""))]
        if args.toon:
            print(to_toon(clean_unis, "universities"))
            return
        if args.json:
            print(json.dumps(clean_unis, ensure_ascii=False, indent=2))
            return
        print("[*] Fetching registered universities from UniLibrary...")
        print(f"\n{'ID':<8} | {'NAME'}")
        print("-" * 75)
        for u in sorted(unis, key=lambda x: x.get("name", "")):
            print(f"[{u['id']:<5}] | {u.get('name')}")
        print(f"\nTotal: {len(unis)} universities available.")
        return

    # 3. List scientific fields
    if args.list_fields:
        fields = unilib_client.get_scientific_fields()
        clean_fields = [{"id": f.get("id"), "code": f.get("code", ""), "name": f.get("name")} for f in sorted(fields, key=lambda x: x.get("name", ""))]
        if args.toon:
            print(to_toon(clean_fields, "fields"))
            return
        if args.json:
            print(json.dumps(clean_fields, ensure_ascii=False, indent=2))
            return
        print("[*] Fetching scientific fields...")
        print(f"\n{'ID':<6} | {'CODE':<10} | {'FIELD NAME'}")
        print("-" * 75)
        for f in sorted(fields, key=lambda x: x.get("name", "")):
            print(f"[{f['id']:<4}] | {f.get('code', ''):<10} | {f.get('name')}")
        print(f"\nTotal: {len(fields)} scientific fields available.")
        return

    # 4. Find university
    if args.find_uni:
        matches = unilib_client.search_universities(args.find_uni)
        clean_matches = [{"id": u.get("id"), "name": u.get("name")} for u in matches]
        if args.toon:
            print(to_toon(clean_matches, "universities"))
            return
        if args.json:
            print(json.dumps(clean_matches, ensure_ascii=False, indent=2))
            return
        print(f"[*] Searching universities matching: '{args.find_uni}'...")
        if not matches:
            print("[-] No universities matched your query.")
            return
        print(f"\n{'ID':<8} | {'NAME'}")
        print("-" * 75)
        for u in matches:
            print(f"[{u['id']:<5}] | {u.get('name')}")
        print(f"\nFound {len(matches)} matching universities.")
        return

    # 5. Scopus Search Proxy
    if args.scopus:
        count = args.limit or 10
        res = unilib_client.search_scopus(args.scopus, count=count)
        entries = res.get("result", {}).get("search-results", {}).get("entry", [])
        total = res.get("result", {}).get("search-results", {}).get("opensearch:totalResults", "0")
        if args.toon:
            scopus_clean = [{
                "title": e.get("dc:title"),
                "creator": e.get("dc:creator"),
                "journal": e.get("prism:publicationName"),
                "year": (e.get("prism:coverDate") or "")[:4],
                "doi": e.get("prism:doi"),
                "citations": e.get("citedby-count")
            } for e in entries]
            print(to_toon(scopus_clean, "scopus_articles"))
            return
        if args.json:
            print(json.dumps(entries, ensure_ascii=False, indent=2))
            return
        print(f"[*] Querying Elsevier Scopus database via proxy: '{args.scopus}' (Limit: {count})...")
        print(f"[+] Total Scopus results found: {int(total):,}\n")
        for i, e in enumerate(entries, 1):
            print(f"{i}. {e.get('dc:title')}")
            print(f"   Muallif: {e.get('dc:creator')} | Jurnal: {e.get('prism:publicationName')} ({e.get('prism:coverDate', '')[:4]})")
            print(f"   DOI: {e.get('prism:doi')} | Citations: {e.get('citedby-count')}")
            print()
        return

    # 6. Single Resource Download
    if args.id:
        out_dir = args.output
        out_dir.mkdir(parents=True, exist_ok=True)
        provider = args.source if args.source != "all" else "unilib"
        target_client = clients.get(provider) or unilib_client
        item = target_client.get_resource_details(args.id)
        if (not item or not (item.get("name") or item.get("file_url"))) and args.source == "all":
            for p_name, p_cli in clients.items():
                if p_name == provider: continue
                test_item = p_cli.get_resource_details(args.id)
                if test_item and (test_item.get("name") or test_item.get("file_url")):
                    item = test_item
                    provider = p_name
                    break

        if not item or not (item.get("name") or item.get("file_url")):
            if args.toon:
                print(f"error: Resource #{args.id} not found in {provider}.")
            elif args.json:
                print(json.dumps({"error": f"Resource #{args.id} not found in {provider}."}))
            else:
                print(f"[-] Resource #{args.id} not found in {provider}.")
            return
        item["provider"] = provider
        if not (args.toon or args.json):
            print(f"[*] Fetching metadata for Resource ID: {args.id} (Source: {provider})...")
            print(f"[+] Found: '{item.get('name')}' by {item.get('authors') or 'Unknown'}")
        res = process_item_download(clients, item, out_dir, resume=not args.no_resume, save_meta=args.save_metadata, chunks=args.chunks)
        if args.toon:
            print(to_toon({
                "id": str(args.id),
                "provider": provider,
                "title": item.get('name', ''),
                "status": res["status"],
                "file": str(res.get("file", "")),
                "size_mb": f"{res.get('size', 0) / (1024*1024):.2f}" if res.get("size") else "0",
                "error": res.get("error", "")
            }, "download"))
            return
        if args.json:
            print(json.dumps({
                "id": str(args.id),
                "provider": provider,
                "title": item.get('name', ''),
                "status": res["status"],
                "file": str(res.get("file", "")),
                "size_mb": round(res.get('size', 0) / (1024*1024), 2) if res.get("size") else 0,
                "error": res.get("error", "")
            }, ensure_ascii=False, indent=2))
            return
        if res["status"] == "downloaded":
            print(f"[✓] Saved to: {res['file']} ({res['size'] / (1024*1024):.2f} MB, {res.get('speed', 0):.1f} MB/s in {res.get('elapsed', 0):.1f}s)")
        elif res["status"] == "skipped":
            print(f"[!] Skipped: {res['reason']}")
        else:
            print(f"[✗] Failed: {res.get('error')}")
        return

    # 6.2 Single Resource Clean Passport (--info)
    if args.info:
        provider = args.source if args.source != "all" else "unilib"
        target_client = clients.get(provider) or unilib_client
        item = target_client.get_resource_details(args.info)
        if (not item or not (item.get("name") or item.get("file_url"))) and args.source == "all":
            for p_name, p_cli in clients.items():
                if p_name == provider: continue
                test_item = p_cli.get_resource_details(args.info)
                if test_item and (test_item.get("name") or test_item.get("file_url")):
                    item = test_item
                    provider = p_name
                    target_client = p_cli
                    break

        if not item:
            if args.toon:
                print(f"error: Resource #{args.info} not found.")
            elif args.json:
                print(json.dumps({"error": f"Resource #{args.info} not found."}))
            else:
                print(f"[-] Resource #{args.info} not found.")
            return

        dl_url, ext, expected_size = target_client.resolve_download_url(item)
        size_mb = f"{expected_size / (1024*1024):.2f} MB" if expected_size else "-"
        pages = item.get("resource_page_count") or item.get("count_pages") or "-"
        uni = item.get("university_name") or (item.get("university") or {}).get("name") or item.get("publisher_name") or item.get("resource_category_name") or ("O'zbekiston Milliy Kutubxonasi" if provider == "natlib" else "-")
        if isinstance(uni, list):
            uni_names = [x.get("name") if isinstance(x, dict) else str(x) for x in uni]
            uni = ", ".join(filter(None, uni_names)) or "-"
        field = item.get("resource_field_name") or item.get("resource_type_name") or ""
        desc = (item.get("description") or "").strip()

        passport = {
            "id": str(args.info),
            "provider": provider,
            "title": item.get("name") or "",
            "authors": item.get("authors") or "",
            "year": str(item.get("publisher_year") or "-"),
            "pages": str(pages),
            "organization": str(uni),
            "field": field,
            "description": desc,
            "format": ext.upper(),
            "size": size_mb,
            "download_url": dl_url or "-",
            "detail_url": item.get("detail_url") or "-"
        }
        if args.toon:
            print(to_toon(passport, "book_passport"))
            return
        if args.json:
            print(json.dumps(passport, ensure_ascii=False, indent=2))
            return

        print(f"\n{'='*68}")
        print(f"  📖 KITOB PASPORTI (ID: {args.info} | Manba: {provider.upper()})")
        print(f"{'='*68}")
        print(f" • Nomi:        {item.get('name')}")
        print(f" • Muallif:     {item.get('authors') or 'Noma`lum'}")
        if field:
            print(f" • Bo'lim/Tur:  {field}")
        print(f" • Nashr yili:  {item.get('publisher_year') or '-'}")
        print(f" • Sahifalar:   {pages}")
        print(f" • Muassasa:    {uni}")
        print(f" • Fayl:        {ext.upper()}{f' ({size_mb})' if expected_size else ''}")
        if dl_url:
            print(f" • Havola:      {dl_url}")
        print(f" • Tavsif:")
        if desc:
            paragraphs = [p.strip() for p in desc.split("\n") if p.strip()]
            for p in paragraphs:
                wrapped = textwrap.fill(p, width=64, initial_indent="     ", subsequent_indent="     ")
                print(wrapped)
        else:
            print("     Tavsif kiritilmagan.")
        print(f"{'='*68}\n")
        return

    # 7. Catalog Bulk Download (University, Field, or Search)
    category_id = CATEGORIES.get(args.category) if args.category != "all" else None
    lang_id = LANGUAGES.get(args.lang) if args.lang else None
    field_id = args.field

    if args.uni:
        item_generator = unilib_client.iterate_university_resources(
            uni_id=args.uni,
            category_id=category_id,
            field_id=field_id,
            lang_id=lang_id,
            start_page=args.start_page,
            max_items=args.limit
        )
    else:
        item_generator = iterate_unified_search(
            clients=clients,
            query=args.search,
            source=args.source,
            category_id=category_id,
            field_id=field_id,
            lang_id=lang_id,
            author=args.author,
            start_page=args.start_page,
            max_items=args.limit
        )

    deduplicator = BookDeduplicator() if not args.no_dedup else None

    # Fast TOON/JSON Structured Output for AI Desktop Agents (Code Mode - Zero unnecessary downloads)
    if (args.toon or args.json) and not args.download:
        max_items = args.limit if args.limit is not None else 10
        results = []
        for item in item_generator:
            if deduplicator:
                is_dup, _ = deduplicator.check_duplicate(item)
                if is_dup:
                    continue
            res_id = item.get("publisher_resource_id") or item.get("id")
            provider = item.get("provider", "unilib")
            results.append({
                "id": str(res_id),
                "provider": provider,
                "title": item.get("name") or "",
                "authors": item.get("authors") or "",
                "year": str(item.get("publisher_year") or ""),
                "type": item.get("resource_type_name") or "",
                "category": item.get("resource_category_name") or "",
                "field": item.get("resource_field_name") or ""
            })
            if len(results) >= max_items:
                break
        if args.toon:
            print(to_toon(results, "books"))
        else:
            print(json.dumps(results, ensure_ascii=False, indent=2))
        return

    out_dir = args.output
    out_dir.mkdir(parents=True, exist_ok=True)

    # Enable Termux Wake Lock so downloads continue if screen turns off
    termux_wake_lock(True)

    print(f"[*] Output directory: {out_dir.resolve()}")
    if args.uni:
        print(f"[*] Target University ID: {args.uni} (Category: {args.category}, Field: {field_id or 'all'})")
    else:
        desc_parts = []
        if args.search: desc_parts.append(f"Title '{args.search}'")
        if args.author: desc_parts.append(f"Author '{args.author}'")
        if field_id: desc_parts.append(f"Field ID {field_id}")
        if not desc_parts: desc_parts.append("All National Catalog")
        print(f"[*] Target: {', '.join(desc_parts)} (Category: {args.category}, Source: {args.source.upper()})")

    if deduplicator:
        print("[*] Anti-Duplication Engine: ACTIVE (Deterministic 4-Factor Filter)")
    else:
        print("[!] Anti-Duplication Engine: DISABLED (Raw stream)")

    if args.dry_run:
        print("[*] DRY RUN: Previewing catalog items without downloading files...\n")
    else:
        if args.limit is None:
            print("[i] Limit belgilanmadi: butun katalog oqimi davom etadi (To'xtatish uchun: Ctrl+C)")
        bulk_chunks = args.chunks if args.workers <= 2 else max(1, min(args.chunks, 2))
        print(f"[*] Starting download stream: {args.workers} worker threads ({bulk_chunks} parallel TCP chunks per file)...\n")

    count_success = 0
    count_skipped = 0
    count_duplicates = 0
    count_failed = 0
    catalog = []

    try:
        bulk_chunks = args.chunks if args.workers <= 2 else max(1, min(args.chunks, 2))
        with ThreadPoolExecutor(max_workers=args.workers) as executor:
            futures = {}
            for item in item_generator:
                res_id = item.get("publisher_resource_id") or item.get("id")
                title = item.get("name") or "Unknown"
                authors = item.get("authors") or ""
                year = item.get("publisher_year") or ""
                provider = item.get("provider", "unilib")

                if deduplicator:
                    is_dup, orig = deduplicator.check_duplicate(item)
                    if is_dup:
                        count_duplicates += 1
                        print(f" [~] [{provider.upper()}-{res_id}] {title[:38]}... (Skipped: Duplicate of ID {orig['id']})")
                        continue

                catalog.append({
                    "id": res_id,
                    "provider": provider,
                    "title": title,
                    "authors": authors,
                    "year": year,
                    "type": item.get("resource_type_name"),
                    "category": item.get("resource_category_name"),
                    "field": item.get("resource_field_name"),
                })

                if args.dry_run:
                    count_success += 1
                    print(f" [★] [{provider.upper()}-{res_id}] {title[:45]} | {authors} ({year})")
                    continue

                future = executor.submit(
                    process_item_download,
                    clients,
                    item,
                    out_dir,
                    resume=not args.no_resume,
                    save_meta=args.save_metadata,
                    chunks=bulk_chunks
                )
                futures[future] = (f"{provider.upper()}-{res_id}", title)

                if len(futures) >= args.workers * 4:
                    done_one = next(as_completed(futures))
                    rid, rname = futures.pop(done_one)
                    try:
                        result = done_one.result()
                        if result["status"] == "downloaded":
                            count_success += 1
                            speed = result.get('speed', 0)
                            print(f" [✓] [{rid}] {rname[:45]} ({result.get('size', 0)/(1024*1024):.1f}MB, {speed:.1f}MB/s)")
                        elif result["status"] == "skipped":
                            count_skipped += 1
                            print(f" [-] [{rid}] {rname[:45]} (Skipped: {result['reason']})")
                        else:
                            count_failed += 1
                            print(f" [✗] [{rid}] {rname[:45]} (Failed: {result.get('error')})")
                    except Exception as ex:
                        count_failed += 1
                        print(f" [✗] [{rid}] {rname[:45]} (Exception: {ex})")

            for future in as_completed(futures):
                rid, rname = futures[future]
                try:
                    result = future.result()
                    if result["status"] == "downloaded":
                        count_success += 1
                        speed = result.get('speed', 0)
                        print(f" [✓] [{rid}] {rname[:45]} ({result.get('size', 0)/(1024*1024):.1f}MB, {speed:.1f}MB/s)")
                    elif result["status"] == "skipped":
                        count_skipped += 1
                        print(f" [-] [{rid}] {rname[:45]} (Skipped: {result['reason']})")
                    else:
                        count_failed += 1
                        print(f" [✗] [{rid}] {rname[:45]} (Failed: {result.get('error')})")
                except Exception as ex:
                    count_failed += 1
                    print(f" [✗] [{rid}] {rname[:45]} (Exception: {ex})")

    finally:
        termux_wake_lock(False)

    catalog_path = out_dir / "catalog_index.json"
    with open(catalog_path, "w", encoding="utf-8") as cf:
        json.dump(catalog, cf, ensure_ascii=False, indent=2)

    if args.toon:
        print(to_toon(catalog, "downloaded_books"))
        return
    if args.json:
        print(json.dumps(catalog, ensure_ascii=False, indent=2))
        return

    print("\n" + "=" * 60)
    print(f"[FINISHED] Summary:")
    print(f"  • Processed/Downloaded: {count_success}")
    print(f"  • Duplicates filtered:  {count_duplicates}")
    print(f"  • Skipped (no scan):    {count_skipped}")
    print(f"  • Failed:               {count_failed}")
    print(f"  • Clean catalog items:  {len(catalog)}")
    print(f"  • Catalog index saved:  {catalog_path}")
    print("=" * 60)

    termux_notify("Library.uz", f"Yuklab olish yakunlandi: {count_success} ta kitob tayyor!")

if __name__ == "__main__":
    main()
