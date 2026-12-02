"""Dynamic theme palette engine: theme1.xml extraction, HSL shade derivation & curated presets."""
from __future__ import annotations

import colorsys
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from lxml import etree
from pptx.dml.color import RGBColor

from backend.config import DEFAULT_FONT_FAMILY

_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")


def _norm_hex(val: Optional[str], fallback: str = "#2563EB") -> str:
    if not val:
        return fallback.upper()
    m = _HEX_RE.match(str(val).strip())
    if not m:
        return fallback.upper()
    return "#" + m.group(1).upper()


def hex_to_rgb(hx: str) -> RGBColor:
    h = _norm_hex(hx).lstrip("#")
    return RGBColor(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _hex_to_hls(hx: str) -> Tuple[float, float, float]:
    h = _norm_hex(hx).lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    return colorsys.rgb_to_hls(r, g, b)


def _hls_to_hex(h: float, l: float, s: float) -> str:
    r, g, b = colorsys.hls_to_rgb(h % 1.0, max(0.0, min(1.0, l)), max(0.0, min(1.0, s)))
    return "#{:02X}{:02X}{:02X}".format(int(round(r * 255)), int(round(g * 255)), int(round(b * 255)))


@dataclass(frozen=True)
class RenderTheme:
    """Immutable per-render visual token palette passed to all renderers."""

    name: str
    mood: str  # "warm_layered" | "charcoal_executive"
    font_name: str

    # Brand scale (hex & RGBColor)
    primary_deep_hex: str
    primary_main_hex: str
    primary_mid_hex: str
    primary_soft_hex: str
    primary_pale_hex: str
    tint_bg_hex: str
    tint_line_hex: str

    # Neutrals & semantic status
    black_hex: str = "#18181B"
    text_hex: str = "#262626"
    subtext_hex: str = "#52525B"
    gray_hex: str = "#8C8C8C"
    track_hex: str = "#EFEFEF"
    bg_soft_hex: str = "#F9F8F6"
    border_hex: str = "#E4E2DD"
    line_light_hex: str = "#ECEAE6"
    white_hex: str = "#FFFFFF"
    alert_red_hex: str = "#D9262A"
    alert_bg_hex: str = "#FDF2F2"
    good_green_hex: str = "#0F7A4A"
    good_bg_hex: str = "#EAF7F0"
    charcoal_hex: str = "#2B2E34"
    slate_hex: str = "#64748B"
    taupe_hex: str = "#9CA3AF"

    # Chart series palette (6 colors + gradient pairs)
    chart_palette_hex: Tuple[str, ...] = ()
    chart_grad_pairs: Tuple[Tuple[str, str], ...] = ()

    @property
    def primary_deep(self) -> RGBColor:
        return hex_to_rgb(self.primary_deep_hex)

    @property
    def primary_main(self) -> RGBColor:
        return hex_to_rgb(self.primary_main_hex)

    @property
    def primary_mid(self) -> RGBColor:
        return hex_to_rgb(self.primary_mid_hex)

    @property
    def primary_soft(self) -> RGBColor:
        return hex_to_rgb(self.primary_soft_hex)

    @property
    def primary_pale(self) -> RGBColor:
        return hex_to_rgb(self.primary_pale_hex)

    @property
    def tint_bg(self) -> RGBColor:
        return hex_to_rgb(self.tint_bg_hex)

    @property
    def tint_line(self) -> RGBColor:
        return hex_to_rgb(self.tint_line_hex)

    @property
    def black(self) -> RGBColor:
        return hex_to_rgb(self.black_hex)

    @property
    def text(self) -> RGBColor:
        return hex_to_rgb(self.text_hex)

    @property
    def subtext(self) -> RGBColor:
        return hex_to_rgb(self.subtext_hex)

    @property
    def gray(self) -> RGBColor:
        return hex_to_rgb(self.gray_hex)

    @property
    def track(self) -> RGBColor:
        return hex_to_rgb(self.track_hex)

    @property
    def bg_soft(self) -> RGBColor:
        return hex_to_rgb(self.bg_soft_hex)

    @property
    def border(self) -> RGBColor:
        return hex_to_rgb(self.border_hex)

    @property
    def line_light(self) -> RGBColor:
        return hex_to_rgb(self.line_light_hex)

    @property
    def white(self) -> RGBColor:
        return hex_to_rgb(self.white_hex)

    @property
    def alert_red(self) -> RGBColor:
        return hex_to_rgb(self.alert_red_hex)

    @property
    def alert_bg(self) -> RGBColor:
        return hex_to_rgb(self.alert_bg_hex)

    @property
    def good_green(self) -> RGBColor:
        return hex_to_rgb(self.good_green_hex)

    @property
    def good_bg(self) -> RGBColor:
        return hex_to_rgb(self.good_bg_hex)

    @property
    def charcoal(self) -> RGBColor:
        return hex_to_rgb(self.charcoal_hex)

    @property
    def header_fill(self) -> RGBColor:
        """Restrained mood-aware table header fill."""
        if self.mood == "charcoal_executive":
            return self.charcoal
        return self.tint_bg

    @property
    def header_text(self) -> RGBColor:
        if self.mood == "charcoal_executive":
            return self.white
        return self.primary_deep

    @property
    def chart_palette(self) -> List[RGBColor]:
        return [hex_to_rgb(hx) for hx in self.chart_palette_hex]

    def to_frontend_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "mood": self.mood,
            "font_name": self.font_name,
            "primary_deep": self.primary_deep_hex,
            "primary_main": self.primary_main_hex,
            "primary_mid": self.primary_mid_hex,
            "primary_soft": self.primary_soft_hex,
            "primary_pale": self.primary_pale_hex,
            "tint_bg": self.tint_bg_hex,
            "tint_line": self.tint_line_hex,
            "black": self.black_hex,
            "text": self.text_hex,
            "subtext": self.subtext_hex,
            "gray": self.gray_hex,
            "bg_soft": self.bg_soft_hex,
            "border": self.border_hex,
            "charcoal": self.charcoal_hex,
            "alert_red": self.alert_red_hex,
            "alert_bg": self.alert_bg_hex,
            "good_green": self.good_green_hex,
            "good_bg": self.good_bg_hex,
            "chart_palette": list(self.chart_palette_hex),
        }


