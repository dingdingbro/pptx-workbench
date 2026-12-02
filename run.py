#!/usr/bin/env python3
"""Local launcher for PPTX Workbench: supports Web Studio mode and Form 3 Desktop App mode (--desktop)."""
from __future__ import annotations

import argparse
import os
import threading
import time
import webbrowser

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Run PPTX Workbench studio")
    parser.add_argument("--desktop", action="store_true", help="Launch as native Desktop App (pywebview)")
    parser.add_argument("--host", default=os.environ.get("PPTX_WORKBENCH_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PPTX_WORKBENCH_PORT", "8000")))
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open the web browser")
    parser.add_argument("--reload", action="store_true", help="Enable auto-reload for development")
    args = parser.parse_args()

    if args.desktop:
        from desktop.app import launch_desktop

        raise SystemExit(launch_desktop(port=0))

    url = f"http://{args.host}:{args.port}"
    if not args.no_browser:
        def _open():
            time.sleep(1.1)
            try:
                webbrowser.open(url)
            except Exception:
                pass
        threading.Thread(target=_open, daemon=True).start()

    print(f"\n  PPTX Workbench is running at: {url}\n")
    uvicorn.run("backend.main:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
