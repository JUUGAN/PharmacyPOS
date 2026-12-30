"""
Tray app integration tests — Start, Stop, Restart.
Runs the real server lifecycle functions in-process.
"""
import sys, os, time, urllib.request, json, subprocess

# Point at project root so path resolution matches the compiled exe
sys.argv = [os.path.join(os.path.dirname(__file__), "tray_app.py")]

# Import the module under test
import importlib.util
spec = importlib.util.spec_from_file_location(
    "tray_app",
    os.path.join(os.path.dirname(__file__), "tray_app.py"),
)
mod = importlib.util.load_from_spec = None  # avoid pystray import at module level

# --- minimal isolation: monkey-patch pystray before import ---
import types, sys as _sys
fake_pystray = types.ModuleType("pystray")
fake_pystray.Icon = object
fake_pystray.Menu = types.SimpleNamespace(SEPARATOR=None)
fake_pystray.MenuItem = lambda *a, **kw: None
_sys.modules["pystray"] = fake_pystray

import tray_app as T   # now importable without a display

PORT    = T.SERVER_PORT
TIMEOUT = 15   # seconds to wait for server to respond

PASS = "\033[32m PASS\033[0m"
FAIL = "\033[31m FAIL\033[0m"

results = []

# ---------------------------------------------------------------------------
def ping(retries=TIMEOUT):
    for _ in range(retries):
        try:
            url = f"http://localhost:{PORT}/api/health"
            with urllib.request.urlopen(url, timeout=2) as r:
                data = json.loads(r.read())
                if data.get("status") == "ok":
                    return True
        except Exception:
            pass
        time.sleep(1)
    return False

def assert_up(label):
    ok = ping()
    tag = PASS if ok else FAIL
    results.append((label, ok))
    print(f"{tag}  {label} — server {'responded OK' if ok else 'did NOT respond'}")

def assert_down(label, wait=TIMEOUT):
    for _ in range(wait):
        try:
            urllib.request.urlopen(f"http://localhost:{PORT}/api/health", timeout=1)
            time.sleep(1)
        except Exception:
            results.append((label, True))
            print(f"{PASS}  {label} — server is down")
            return
    results.append((label, False))
    print(f"{FAIL}  {label} — server is STILL UP")

# ---------------------------------------------------------------------------
print("\n========================================")
print("  MediFlow Tray App — Integration Tests")
print("========================================\n")

# --- TEST 1: START ---
print("── Test 1: START ─────────────────────")
print("   Calling _start_server() …")
T._start_server()
assert_up("Server came up after Start")

# --- TEST 2: STOP (server started by tray) ---
print("\n── Test 2: STOP (tracked process) ───")
print("   Calling _stop_server() …")
T._stop_server()
assert_down("Server went down after Stop")

# --- TEST 3: STOP of untracked server (the real bug scenario) ---
print("\n── Test 3: STOP (untracked server) ───")
print("   Starting node independently (bypassing tray) …")
env = os.environ.copy()
env["NODE_ENV"] = "production"
ext_proc = subprocess.Popen(
    ["node", T.SERVER_SCRIPT],
    cwd=T.PROJECT_DIR, env=env,
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    creationflags=subprocess.CREATE_NO_WINDOW,
)
time.sleep(4)
# Tray's server_process is None — it didn't start this one
T.server_process = None
print("   server_process is None — simulating untracked server")
T._stop_server()
assert_down("Untracked server stopped by _kill_on_port")

# --- TEST 4: START again (from stopped state) ---
print("\n── Test 4: START (from stopped) ──────")
print("   Calling _start_server() …")
T._start_server()
assert_up("Server came up again after Stop+Start")

# --- TEST 5: RESTART ---
print("\n── Test 5: RESTART ───────────────────")
print("   Calling _restart_server() …")
T._restart_server()
assert_up("Server came up after Restart")

# Leave server running for the user
print("\n   Server left running.")

# --- Summary ---
print("\n========================================")
passed = sum(1 for _, ok in results if ok)
total  = len(results)
print(f"  Results: {passed}/{total} passed")
for label, ok in results:
    print(f"    {'✓' if ok else '✗'}  {label}")
print("========================================\n")

# Leave server running for the user
sys.exit(0 if passed == total else 1)
