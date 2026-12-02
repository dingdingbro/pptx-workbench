"""Lightweight JSON + filesystem repository for corporate .pptx master templates."""
from __future__ import annotations

import json
import re
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.config import MAX_TEMPLATE_BYTES, TEMPLATES_DIR
from backend.engine.template_inspector import inspect_pptx_template
from scripts.generate_default_templates import BUILTIN_SPECS, generate_all_default_templates

_SAFE_NAME_RE = re.compile(r"[^\w\u4e00-\u9fa5\-\.\s]+")


class TemplateStore:
    """Zero-DB template metadata & .pptx file store under data/templates/."""

    def __init__(self, base_dir: Path = TEMPLATES_DIR):
        self.base_dir = Path(base_dir)
        self.meta_file = self.base_dir / "metadata.json"
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.ensure_builtin_templates()

    def _read_meta(self) -> Dict[str, Any]:
        if not self.meta_file.is_file():
            return {"templates": []}
        try:
            data = json.loads(self.meta_file.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("templates"), list):
                return data
        except Exception:
            pass
        return {"templates": []}

    def _write_meta(self, data: Dict[str, Any]) -> None:
        self.base_dir.mkdir(parents=True, exist_ok=True)
        tmp = self.meta_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.meta_file)

    def ensure_builtin_templates(self) -> None:
        """Auto-generate the 2 MIT neutral templates if missing and sync metadata."""
        missing_any = any(not (self.base_dir / sp["filename"]).is_file() for sp in BUILTIN_SPECS)
        if missing_any:
            generate_all_default_templates(self.base_dir)

        meta = self._read_meta()
        by_id = {t["id"]: t for t in meta["templates"] if isinstance(t, dict) and t.get("id")}
        changed = False
        for idx, sp in enumerate(BUILTIN_SPECS):
            fpath = self.base_dir / sp["filename"]
            if sp["id"] not in by_id and fpath.is_file():
                info = inspect_pptx_template(fpath)
                rec = {
                    "id": sp["id"],
                    "name": sp["name"],
                    "description": sp["description"],
                    "filename": sp["filename"],
                    "builtin": True,
                    "is_default": idx == 0 and not any(t.get("is_default") for t in meta["templates"]),
                    "created_at": int(time.time()),
                    "slide_count": info["slide_count"],
                    "width_cm": info["width_cm"],
                    "height_cm": info["height_cm"],
                    "layouts": info["layouts"],
                    "layout_map": info["layout_map"],
                    "theme_colors": info["theme_colors"],
                }
                meta["templates"].append(rec)
                changed = True

        # Ensure at least one default template is marked
        if meta["templates"] and not any(t.get("is_default") for t in meta["templates"]):
            meta["templates"][0]["is_default"] = True
            changed = True

        if changed or not self.meta_file.is_file():
            self._write_meta(meta)

    def list_templates(self) -> List[Dict[str, Any]]:
        meta = self._read_meta()
        valid: List[Dict[str, Any]] = []
        for t in meta["templates"]:
            if (self.base_dir / t["filename"]).is_file():
                valid.append(t)
        return valid

    def get_template(self, template_id: str) -> Optional[Dict[str, Any]]:
        for t in self.list_templates():
            if t["id"] == template_id:
                return t
        return None

    def get_template_path(self, template_id: str) -> Optional[Path]:
        rec = self.get_template(template_id)
        if not rec:
            return None
        p = (self.base_dir / rec["filename"]).resolve()
        if p.parent != self.base_dir.resolve() or not p.is_file():
            return None
        return p

    def add_uploaded_template(self, filename: str, raw_bytes: bytes, display_name: Optional[str] = None) -> Dict[str, Any]:
        if len(raw_bytes) > MAX_TEMPLATE_BYTES:
            raise ValueError(f"模板文件不能超过 {MAX_TEMPLATE_BYTES // (1024 * 1024)} MB")
        if not filename.lower().endswith(".pptx"):
            raise ValueError("仅支持上传 .pptx 格式母版文件")

        tid = "tpl_user_" + uuid.uuid4().hex[:10]
        stored_name = f"{tid}.pptx"
        target = self.base_dir / stored_name
        target.write_bytes(raw_bytes)
        try:
            info = inspect_pptx_template(target)
        except Exception:
            if target.exists():
                target.unlink()
            raise

        clean_label = _SAFE_NAME_RE.sub("", str(display_name or Path(filename).stem)).strip()[:64] or "企业自定义母版"
        rec = {
            "id": tid,
            "name": clean_label,
            "description": f"用户上传母版（{info['width_cm']}×{info['height_cm']}cm，{info['slide_count']} 页 / {len(info['layouts'])} 版式）",
            "filename": stored_name,
            "builtin": False,
            "is_default": False,
            "created_at": int(time.time()),
            "slide_count": info["slide_count"],
            "width_cm": info["width_cm"],
            "height_cm": info["height_cm"],
            "layouts": info["layouts"],
            "layout_map": info["layout_map"],
            "theme_colors": info["theme_colors"],
        }
        meta = self._read_meta()
        meta["templates"].append(rec)
        self._write_meta(meta)
        return rec

    def update_layout_map(self, template_id: str, layout_map: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        meta = self._read_meta()
        for t in meta["templates"]:
            if t["id"] == template_id:
                t["layout_map"] = layout_map
                self._write_meta(meta)
                return t
        return None

    def set_default(self, template_id: str) -> Optional[Dict[str, Any]]:
        meta = self._read_meta()
        found = None
        for t in meta["templates"]:
            t["is_default"] = (t["id"] == template_id)
            if t["is_default"]:
                found = t
        if found:
            self._write_meta(meta)
        return found

    def delete_template(self, template_id: str) -> bool:
        meta = self._read_meta()
        target_rec = next((t for t in meta["templates"] if t["id"] == template_id), None)
        if not target_rec:
            return False
        if target_rec.get("builtin"):
            raise ValueError("内置默认 MIT 母版不可删除")
        meta["templates"] = [t for t in meta["templates"] if t["id"] != template_id]
        if meta["templates"] and not any(t.get("is_default") for t in meta["templates"]):
            meta["templates"][0]["is_default"] = True
        self._write_meta(meta)
        p = self.base_dir / target_rec["filename"]
        if p.is_file():
            p.unlink()
        return True
