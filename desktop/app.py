"""Form 3 Native Desktop App launcher for PPTX Workbench (FastAPI + pywebview)."""
from __future__ import annotations

import argparse
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Optional
from urllib.request import urlopen

# Ensure workspace root is importable when launched directly
_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))


def find_free_port(host: str = "127.0.0.1", preferred: int = 0) -> int:
    """Bind an ephemeral free port on localhost to prevent conflicts."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, preferred))
        except OSError:
            s.bind((host, 0))
        return int(s.getsockname()[1])


def wait_for_server(url: str, timeout_s: float = 12.0) -> bool:
    """Poll /api/health until local FastAPI server is ready."""
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urlopen(f"{url}/api/health", timeout=0.8) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.12)
    return False


class EmbeddedBackendServer:
    """Runs FastAPI/Uvicorn in a background daemon thread with graceful shutdown."""

    def __init__(self, host: str = "127.0.0.1", port: int = 0):
        import uvicorn
        from backend.main import app

        self.host = host
        self.port = find_free_port(host, port)
        self.url = f"http://{self.host}:{self.port}"
        config = uvicorn.Config(
            app,
            host=self.host,
            port=self.port,
            log_level="warning",
            access_log=False,
            ws="none",
        )
        self._server = uvicorn.Server(config)
        self._thread = threading.Thread(target=self._server.run, name="pptx-workbench-api", daemon=True)

    def start(self) -> bool:
        self._thread.start()
        return wait_for_server(self.url)

    def stop(self) -> None:
        self._server.should_exit = True
        self._thread.join(timeout=3.0)


def launch_desktop(port: int = 0, force_browser: bool = False, title: str = "PPTX Workbench") -> int:
    server = EmbeddedBackendServer(host="127.0.0.1", port=port)
    if not server.start():
        print("[PPTX Workbench] Failed to start embedded FastAPI backend.", file=sys.stderr)
        return 1

    webview_mod: Optional[object] = None
    if not force_browser:
        try:
            import webview as _wv  # type: ignore

            webview_mod = _wv
        except ImportError:
            webview_mod = None

    if webview_mod is not None:
        try:
            webview_mod.create_window(  # type: ignore[attr-defined]
                title=f"{title} — Template-First Native PPTX Studio",
                url=server.url,
                width=1440,
                height=900,
                min_size=(1120, 720),
                text_select=True,
                confirm_close=False,
            )
            webview_mod.start(debug=False)  # type: ignore[attr-defined]
        finally:
            server.stop()
        return 0

    # Graceful fallback when pywebview is not installed or --browser requested
    print(f"[PPTX Workbench] Running at {server.url}")
    if not force_browser:
        print("[PPTX Workbench] Tip: install 'pywebview' (pip install -r requirements-desktop.txt) for native desktop window mode.")
    webbrowser.open(server.url)
    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        server.stop()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="PPTX Workbench Desktop Application")
    parser.add_argument("--port", type=int, default=0, help="Preferred localhost port (0 = ephemeral free port)")
    parser.add_argument("--browser", action="store_true", help="Open in default browser instead of native pywebview window")
    args = parser.parse_args()
    return launch_desktop(port=args.port, force_browser=args.browser)


if __name__ == "__main__":
    raise SystemExit(main())
