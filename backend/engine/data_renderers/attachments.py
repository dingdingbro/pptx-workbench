"""Universal Detachable Attachments Renderer (Top KPI Band, Side Conclusion Card, Numbered Points, Alert Banner).

100% shared centimeter layout contract with frontend/js/slides/data-attachments.js.
"""
from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional, Tuple

from pptx.enum.text import MSO_ANCHOR

from backend.engine.primitives import (
    add_auto_pill,
    add_rect,
    add_textbox,
    add_vline,
    clean_placeholder_text,
    fmt_num,
    to_num,
)
from backend.engine.theme import RenderTheme

ATT_KPI_H = 1.88
ATT_ALERT_H = 1.10
ATT_GAP_V = 0.26
ATT_GAP_H = 0.38
ATT_SIDE_RATIO = 0.30
ATT_NARROW_W = 19.5
_VALID_SIDE_POS = {"auto", "left", "right", "bottom", "top"}
_TABLE_CONTENT_HEIGHT_VARIANTS = {
    "tbl_three_line",
    "tbl_focus_col",
    "tbl_inline_bars",
    "mat_heat_table",
    "tbl_two_tier",
    "prog_task_table",
    "prog_status_light",
    "kpi_delta_rank",
    "kpi_rank_table",
}


def estimate_text_height_cm(text: str, box_w_cm: float, font_pt: float, line_spacing: float = 1.38) -> float:
    """Deterministic CJK/ASCII wrapped text height (cm) — shared 1:1 with frontend data-attachments.js."""
    s = str(text or "").strip()
    if not s:
        return font_pt * 0.0352778 * line_spacing
    ch_w = font_pt * 0.0352778 * 1.12
    usable_w = max(1.8, float(box_w_cm))
    max_units = max(4.0, usable_w / max(0.18, ch_w))
    total_lines = 0
    for para in s.splitlines():
        if not para:
            total_lines += 1
            continue
        units = sum(1.0 if ord(ch) > 127 else 0.58 for ch in para)
        total_lines += max(1, math.ceil(units / max_units))
    return total_lines * font_pt * 0.0352778 * line_spacing


def estimate_table_natural_height_cm(
    variant: str,
    n_rows: int,
    has_summary: bool,
    w_cm: float,
    avail_h_cm: float,
    scale_f: float = 1.0,
) -> Optional[float]:
    if str(variant or "tbl_three_line") not in _TABLE_CONTENT_HEIGHT_VARIANTS:
        return None
    body_rows = max(1, min(12, int(n_rows or 1))) + (1 if has_summary else 0)
    hdr_h = (1.55 if variant == "tbl_two_tier" else 1.18) * max(0.88, scale_f)
    max_per_row = 1.58 if body_rows <= 3 else (1.72 if body_rows <= 6 else 1.45)
    return min(avail_h_cm, hdr_h + body_rows * max_per_row)


def fit_band_font_pt(text: str, txt_w_cm: float, card_h_cm: float, is_spacious_v: bool = True) -> float:
    """Pick the largest clean font (pt) fitting comfortably inside (txt_w_cm, card_h_cm) — 1:1 with frontend."""
    avail_h = max(0.55, card_h_cm - (0.62 if is_spacious_v else 0.42))
    cands = (14.5, 13.5, 12.8, 12.0, 11.2, 10.4, 9.6) if is_spacious_v else (11.5, 10.8, 10.2, 9.6, 9.0)
    for pt in cands:
        if estimate_text_height_cm(text, txt_w_cm, pt, 1.32) <= avail_h:
            return pt
    return cands[-1]


def estimate_min_main_w_cm(variant: str, ncols: int = 4) -> float:
    """Content-aware minimum comfortable width (cm) for main visual before auto-docking side panel to bottom."""
    v = str(variant or "tbl_three_line")
    if v in ("mat_full_line", "mat_bar_combo", "ins_stacked_alert", "ins_chart_points", "chart_pct_stack"):
        return 12.4
    if v in ("kpi_capsule_rank", "prog_bars_card", "prog_target_bar"):
        return 9.8
    if v in ("kpi_cards", "kpi_hero_rank", "prog_donut_split", "prog_kanban", "chart_small_multiples"):
        return 13.0
    if v in ("prog_status_light", "kpi_delta_rank"):
        return 12.6
    c = max(2, min(8, int(ncols or 4)))
    return min(14.5, 3.2 + c * 1.95)


