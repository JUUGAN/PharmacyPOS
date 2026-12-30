"""
MediFlow Pharmacy POS — System Tray Monitor
Starts, monitors and stops the Node.js POS server.
"""
import os
import sys
import json
import time
import threading
import subprocess
import webbrowser
import winreg
import urllib.request

import pystray
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
if getattr(sys, "frozen", False):
    # Running as compiled exe — project root is exe's directory
    PROJECT_DIR = os.path.dirname(sys.executable)
else:
    # Running as script — lives in tray/ subdir, go up one level
    PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SERVER_SCRIPT = os.path.join(PROJECT_DIR, "server", "dist", "index.js")
SERVER_PORT   = 3001
APP_NAME      = "MediFlowPOS"
STARTUP_KEY   = r"Software\Microsoft\Windows\CurrentVersion\Run"

# ---------------------------------------------------------------------------
# State
# ---------------------------------------------------------------------------
server_process: subprocess.Popen | None = None
server_status = "stopped"   # stopped | starting | running | error
_icon: pystray.Icon | None  = None
_lock = threading.Lock()

# ---------------------------------------------------------------------------
# Icon drawing — pharmacy cross in brand colours
# ---------------------------------------------------------------------------
COLORS = {
    "running":  (13, 212, 194),   # teal
    "starting": (245, 158, 11),   # amber
    "stopped":  (107, 114, 128),  # grey
    "error":    (239,  68,  68),  # red
}