THEME_PRESETS: Dict[str, Dict[str, Any]] = {
    "executive_slate": {
        "id": "executive_slate",
        "name": "商务深蓝 (Executive Slate)",
        "primary": "#2563EB",
        "secondary": "#475569",
    },
    "modern_terracotta": {
        "id": "modern_terracotta",
        "name": "暖陶现代 (Modern Terracotta)",
        "primary": "#D96B27",
        "secondary": "#57534E",
    },
    "emerald_finance": {
        "id": "emerald_finance",
        "name": "金融翠绿 (Emerald Finance)",
        "primary": "#059669",
        "secondary": "#334155",
    },
    "nordic_charcoal": {
        "id": "nordic_charcoal",
        "name": "炭黑精工 (Nordic Charcoal)",
        "primary": "#334155",
        "secondary": "#64748B",
    },
    "royal_indigo": {
        "id": "royal_indigo",
        "name": "科技靛蓝 (Royal Indigo)",
        "primary": "#4F46E5",
        "secondary": "#475569",
    },
}


def extract_theme_colors_from_pptx(file_path: Path) -> Dict[str, str]:
    """Parse ppt/theme/theme1.xml <a:clrScheme> from a .pptx archive."""
    out: Dict[str, str] = {}
    p = Path(file_path)
    if not p.is_file():
        return out
    try:
        with zipfile.ZipFile(p, "r") as zf:
            theme_candidates = [n for n in zf.namelist() if re.match(r"^ppt/theme/theme\d+\.xml$", n, re.I)]
            if not theme_candidates:
                return out
            theme_candidates.sort()
            raw = zf.read(theme_candidates[0])
        root = etree.fromstring(raw)
        ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        clr_scheme = root.find(".//a:clrScheme", ns)
        if clr_scheme is None:
            return out
        for slot in ("dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"):
            node = clr_scheme.find(f"a:{slot}", ns)
            if node is None:
                continue
            srgb = node.find("a:srgbClr", ns)
            if srgb is not None and srgb.get("val"):
                out[slot] = _norm_hex(srgb.get("val"))
                continue
            sys_clr = node.find("a:sysClr", ns)
            if sys_clr is not None and sys_clr.get("lastClr"):
                out[slot] = _norm_hex(sys_clr.get("lastClr"))
    except Exception:
        return out
    return out


