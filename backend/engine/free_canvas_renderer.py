"""Free canvas slide renderer (Summary/Plan, Section Divider, Free Whiteboard)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from backend.engine.primitives import (
    add_fitted_picture_bytes,
    add_rect,
    resolve_photo_bytes,
)
from backend.engine.rich_text import render_extra_textboxes
from backend.engine.theme import RenderTheme


def render_free_canvas_slide(
    slide,
    cfg: Dict[str, Any],
    local_images: Dict[str, str],
    *,
    theme: RenderTheme,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
    draft: Optional[Dict[str, Any]] = None,
) -> None:
    """Render pure text/image summary, section divider, or free whiteboard slide (native editable)."""
    preset = str(cfg.get("free_preset") or "summary")
    if preset == "section" and not bool(cfg.get("hide_section_accent")):
        # Clean theme-accented vertical anchor pillar + horizontal divider bar
        add_rect(slide, 2.30, 4.60, 0.24, 9.60, fill=theme.primary_main, border=None, rounded=False)
        add_rect(slide, 3.38, 8.35, 3.20, 0.14, fill=theme.primary_main, border=None, rounded=False)

    free_imgs = cfg.get("free_images") or []
    if isinstance(free_imgs, list):
        for im in free_imgs:
            if not isinstance(im, dict):
                continue
            src = str(im.get("src") or "").strip()
            if not src:
                continue
            try:
                x = max(0.3, min(sw_cm - 2.0, float(im.get("x", 52.0)) / 100.0 * sw_cm))
                y = max(0.3, min(sh_cm - 1.5, float(im.get("y", 22.0)) / 100.0 * sh_cm))
                w = max(2.2, min(sw_cm - x - 0.3, float(im.get("w", 42.0)) / 100.0 * sw_cm))
                h = max(1.8, min(sh_cm - y - 0.3, float(im.get("h", 62.0)) / 100.0 * sh_cm))
            except (TypeError, ValueError):
                continue
            fit = str(im.get("fit") or "contain")
            if fit not in ("stretch", "contain", "cover"):
                fit = "contain"
            img_b = resolve_photo_bytes(src, local_images)
            frameless = (im.get("show_border") is False) or bool(im.get("frameless"))
            if fit != "stretch" and not frameless:
                add_rect(slide, x, y, w, h, fill=theme.white, border=theme.line_light, border_pt=0.6, rounded=False)
            add_fitted_picture_bytes(slide, img_b, x, y, w, h, theme=theme, mode=fit)

    render_extra_textboxes(slide, cfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm, draft=draft)