def _make_icon(status: str) -> Image.Image:
    size = 64
    color = COLORS.get(status, COLORS["stopped"])
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Rounded background circle
    d.ellipse([2, 2, size - 2, size - 2], fill=(*color, 220))
    # White pharmacy cross
    t = size // 5
    cx = size // 2
    cy = size // 2
    half = size // 2 - 6
    d.rectangle([cx - t // 2, cy - half, cx + t // 2, cy + half], fill=(255, 255, 255, 240))
    d.rectangle([cx - half, cy - t // 2, cx + half, cy + t // 2], fill=(255, 255, 255, 240))
    return img

# ---------------------------------------------------------------------------
# Server lifecycle
# ---------------------------------------------------------------------------
def _start_server():
    global server_process, server_status
    with _lock:
        if server_process and server_process.poll() is None:
            return
        if not os.path.isfile(SERVER_SCRIPT):
            server_status = "error"
            _refresh()
            if _icon:
                _icon.notify(
                    f"server/dist/index.js not found.\nRun 'npm run build' in {PROJECT_DIR}",
                    "MediFlow POS — Build required",
                )
            return
        server_status = "starting"
        _refresh()
        env = os.environ.copy()
        env["NODE_ENV"] = "production"
        try:
            proc = subprocess.Popen(
                ["node", SERVER_SCRIPT],
                cwd=PROJECT_DIR,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            server_process = proc
            # Give the process a moment to crash on port conflict
            time.sleep(1.5)
            if proc.poll() is not None:
                stderr_out = proc.stderr.read().decode(errors="replace")
                server_process = None
                server_status = "error"
                _refresh()
                msg = "EADDRINUSE" if "EADDRINUSE" in stderr_out else stderr_out[:120]
                hint = f"Port {SERVER_PORT} is already in use. Stop the other process first." if "EADDRINUSE" in stderr_out else msg
                if _icon:
                    _icon.notify(hint, "MediFlow POS — Start Failed")
        except FileNotFoundError:
            server_status = "error"
            _refresh()
            if _icon:
                _icon.notify("'node' not found. Is Node.js installed?", "MediFlow POS — Error")

def _kill_on_port() -> bool:
    """Kill any process listening on SERVER_PORT (catches servers the tray didn't start)."""
    try:
        result = subprocess.run(
            ["netstat", "-ano"],
            capture_output=True, text=True,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        killed = False
        for line in result.stdout.splitlines():
            if f":{SERVER_PORT}" in line and "LISTENING" in line:
                parts = line.split()
                if parts:
                    pid = int(parts[-1])
                    subprocess.run(
                        ["taskkill", "/F", "/PID", str(pid)],
                        capture_output=True,
                        creationflags=subprocess.CREATE_NO_WINDOW,
                    )
                    killed = True
        return killed
    except Exception:
        return False

def _stop_server():
    global server_process, server_status
    with _lock:
        # Terminate the tracked process if we have one
        if server_process:
            try:
                server_process.terminate()
                server_process.wait(timeout=3)
            except Exception:
                pass
            server_process = None
        # Also kill anything else listening on the port (handles untracked servers)
        _kill_on_port()
        server_status = "stopped"
        _refresh()

def _restart_server():
    _stop_server()
    time.sleep(1)
    _start_server()

# ---------------------------------------------------------------------------
# Health polling
# ---------------------------------------------------------------------------
def _ping() -> dict | None:
    try:
        url = f"http://localhost:{SERVER_PORT}/api/health"
        req = urllib.request.Request(url, headers={"User-Agent": "tray-monitor/1.0"})
        with urllib.request.urlopen(req, timeout=3) as r:
            return json.loads(r.read())
    except Exception:
        return None

def _health_loop():
    global server_status
    prev = None
    while True:
        health = _ping()
        with _lock:
            if health:
                new = "running"
            elif server_process and server_process.poll() is None:
                new = "starting"
            else:
                new = "stopped"
            if new != server_status:
                server_status = new
                _refresh()
                if _icon:
                    if new == "running":
                        db = health.get("checks", {}).get("database", "?") if health else "?"
                        _icon.notify(
                            f"Server is online  •  DB: {db}\n"
                            f"Uptime: {health.get('uptime', 0)}s  •  "
                            f"Heap: {health.get('memory', {}).get('heapUsedMB', '?')} MB",
                            "MediFlow POS — Online",
                        )
                    elif new == "stopped" and prev == "running":
                        _icon.notify("Server has stopped unexpectedly.", "MediFlow POS — Stopped")
        prev = server_status
        time.sleep(10)

# ---------------------------------------------------------------------------
# Windows startup registry
# ---------------------------------------------------------------------------
def _startup_enabled() -> bool:
    try:
        k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_KEY)
        winreg.QueryValueEx(k, APP_NAME)
        winreg.CloseKey(k)
        return True
    except Exception:
        return False

def _toggle_startup():
    exe = sys.executable
    k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_KEY, 0, winreg.KEY_SET_VALUE)
    if _startup_enabled():
        try:
            winreg.DeleteValue(k, APP_NAME)
        except Exception:
            pass
        if _icon:
            _icon.notify("MediFlow POS will NOT start automatically.", "Start with Windows — Off")
    else:
        winreg.SetValueEx(k, APP_NAME, 0, winreg.REG_SZ, f'"{exe}"')
        if _icon:
            _icon.notify("MediFlow POS will start automatically on login.", "Start with Windows — On")
    winreg.CloseKey(k)
    _refresh()

# ---------------------------------------------------------------------------
# Tray menu + icon refresh
# ---------------------------------------------------------------------------
STATUS_LABEL = {
    "running":  "● Online",
    "starting": "◌ Starting…",
    "stopped":  "○ Stopped",
    "error":    "✗ Error",
}

def _build_menu() -> pystray.Menu:
    running  = server_status == "running"
    stopped  = server_status in ("stopped", "error")
    starting = server_status == "starting"
    startup  = _startup_enabled()

    return pystray.Menu(
        pystray.MenuItem(
            f"MediFlow POS — {STATUS_LABEL.get(server_status, '?')}",
            None, enabled=False,
        ),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem(
            "Open in Browser",
            lambda icon, item: webbrowser.open(f"http://localhost:{SERVER_PORT}"),
            enabled=running,
        ),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem(
            "Start Server",
            lambda icon, item: threading.Thread(target=_start_server, daemon=True).start(),
            enabled=stopped,
        ),
        pystray.MenuItem(
            "Stop Server",
            lambda icon, item: threading.Thread(target=_stop_server, daemon=True).start(),
            enabled=running or starting,
        ),
        pystray.MenuItem(
            "Restart Server",
            lambda icon, item: threading.Thread(target=_restart_server, daemon=True).start(),
            enabled=running or starting,
        ),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem(
            ("✓ " if startup else "") + "Start with Windows",
            lambda icon, item: _toggle_startup(),
        ),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem(
            "Exit",
            lambda icon, item: (_stop_server(), icon.stop()),
        ),
    )

def _refresh():
    if _icon:
        _icon.icon  = _make_icon(server_status)
        _icon.title = f"MediFlow POS — {STATUS_LABEL.get(server_status, '?')}"
        _icon.menu  = _build_menu()

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def main():
    global _icon
    _icon = pystray.Icon(
        APP_NAME,
        _make_icon("stopped"),
        "MediFlow POS — Starting…",
        _build_menu(),
    )
    threading.Thread(target=_start_server, daemon=True).start()
    threading.Thread(target=_health_loop, daemon=True).start()
    _icon.run()

if __name__ == "__main__":
    main()
