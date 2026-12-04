"""P1~P6 Progress, Share & Status Renderers (Bars+Card, Donut, Target Line, 3-Tier Kanban, Task Table, Status Light)."""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.util import Cm, Pt

from backend.engine.data_renderers import (
    detect_key_col,
    distribute_table_geometry,
    eff_data_scale,
    insert_grad_fill_in_spPr,
    is_lower_better_col,
    is_pct_col,
    norm_grid,
    resolve_table_align,
    resolve_table_font_pt,
    resolve_target_val,
    set_doughnut_hole,
    style_clean_cell,
)
from backend.engine.data_renderers.col_view import ColViewResult
from backend.engine.data_renderers.layout_math import fit_table_pt
from backend.engine.primitives import (
    add_auto_pill,
    add_hline,
    add_progress_bar,
    add_rect,
    add_textbox,
    fmt_num,
    to_num,
)
from backend.engine.theme import RenderTheme

_TASK_STATUS_RE = re.compile(r"(已完成|已闭环|已达成|完成|进行中|推进中|稳步推进|未开始|待启动|待执行|延期|逾期|滞后|暂停|预警|关闭|已关闭)")


def render_prog_bars_card(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P1: Inline Progress Bars + Optional Right Summary Card."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:8]
    key_col = detect_key_col(headers, shown, cfg)
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    target_v = resolve_target_val(cfg, 90.0)
    scale = eff_data_scale(rw, rh)
    hide_builtin = bool(cfg.get("hide_builtin_box")) or bool(cfg.get("attachments") or cfg.get("att"))
    hide_frame = bool(cfg.get("hide_frame"))

    left_w = rw if hide_builtin else rw * 0.69
    right_x = rx + left_w + 0.55
    right_w = rw - left_w - 0.55

    aux_cols = [ci for ci in range(1, len(headers)) if ci != key_col][:2]
    name_w = left_w * 0.24
    aux_w = left_w * 0.14
    bar_x = rx + name_w + len(aux_cols) * aux_w + 0.25
    bar_w = max(3.0, rx + left_w - bar_x - 1.65)

    add_textbox(slide, rx, ry, name_w, 0.65, headers[0], theme=theme, size_pt=11.0 * scale, bold=True, color=theme.subtext, valign=MSO_ANCHOR.MIDDLE)
    for ai, ci in enumerate(aux_cols):
        add_textbox(slide, rx + name_w + ai * aux_w, ry, aux_w, 0.65, headers[ci], theme=theme, size_pt=10.5 * scale, bold=True, color=theme.subtext, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
    add_textbox(slide, bar_x, ry, bar_w + 1.65, 0.65, f"{headers[key_col]} 进度", theme=theme, size_pt=11.0 * scale, bold=True, color=theme.primary_deep, valign=MSO_ANCHOR.MIDDLE)
    add_hline(slide, rx, ry + 0.72, left_w, color=theme.primary_main, pt=1.2)

    vals = [to_num(r[key_col]) for r in shown if key_col < len(r)]
    valid = [v for v in vals if v is not None]
    raw_max = max(valid + [1.0])
    denom = 100.0 if (is_pct and raw_max >= 40.0 and raw_max <= 105.0) else raw_max * 1.12

    done_cnt = 0
    step = min(1.65, (rh - 0.90) / max(1, len(shown)))
    for ri, r in enumerate(shown):
        y_i = ry + 0.86 + ri * step
        v = vals[ri] if ri < len(vals) else 0.0
        v = v if v is not None else 0.0
        ok = v >= target_v if is_pct else (v >= raw_max * 0.85)
        if ok:
            done_cnt += 1
        col = theme.primary_deep if ok else (theme.primary_mid if v >= target_v * 0.8 else theme.alert_red)
        add_textbox(slide, rx, y_i, name_w, step, r[0], theme=theme, size_pt=11.5 * scale, bold=True, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        for ai, ci in enumerate(aux_cols):
            av = r[ci] if ci < len(r) else "—"
            add_textbox(slide, rx + name_w + ai * aux_w, y_i, aux_w, step, av, theme=theme, size_pt=11.0 * scale, color=theme.subtext, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_progress_bar(slide, bar_x, y_i + (step - 0.32) / 2.0, bar_w, 0.30, v / denom, theme=theme, color=col)
        v_txt = r[key_col] if (key_col < len(r) and r[key_col]) else fmt_num(v, 1)
        add_textbox(slide, bar_x + bar_w + 0.15, y_i, 1.50, step, v_txt, theme=theme, size_pt=11.5 * scale, bold=True, color=col, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)
        add_hline(slide, rx, y_i + step - 0.04, left_w, color=theme.line_light, pt=0.6)

    if hide_builtin:
        return

    top_h = min(5.0, rh * 0.45)
    avg_v = sum(valid) / len(valid) if valid else 0.0
    add_rect(slide, right_x, ry, right_w, top_h, fill=theme.primary_deep, border=None, rounded=True, radius=0.06)
    add_textbox(slide, right_x + 0.42, ry + 0.35, right_w - 0.84, 0.62, f"{headers[key_col]}均值", theme=theme, size_pt=12.0 * scale, color=theme.primary_pale)
    add_textbox(slide, right_x + 0.42, ry + 1.05, right_w - 0.84, 1.45, f"{avg_v:.1f}{'%' if is_pct else ''}", theme=theme, size_pt=28.0 * scale, bold=True, color=theme.white)
    add_textbox(slide, right_x + 0.42, ry + 2.75, right_w - 0.84, 1.40, f"共 {done_cnt} / {len(shown)} 项达到基准线", theme=theme, size_pt=11.5 * scale, color=theme.primary_pale)

    bot_y = ry + top_h + 0.34
    bot_h = max(2.0, rh - top_h - 0.34)
    if not hide_frame:
        add_rect(slide, right_x, bot_y, right_w, bot_h, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.06)
    add_textbox(slide, right_x + 0.42, bot_y + 0.28, right_w - 0.84, 0.62, str(cfg.get("extra_title") or "推进说明"), theme=theme, size_pt=13.0 * scale, bold=True, color=theme.primary_deep)
    add_textbox(slide, right_x + 0.42, bot_y + 1.05, right_w - 0.84, max(1.0, bot_h - 1.25), str(cfg.get("extra_desc") or "持续跟踪滞后节点，确保按期完成闭环交付。"), theme=theme, size_pt=11.5 * scale, color=theme.subtext, line_spacing=1.32)


def render_prog_donut_split(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P2: Native OOXML Doughnut Share Chart (auto-merges >6 items into '其他') + Right Share Breakdown."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    scale = eff_data_scale(rw, rh)
    hide_frame = bool(cfg.get("hide_frame"))

    items = []
    for r in rows:
        v = to_num(r[key_col]) if key_col < len(r) else None
        if v is not None and v > 0:
            items.append((r[0], v))
    if not items:
        items = [(r[0], 1.0) for r in rows[:4]] or [("分类A", 60.0), ("分类B", 40.0)]
    items.sort(key=lambda x: -x[1])
    if len(items) > 6:
        rest_sum = sum(x[1] for x in items[5:])
        items = items[:5] + [("其他", rest_sum)]
    total = sum(x[1] for x in items) or 1.0

    stacked = rw < 15.5
    palette = theme.chart_palette
    dd = CategoryChartData()
    dd.categories = [x[0] for x in items[:6]]
    dd.add_series(headers[key_col], [x[1] for x in items[:6]])

    if stacked:
        top_h = min(rh * 0.42, 4.2)
        if not hide_frame:
            add_rect(slide, rx, ry, rw, top_h, fill=theme.bg_soft, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
        d_size = max(1.8, min(top_h - 0.45, rw * 0.38))
        dx = rx + 0.45
        dy = ry + (top_h - d_size) / 2.0
        dsh = slide.shapes.add_chart(XL_CHART_TYPE.DOUGHNUT, Cm(dx), Cm(dy), Cm(d_size), Cm(d_size), dd)
        add_textbox(slide, dx + d_size + 0.40, ry + 0.40, max(2.0, rw - d_size - 1.0), 0.62, f"{headers[key_col]}构成占比", theme=theme, size_pt=12.0 * scale, bold=True, color=theme.primary_deep)
        add_textbox(slide, dx + d_size + 0.40, ry + 1.05, max(2.0, rw - d_size - 1.0), 0.56, f"共 {len(items)} 项 · 合计 {fmt_num(total, 1)}", theme=theme, size_pt=10.5 * scale, color=theme.subtext)
        rx_r, ry_r, rw_r, rh_r = rx, ry + top_h + 0.32, rw, max(2.2, rh - top_h - 0.32)
    else:
        lw = min(rw * 0.44, rh * 0.96)
        if not hide_frame:
            add_rect(slide, rx, ry, lw, rh, fill=theme.bg_soft, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
        add_textbox(slide, rx + 0.25, ry + 0.26, lw - 0.50, 0.62, f"{headers[key_col]}构成占比", theme=theme, size_pt=12.5 * scale, bold=True, color=theme.subtext, align=PP_ALIGN.CENTER)
        d_size = max(1.8, min(lw - 1.1, rh - 1.55))
        dx = rx + (lw - d_size) / 2.0
        dy = ry + 0.96 + (rh - 1.20 - d_size) / 2.0
        dsh = slide.shapes.add_chart(XL_CHART_TYPE.DOUGHNUT, Cm(dx), Cm(dy), Cm(d_size), Cm(d_size), dd)
        gap = 0.55
        rx_r, ry_r, rw_r, rh_r = rx + lw + gap, ry, max(4.0, rw - lw - gap), rh

    dc = dsh.chart
    dc.has_legend = False
    dc.plots[0].has_data_labels = False
    set_doughnut_hole(dc, 66)
    for pi, pt_obj in enumerate(dc.series[0].points):
        pt_obj.format.fill.solid()
        pt_obj.format.fill.fore_color.rgb = palette[pi % len(palette)]
        pt_obj.format.line.color.rgb = theme.white
        pt_obj.format.line.width = Pt(1.2)

    add_textbox(slide, dx, dy + d_size * 0.34, d_size, d_size * 0.32, fmt_num(total, 1), theme=theme, size_pt=(15.0 if stacked else 20.0) * scale, bold=True, color=theme.primary_deep, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_textbox(slide, rx_r, ry_r + 0.04, rw_r, 0.58, f"各项份额拆解（共 {len(items)} 项）", theme=theme, size_pt=12.5 * scale, bold=True, color=theme.black)
    add_hline(slide, rx_r, ry_r + 0.68, rw_r, color=theme.primary_main, pt=1.2)

    shown = items[:6]
    step = min(1.80, (rh_r - 0.84) / max(1, len(shown)))
    for idx, (nm, val) in enumerate(shown):
        y_i = ry_r + 0.82 + idx * step
        pct = val / total * 100.0
        col = palette[idx % len(palette)]
        add_rect(slide, rx_r, y_i + 0.14, 0.26, 0.26, fill=col, border=None, rounded=True, radius=0.2)
        add_textbox(slide, rx_r + 0.40, y_i, rw_r * 0.48, 0.54, nm, theme=theme, size_pt=11.5 * scale, bold=(idx == 0), color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        add_textbox(slide, rx_r + rw_r * 0.52, y_i, rw_r * 0.48, 0.54, f"{fmt_num(val, 1)} ({pct:.1f}%)", theme=theme, size_pt=11.5 * scale, bold=True, color=col, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)
        add_progress_bar(slide, rx_r + 0.40, y_i + min(step - 0.28, 0.64), rw_r - 0.40, 0.20, pct / 100.0, theme=theme, color=col)


def render_prog_target_bar(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P3: Target Benchmark Comparison Bars."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    target_v = resolve_target_val(cfg, 90.0)
    use_grad = bool(cfg.get("use_gradient", True))
    scale = eff_data_scale(rw, rh)

    shown = rows[:8]
    vals = [(to_num(r[key_col]) if key_col < len(r) else None) or 0.0 for r in shown]
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    max_v = max(max(vals + [target_v]) * 1.08, 100.0 if is_pct else target_v * 1.15)

    name_w = rw * 0.20
    val_w = rw * 0.12
    bar_x = rx + name_w + 0.30
    bar_w = max(3.5, rw - name_w - val_w - 0.60)
    top_y = ry + 0.85
    step = min(1.58, (rh - 0.95) / max(1, len(shown)))
    bar_h = min(0.72, step * 0.54)

    for idx, r in enumerate(shown):
        y_i = top_y + idx * step
        v = vals[idx]
        v_str = r[key_col] if (key_col < len(r) and r[key_col]) else fmt_num(v, 1)
        ok = v >= target_v
        add_textbox(slide, rx, y_i, name_w, bar_h + 0.14, r[0], theme=theme, size_pt=12.5 * scale, bold=True, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        add_rect(slide, bar_x, y_i + 0.06, bar_w, bar_h, fill=theme.track, border=None, rounded=True, radius=0.22)
        cur_w = max(0.30, bar_w * min(1.0, v / max(1e-6, max_v)))
        bar_sh = add_rect(slide, bar_x, y_i + 0.06, cur_w, bar_h, fill=theme.primary_deep if ok else theme.alert_red, border=None, rounded=True, radius=0.22)
        if ok and use_grad:
            gf = parse_xml(
                f'<a:gradFill xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" flip="none" rotWithShape="1">'
                f'<a:gsLst>'
                f'<a:gs pos="0"><a:srgbClr val="{theme.primary_soft_hex.lstrip("#")}"/></a:gs>'
                f'<a:gs pos="100000"><a:srgbClr val="{theme.primary_deep_hex.lstrip("#")}"/></a:gs>'
                f'</a:gsLst><a:lin ang="0" scaled="1"/></a:gradFill>'
            )
            insert_grad_fill_in_spPr(bar_sh._element.spPr, gf)
        add_textbox(slide, bar_x + bar_w + 0.25, y_i, val_w, bar_h + 0.14, v_str, theme=theme, size_pt=12.5 * scale, bold=True, color=theme.primary_deep if ok else theme.alert_red, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)

    tx = bar_x + bar_w * min(0.98, target_v / max(1e-6, max_v))
    line_h = max(1.8, len(shown) * step + 0.10)
    conn = slide.shapes.add_connector(1, Cm(tx), Cm(top_y - 0.10), Cm(tx), Cm(top_y - 0.10 + line_h))
    conn.line.color.rgb = theme.alert_red
    conn.line.width = Pt(1.75)
    conn.line._get_or_add_ln().append(
        parse_xml('<a:prstDash xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" val="dash"/>')
    )
    t_lbl = f"目标线 {fmt_num(target_v, 1)}{'%' if is_pct else ''}"
    add_auto_pill(slide, max(bar_x, min(tx - 1.6, rx + rw - 3.6)), ry + 0.04, t_lbl, theme=theme, fill=theme.alert_red, text_color=theme.white, size_pt=10.0 * scale)


def render_prog_kanban(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P4 (Preserved): Smart 3-Tier Diagnosis Board."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    target_v = resolve_target_val(cfg, 90.0)
    scale = eff_data_scale(rw, rh)
    hide_frame = bool(cfg.get("hide_frame"))

    all_txt = " ".join(" ".join(r[1:]) for r in rows)
    has_status_words = any(w in all_txt for w in ("已完成", "已达成", "完成", "进行中", "推进", "逾期", "滞后", "预警", "待执行"))
    lower_better = is_lower_better_col(headers[key_col]) or any(is_lower_better_col(h) for h in headers[1:])
    is_pct = is_pct_col(headers[key_col], rows, key_col)

    nums = sorted([to_num(r[key_col]) for r in rows if key_col < len(r) and to_num(r[key_col]) is not None])
    t1 = nums[len(nums) // 3] if nums else 0.0
    t2 = nums[(len(nums) * 2) // 3] if nums else 100.0

    buckets: Dict[str, List[Tuple[str, str]]] = {"tier1": [], "tier2": [], "tier3": []}
    for r in rows:
        row_txt = " ".join(r[1:])
        kn = to_num(r[key_col]) if key_col < len(r) else None
        detail = " · ".join(f"{headers[ci]}: {r[ci]}" for ci in range(1, min(len(headers), 4)) if ci < len(r) and r[ci])
        if has_status_words:
            if any(w in row_txt for w in ("已完成", "已达成", "已闭环", "达标", "清零")):
                buckets["tier1"].append((r[0], detail or "已完成"))
            elif any(w in row_txt for w in ("逾期", "滞后", "未完成", "预警", "延期", "风险")):
                buckets["tier3"].append((r[0], detail or "需重点跟进"))
            else:
                buckets["tier2"].append((r[0], detail or "按计划推进中"))
        elif lower_better:
            if kn is not None and kn <= t1:
                buckets["tier1"].append((r[0], detail))
            elif kn is not None and kn > t2:
                buckets["tier3"].append((r[0], detail))
            else:
                buckets["tier2"].append((r[0], detail))
        elif is_pct:
            if kn is not None and kn >= target_v:
                buckets["tier1"].append((r[0], detail))
            elif kn is not None and kn < target_v * 0.88:
                buckets["tier3"].append((r[0], detail))
            else:
                buckets["tier2"].append((r[0], detail))
        else:
            if kn is not None and kn >= t2:
                buckets["tier1"].append((r[0], detail))
            elif kn is not None and kn <= t1:
                buckets["tier3"].append((r[0], detail))
            else:
                buckets["tier2"].append((r[0], detail))

    if has_status_words:
        titles = ("已完成", "推进中", "滞后预警")
    elif lower_better:
        titles = ("低发稳定", "常规关注", "高频重点")
    else:
        titles = ("领先达标", "稳步推进", "重点提升")

    cols_spec = [
        (f"{titles[0]}（{len(buckets['tier1'])}）", theme.primary_deep, theme.tint_bg, theme.tint_line, buckets["tier1"]),
        (f"{titles[1]}（{len(buckets['tier2'])}）", theme.charcoal, theme.bg_soft, theme.border, buckets["tier2"]),
        (f"{titles[2]}（{len(buckets['tier3'])}）", theme.alert_red, theme.alert_bg, theme.border, buckets["tier3"]),
    ]
    if rw < 11.5:
        gap_v = 0.26
        tier_h = (rh - gap_v * 2.0) / 3.0
        for ci, (ctitle, hcol, bg, bd, items) in enumerate(cols_spec):
            ty = ry + ci * (tier_h + gap_v)
            add_rect(slide, rx, ty, rw, tier_h, fill=bg, border=None if hide_frame else bd, border_pt=0.8, rounded=True, radius=0.05)
            add_rect(slide, rx, ty, rw, 0.68, fill=hcol, border=None, rounded=True, radius=0.06)
            add_textbox(slide, rx + 0.24, ty + 0.04, rw - 0.48, 0.60, ctitle, theme=theme, size_pt=11.0 * scale, bold=True, color=theme.white, valign=MSO_ANCHOR.MIDDLE)
            summary_txt = " · ".join(f"{it_t}" for it_t, _ in items[:4]) if items else "暂无此档项"
            add_textbox(slide, rx + 0.24, ty + 0.74, rw - 0.48, max(0.5, tier_h - 0.84), summary_txt, theme=theme, size_pt=10.5 * scale, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        return

    gap = 0.30 if rw < 18.0 else 0.48
    cw = (rw - gap * 2.0) / 3.0
    hdr_h = 0.80 if rw < 18.0 else 0.96
    for ci, (ctitle, hcol, bg, bd, items) in enumerate(cols_spec):
        cx = rx + ci * (cw + gap)
        add_rect(slide, cx, ry, cw, rh, fill=bg, border=None if hide_frame else bd, border_pt=0.8, rounded=True, radius=0.05)
        add_rect(slide, cx, ry, cw, hdr_h, fill=hcol, border=None, rounded=True, radius=0.07)
        pad_c = 0.18 if rw < 18.0 else 0.34
        add_textbox(slide, cx + pad_c, ry + 0.06, max(1.0, cw - pad_c * 2), hdr_h - 0.12, ctitle, theme=theme, size_pt=(11.2 if rw < 18.0 else 13.0) * scale, bold=True, color=theme.white, valign=MSO_ANCHOR.MIDDLE)
        if not items:
            add_textbox(slide, cx + pad_c, ry + hdr_h + 0.40, max(1.0, cw - pad_c * 2), 0.80, "暂无此档项", theme=theme, size_pt=10.5 * scale, color=theme.gray, align=PP_ALIGN.CENTER)
        else:
            shown = items[:4]
            step = min(2.45, (rh - hdr_h - 0.40) / len(shown))
            for ii, (it_t, it_d) in enumerate(shown):
                iy = ry + hdr_h + 0.24 + ii * step
                add_rect(slide, cx + pad_c, iy, max(1.0, cw - pad_c * 2), max(0.5, step - 0.20), fill=theme.white, border=None if hide_frame else theme.border, border_pt=0.75, rounded=True, radius=0.06)
                add_textbox(slide, cx + pad_c + 0.14, iy + 0.10, max(0.8, cw - pad_c * 2 - 0.28), 0.56, it_t, theme=theme, size_pt=(11.0 if rw < 18.0 else 12.5) * scale, bold=True, color=theme.black)
                if step >= 1.55:
                    add_textbox(slide, cx + pad_c + 0.14, iy + 0.68, max(0.8, cw - pad_c * 2 - 0.28), max(0.55, step - 0.90), it_d[:36], theme=theme, size_pt=(9.5 if rw < 18.0 else 10.5) * scale, color=theme.alert_red if ci == 2 else theme.subtext, line_spacing=1.22)


def _task_status_dot_color(txt: str, theme: RenderTheme) -> Tuple[str, RGBColor]:
    s = str(txt or "")
    if re.search(r"延期|逾期|滞后|暂停|预警|阻塞", s):
        return "●", theme.alert_red
    if re.search(r"未开始|待启动|待执行", s):
        return "○", theme.gray
    if re.search(r"进行|推进", s):
        return "●", theme.primary_main
    if re.search(r"已完成|已闭环|已达成|完成|关闭", s):
        return "●", theme.good_green
    return "", theme.text


def render_prog_task_table(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P5 (New): Task Milestone & Status Table — auto-colors status dots & highlights completion %."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    ncols = min(len(headers), 8)
    headers = headers[:ncols]
    shown = [r[:ncols] + [""] * max(0, ncols - len(r[:ncols])) for r in rows[:12]]
    total_rows = 1 + len(shown)

    status_c = next(
        (c for c in range(1, ncols) if sum(1 for r in shown if _TASK_STATUS_RE.search(str(r[c] or ""))) >= max(1, len(shown) // 2)),
        None,
    )
    pct_c = next(
        (c for c in range(1, ncols) if re.search(r"进度|完成度|完成率|达成率|%", str(headers[c] or "")) or any("%" in str(r[c] or "") for r in shown)),
        None,
    )

    fit_p5 = fit_table_pt(headers, shown, rw, rh, variant="prog_task_table", col_widths=col_view.widths if col_view else None)
    auto_p5 = min(float(fit_p5["pt"]), float(cfg["_sync_table_pt"])) if (cfg.get("_sync_table_pt") and not cfg.get("table_font_pt")) else float(fit_p5["pt"])
    fpt = resolve_table_font_pt(cfg, auto_p5)

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.55 if c == 0 else 1.0 for c in range(ncols)]

    for c, htxt in enumerate(headers):
        style_clean_cell(
            tbl.cell(0, c),
            htxt,
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.primary_deep,
            fill=theme.white,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_main_hex,
            bottom_w=19050,
        )

    for ri, r in enumerate(shown):
        is_last = ri == len(shown) - 1
        for c in range(ncols):
            val = r[c] if c < len(r) else ""
            fg, bd = theme.text, (c == 0)
            if c == status_c and val:
                dot, fg = _task_status_dot_color(val, theme)
                val = f"{dot} {val}" if dot and not val.startswith(("●", "○")) else val
                bd = True
            elif c == pct_c and val:
                fg, bd = theme.primary_deep, True
            style_clean_cell(
                tbl.cell(ri + 1, c),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=bd,
                color=fg,
                fill=theme.white,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex if is_last else theme.line_light_hex,
                bottom_w=15875 if is_last else 6350,
            )

    distribute_table_geometry(tbl, rw, rh, weights, col_view=col_view)


def _eval_light_state(val: Optional[float], target: float, lower_better: bool) -> str:
    if val is None:
        return "na"
    gap = (target - val) if lower_better else (val - target)
    if gap >= 0:
        return "ok"
    if abs(gap) <= max(1.0, abs(target) * 0.05):
        return "warn"
    return "bad"


def render_prog_status_light(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """P6 (New): Target Traffic-Light Judgment Table — evaluates key_col vs target with ●达标 / ●临界 / ●未达标."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:12]
    key_col = detect_key_col(headers, shown, cfg)
    target = resolve_target_val(cfg, 90.0)
    lower_better = is_lower_better_col(headers[key_col])
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    suf = "%" if is_pct else ""

    total_rows = 1 + len(shown)
    fit_p6 = fit_table_pt(headers, shown, rw, rh, variant="prog_status_light", key_col=key_col)
    auto_p6 = min(float(fit_p6["pt"]), float(cfg["_sync_table_pt"])) if (cfg.get("_sync_table_pt") and not cfg.get("table_font_pt")) else float(fit_p6["pt"])
    fpt = resolve_table_font_pt(cfg, auto_p6)

    t_shape = slide.shapes.add_table(total_rows, 5, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [0.22, 0.19, 0.17, 0.17, 0.25]
    hdrs = [str(headers[0] or "单位"), str(headers[key_col]), "目标", "差距", "达标状态"]

    for c, htxt in enumerate(hdrs):
        style_clean_cell(
            tbl.cell(0, c),
            htxt,
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.primary_deep,
            fill=theme.white,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_main_hex,
            bottom_w=19050,
        )

    labels = {
        "ok": ("● 达标", theme.good_green),
        "warn": ("● 临界", theme.primary_main),
        "bad": ("● 未达标", theme.alert_red),
        "na": ("—", theme.gray),
    }

    for ri, r in enumerate(shown):
        is_last = ri == len(shown) - 1
        raw_v = r[key_col] if key_col < len(r) else "—"
        num_v = to_num(raw_v)
        gap = None if num_v is None else ((target - num_v) if lower_better else (num_v - target))
        st_key = _eval_light_state(num_v, target, lower_better)
        st_txt, st_col = labels[st_key]
        gap_txt = "—" if gap is None else f"{'+' if gap >= 0 else '−'}{fmt_num(abs(gap), 1)}"

        row_vals = [r[0] if r else "—", raw_v or "—", f"{fmt_num(target, 1)}{suf}", gap_txt, st_txt]
        for c, cell_txt in enumerate(row_vals):
            if c in (3, 4) and st_key != "na":
                fg = st_col
            elif c == 1:
                fg = theme.primary_deep
            else:
                fg = theme.text
            style_clean_cell(
                tbl.cell(ri + 1, c),
                cell_txt,
                theme=theme,
                size_pt=fpt,
                bold=c in (0, 1, 4),
                color=fg,
                fill=theme.white,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex if is_last else theme.line_light_hex,
                bottom_w=15875 if is_last else 6350,
            )

    distribute_table_geometry(tbl, rw, rh, weights)