def derive_theme_from_hex(
    primary_hex: str,
    *,
    name: str = "Custom",
    mood: str = "warm_layered",
    font_name: str = DEFAULT_FONT_FAMILY,
    accent_hexes: Optional[List[str]] = None,
) -> RenderTheme:
    """Derive a balanced, restrained 12-step visual token palette from a single primary hex."""
    pri = _norm_hex(primary_hex, "#2563EB")
    h, l, s = _hex_to_hls(pri)

    # Clamp primary lightness so white text on primary_deep always has strong contrast
    main_l = max(0.34, min(0.54, l))
    main_s = max(0.18, min(0.88, s)) if s > 0.08 else s

    primary_main = _hls_to_hex(h, main_l, main_s)
    primary_deep = _hls_to_hex(h, max(0.24, main_l - 0.10), min(0.92, main_s * 1.05))
    primary_mid = _hls_to_hex(h, min(0.62, main_l + 0.09), main_s * 0.94)
    primary_soft = _hls_to_hex(h, min(0.74, main_l + 0.22), main_s * 0.80)
    primary_pale = _hls_to_hex(h, 0.88, min(0.55, main_s * 0.65))
    tint_bg = _hls_to_hex(h, 0.96, min(0.55, main_s * 0.60))
    tint_line = _hls_to_hex(h, 0.87, min(0.45, main_s * 0.45))

    eff_mood = mood if mood in ("warm_layered", "charcoal_executive") else "warm_layered"
    eff_font = str(font_name or DEFAULT_FONT_FAMILY).strip() or DEFAULT_FONT_FAMILY

    # Build a restrained 6-series chart palette (never garish rainbow)
    if eff_mood == "charcoal_executive":
        series = [primary_main, "#475569", primary_soft, "#94A3B8", primary_deep, "#CBD5E1"]
    else:
        series = [primary_deep, primary_soft, "#3A3D42", "#78716C", primary_mid, "#A8A29E"]
        if accent_hexes and len(accent_hexes) >= 3:
            # Blend in template's accent3 if distinct enough
            a3 = _norm_hex(accent_hexes[2], "#475569")
            if a3 != primary_deep and a3 != primary_main:
                series[2] = a3

    grad_pairs = tuple(
        (
            col.lstrip("#"),
            _hls_to_hex(_hex_to_hls(col)[0], min(0.82, _hex_to_hls(col)[1] + 0.22), _hex_to_hls(col)[2] * 0.78).lstrip("#"),
        )
        for col in series
    )

    return RenderTheme(
        name=name,
        mood=eff_mood,
        font_name=eff_font,
        primary_deep_hex=primary_deep,
        primary_main_hex=primary_main,
        primary_mid_hex=primary_mid,
        primary_soft_hex=primary_soft,
        primary_pale_hex=primary_pale,
        tint_bg_hex=tint_bg,
        tint_line_hex=tint_line,
        chart_palette_hex=tuple(series),
        chart_grad_pairs=grad_pairs,
    )


def resolve_render_theme(
    theme_cfg: Optional[Dict[str, Any]],
    template_theme_colors: Optional[Dict[str, str]] = None,
) -> RenderTheme:
    """Resolve active RenderTheme from draft theme config + template theme1.xml colors."""
    cfg = theme_cfg or {}
    mode = str(cfg.get("mode") or "template").strip().lower()
    mood = str(cfg.get("mood") or "warm_layered").strip().lower()
    font_name = str(cfg.get("font_family") or DEFAULT_FONT_FAMILY).strip() or DEFAULT_FONT_FAMILY
    tpl_cols = template_theme_colors or {}

    if mode == "custom" and cfg.get("custom_primary"):
        return derive_theme_from_hex(
            str(cfg["custom_primary"]),
            name="自定义主题色",
            mood=mood,
            font_name=font_name,
        )

    if mode == "preset":
        pid = str(cfg.get("preset_id") or "executive_slate")
        preset = THEME_PRESETS.get(pid) or THEME_PRESETS["executive_slate"]
        return derive_theme_from_hex(
            preset["primary"],
            name=preset["name"],
            mood=mood,
            font_name=font_name,
        )

    # Default: extract from template's theme1.xml accent1, fallback to executive_slate
    accent1 = tpl_cols.get("accent1")
    if accent1:
        accents = [tpl_cols.get(f"accent{i}") for i in range(1, 7) if tpl_cols.get(f"accent{i}")]
        return derive_theme_from_hex(
            accent1,
            name="模板自动主题",
            mood=mood,
            font_name=font_name,
            accent_hexes=accents,
        )

    preset = THEME_PRESETS["executive_slate"]
    return derive_theme_from_hex(preset["primary"], name=preset["name"], mood=mood, font_name=font_name)


def list_theme_presets() -> List[Dict[str, Any]]:
    out = []
    for pid, meta in THEME_PRESETS.items():
        rt = derive_theme_from_hex(meta["primary"], name=meta["name"])
        out.append({
            "id": pid,
            "name": meta["name"],
            "primary": meta["primary"],
            "tokens": rt.to_frontend_dict(),
        })
    return out
