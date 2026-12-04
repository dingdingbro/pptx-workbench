"""Pure-function Data Layout Math Layer (zero theme coupling).

1:1 mirrored with frontend/js/slides/data-layout-math.js.
Provides:
- CJK / ASCII / digit / % width & wrapped line estimation
- Content-aware table font fitting (`fit_table_pt`) with restrained executive ceiling
- Two-stage elastic row height allocation (`alloc_min_want`) for stack_v & grid_4
- 3-state chart data-label density solver (`resolve_chart_labels_on`)
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

PT_CM = 0.0352778

TABLE_SPEC: Dict[str, Dict[str, Any]] = {
    "tbl_three_line": {"cap": 14, "max_cols": 12, "max_pt": 13.5, "sum": True, "hdr_rows": 1, "first_w": 1.55},
    "tbl_focus_col": {"cap": 14, "max_cols": 12, "max_pt": 13.5, "sum": True, "hdr_rows": 1, "first_w": 1.5},
    "tbl_inline_bars": {"cap": 12, "max_cols": 9, "max_pt": 13.0, "sum": True, "hdr_rows": 1, "first_w": 1.4, "extra_bar_col": True},
    "mat_heat_table": {"cap": 14, "max_cols": 12, "max_pt": 13.5, "sum": True, "hdr_rows": 1, "first_w": 1.5},
    "tbl_two_tier": {"cap": 13, "max_cols": 12, "max_pt": 13.0, "sum": True, "hdr_rows": 2, "first_w": 1.45},
    "prog_task_table": {"cap": 12, "max_cols": 8, "max_pt": 13.5, "sum": False, "hdr_rows": 1, "first_w": 1.55},
    "kpi_rank_table": {"cap": 10, "max_cols": 8, "max_pt": 12.8, "sum": True, "hdr_rows": 1, "first_w": 1.5, "builtin_w_factor": 0.67},
    "kpi_delta_rank": {"cap": 10, "max_cols": 5, "max_pt": 13.2, "sum": False, "hdr_rows": 1, "fixed_ratios": [0.10, 0.28, 0.19, 0.19, 0.24]},
    "prog_status_light": {"cap": 12, "max_cols": 5, "max_pt": 13.2, "sum": False, "hdr_rows": 1, "fixed_ratios": [0.22, 0.19, 0.17, 0.17, 0.25]},
}

CHART_LIKE_VARIANTS = {
    "mat_full_line",
    "mat_bar_combo",
    "ins_stacked_alert",
    "ins_chart_points",
    "chart_pct_stack",
    "chart_small_multiples",
}


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def em_of(ch: str) -> float:
    if not ch:
        return 0.0
    c = ord(ch)
    if c <= 0x7F:
        if ch == "%":
            return 0.90
        if 65 <= c <= 90:
            return 0.68
        if 48 <= c <= 57:
            return 0.60
        if 97 <= c <= 122:
            return 0.56
        if ch == " ":
            return 0.33
        return 0.50
    if 0xFF61 <= c <= 0xFF9F:
        return 0.50
    return 1.0


def em_width(text: Any) -> float:
    return sum(em_of(ch) for ch in str(text or ""))


def count_lines(text: Any, w_cm: float, pt: float) -> int:
    usable_w = max(0.35, float(w_cm or 0.35))
    fpt = max(6.0, float(pt or 10.0))
    max_em = max(1.0, (usable_w / (fpt * PT_CM)) * 0.94)
    lines = 0
    for para in str(text or "").splitlines() or [""]:
        cur = 0.0
        l_cnt = 1
        for ch in para:
            e = em_of(ch)
            if cur + e > max_em and cur > 0:
                l_cnt += 1
                cur = e
            else:
                cur += e
        lines += l_cnt
    return max(1, lines)


def text_height_cm(text: Any, w_cm: float, pt: float, line_spacing: float = 1.32) -> float:
    return count_lines(text, w_cm, pt) * max(6.0, float(pt or 10.0)) * PT_CM * line_spacing


def fit_table_pt(
    headers: Sequence[Any],
    rows: Sequence[Sequence[Any]],
    w_cm: float,
    h_cm: float,
    *,
    variant: str = "tbl_three_line",
    has_summary: bool = False,
    col_widths: Optional[Sequence[float]] = None,
    has_builtin_box: bool = False,
    key_col: int = 1,
) -> Dict[str, Any]:
    """Content-aware automatic table font fitting — 1:1 mirrored with frontend fitTablePt."""
    spec = TABLE_SPEC.get(str(variant or "tbl_three_line"), TABLE_SPEC["tbl_three_line"])
    hdrs = [str(h if h is not None else "") for h in (headers or [])]
    rws = [list(r) for r in (rows or []) if isinstance(r, (list, tuple))]
    if not hdrs:
        return {"pt": 11.0, "dense": False, "need_h": 2.0}

    shown = rws[: spec["cap"]]
    n_body = len(shown) + (1 if (spec["sum"] and has_summary and len(shown) >= 2) else 0)
    n_hdr = int(spec.get("hdr_rows", 1))
    w_factor = float(spec.get("builtin_w_factor", 1.0)) if has_builtin_box else 1.0
    W = max(2.5, float(w_cm or 12.0) * w_factor)
    H = max(1.8, float(h_cm or 6.0))

    fixed_ratios = spec.get("fixed_ratios")
    if fixed_ratios:
        n_cols = len(fixed_ratios)
        col_w = [r * W for r in fixed_ratios]
        if variant == "kpi_delta_rank":
            pc = max(1, len(hdrs) - 2)
            cc = max(1, len(hdrs) - 1)
            probe_hdr = ["名次", hdrs[0] or "单位", hdrs[pc] if pc < len(hdrs) else "前期", hdrs[cc] if cc < len(hdrs) else "本期", "环比变化"]

            def probe_row(ri: int) -> List[str]:
                r = shown[ri]
                return [
                    "08",
                    str(r[0] if len(r) > 0 else ""),
                    str(r[pc] if pc < len(r) else ""),
                    str(r[cc] if cc < len(r) else ""),
                    "▲ 12.5",
                ]
        else:
            kc = int(clamp(key_col, 0, max(0, len(hdrs) - 1)))
            probe_hdr = [hdrs[0] or "单位", hdrs[kc] if kc < len(hdrs) else "实际", "目标", "差距", "达标状态"]

            def probe_row(ri: int) -> List[str]:
                r = shown[ri]
                return [
                    str(r[0] if len(r) > 0 else ""),
                    str(r[kc] if kc < len(r) else ""),
                    "90.0%",
                    "−12.5",
                    "● 未达标",
                ]
    else:
        n_cols = min(len(hdrs), int(spec["max_cols"]))
        extra_bar = bool(spec.get("extra_bar_col"))
        eff_n = n_cols + 1 if extra_bar else n_cols
        if col_widths and len(col_widths) >= n_cols and not extra_bar:
            ws = [max(0.02, float(x or 0)) for x in list(col_widths)[:n_cols]]
            tot = sum(ws) or 1.0
            col_w = [(x / tot) * W for x in ws]
        else:
            first_w = float(spec.get("first_w", 1.5))
            weights = [
                first_w if ci == 0 else (1.55 if (extra_bar and ci == eff_n - 1) else 1.0)
                for ci in range(eff_n)
            ]
            tot = sum(weights) or 1.0
            col_w = [(wt / tot) * W for wt in weights[:n_cols]]
        probe_hdr = hdrs[:n_cols]

        def probe_row(ri: int) -> List[str]:
            r = shown[ri]
            return [str(r[ci] if ci < len(r) else "") for ci in range(n_cols)]

    pad_h = 0.28

    def eval_fit(pt: float, pad_v: float) -> Tuple[bool, float]:
        total_h = 0.0
        max_hdr_l = 1
        for ci in range(n_cols):
            cell_txt = probe_hdr[ci] or ""
            cw = max(0.55, col_w[ci] - pad_h)
            l_cnt = count_lines(cell_txt, cw, pt)
            if l_cnt > 2 or (l_cnt > 1 and em_width(cell_txt) <= 4.2 and "\n" not in cell_txt):
                return False, 999.0
            max_hdr_l = max(max_hdr_l, l_cnt)
        total_h += max_hdr_l * pt * PT_CM * 1.24 + pad_v + 0.08
        if n_hdr == 2:
            total_h += pt * PT_CM * 1.22 + pad_v
        for ri in range(len(shown)):
            cs = probe_row(ri)
            max_l = 1
            for ci in range(n_cols):
                cw = max(0.55, col_w[ci] - pad_h)
                l_cnt = count_lines(cs[ci] or "", cw, pt)
                if l_cnt > 2:
                    return False, 999.0
                max_l = max(max_l, l_cnt)
            total_h += max_l * pt * PT_CM * 1.22 + pad_v
        if spec["sum"] and has_summary and len(shown) >= 2:
            total_h += pt * PT_CM * 1.22 + pad_v
        return total_h <= H * 0.97, total_h

    base_max = float(spec.get("max_pt", 13.5))
    if n_body <= 3:
        max_pt = min(15.0, base_max + 1.5)
    elif n_body <= 5:
        max_pt = min(14.0, base_max + 0.5)
    elif n_body <= 7:
        max_pt = min(13.0, base_max)
    elif n_body <= 10:
        max_pt = 12.0
    else:
        max_pt = 11.0

    pt = max_pt
    last_need = H
    while pt >= 8.5 - 1e-6:
        ok, need_h = eval_fit(pt, 0.30)
        if ok:
            return {"pt": round(pt * 2.0) / 2.0, "dense": False, "need_h": need_h}
        last_need = need_h
        pt -= 0.5

    pt = min(max_pt, 10.5)
    while pt >= 7.5 - 1e-6:
        ok, need_h = eval_fit(pt, 0.14)
        if ok:
            return {"pt": round(pt * 2.0) / 2.0, "dense": True, "need_h": need_h}
        last_need = need_h
        pt -= 0.5
    return {"pt": 7.5, "dense": True, "need_h": last_need}


def alloc_min_want(avail: float, mins: Sequence[float], wants: Sequence[float]) -> List[float]:
    n = len(mins)
    if n == 0:
        return []
    total_avail = max(1.0, float(avail or 1.0))
    safe_mins = [max(0.5, float(m or 0.5)) for m in mins]
    safe_wants = [max(safe_mins[i], float(w or safe_mins[i])) for i, w in enumerate(wants)]

    sum_min = sum(safe_mins)
    if sum_min >= total_avail:
        return [(m / sum_min) * total_avail for m in safe_mins]
    out = list(safe_mins)
    rest = total_avail - sum_min
    gaps = [max(0.0, safe_wants[i] - safe_mins[i]) for i in range(n)]
    sum_gap = sum(gaps)
    if sum_gap > 0:
        k = min(1.0, rest / sum_gap)
        for i in range(n):
            out[i] += gaps[i] * k
        rest -= sum_gap * k
    if rest > 0.01:
        sum_out = sum(out) or 1.0
        for i in range(n):
            out[i] += rest * (out[i] / sum_out)
    return out


def estimate_block_height_demand(blk: Dict[str, Any], w_cm: float, *, has_hdr: bool = False) -> Dict[str, float]:
    variant = str((blk or {}).get("variant") or "tbl_three_line")
    rows = [r for r in ((blk or {}).get("rows") or []) if isinstance(r, (list, tuple))]
    raw_att = (blk or {}).get("attachments") if isinstance((blk or {}).get("attachments"), dict) else ((blk or {}).get("att") if isinstance((blk or {}).get("att"), dict) else {})
    has_kpi = bool(raw_att.get("kpi"))
    has_alert = bool(raw_att.get("alert"))
    has_side = bool(raw_att.get("side"))
    has_points = bool(raw_att.get("points"))
    side_pos = str(raw_att.get("side_pos") or "auto")

    hdr_h = 0.82 if has_hdr else 0.0
    bands_h = (1.85 if has_kpi else 0.0) + (1.15 if has_alert else 0.0)

    spec = TABLE_SPEC.get(variant)
    if spec:
        sm = str((blk or {}).get("summary_mode") or "").lower()
        has_sum = bool(spec["sum"]) and len(rows) >= 2 and (sm in ("sum", "avg") or (blk or {}).get("show_summary_row") is True)
        n_rows = min(len(rows), int(spec["cap"])) + int(spec.get("hdr_rows", 1)) + (1 if has_sum else 0)
        body_min = max(2.6, n_rows * 0.54)
        body_want = clamp(n_rows * 0.84 + 0.4, 3.6, 11.5)
    elif variant in CHART_LIKE_VARIANTS:
        body_min = 3.2
        body_want = clamp(float(w_cm or 14.0) * 0.34, 4.8, 8.8)
    elif variant == "kpi_cards":
        body_min = 3.6
        body_want = 5.4
    else:
        n = min(len(rows) or 4, 8)
        body_min = clamp(n * 0.42 + 0.9, 2.6, 4.8)
        body_want = clamp(n * 0.68 + 1.4, 3.8, 8.2)

    note_add_min = 0.0
    note_add_want = 0.0
    if has_side or has_points:
        likely_bottom = (
            side_pos in ("bottom", "top")
            or (side_pos == "auto" and float(w_cm or 14.0) < 18.0)
        )
        if likely_bottom:
            txt_len = len(str((blk or {}).get("side_text") or "").strip())
            lines = max(1, min(4, math.ceil(max(28, txt_len) / max(12.0, (float(w_cm or 14.0) - 3.0) * 2.1))))
            need_h = 1.1 + lines * 0.46 + (0.3 if (has_points and not has_side) else 0.0)
            note_add_min = clamp(need_h, 1.35, 3.2)
            note_add_want = clamp(need_h + 0.35, 1.6, 3.6)

    return {
        "min": hdr_h + bands_h + body_min + note_add_min,
        "want": hdr_h + bands_h + body_want + note_add_want,
    }


def compute_auto_row_ratios(
    blocks: Sequence[Dict[str, Any]],
    lay: str,
    area_w_cm: float = 31.3,
    area_h_cm: float = 12.6,
    col_ratios: Sequence[float] = (0.5, 0.5),
) -> List[float]:
    if not blocks or len(blocks) < 2:
        return [1.0]
    if lay == "stack_v":
        gap = 0.44
        avail = max(4.0, float(area_h_cm) - gap)
        dms = [estimate_block_height_demand(b, area_w_cm, has_hdr=bool(b.get("subtitle"))) for b in blocks[:2]]
        hs = alloc_min_want(avail, [d["min"] for d in dms], [d["want"] for d in dms])
        r0 = clamp(hs[0] / avail, 0.34, 0.66)
        return [round(r0, 3), round(1.0 - r0, 3)]
    if lay == "grid_4":
        n = min(4, len(blocks))
        if n <= 2:
            return [1.0]
        gx, gy = 0.52, 0.42
        avail_w = max(8.0, float(area_w_cm) - gx)
        avail_h = max(4.0, float(area_h_cm) - gy)
        cr = list(col_ratios[:2]) if len(col_ratios) >= 2 else [0.5, 0.5]
        row_ids = [[i for i in (0, 1) if i < n], [i for i in (2, 3) if i < n]]
        mins: List[float] = []
        wants: List[float] = []
        for ids in row_ids:
            has_hdr = any(bool(blocks[i].get("subtitle")) for i in ids)
            dms = [estimate_block_height_demand(blocks[i], avail_w * cr[i % 2], has_hdr=has_hdr) for i in ids]
            mins.append(max(d["min"] for d in dms))
            wants.append(max(d["want"] for d in dms))
        hs = alloc_min_want(avail_h, mins, wants)
        r0 = clamp(hs[0] / avail_h, 0.36, 0.64)
        return [round(r0, 3), round(1.0 - r0, 3)]
    return [1.0]


def get_chart_label_mode(cfg: Dict[str, Any]) -> str:
    mode = str((cfg or {}).get("data_labels_mode") or "").strip().lower()
    if mode in ("on", "off", "auto"):
        return mode
    if (cfg or {}).get("show_data_labels") is False or (cfg or {}).get("chart_show_labels") is False:
        return "off"
    if (cfg or {}).get("show_data_labels") is True or (cfg or {}).get("chart_show_labels") is True:
        return "on"
    return "auto"


def resolve_chart_labels_on(
    cfg: Dict[str, Any],
    variant: str,
    w_cm: float,
    n_series: int,
    n_cats: int,
) -> bool:
    mode = get_chart_label_mode(cfg)
    if mode == "on":
        return True
    if mode == "off":
        return False
    W = max(3.0, float(w_cm or 14.0))
    ser = max(1, int(n_series or 1))
    cats = max(1, int(n_cats or 1))
    if variant == "mat_full_line":
        return ser <= 3 and (W / cats) >= 1.45
    if variant in ("mat_bar_combo", "ins_chart_points"):
        return (W * 0.78) / (cats * ser) >= 0.48
    if variant == "ins_stacked_alert":
        return (W / cats) >= 1.15 and ser <= 4
    if variant == "chart_pct_stack":
        return W >= 8.5
    return False


def pick_horizontal_points_grid(
    points: Sequence[Any],
    area_w_cm: float,
    font_pt: float = 10.4,
    gap_cm: float = 0.22,
) -> Dict[str, Any]:
    """Optimal horizontal column count (1..3) for bottom/top numbered points (1:1 with frontend)."""
    pts = [str(p).strip() for p in (points or []) if str(p or "").strip()]
    n = len(pts)
    if n == 0:
        return {"cols": 1, "rows": 0, "col_w": area_w_cm, "per_row_h": 0.0, "total_h": 0.0}
    W = max(3.5, float(area_w_cm or 10.0))
    max_cols = min(3, n)
    best: Optional[Dict[str, Any]] = None
    for pc in range(max_cols, 0, -1):
        col_w = (W - (pc - 1) * gap_cm) / pc
        if col_w < 4.2 and pc > 1:
            continue
        rows = math.ceil(n / pc)
        txt_w = max(2.0, col_w - 1.32)
        per_row_h = max([0.72] + [text_height_cm(p, txt_w, font_pt, 1.28) + 0.34 for p in pts])
        total_h = per_row_h * rows + (rows - 1) * gap_cm
        if best is None or total_h < best["total_h"] - 0.04:
            best = {"cols": pc, "rows": rows, "col_w": col_w, "per_row_h": per_row_h, "total_h": total_h}
    return best or {"cols": 1, "rows": n, "col_w": W, "per_row_h": 0.9, "total_h": n * 0.9 + (n - 1) * gap_cm}


def fit_restrained_side_pt(body_text: str, txt_w_cm: float, avail_body_h_cm: float, base_pt: float = 10.8) -> float:
    """Restrained executive side-card body font in [0.90x..1.15x] of base_pt (1:1 with frontend)."""
    cands = (12.4, 11.8, 11.2, base_pt, 10.2, 9.6)
    target_h = max(0.8, float(avail_body_h_cm or 3.0)) * 0.78
    for pt in cands:
        if pt > base_pt * 1.15 + 0.05:
            continue
        if text_height_cm(body_text, txt_w_cm, pt, 1.34) <= target_h:
            return pt
    return 9.6
