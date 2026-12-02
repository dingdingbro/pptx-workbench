"""Global & per-box typography engine (line spacing, first-line indent, paragraph spacing)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from pptx.util import Pt

DEFAULT_TYPOGRAPHY: Dict[str, float] = {
    "line_spacing": 1.30,
    "first_line_indent_em": 0.0,
    "space_after_pt": 3.0,
}

# Roles that inherit global body typography (headers, TOC, and table numbers are exempt from indent)
_BODY_ROLES = {"annot", "etb_body", "theme_box", "warn_body", "free_body"}


def resolve_typography(
    draft: Optional[Dict[str, Any]],
    scfg: Optional[Dict[str, Any]],
    box_id: str,
    role: str,
    obj: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute effective typography for a textbox by merging global settings with box overrides."""
    g = (draft or {}).get("typography") or {}
    is_body = role in _BODY_ROLES

    def _safe_float(val: Any, default: float) -> float:
        try:
            return float(val)
        except (TypeError, ValueError):
            return default

    g_ls = _safe_float(g.get("line_spacing"), DEFAULT_TYPOGRAPHY["line_spacing"])
    g_ind = _safe_float(g.get("first_line_indent_em"), DEFAULT_TYPOGRAPHY["first_line_indent_em"])
    g_sa = _safe_float(g.get("space_after_pt"), DEFAULT_TYPOGRAPHY["space_after_pt"])

    ovs = (scfg or {}).get("box_overrides") or {}
    ov = ovs.get(box_id) if isinstance(ovs, dict) else None

    ls = g_ls if is_body else 1.20
    ind = g_ind if is_body else 0.0
    sa = g_sa if is_body else 2.0

    for src in (ov, obj):
        if not isinstance(src, dict):
            continue
        if src.get("line_spacing") not in (None, ""):
            ls = _safe_float(src["line_spacing"], ls)
        if src.get("indent_em") not in (None, ""):
            ind = _safe_float(src["indent_em"], ind)
        if src.get("space_after_pt") not in (None, ""):
            sa = _safe_float(src["space_after_pt"], sa)

    return {
        "line_spacing": max(0.8, min(3.0, ls)),
        "indent_em": max(0.0, min(6.0, ind)) if is_body else 0.0,
        "space_after_pt": max(0.0, min(36.0, sa)),
        "is_body": is_body,
    }


def apply_para_typography(
    p,
    font_pt: float,
    *,
    line_spacing: Optional[float] = None,
    indent_em: float = 0.0,
    space_after_pt: Optional[float] = None,
    exempt: bool = False,
) -> None:
    """Apply line spacing, space after, and OOXML <a:pPr indent> cleanly to a paragraph."""
    if line_spacing is not None:
        p.line_spacing = float(line_spacing)
    if space_after_pt is not None:
        p.space_after = Pt(float(space_after_pt))
    pPr = p._p.get_or_add_pPr()
    if not exempt and indent_em > 0.01:
        emu = int(round(max(8.0, float(font_pt)) * float(indent_em) * 12700))
        pPr.set("marL", "0")
        pPr.set("indent", str(emu))
    else:
        if "indent" in pPr.attrib:
            del pPr.attrib["indent"]
