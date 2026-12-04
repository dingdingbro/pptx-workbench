"""Universal Detachable Attachments Renderer (Top KPI Band, Side Conclusion Card, Numbered Points, Alert Banner).

100% shared centimeter layout contract with frontend/js/slides/data-attachments.js.
"""
from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional, Tuple

from pptx.enum.text import MSO_ANCHOR

from backend.engine.data_renderers.layout_math import (
    fit_restrained_side_pt,
    fit_table_pt,
    pick_horizontal_points_grid,
)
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


_VARIANT_SHOWN_FACTS = {
    "kpi_cards": ("avg", "count"),
    "kpi_hero_rank": ("avg", "count"),
    "kpi_rank_table": ("avg", "count"),
    "prog_bars_card": ("avg", "hit"),
    "prog_donut_split": ("count", "total", "share"),
    "prog_status_light": ("hit",),
}
_SUMMARY_ROW_RE = re.compile(r"^(合计|总计|小计|平均|均值|汇总|total|sum|avg)", re.IGNORECASE)
_STATUS_DONE_RE = re.compile(r"(已完成|已闭环|已达成|完成|达标|关闭|已关闭|done|completed)", re.IGNORECASE)
_STATUS_RISK_RE = re.compile(r"(延期|逾期|滞后|暂停|预警|阻塞|风险|未完成|risk|delayed|blocked)", re.IGNORECASE)
_STATUS_ACT_RE = re.compile(r"(进行中|推进中|稳步推进|处理中|in progress|active)", re.IGNORECASE)


def _fmt_metric_val(n: float, suf: str = "") -> str:
    if abs(n) >= 10000 and not suf:
        return f"{n / 10000.0:.1f}万"
    if abs(n - round(n)) < 1e-6:
        return f"{int(round(n))}{suf}"
    return f"{fmt_num(n, 1)}{suf}"


