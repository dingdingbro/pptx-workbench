"""Application configuration for PPTX Workbench (supports source mode, Docker, and frozen Desktop App)."""
from __future__ import annotations

import os
import sys
from pathlib import Path


def _resolve_root_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parents[1]


def _resolve_data_dir(root_dir: Path) -> Path:
    env_dir = os.environ.get("PPTX_WORKBENCH_DATA_DIR")
    if env_dir:
        return Path(env_dir)
    if getattr(sys, "frozen", False):
        if sys.platform == "darwin":
            return Path.home() / "Library" / "Application Support" / "PPTX Workbench" / "data"
        if os.name == "nt":
            base = Path(os.environ.get("LOCALAPPDATA", str(Path.home())))
            return base / "PPTX Workbench" / "data"
        return Path.home() / ".local" / "share" / "pptx-workbench" / "data"
    return root_dir / "data"


ROOT_DIR = _resolve_root_dir()
DATA_DIR = _resolve_data_dir(ROOT_DIR)
TEMPLATES_DIR = DATA_DIR / "templates"
FRONTEND_DIR = ROOT_DIR / "frontend"

MAX_TEMPLATE_BYTES = 30 * 1024 * 1024  # 30 MB
MAX_LOCAL_IMAGE_BYTES = 12 * 1024 * 1024  # 12 MB per image
BG_CACHE_MAX = 48
SLOTS_CACHE_MAX = 24

DEFAULT_FONT_FAMILY = "黑体"

SUPPORTED_FONTS = [
    {"id": "黑体", "label": "黑体 (SimHei · 推荐默认)"},
    {"id": "微软雅黑", "label": "微软雅黑 (Microsoft YaHei)"},
    {"id": "思源黑体 CN", "label": "思源黑体 (Source Han Sans)"},
    {"id": "苹方-简", "label": "苹方 (PingFang SC)"},
    {"id": "宋体", "label": "宋体 (SimSun)"},
    {"id": "Arial", "label": "Arial"},
    {"id": "Calibri", "label": "Calibri"},
]