def extract_att_flags(cfg: Dict[str, Any]) -> Dict[str, Any]:
    raw = cfg.get("attachments") if isinstance(cfg.get("attachments"), dict) else (cfg.get("att") if isinstance(cfg.get("att"), dict) else {})
    if not raw:
        return {}
    raw_pos = str(raw.get("side_pos") or "auto")
    flags = {
        "kpi": bool(raw.get("kpi")),
        "side": bool(raw.get("side")),
        "points": bool(raw.get("points")),
        "alert": bool(raw.get("alert")),
        "side_pos": raw_pos if raw_pos in _VALID_SIDE_POS else "auto",
        "alert_pos": "top" if raw.get("alert_pos") == "top" else "bottom",
    }
    if not (flags["kpi"] or flags["side"] or flags["points"] or flags["alert"]):
        return {}
    return flags


def _compute_auto_facts(
    headers: List[str],
    rows: List[List[str]],
    key_col: int,
    is_pct: bool,
    lower_better: bool,
) -> Dict[str, Any]:
    if len(headers) < 2 or not rows:
        return {"kpis": [], "best": "", "worst": "", "avg": "", "key": ""}
    pairs = [(str(r[0] if r else ""), to_num(r[key_col] if key_col < len(r) else "")) for r in rows]
    valid = [(n, v) for n, v in pairs if v is not None]
    suf = "%" if is_pct else ""
    kname = str(headers[key_col] if key_col < len(headers) else "核心指标").replace("\n", " ")
    if not valid:
        return {"kpis": [], "best": "", "worst": "", "avg": "", "key": kname}
    ordered = sorted(valid, key=lambda x: x[1], reverse=not lower_better)
    avg_v = sum(v for _, v in valid) / len(valid)
    kpis = [
        {"label": f"平均{kname}", "value": f"{fmt_num(avg_v, 1)}{suf}"},
        {"label": "标杆表现", "value": f"{ordered[0][0]} {fmt_num(ordered[0][1], 1)}{suf}"},
        {"label": "重点关注", "value": f"{ordered[-1][0]} {fmt_num(ordered[-1][1], 1)}{suf}"},
        {"label": "统计项数", "value": f"{len(valid)} 项"},
    ]
    return {
        "kpis": kpis,
        "best": f"标杆表现：{ordered[0][0]}（{fmt_num(ordered[0][1], 1)}{suf}）。",
        "worst": f"末位跟进：{ordered[-1][0]}（{fmt_num(ordered[-1][1], 1)}{suf}）。",
        "avg": f"{fmt_num(avg_v, 1)}{suf}",
        "key": kname,
    }


