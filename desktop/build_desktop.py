"""PyInstaller build script for PPTX Workbench Desktop App (macOS .app & Windows .exe)."""
from __future__ import annotations

import os
import platform
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def build() -> int:
    sep = ";" if os.name == "nt" else ":"
    is_mac = platform.system() == "Darwin"

    # Ensure built-in MIT templates exist before bundling
    subprocess.run([sys.executable, str(ROOT / "scripts" / "generate_default_templates.py")], check=True)

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--windowed",
        "--name",
        "PPTX Workbench",
        "--distpath",
        str(ROOT / "dist"),
        "--workpath",
        str(ROOT / ".tmp" / "pyinstaller_build"),
        "--specpath",
        str(ROOT / ".tmp" / "pyinstaller_spec"),
        "--add-data",
        f"{ROOT / 'frontend'}{sep}frontend",
        "--add-data",
        f"{ROOT / 'data' / 'templates'}{sep}data/templates",
        "--hidden-import",
        "uvicorn.logging",
        "--hidden-import",
        "uvicorn.loops.auto",
        "--hidden-import",
        "uvicorn.protocols.http.auto",
        "--hidden-import",
        "uvicorn.lifespan.on",
        "--hidden-import",
        "multipart",
        "--hidden-import",
        "python_multipart",
        "--hidden-import",
        "pptx",
        "--hidden-import",
        "lxml._elementpath",
        "--hidden-import",
        "scripts.generate_default_templates",
        "--hidden-import",
        "webview",
        str(ROOT / "desktop" / "app.py"),
    ]

    if is_mac:
        cmd.extend(["--osx-bundle-identifier", "io.github.dingdingbro.pptx-workbench"])

    print("[build_desktop] Running:", " ".join(cmd))
    return subprocess.call(cmd, cwd=str(ROOT))


if __name__ == "__main__":
    raise SystemExit(build())