def _compute_auto_facts(
    headers: List[str],
    rows: List[List[str]],
    key_col: int,
    is_pct: bool,
    lower_better: bool,
    cfg: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """General-purpose 3-profile data fact generator (text_status / rate_or_target / absolute_metric)."""
    rws = [r for r in (rows or []) if r and not _SUMMARY_ROW_RE.match(str(r[0] or "").strip())]
    if len(headers) < 2 or not rws:
        return {
            "profile": "empty",
            "kpis": [],
            "kpi_shown_keys": [],
            "pool": {},
            "pool_order": [],
            "hero": None,
            "hero_key": "",
            "alert_key": "",
            "best": "",
            "worst": "",
            "avg": "",
            "key": "",
        }
    kname = str(headers[key_col] if key_col < len(headers) else "核心指标").replace("\n", " ").strip()
    valid = [
        (str(r[0]).replace("\n", " "), to_num(r[key_col] if key_col < len(r) else ""))
        for r in rws
    ]
    valid = [(n, v) for n, v in valid if v is not None]

    # Profile 1: Pure text / status schedule table
    if not valid:
        done_items, risk_items, act_items = [], [], []
        for r in rws:
            nm = str(r[0]).replace("\n", " ")
            txt = " ".join(str(c or "") for c in r[1:])
            if _STATUS_RISK_RE.search(txt):
                risk_items.append(nm)
            elif _STATUS_DONE_RE.search(txt):
                done_items.append(nm)
            elif _STATUS_ACT_RE.search(txt):
                act_items.append(nm)
        n = len(rws)
        risk_names = "、".join(risk_items[:3]) + (" 等" if len(risk_items) > 3 else "")
        pool = {
            "done_rate": f"已完成进度：{len(done_items)}/{n} 项（{round(len(done_items) / n * 100)}%）。" if done_items else "",
            "risk": f"风险/滞后项：{len(risk_items)} 项（{risk_names}）需优先跟进。" if risk_items else "",
            "active": f"稳步推进中：{len(act_items)} 项按计划执行。" if act_items else "",
            "count": f"共跟踪 {n} 个核心事项。",
        }
        return {
            "profile": "text_status",
            "kpis": [
                {"label": "跟踪事项", "value": f"{n} 项"},
                {"label": "已完成", "value": f"{len(done_items)} 项"},
                {"label": "推进中", "value": f"{len(act_items)} 项"},
                {"label": "风险关注", "value": f"{len(risk_items)} 项"},
            ],
            "kpi_shown_keys": ["count", "done_rate", "active", "risk"],
            "pool": pool,
            "pool_order": ["done_rate", "risk", "active", "count"],
            "hero": {"value": f"{len(done_items)}/{n}", "label": "已完成事项"} if done_items else {"value": f"{n} 项", "label": "统计总项"},
            "hero_key": "done_rate" if done_items else "count",
            "alert_key": "risk" if risk_items else "active",
            "best": pool["done_rate"] or pool["count"],
            "worst": pool["risk"] or pool["active"] or pool["count"],
            "avg": f"{round(len(done_items) / n * 100)}%" if done_items else f"{n} 项",
            "key": kname,
        }

    suf = "%" if is_pct else ""
    ordered = sorted(valid, key=lambda x: x[1], reverse=not lower_better)
    total_v = sum(v for _, v in valid)
    avg_v = total_v / len(valid)
    max_abs = max(abs(v) for _, v in valid)
    better = [(n, v) for n, v in valid if (v < avg_v if lower_better else v > avg_v)]
    spread = abs(ordered[0][1] - ordered[-1][1])

    def _names(arr):
        return "、".join(x[0] for x in arr[:3]) + (" 等" if len(arr) > 3 else "")

    raw_tgt = to_num((cfg or {}).get("target_value"))
    explicit_tgt = raw_tgt if (raw_tgt is not None and raw_tgt > 0) else None
    is_score = bool(re.search(r"分|score|rating", kname, re.IGNORECASE)) and max_abs <= 120
    is_rate_or_target = is_pct or is_score or (explicit_tgt is not None)

    if is_rate_or_target:
        tgt = explicit_tgt if explicit_tgt is not None else (90.0 if (is_pct and max_abs <= 120) else None)
        hit_cnt = (
            sum(1 for _, v in valid if (v <= tgt if lower_better else v >= tgt))
            if tgt is not None
            else None
        )
        pool = {
            "best": f"标杆表现：{ordered[0][0]}（{_fmt_metric_val(ordered[0][1], suf)}）。",
            "worst": f"末位跟进：{ordered[-1][0]}（{_fmt_metric_val(ordered[-1][1], suf)}）。",
            "above": f"{'优于' if lower_better else '高于'}均值：{len(better)} 项（{_names(better)}）。" if better else "",
            "hit": f"达到目标 {_fmt_metric_val(tgt, suf)}：{hit_cnt}/{len(valid)} 项。" if hit_cnt is not None else "",
            "spread": f"首末差距：{_fmt_metric_val(spread)}{' 个百分点' if is_pct else ''}。" if len(valid) >= 2 else "",
            "count": f"统计项数：共 {len(valid)} 项。",
        }
        avg_lbl = f"{kname}均值" if re.match(r"^(\d{1,2}\s*月份?|Q[1-4]|第.季度|\d{4}\s*年?.*)$", kname, re.IGNORECASE) else f"平均{kname}"
        return {
            "profile": "rate_or_target",
            "kpis": [
                {"label": avg_lbl, "value": _fmt_metric_val(avg_v, suf)},
                {"label": "标杆表现", "value": f"{ordered[0][0]} {_fmt_metric_val(ordered[0][1], suf)}"},
                {"label": "重点关注", "value": f"{ordered[-1][0]} {_fmt_metric_val(ordered[-1][1], suf)}"},
                {"label": "统计项数", "value": f"{len(valid)} 项"},
            ],
            "kpi_shown_keys": ["avg", "best", "worst", "count"],
            "pool": pool,
            "pool_order": ["best", "worst", "above", "hit", "spread", "count"],
            "hero": {"value": _fmt_metric_val(avg_v, suf), "label": avg_lbl},
            "hero_key": "avg",
            "alert_key": "worst",
            "best": pool["best"],
            "worst": pool["worst"],
            "avg": _fmt_metric_val(avg_v, suf),
            "key": kname,
        }

    # Profile 3: Absolute financial / volume / quantity metric
    all_non_neg = all(v >= 0 for _, v in valid)
    top_share = round((ordered[0][1] / total_v) * 100.0, 1) if (all_non_neg and total_v > 0) else None
    pool = {
        "best": f"领跑项：{ordered[0][0]}（{_fmt_metric_val(ordered[0][1])}）。",
        "share": f"头部集中度：{ordered[0][0]} 占总量 {top_share}%。" if (top_share is not None and len(valid) >= 2) else "",
        "above": f"{'优于' if lower_better else '高于'}均值：{len(better)} 项（{_names(better)}）。" if better else "",
        "worst": f"末位项：{ordered[-1][0]}（{_fmt_metric_val(ordered[-1][1])}）。",
        "spread": f"首末相差：{_fmt_metric_val(spread)}。" if len(valid) >= 2 else "",
        "total": f"合计{kname}：{_fmt_metric_val(total_v)}（均值 {_fmt_metric_val(avg_v)}）。",
        "count": f"统计项数：共 {len(valid)} 项。",
    }
    return {
        "profile": "absolute_metric",
        "kpis": [
            {"label": f"合计{kname}", "value": _fmt_metric_val(total_v)},
            {"label": f"平均{kname}", "value": _fmt_metric_val(avg_v)},
            {"label": "领跑表现", "value": f"{ordered[0][0]} {_fmt_metric_val(ordered[0][1])}"},
            {"label": "统计项数", "value": f"{len(valid)} 项"},
        ],
        "kpi_shown_keys": ["total", "avg", "best", "count"],
        "pool": pool,
        "pool_order": ["best", "share", "above", "worst", "spread", "total", "count"],
        "hero": {"value": _fmt_metric_val(total_v), "label": f"合计{kname}"},
        "hero_key": "total",
        "alert_key": "worst",
        "best": pool["best"],
        "worst": pool["worst"],
        "avg": _fmt_metric_val(avg_v),
        "key": kname,
    }


def _resolve_attachment_content(
    cfg: Dict[str, Any],
    flags: Dict[str, Any],
    facts: Dict[str, Any],
    variant: str = "",
) -> Dict[str, Any]:
    """Deduplicated content resolver matching frontend resolveAttachmentContent 1:1."""
    shown = set(_VARIANT_SHOWN_FACTS.get(str(variant or ""), ()))
    user_kpis = [k for k in (cfg.get("kpis") or []) if isinstance(k, dict) and (k.get("label") or k.get("value"))][:4]
    kpis = (user_kpis or facts.get("kpis") or []) if flags.get("kpi") else []
    if flags.get("kpi") and not user_kpis:
        shown.update(facts.get("kpi_shown_keys") or [])

    custom_alert = clean_placeholder_text(cfg.get("alert_text"))
    pool = facts.get("pool") or {}
    auto_alert_key = facts.get("alert_key") if pool.get(facts.get("alert_key")) else "worst"
    alert_txt = (custom_alert or pool.get(auto_alert_key) or facts.get("worst") or "") if flags.get("alert") else ""
    if flags.get("alert") and not custom_alert and auto_alert_key:
        shown.add(auto_alert_key)

    order = [k for k in (facts.get("pool_order") or []) if pool.get(k)]

    def _take(n: int) -> List[str]:
        out: List[str] = []
        for k in order:
            if len(out) >= n:
                break
            if k in shown:
                continue
            out.append(pool[k])
            shown.add(k)
        if not out and order:
            fb = next((k for k in order if k in ("spread", "above", "share", "hit")), order[0])
            if pool.get(fb):
                out.append(pool[fb])
        return out

    custom_body = clean_placeholder_text(cfg.get("side_text"))
    user_pts = [str(p).strip() for p in (cfg.get("points") or []) if str(p or "").strip()][:4]
    hero_obj = None
    side_lines: List[str] = []
    if flags.get("side"):
        if custom_body:
            side_lines = [ln.strip() for ln in custom_body.splitlines() if ln.strip()]
        else:
            hk = facts.get("hero_key")
            if facts.get("hero") and hk and hk not in shown:
                hero_obj = facts["hero"]
                shown.add(hk)
            side_take_n = 1 if (flags.get("points") and not user_pts) else (2 if hero_obj else 3)
            side_lines = _take(side_take_n)

    side_inline_txt = (
        custom_body
        if custom_body
        else " ".join([f"{hero_obj['label']} {hero_obj['value']}" if hero_obj else "", *side_lines]).strip()
    )
    side_body_txt = custom_body or "\n".join(side_lines)

    pts = (user_pts or _take(3)) if flags.get("points") else []
    return {
        "kpis": kpis,
        "alert_txt": alert_txt,
        "pts": pts,
        "custom_body": custom_body,
        "side_inline_txt": side_inline_txt,
        "side_body_txt": side_body_txt,
        "hero_obj": hero_obj,
        "has_hero": bool(hero_obj),
    }


def compute_row_band_sync(
    row_items: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Automatic zero-config horizontal row-sibling alignment (1:1 parity with frontend computeRowBandSync)."""
    if len(row_items) < 2:
        return None

    def _inspect_one(it: Dict[str, Any], force_auto_bottom: bool = False) -> Dict[str, Any]:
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
        has_summary = len(rows) >= 2 and str(cfg.get("summary_mode") or "").lower() in ("sum", "avg")
        flags = extract_att_flags(cfg)
        if not flags:
            tbl_fit = fit_table_pt(headers, rows, w, h0, variant=variant, has_summary=has_summary, key_col=key_col) if (is_nat_tbl and not cfg.get("table_font_pt")) else None
            return {
                "has_bottom_band": False,
                "is_full_height": not is_nat_tbl,
                "H": h0,
                "kpi_h": 0.0,
                "alert_top_h": 0.0,
                "alert_bot_h": 0.0,
                "auto_docked_bottom": False,
                "auto_side_right": False,
                "side_body_pt": None,
                "fit_tbl_pt": float(tbl_fit["pt"]) if tbl_fit else None,
            }

        h = h0
        facts = _compute_auto_facts(headers, rows, key_col, is_pct, lower_b, cfg=cfg)
        resolved = _resolve_attachment_content(cfg, flags, facts, variant)
        kpi_h = 0.0
        if flags["kpi"]:
            kpi_h = min(ATT_KPI_H, h * 0.24) if h < 6.8 else min(ATT_KPI_H, max(1.42, h * 0.19))
            h -= kpi_h + ATT_GAP_V
        alert_txt = resolved["alert_txt"]
        alert_top_h = 0.0
        alert_bot_h = 0.0
        has_bottom_alert = bool(flags["alert"] and alert_txt and flags["alert_pos"] != "top")
        if flags["alert"] and alert_txt:
            ah = min(ATT_ALERT_H, max(0.88, h * 0.14))
            if flags["alert_pos"] == "top":
                alert_top_h = ah
            else:
                alert_bot_h = ah
            h -= ah + ATT_GAP_V

        if not (flags["side"] or flags["points"]):
            tbl_fit = fit_table_pt(headers, rows, w, h, variant=variant, has_summary=has_summary, key_col=key_col) if (is_nat_tbl and not cfg.get("table_font_pt")) else None
            return {
                "has_bottom_band": False,
                "is_full_height": not is_nat_tbl,
                "H": h0,
                "kpi_h": kpi_h,
                "alert_top_h": alert_top_h,
                "alert_bot_h": alert_bot_h,
                "auto_docked_bottom": False,
                "auto_side_right": False,
                "side_body_pt": None,
                "fit_tbl_pt": float(tbl_fit["pt"]) if tbl_fit else None,
            }

        min_main_w = estimate_min_main_w_cm(variant, len(headers))
        req_pos = flags["side_pos"]
        if req_pos == "auto":
            if force_auto_bottom:
                eff_pos = "bottom"
            else:
                can_fit_side = (w - max(4.0, w * 0.26) - ATT_GAP_H) >= min_main_w
                eff_pos = "right" if can_fit_side else "bottom"
        elif req_pos in ("left", "right") and w < 8.6:
            eff_pos = "bottom"
        else:
            eff_pos = req_pos

        is_auto = req_pos == "auto"
        side_inline_txt = resolved["side_inline_txt"]
        side_body_txt = resolved["side_body_txt"]
        pts = resolved["pts"]

        if eff_pos in ("left", "right"):
            txt_len = len(side_body_txt)
            desired_ratio = 0.31 if txt_len > 75 else (0.25 if txt_len < 36 else 0.28)
            max_sw = w * desired_ratio
            room_after_min = w - min_main_w - ATT_GAP_H
            sw = max_sw if room_after_min >= max_sw else max(3.5, min(max_sw, max(w * 0.24, room_after_min)))
            main_w = max(3.0, w - sw - ATT_GAP_H)
            side_body_pt = fit_restrained_side_pt(side_body_txt, max(2.0, sw - 0.72), max(1.2, h - 1.1 - (1.48 if resolved["has_hero"] else 0.0)), 10.8 * scale_f) if flags["side"] else None
            tbl_fit = fit_table_pt(headers, rows, main_w, h, variant=variant, has_summary=has_summary, key_col=key_col) if (is_nat_tbl and not cfg.get("table_font_pt")) else None
            return {
                "has_bottom_band": False,
                "is_full_height": not is_nat_tbl,
                "H": h0,
                "kpi_h": kpi_h,
                "alert_top_h": alert_top_h,
                "alert_bot_h": alert_bot_h,
                "auto_docked_bottom": False,
                "auto_side_right": is_auto and eff_pos == "right",
                "side_body_pt": side_body_pt,
                "fit_tbl_pt": float(tbl_fit["pt"]) if tbl_fit else None,
            }

        is_spacious_v = h0 >= 9.0
        band_font_pt = 12.2 * max(0.86, scale_f) if is_spacious_v else 10.6 * scale_f
        bh = 2.15 if is_spacious_v else 1.38
        sw_b = (w - 0.26) * 0.44 if flags["points"] else w
        txt_w_b = max(2.6, sw_b - (3.55 if is_spacious_v else 2.95))
        if flags["side"]:
            txt_w = max(2.6, sw_b - 2.85)
            txt_h = estimate_text_height_cm(side_inline_txt, txt_w, band_font_pt, 1.44 if is_spacious_v else 1.38)
            bh = max(2.10 if is_spacious_v else 1.30, txt_h + (0.92 if is_spacious_v else 0.72))
        if flags["points"]:
            pts_area_w = (w - sw_b - 0.26) if flags["side"] else w
            pg = pick_horizontal_points_grid(pts, pts_area_w, 10.4 * max(0.86, scale_f), 0.20)
            bh = max(bh, max(1.55 if is_spacious_v else 1.25, pg["total_h"] + 0.12))
        bh = min(bh, max(2.25, h * 0.44))
        body_pt = fit_band_font_pt(side_inline_txt, txt_w_b, bh, is_spacious_v) if flags["side"] else None
        main_h = max(2.0, h - bh - 0.44)
        tbl_fit = fit_table_pt(headers, rows, w, main_h, variant=variant, has_summary=has_summary, key_col=key_col) if (is_nat_tbl and not cfg.get("table_font_pt")) else None
        return {
            "has_bottom_band": (eff_pos == "bottom" and not has_bottom_alert),
            "is_full_height": True,
            "bh": bh,
            "body_pt": body_pt,
            "has_side": bool(flags["side"]),
            "side_inline_txt": side_inline_txt,
            "txt_w_b": txt_w_b,
            "is_spacious_v": is_spacious_v,
            "avail_h": h,
            "H": h0,
            "kpi_h": kpi_h,
            "alert_top_h": alert_top_h,
            "alert_bot_h": alert_bot_h,
            "auto_docked_bottom": is_auto and eff_pos == "bottom",
            "auto_side_right": False,
            "side_body_pt": None,
            "fit_tbl_pt": float(tbl_fit["pt"]) if tbl_fit else None,
        }

    inspected = [_inspect_one(it, False) for it in row_items]
    force_auto_bottom = any(x["auto_docked_bottom"] for x in inspected) and any(x["auto_side_right"] for x in inspected)
    if force_auto_bottom:
        inspected = [_inspect_one(it, True) for it in row_items]

    kpi_hs = [x["kpi_h"] for x in inspected if x["kpi_h"] > 0]
    sync_kpi_h = max(kpi_hs) if len(kpi_hs) >= 2 else None
    a_top_hs = [x["alert_top_h"] for x in inspected if x["alert_top_h"] > 0]
    sync_alert_top_h = max(a_top_hs) if len(a_top_hs) >= 2 else None
    a_bot_hs = [x["alert_bot_h"] for x in inspected if x["alert_bot_h"] > 0]
    sync_alert_bot_h = max(a_bot_hs) if len(a_bot_hs) >= 2 else None
    side_pts = [x["side_body_pt"] for x in inspected if x["side_body_pt"] is not None]
    sync_side_pt = min(side_pts) if len(side_pts) >= 2 else None
    tbl_pts = [x["fit_tbl_pt"] for x in inspected if x["fit_tbl_pt"] is not None]
    sync_table_pt = min(tbl_pts) if (len(tbl_pts) >= 2 and max(tbl_pts) - min(tbl_pts) <= 1.5) else None

    bottom_items = [x for x in inspected if x["has_bottom_band"]]
    min_h = min(x["H"] for x in inspected)
    is_spacious_row = min_h >= 9.0
    sync_bottom_breath = min(0.42, min_h * 0.032) if is_spacious_row else 0.0

    align_bottom = False
    sync_band_h = None
    sync_body_pt = None

    if len(bottom_items) >= 2:
        align_bottom = True
        side_items = [x for x in bottom_items if x["has_side"] and x["body_pt"]]
        sync_body_pt = max(9.5, min(x["body_pt"] for x in side_items)) if len(side_items) >= 2 else None
        min_avail_h = min(x["avail_h"] for x in bottom_items)
        needed_bhs = []
        for x in bottom_items:
            need = x["bh"]
            if x["has_side"]:
                pt = sync_body_pt or x["body_pt"] or 12.0
                pad_v = 1.06 if x["is_spacious_v"] else 0.72
                txt_h = estimate_text_height_cm(x["side_inline_txt"], x["txt_w_b"], pt * 1.12, 1.42)
                need = max(need, txt_h + pad_v)
            needed_bhs.append(need)
        sync_band_h = min(max(needed_bhs), max(2.25, min_avail_h * 0.42))
    elif len(bottom_items) == 1:
        if any((not x["has_bottom_band"]) and x["is_full_height"] for x in inspected):
            align_bottom = True

    if not any([align_bottom, sync_kpi_h, sync_alert_top_h, sync_alert_bot_h, sync_side_pt, sync_table_pt, force_auto_bottom]):
        return None
    return {
        "align_bottom": align_bottom,
        "sync_band_h_cm": sync_band_h,
        "sync_body_pt": sync_body_pt,
        "sync_bottom_breath_cm": sync_bottom_breath,
        "sync_kpi_h_cm": sync_kpi_h,
        "sync_alert_top_h_cm": sync_alert_top_h,
        "sync_alert_bot_h_cm": sync_alert_bot_h,
        "sync_side_pt": sync_side_pt,
        "sync_table_pt": sync_table_pt,
        "force_auto_bottom": force_auto_bottom,
    }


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
    variant = str(cfg.get("variant") or "tbl_three_line")
    facts = _compute_auto_facts(headers, rows, key_col, is_pct, lower_better, cfg=cfg)
    resolved = _resolve_attachment_content(cfg, flags, facts, variant)
    is_narrow = w < ATT_NARROW_W

    # 1. Top KPI Summary Strip
    if flags["kpi"]:
        user_kpis = [k for k in (cfg.get("kpis") or []) if isinstance(k, dict) and (k.get("label") or k.get("value"))][:4]
        kpis = list(resolved["kpis"])
        if not user_kpis and len(kpis) > 2:
            if w < 13.5:
                kpis = kpis[:2]
            elif is_narrow:
                kpis = kpis[:3]
        raw_kh = min(ATT_KPI_H, h * 0.24) if h < 6.8 else min(ATT_KPI_H, max(1.42, h * 0.19))
        kh = min(h * 0.28, max(raw_kh, float(row_sync["sync_kpi_h_cm"]))) if (row_sync and row_sync.get("sync_kpi_h_cm")) else raw_kh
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
    alert_txt = resolved["alert_txt"]
    if flags["alert"] and alert_txt:
        raw_ah = min(ATT_ALERT_H, max(0.88, h * 0.14))
        sync_ah_key = "sync_alert_top_h_cm" if flags["alert_pos"] == "top" else "sync_alert_bot_h_cm"
        ah = min(h * 0.18, max(raw_ah, float(row_sync[sync_ah_key]))) if (row_sync and row_sync.get(sync_ah_key)) else raw_ah
        ay = y if flags["alert_pos"] == "top" else (y + h - ah)
        add_rect(slide, x, ay, w, ah, fill=theme.tint_bg, border=theme.tint_line, border_pt=0.75, rounded=True, radius=0.04)
        add_rect(slide, x, ay, 0.14, ah, fill=theme.primary_main, border=None, rounded=False)
        add_auto_pill(slide, x + 0.32, ay + max(0.12, (ah - 0.56) / 2.0), "重点关注", theme=theme, fill=theme.primary_main, text_color=theme.white, size_pt=9.8 * scale_f)
        add_textbox(slide, x + 2.55, ay + 0.08, max(2.0, w - 2.85), max(0.5, ah - 0.16), alert_txt, theme=theme, size_pt=11.2 * scale_f, bold=True, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        if flags["alert_pos"] == "top":
            y += ah + ATT_GAP_V
        h -= ah + ATT_GAP_V

    # 3. 5-Way Placement (auto / left / right / bottom / top) with content-driven auto-fit & deduplicated insights
    if flags["side"] or flags["points"]:
        has_summary = len(rows) >= 2 and str(cfg.get("summary_mode") or "").lower() in ("sum", "avg")
        min_main_w = estimate_min_main_w_cm(variant, len(headers))
        req_pos = flags["side_pos"]
        if req_pos == "auto":
            if row_sync and row_sync.get("force_auto_bottom"):
                eff_pos = "bottom"
            else:
                can_fit_side = (w - max(4.0, w * 0.26) - ATT_GAP_H) >= min_main_w
                eff_pos = "right" if can_fit_side else "bottom"
        elif req_pos in ("left", "right") and w < 8.6:
            eff_pos = "bottom"
        else:
            eff_pos = req_pos

        s_title = clean_placeholder_text(cfg.get("side_title")) or "核心结论"
        side_inline_txt = resolved["side_inline_txt"]
        side_body_txt = resolved["side_body_txt"]
        hero_obj = resolved["hero_obj"]
        pts = list(resolved["pts"]) or ["关键指标保持稳健推进。"]

        if eff_pos in ("bottom", "top"):
            is_spacious_v = rect_cm[3] >= 9.0
            band_font_pt = 12.2 * max(0.86, scale_f) if is_spacious_v else 10.6 * scale_f
            bh = 2.15 if is_spacious_v else 1.38
            sw_b = (w - 0.26) * 0.44 if flags["points"] else w
            if flags["side"]:
                txt_w = max(2.6, sw_b - 2.85)
                txt_h = estimate_text_height_cm(side_inline_txt, txt_w, band_font_pt, 1.44 if is_spacious_v else 1.38)
                bh = max(2.10 if is_spacious_v else 1.30, txt_h + (0.92 if is_spacious_v else 0.72))
            pts_area_w = (w - sw_b - 0.26) if flags["side"] else w
            pts_grid = pick_horizontal_points_grid(pts, pts_area_w, 10.4 * max(0.86, scale_f), 0.20) if flags["points"] else None
            if pts_grid:
                bh = max(bh, max(1.55 if is_spacious_v else 1.25, pts_grid["total_h"] + 0.12))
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

            if flags["side"]:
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
                px0 = (x + sw_b + 0.26) if flags["side"] else x
                pw_area = (w - sw_b - 0.26) if flags["side"] else w
                g_cols = pts_grid["cols"] if pts_grid else 1
                g_rows = pts_grid["rows"] if pts_grid else len(pts)
                gap_x = 0.20 if flags["side"] else 0.22
                gap_y = 0.16
                cw_p = (pw_area - (g_cols - 1) * gap_x) / max(1, g_cols)
                rh_p = (bh - (g_rows - 1) * gap_y) / max(1, g_rows)
                for idx, ptxt in enumerate(pts[:4]):
                    col_i = idx % max(1, g_cols)
                    row_i = idx // max(1, g_cols)
                    px_i = px0 + col_i * (cw_p + gap_x)
                    py_i = by + row_i * (rh_p + gap_y)
                    ch_p = max(0.56, rh_p)
                    is_top = idx == 0
                    add_rect(slide, px_i, py_i, cw_p, ch_p, fill=theme.tint_bg if is_top else theme.bg_soft, border=theme.tint_line if is_top else theme.border, border_pt=0.75, rounded=True, radius=0.05)
                    add_auto_pill(slide, px_i + 0.18, py_i + max(0.08, (ch_p - 0.48) / 2.0), f"0{idx + 1}", theme=theme, fill=theme.primary_main if is_top else theme.white, text_color=theme.white if is_top else theme.primary_deep, size_pt=9.4 * scale_f, min_w_cm=0.78)
                    add_textbox(slide, px_i + 1.08, py_i + 0.06, max(1.0, cw_p - 1.24), max(0.42, ch_p - 0.12), re.sub(r"^\d+[、.\s]+", "", ptxt), theme=theme, size_pt=10.2 * scale_f, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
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
                show_hero = bool(hero_obj and sw >= 5.0)
                raw_side_pt = fit_restrained_side_pt(side_body_txt, max(2.0, sw - pad_s * 2), max(1.2, ch - 1.1 - (1.48 if show_hero else 0.0)), 10.8 * scale_f * side_tight)
                eff_side_pt = min(float(row_sync["sync_side_pt"]), raw_side_pt) if (row_sync and row_sync.get("sync_side_pt")) else raw_side_pt
                txt_h = estimate_text_height_cm(side_body_txt, max(2.0, sw - pad_s * 2), eff_side_pt, 1.36)
                need_side_h = 0.70 + (1.48 if show_hero else 0.0) + txt_h + 0.75
                if flags["points"]:
                    hh = min(ch * 0.54, max(need_side_h, ch * 0.38))
                elif nat_tbl_h is not None:
                    hh = min(ch, max(need_side_h, min(ch, nat_tbl_h + 0.12)))
                else:
                    hh = min(ch, max(need_side_h, min(ch * 0.72, max(ch * 0.46, need_side_h * 1.15))))

                add_rect(slide, sx, cy, sw, hh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
                add_rect(slide, sx, cy, sw, 0.08, fill=theme.primary_main, border=None, rounded=False)
                # Optical slightly-above-center vertical offset when copy is short next to full-height charts
                v_off = max(0.0, (hh - need_side_h) * 0.38) if (not flags["points"] and nat_tbl_h is None and hh > need_side_h + 0.6) else 0.0
                add_textbox(slide, sx + pad_s, cy + 0.18 + v_off, max(1.2, sw - pad_s * 2), 0.54, s_title, theme=theme, size_pt=11.6 * scale_f * side_tight, bold=True, color=theme.primary_deep)

                ty = cy + 0.78 + v_off
                if show_hero and hero_obj:
                    add_textbox(slide, sx + pad_s, ty, max(1.2, sw - pad_s * 2), 0.92, str(hero_obj["value"]), theme=theme, size_pt=21.0 * scale_f * side_tight, bold=True, color=theme.primary_deep)
                    add_textbox(slide, sx + pad_s, ty + 0.88, max(1.2, sw - pad_s * 2), 0.44, str(hero_obj["label"]), theme=theme, size_pt=9.8 * scale_f * side_tight, color=theme.gray)
                    ty += 1.40
                add_textbox(slide, sx + pad_s, ty, max(1.2, sw - pad_s * 2), max(0.6, cy + hh - ty - 0.20), side_body_txt, theme=theme, size_pt=eff_side_pt, color=theme.text, line_spacing=1.34)
                cy += hh + ATT_GAP_V
                ch -= hh + ATT_GAP_V

            if flags["points"]:
                n_pts = max(1, len(pts[:4]))
                max_per = (ch / n_pts) if flags["side"] else min(2.2, ch / n_pts)
                step = max(0.85, min(max_per, ch / n_pts))
                for idx, ptxt in enumerate(pts[:4]):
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
