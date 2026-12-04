"""Stateless non-destructive Column View engine (hide columns, sort w/ pinned summary rows, custom widths & alignments)."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from pptx.enum.text import PP_ALIGN

SUMMARY_ROW_PIN_RE = re.compile(r"^(合计|总计|小计|平均|均值|汇总|total|sum|avg)", re.IGNORECASE)

OOXML_NUM_FORMATS: Dict[str, str] = {
    "int": "0",
    "1dp": "0.0",
    "pct": '0.0"%"',
}


@dataclass(frozen=True)
class ColViewResult:
    vis_indices: Tuple[int, ...]
    widths: Optional[Tuple[float, ...]] = None
    aligns: Optional[Tuple[Optional[Any], ...]] = None


def parse_col_view_num(val: Any) -> Optional[float]:
    txt = re.sub(r"[,，%人分元个项\s]", "", str(val if val is not None else ""))
    if not txt or txt in ("—", "-", "–", "/"):
        return None
    try:
        return float(txt)
    except ValueError:
        return None


def format_num_by_cfg(val: Any, num_format: Optional[str]) -> str:
    if val is None or val == "":
        return ""
    s = str(val)
    if not num_format or num_format == "auto":
        return s
    has_pct = "%" in s
    clean = s.replace(",", "").replace("，", "").replace("%", "").strip()
    try:
        num = float(clean)
    except ValueError:
        return s
    if num_format == "int":
        return f"{int(round(num))}{'%' if has_pct else ''}"
    if num_format == "1dp":
        return f"{num:.1f}{'%' if has_pct else ''}"
    if num_format == "pct":
        return f"{num:.1f}%"
    return s


def apply_col_view(cfg: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[ColViewResult]]:
    """Return a derived view cfg with hidden_cols/sort/num_format applied (original cfg untouched) + ColViewResult."""
    hidden = cfg.get("hidden_cols")
    sort_cfg = cfg.get("sort")
    widths = cfg.get("col_widths")
    aligns = cfg.get("col_align")
    num_fmt = str(cfg.get("num_format") or "auto").strip()

    has_ops = bool(
        hidden
        or (isinstance(sort_cfg, dict) and sort_cfg.get("dir") in ("asc", "desc"))
        or (isinstance(widths, list) and widths)
        or (isinstance(aligns, dict) and aligns)
        or (num_fmt in ("int", "1dp", "pct"))
    )
    if not has_ops:
        return cfg, None

    headers = [str(x or "") for x in (cfg.get("headers") or [])]
    rows = [list(r) for r in (cfg.get("rows") or []) if isinstance(r, (list, tuple))]
    ncols = len(headers)
    if ncols == 0:
        return cfg, None

    hid_set = set()
    for raw in (hidden or []):
        try:
            ci = int(raw)
        except (TypeError, ValueError):
            continue
        # Column 0 (entity/dimension column) is never hidden so rows keep labels
        if 1 <= ci < ncols:
            hid_set.add(ci)

    vis = [ci for ci in range(ncols) if ci not in hid_set]
    if not vis:
        vis = [0]

    if isinstance(sort_cfg, dict) and sort_cfg.get("dir") in ("asc", "desc"):
        try:
            sc = int(sort_cfg.get("col"))
        except (TypeError, ValueError):
            sc = -1
        if 0 <= sc < ncols:
            is_pinned = [bool(SUMMARY_ROW_PIN_RE.match(str((r[0] if r else "") or "").strip())) for r in rows]
            pinned_rows = [r for r, p in zip(rows, is_pinned) if p]
            body_rows = [r for r, p in zip(rows, is_pinned) if not p]
            desc = sort_cfg.get("dir") == "desc"
            if sc == 0:
                body_rows.sort(key=lambda r: str(r[0] if r else ""), reverse=desc)
                rows = body_rows + pinned_rows
            else:
                num_rows = [r for r in body_rows if parse_col_view_num(r[sc] if sc < len(r) else "") is not None]
                txt_rows = [r for r in body_rows if parse_col_view_num(r[sc] if sc < len(r) else "") is None]
                num_rows.sort(key=lambda r: parse_col_view_num(r[sc]) or 0.0, reverse=desc)
                rows = num_rows + txt_rows + pinned_rows

    out = dict(cfg)
    out["headers"] = [headers[ci] for ci in vis]
    out_rows: List[List[str]] = []
    for r in rows:
        vis_row = []
        for pos, ci in enumerate(vis):
            cell_v = r[ci] if ci < len(r) else ""
            if pos > 0 and num_fmt in ("int", "1dp", "pct"):
                cell_v = format_num_by_cfg(cell_v, num_fmt)
            vis_row.append(cell_v)
        out_rows.append(vis_row)
    out["rows"] = out_rows

    hc = cfg.get("highlight_col")
    if hc not in (None, ""):
        try:
            hci = int(hc)
            out["highlight_col"] = str(vis.index(hci)) if hci in vis else ""
        except (TypeError, ValueError):
            pass

    vis_widths: Optional[Tuple[float, ...]] = None
    if isinstance(widths, list) and widths:
        parsed_w: List[float] = []
        for i in range(ncols):
            try:
                val = float(widths[i]) if i < len(widths) else 1.0
                parsed_w.append(max(0.03, val) if val > 0 else 1.0)
            except (TypeError, ValueError):
                parsed_w.append(1.0)
        vis_widths = tuple(parsed_w[ci] for ci in vis)

    vis_aligns: Optional[Tuple[Optional[Any], ...]] = None
    if isinstance(aligns, dict) and aligns:
        amap = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}
        mapped = tuple(amap.get(str(aligns.get(str(ci)) or "").lower()) for ci in vis)
        if any(a is not None for a in mapped):
            vis_aligns = mapped

    return out, ColViewResult(vis_indices=tuple(vis), widths=vis_widths, aligns=vis_aligns)