def compute_row_band_sync(
    row_items: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Automatic zero-config horizontal row-sibling alignment (1:1 parity with frontend computeRowBandSync)."""
    if len(row_items) < 2:
        return None

    inspected: List[Dict[str, Any]] = []
    for it in row_items:
        cfg = it["cfg"]
        _, _, w, h0 = it["rect_cm"]
        headers = it["headers"]
        rows = it["rows"]
        key_col = it["key_col"]
        is_pct = it["is_pct"]
        lower_b = it["lower_better"]
        scale_f = it["scale_f"]
        variant = str(cfg.get("variant") or "tbl_three_line")
        is_nat_tbl = variant in _TABLE_CONTENT_HEIGHT_VARIANTS
        flags = extract_att_flags(cfg)
        if not flags:
            inspected.append({"has_bottom_band": False, "is_full_height": not is_nat_tbl, "H": h0})
            continue

        h = h0
        facts = _compute_auto_facts(headers, rows, key_col, is_pct, lower_b)
        if flags["kpi"]:
            kh = min(ATT_KPI_H, h * 0.24) if h < 6.8 else min(ATT_KPI_H, max(1.42, h * 0.19))
            h -= kh + ATT_GAP_V
        alert_txt = clean_placeholder_text(cfg.get("alert_text")) or facts["worst"]
        has_bottom_alert = bool(flags["alert"] and alert_txt and flags["alert_pos"] != "top")
        if flags["alert"] and alert_txt:
            ah = min(ATT_ALERT_H, max(0.88, h * 0.14))
            h -= ah + ATT_GAP_V

        if not (flags["side"] or flags["points"]) or has_bottom_alert:
            inspected.append({"has_bottom_band": False, "is_full_height": not is_nat_tbl, "H": h0})
            continue

        min_main_w = estimate_min_main_w_cm(variant, len(headers))
        req_pos = flags["side_pos"]
        if req_pos == "auto":
            can_fit_side = (w - max(4.0, w * 0.26) - ATT_GAP_H) >= min_main_w
            eff_pos = "right" if can_fit_side else "bottom"
        elif req_pos in ("left", "right") and w < 8.6:
            eff_pos = "bottom"
        else:
            eff_pos = req_pos

        if eff_pos != "bottom":
            inspected.append({"has_bottom_band": False, "is_full_height": not is_nat_tbl, "H": h0})
            continue

        skip_hero_avg = bool(flags["kpi"])
        custom_body = clean_placeholder_text(cfg.get("side_text"))
        inline_parts = (
            [custom_body]
            if custom_body
            else [p for p in (f"平均{facts['key']} {facts['avg']}" if (facts["avg"] and not skip_hero_avg) else "", facts["best"], facts["worst"]) if p]
        )
        side_inline_txt = " ".join(inline_parts)
        is_spacious_v = h0 >= 9.0
        band_font_pt = 12.2 * max(0.86, scale_f) if is_spacious_v else 10.6 * scale_f
        bh = 2.15 if is_spacious_v else 1.38
        sw_b = (w - 0.26) * 0.5 if flags["points"] else w
        txt_w_b = max(2.6, sw_b - (3.20 if is_spacious_v else 2.65))
        if flags["side"]:
            txt_w = max(2.6, sw_b - 2.85)
            txt_h = estimate_text_height_cm(side_inline_txt, txt_w, band_font_pt, 1.44 if is_spacious_v else 1.38)
            bh = max(2.10 if is_spacious_v else 1.30, txt_h + (0.92 if is_spacious_v else 0.72))
        if flags["points"]:
            pts_need = max(bh, min(2.8, h * 0.34)) if flags["side"] else min(2.1, max(1.35, h * 0.22))
            bh = max(bh, pts_need)
        bh = min(bh, max(2.25, h * 0.44))
        body_pt = fit_band_font_pt(side_inline_txt, txt_w_b, bh, is_spacious_v) if flags["side"] else None
        inspected.append(
            {
                "has_bottom_band": True,
                "is_full_height": True,
                "bh": bh,
                "body_pt": body_pt,
                "has_side": bool(flags["side"]),
                "side_inline_txt": side_inline_txt,
                "txt_w_b": txt_w_b,
                "is_spacious_v": is_spacious_v,
                "avail_h": h,
                "H": h0,
            }
        )

    bottom_items = [x for x in inspected if x["has_bottom_band"]]
    if not bottom_items:
        return None

    min_h = min(x["H"] for x in inspected)
    is_spacious_row = min_h >= 9.0
    sync_bottom_breath = min(0.42, min_h * 0.032) if is_spacious_row else 0.0

    if len(bottom_items) >= 2:
        side_items = [x for x in bottom_items if x["has_side"] and x["body_pt"]]
        sync_body_pt = max(9.5, min(x["body_pt"] for x in side_items)) if len(side_items) >= 2 else None
        min_avail_h = min(x["avail_h"] for x in bottom_items)
        needed_bhs = []
        for x in bottom_items:
            need = x["bh"]
            if x["has_side"]:
                pt = sync_body_pt or x["body_pt"] or 12.0
                pad_v = 0.92 if x["is_spacious_v"] else 0.62
                txt_h = estimate_text_height_cm(x["side_inline_txt"], x["txt_w_b"], pt * 1.08, 1.38)
                need = max(need, txt_h + pad_v)
            needed_bhs.append(need)
        sync_band_h = min(max(needed_bhs), max(2.25, min_avail_h * 0.42))
        return {
            "align_bottom": True,
            "sync_band_h_cm": sync_band_h,
            "sync_body_pt": sync_body_pt,
            "sync_bottom_breath_cm": sync_bottom_breath,
        }

    has_full_sibling = any((not x["has_bottom_band"]) and x["is_full_height"] for x in inspected)
    if has_full_sibling:
        return {
            "align_bottom": True,
            "sync_band_h_cm": None,
            "sync_body_pt": None,
            "sync_bottom_breath_cm": sync_bottom_breath,
        }
    return None


def render_universal_attachments(
    slide,
    cfg: Dict[str, Any],
    rect_cm: Tuple[float, float, float, float],
    *,
    theme: RenderTheme,
    headers: List[str],
    rows: List[List[str]],
    key_col: int,
    is_pct: bool,
    lower_better: bool,
    scale_f: float,
    row_sync: Optional[Dict[str, Any]] = None,
) -> Tuple[float, float, float, float]:
    """Render enabled universal attachments around rect_cm and return remaining (x, y, w, h) for main chart/table."""
    flags = extract_att_flags(cfg)
    if not flags:
        return rect_cm

    x, y, w, h = rect_cm
    facts = _compute_auto_facts(headers, rows, key_col, is_pct, lower_better)
    is_narrow = w < ATT_NARROW_W

    # 1. Top KPI Summary Strip
    if flags["kpi"]:
        user_kpis = [k for k in (cfg.get("kpis") or []) if isinstance(k, dict) and (k.get("label") or k.get("value"))][:4]
        kpis = user_kpis or facts["kpis"]
        if not user_kpis and len(kpis) > 2:
            if w < 13.5:
                kpis = kpis[:2]
            elif is_narrow:
                kpis = kpis[:3]
        kh = min(ATT_KPI_H, h * 0.24) if h < 6.8 else min(ATT_KPI_H, max(1.42, h * 0.19))
        if kpis:
            add_rect(slide, x, y, w, kh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
            add_rect(slide, x, y, w, 0.08, fill=theme.primary_main, border=None, rounded=False)
            cw = w / len(kpis)
            kpi_compact = kh < 1.65 or is_narrow
            lbl_pt = (9.5 if kpi_compact else 10.5) * scale_f
            val_pt = (13.5 if kpi_compact else 16.0) * scale_f
            for i, kp in enumerate(kpis):
                cx = x + i * cw
                if i > 0:
                    add_vline(slide, cx, y + kh * 0.22, kh * 0.58, color=theme.tint_line, pt=0.75)
                add_textbox(slide, cx + 0.24, y + 0.14, max(1.0, cw - 0.44), kh * 0.36, str(kp.get("label") or ""), theme=theme, size_pt=lbl_pt, color=theme.subtext)
                add_textbox(
                    slide,
                    cx + 0.24,
                    y + kh * 0.44,
                    max(1.0, cw - 0.44),
                    kh * 0.50,
                    str(kp.get("value") or "—"),
                    theme=theme,
                    size_pt=val_pt,
                    bold=True,
                    color=theme.primary_deep if i == 0 else theme.text,
                )
        y += kh + ATT_GAP_V
        h -= kh + ATT_GAP_V

    # 2. Top / Bottom Alert Banner
    alert_txt = clean_placeholder_text(cfg.get("alert_text")) or facts["worst"]
    if flags["alert"] and alert_txt:
        ah = min(ATT_ALERT_H, max(0.88, h * 0.14))
        ay = y if flags["alert_pos"] == "top" else (y + h - ah)
        add_rect(slide, x, ay, w, ah, fill=theme.tint_bg, border=theme.tint_line, border_pt=0.75, rounded=True, radius=0.04)
        add_rect(slide, x, ay, 0.14, ah, fill=theme.primary_main, border=None, rounded=False)
        add_auto_pill(slide, x + 0.32, ay + max(0.12, (ah - 0.56) / 2.0), "重点关注", theme=theme, fill=theme.primary_main, text_color=theme.white, size_pt=9.8 * scale_f)
        add_textbox(slide, x + 2.55, ay + 0.08, max(2.0, w - 2.85), max(0.5, ah - 0.16), alert_txt, theme=theme, size_pt=11.2 * scale_f, bold=True, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        if flags["alert_pos"] == "top":
            y += ah + ATT_GAP_V
        h -= ah + ATT_GAP_V

    # 3. 5-Way Placement (auto / left / right / bottom / top) with Option A content-driven auto-fit & balanced breathing gap
    if flags["side"] or flags["points"]:
        variant = str(cfg.get("variant") or "tbl_three_line")
        has_summary = len(rows) >= 2 and str(cfg.get("summary_mode") or "").lower() in ("sum", "avg")
        min_main_w = estimate_min_main_w_cm(variant, len(headers))
        req_pos = flags["side_pos"]
        if req_pos == "auto":
            can_fit_side = (w - max(4.0, w * 0.26) - ATT_GAP_H) >= min_main_w
            eff_pos = "right" if can_fit_side else "bottom"
        elif req_pos in ("left", "right") and w < 8.6:
            eff_pos = "bottom"
        else:
            eff_pos = req_pos

        skip_hero_avg = bool(flags["kpi"])
        s_title = clean_placeholder_text(cfg.get("side_title")) or "核心结论"
        custom_body = clean_placeholder_text(cfg.get("side_text"))
        inline_parts = (
            [custom_body]
            if custom_body
            else [p for p in (f"平均{facts['key']} {facts['avg']}" if (facts["avg"] and not skip_hero_avg) else "", facts["best"], facts["worst"]) if p]
        )
        side_inline_txt = " ".join(inline_parts)
        side_body_txt = custom_body or "\n".join(t for t in (facts["best"], facts["worst"]) if t)

        if eff_pos in ("bottom", "top"):
            is_spacious_v = rect_cm[3] >= 9.0
            band_font_pt = 12.2 * max(0.86, scale_f) if is_spacious_v else 10.6 * scale_f
            bh = 2.15 if is_spacious_v else 1.38
            if flags["side"]:
                band_w = (w - 0.26) * 0.5 if flags["points"] else w
                txt_w = max(2.6, band_w - 2.85)
                txt_h = estimate_text_height_cm(side_inline_txt, txt_w, band_font_pt, 1.44 if is_spacious_v else 1.38)
                bh = max(2.10 if is_spacious_v else 1.30, txt_h + (0.92 if is_spacious_v else 0.72))
            if flags["points"]:
                pts_need = max(bh, min(2.8, h * 0.34)) if flags["side"] else min(2.1, max(1.35, h * 0.22))
                bh = max(bh, pts_need)
            has_sync_bottom = eff_pos == "bottom" and bool(row_sync and row_sync.get("align_bottom"))
            if has_sync_bottom and row_sync.get("sync_band_h_cm"):
                bh = max(bh, float(row_sync["sync_band_h_cm"]))
            bh = min(bh, max(2.25, h * 0.44))

            bottom_breath = (
                float(row_sync.get("sync_bottom_breath_cm") or 0.0)
                if has_sync_bottom
                else (min(0.55, h * 0.045) if is_spacious_v else 0.0)
            )
            usable_h = max(2.5, h - bottom_breath)
            nat_tbl_h = (
                estimate_table_natural_height_cm(variant, len(rows), has_summary, w, usable_h - bh - 0.42, scale_f)
                if eff_pos == "bottom"
                else None
            )
            gap_used = ATT_GAP_V + 0.18
            main_h_override = None
            by = y if eff_pos == "top" else (y + usable_h - bh)
            if has_sync_bottom:
                avail_main_h = max(2.2, usable_h - bh - gap_used)
                by = y + usable_h - bh
                if nat_tbl_h is not None:
                    main_h_override = avail_main_h if nat_tbl_h >= avail_main_h * 0.72 else nat_tbl_h
            elif eff_pos == "bottom" and nat_tbl_h is not None and nat_tbl_h + bh + 0.48 < usable_h:
                extra = usable_h - nat_tbl_h - bh
                gap_used = min(0.82, max(0.48, extra * 0.28))
                by = y + nat_tbl_h + gap_used
                main_h_override = nat_tbl_h
            elif eff_pos == "bottom" and nat_tbl_h is not None:
                main_h_override = max(2.2, usable_h - bh - gap_used)
                by = y + main_h_override + gap_used

            user_pts = [str(p).strip() for p in (cfg.get("points") or []) if str(p or "").strip()][:2]
            pts = user_pts or [t for t in (facts["best"], facts["worst"]) if t][:2] or ["关键指标保持稳健推进。"]

            if flags["side"]:
                sw_b = (w - 0.26) * 0.5 if flags["points"] else w
                txt_w_b = max(2.6, sw_b - (3.20 if is_spacious_v else 2.65))
                raw_body_pt = fit_band_font_pt(side_inline_txt, txt_w_b, bh, is_spacious_v)
                eff_body_pt = (
                    min(float(row_sync["sync_body_pt"]), raw_body_pt)
                    if (has_sync_bottom and row_sync.get("sync_body_pt"))
                    else raw_body_pt
                )
                eff_badge_pt = max(9.0, eff_body_pt * 0.88)
                pill_h_est = 0.68 if eff_badge_pt >= 11.5 else 0.56
                add_rect(slide, x, by, sw_b, bh, fill=theme.tint_bg, border=theme.tint_line, border_pt=0.75, rounded=True, radius=0.04)
                add_rect(slide, x, by, 0.12, bh, fill=theme.primary_main, border=None, rounded=False)
                pill_y = by + (0.24 if (bh >= 2.35 and "\n" in side_inline_txt) else max(0.16, (bh - pill_h_est) / 2.0))
                add_auto_pill(slide, x + 0.28, pill_y, s_title, theme=theme, fill=theme.primary_main, text_color=theme.white, size_pt=eff_badge_pt)
                txt_left = x + (3.00 if eff_badge_pt >= 11.5 else 2.55)
                add_textbox(
                    slide,
                    txt_left,
                    by + 0.16,
                    max(1.5, x + sw_b - txt_left - 0.24),
                    max(0.5, bh - 0.32),
                    side_inline_txt,
                    theme=theme,
                    size_pt=eff_body_pt,
                    color=theme.text,
                    line_spacing=1.34,
                    valign=MSO_ANCHOR.TOP if (bh >= 2.35 and "\n" in side_inline_txt) else MSO_ANCHOR.MIDDLE,
                )

            if flags["points"]:
                if flags["side"]:
                    px0 = x + (w - 0.26) * 0.5 + 0.26
                    pw_p = w - (w - 0.26) * 0.5 - 0.26
                    step = bh / max(1, len(pts))
                    for idx, ptxt in enumerate(pts):
                        py = by + idx * step
                        ch_p = max(0.56, step - 0.12)
                        is_top = idx == 0
                        add_rect(slide, px0, py, pw_p, ch_p, fill=theme.tint_bg if is_top else theme.bg_soft, border=theme.tint_line if is_top else theme.border, border_pt=0.75, rounded=True, radius=0.05)
                        add_auto_pill(slide, px0 + 0.18, py + max(0.08, (ch_p - 0.48) / 2.0), f"0{idx + 1}", theme=theme, fill=theme.primary_main if is_top else theme.white, text_color=theme.white if is_top else theme.primary_deep, size_pt=9.2 * scale_f, min_w_cm=0.76)
                        add_textbox(slide, px0 + 1.08, py + 0.06, max(1.0, pw_p - 1.24), max(0.42, ch_p - 0.12), re.sub(r"^\d+[、.\s]+", "", ptxt), theme=theme, size_pt=10.2 * scale_f, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
                else:
                    n_p = max(1, len(pts))
                    cw_p = (w - (n_p - 1) * 0.22) / n_p
                    for idx, ptxt in enumerate(pts):
                        px_i = x + idx * (cw_p + 0.22)
                        is_top = idx == 0
                        add_rect(slide, px_i, by, cw_p, bh, fill=theme.tint_bg if is_top else theme.bg_soft, border=theme.tint_line if is_top else theme.border, border_pt=0.75, rounded=True, radius=0.05)
                        add_auto_pill(slide, px_i + 0.22, by + max(0.12, (bh - 0.52) / 2.0), f"0{idx + 1}", theme=theme, fill=theme.primary_main if is_top else theme.white, text_color=theme.white if is_top else theme.primary_deep, size_pt=9.6 * scale_f, min_w_cm=0.80)
                        add_textbox(slide, px_i + 1.16, by + 0.08, max(1.0, cw_p - 1.34), max(0.5, bh - 0.16), re.sub(r"^\d+[、.\s]+", "", ptxt), theme=theme, size_pt=10.4 * scale_f, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
            if eff_pos == "top":
                y += bh + gap_used
                h -= bh + gap_used
            elif main_h_override is not None:
                h = main_h_override
            else:
                h = max(2.0, by - y - gap_used)
        else:
            txt_len = len(side_body_txt)
            desired_ratio = 0.31 if txt_len > 75 else (0.25 if txt_len < 36 else 0.28)
            max_sw = w * desired_ratio
            room_after_min = w - min_main_w - ATT_GAP_H
            sw = max_sw if room_after_min >= max_sw else max(3.5, min(max_sw, max(w * 0.24, room_after_min)))
            sx = x if eff_pos == "left" else (x + w - sw)
            main_w_after = max(3.0, w - sw - ATT_GAP_H)
            nat_tbl_h = estimate_table_natural_height_cm(variant, len(rows), has_summary, main_w_after, h, scale_f)
            cy, ch = y, h
            side_tight = 0.88 if sw < 5.8 else 1.0

            if flags["side"]:
                pad_s = 0.22 if sw < 5.8 else 0.34
                txt_h = estimate_text_height_cm(side_body_txt, max(2.0, sw - pad_s * 2), 11.0 * scale_f * side_tight, 1.38)
                show_hero = bool(facts["avg"] and not custom_body and not skip_hero_avg and sw >= 5.0)
                need_side_h = 0.70 + (1.48 if show_hero else 0.0) + txt_h + 0.75
                if flags["points"]:
                    hh = min(ch * 0.54, max(need_side_h, ch * 0.38))
                elif nat_tbl_h is not None:
                    hh = min(ch, max(need_side_h, min(ch, nat_tbl_h + 0.12)))
                else:
                    hh = min(ch, max(need_side_h, min(ch * 0.72, max(ch * 0.46, need_side_h * 1.15))))

                add_rect(slide, sx, cy, sw, hh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
                add_rect(slide, sx, cy, sw, 0.08, fill=theme.primary_main, border=None, rounded=False)
                add_textbox(slide, sx + pad_s, cy + 0.18, max(1.2, sw - pad_s * 2), 0.54, s_title, theme=theme, size_pt=11.6 * scale_f * side_tight, bold=True, color=theme.primary_deep)

                ty = cy + 0.78
                if show_hero:
                    add_textbox(slide, sx + pad_s, ty, max(1.2, sw - pad_s * 2), 0.92, facts["avg"], theme=theme, size_pt=21.0 * scale_f * side_tight, bold=True, color=theme.primary_deep)
                    add_textbox(slide, sx + pad_s, ty + 0.88, max(1.2, sw - pad_s * 2), 0.44, f"平均{facts['key']}", theme=theme, size_pt=9.8 * scale_f * side_tight, color=theme.gray)
                    ty += 1.40
                add_textbox(slide, sx + pad_s, ty, max(1.2, sw - pad_s * 2), max(0.6, cy + hh - ty - 0.24), side_body_txt, theme=theme, size_pt=10.8 * scale_f * side_tight, color=theme.text, line_spacing=1.30)
                cy += hh + ATT_GAP_V
                ch -= hh + ATT_GAP_V

            if flags["points"]:
                user_pts = [str(p).strip() for p in (cfg.get("points") or []) if str(p or "").strip()][:4]
                pts = user_pts or [t for t in (facts["best"], facts["worst"]) if t] or ["关键指标保持稳健推进。"]
                n_pts = max(1, len(pts))
                max_per = (ch / n_pts) if flags["side"] else min(2.2, ch / n_pts)
                step = max(0.85, min(max_per, ch / n_pts))
                for idx, ptxt in enumerate(pts):
                    py = cy + idx * step
                    card_h = max(0.65, step - 0.18)
                    is_top = idx == 0
                    add_rect(
                        slide,
                        sx,
                        py,
                        sw,
                        card_h,
                        fill=theme.tint_bg if is_top else theme.bg_soft,
                        border=theme.tint_line if is_top else theme.border,
                        border_pt=0.75,
                        rounded=True,
                        radius=0.05,
                    )
                    add_rect(slide, sx, py, 0.11, card_h, fill=theme.primary_main if is_top else theme.primary_soft, border=None, rounded=False)
                    add_auto_pill(
                        slide,
                        sx + 0.24,
                        py + max(0.10, (card_h - 0.52) / 2.0),
                        f"0{idx + 1}",
                        theme=theme,
                        fill=theme.primary_main if is_top else theme.white,
                        text_color=theme.white if is_top else theme.primary_deep,
                        size_pt=9.6 * scale_f * side_tight,
                        min_w_cm=0.78 if sw < 5.8 else 0.90,
                    )
                    clean_pt = re.sub(r"^\d+[、.\s]+", "", ptxt)
                    txt_x = sx + (1.16 if sw < 5.8 else 1.36)
                    add_textbox(
                        slide,
                        txt_x,
                        py + 0.08,
                        max(1.0, sx + sw - txt_x - 0.16),
                        max(0.5, card_h - 0.16),
                        clean_pt,
                        theme=theme,
                        size_pt=10.8 * scale_f * side_tight,
                        color=theme.text,
                        line_spacing=1.26,
                        valign=MSO_ANCHOR.MIDDLE,
                    )

            if eff_pos == "left":
                x += sw + ATT_GAP_H
            w -= sw + ATT_GAP_H

    return (x, y, max(3.0, w), max(2.0, h))
