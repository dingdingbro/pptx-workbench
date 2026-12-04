"""K1~K5 KPI & Ranking Renderers (Cards Grid, Hero+Rank, Full Table+Anchor Card, Capsule Rank, Delta MoM Rank)."""
from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Cm

from backend.engine.data_renderers import (
    detect_key_col,
    distribute_table_geometry,
    eff_data_scale,
    is_lower_better_col,
    is_pct_col,
    norm_grid,
    resolve_table_align,
    resolve_table_font_pt,
    resolve_target_val,
    select_chart_value_cols,
    style_clean_cell,
    summary_mode,
)
from backend.engine.data_renderers.col_view import ColViewResult
from backend.engine.data_renderers.layout_math import fit_table_pt
from backend.engine.data_renderers.tables import calc_summary_row, render_tbl_three_line
from backend.engine.primitives import (
    add_auto_pill,
    add_hline,
    add_progress_bar,
    add_rect,
    add_textbox,
    add_vline,
    fmt_num,
    to_num,
)
from backend.engine.theme import RenderTheme


def render_kpi_cards(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """K1: Unified-Caliber Summary KPI Band + Multi-Entity Cards Grid."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    is_pct = is_pct_col(headers[key_col], rows, key_col)
    lower_better = is_lower_better_col(headers[key_col])
    scale = eff_data_scale(rw, rh)
    hide_frame = bool(cfg.get("hide_frame"))

    kpis = list(cfg.get("kpis") or [])
    if not kpis and rows:
        nums = [to_num(r[key_col]) for r in rows if key_col < len(r)]
        valid = [v for v in nums if v is not None]
        suf = "%" if is_pct else ""
        agg_val = (
            f"{sum(valid)/len(valid):.1f}{suf}"
            if (valid and (is_pct or "分" in headers[key_col]))
            else (fmt_num(sum(valid), 1) if valid else "—")
        )
        kpis = [
            {"label": f"统计{headers[0]}", "value": f"{len(rows)} 项"},
            {"label": f"{headers[key_col]}{'均值' if (is_pct or '分' in headers[key_col]) else '合计'}", "value": agg_val, "anchor": True},
            {"label": "最高值", "value": f"{fmt_num(max(valid), 1)}{suf}" if valid else "—"},
            {"label": "最低值", "value": f"{fmt_num(min(valid), 1)}{suf}" if valid else "—"},
        ]

    band_h = min(2.35, rh * 0.21)
    add_rect(slide, rx, ry, rw, band_h, fill=theme.tint_bg, border=None if hide_frame else theme.tint_line, border_pt=0.75, rounded=True, radius=0.08)
    kn = max(1, min(len(kpis), 5))
    seg_w = rw / kn
    for i, kp in enumerate(kpis[:kn]):
        sx = rx + i * seg_w
        is_anchor = bool(kp.get("anchor") or kp.get("accent"))
        if is_anchor:
            add_rect(slide, sx, ry, seg_w, band_h, fill=theme.primary_deep, border=None, rounded=True, radius=0.08)
            lbl_c, val_c = theme.primary_pale, theme.white
        else:
            if i > 0:
                add_vline(slide, sx, ry + 0.35, band_h - 0.70, color=theme.tint_line, pt=0.75)
            lbl_c = theme.subtext
            val_c = theme.alert_red if kp.get("alert") else theme.black
        add_textbox(slide, sx + 0.34, ry + 0.22, seg_w - 0.68, band_h * 0.36, str(kp.get("label") or ""), theme=theme, size_pt=10.5 * scale, color=lbl_c)
        add_textbox(slide, sx + 0.34, ry + band_h * 0.42, seg_w - 0.68, band_h * 0.52, str(kp.get("value") or "—"), theme=theme, size_pt=19.0 * scale, bold=True, color=val_c)

    shown = rows[:6]
    if not shown:
        return
    n = len(shown)
    use_two_rows = n >= 4 and (rw / n) < 4.5
    cols = (n + 1) // 2 if use_two_rows else n
    rows_g = 2 if use_two_rows else 1
    gap_x = 0.28 if cols >= 4 or use_two_rows else 0.36
    gap_y = 0.26
    cw = (rw - gap_x * (cols - 1)) / cols
    cy0 = ry + band_h + 0.30
    avail_h = max(3.5, rh - band_h - 0.30)
    ch = (avail_h - gap_y * (rows_g - 1)) / rows_g
    vals = [to_num(r[key_col]) for r in shown if key_col < len(r)]
    raw_max = max([v for v in vals if v is not None] + [1.0])
    denom = 100.0 if (is_pct and raw_max >= 40.0 and raw_max <= 105.0) else raw_max * 1.12

    for i, r in enumerate(shown):
        col_i = i % cols
        row_i = i // cols
        x = rx + col_i * (cw + gap_x)
        cy = cy0 + row_i * (ch + gap_y)
        v_num = vals[i] if i < len(vals) else None
        is_warn = (v_num is not None and v_num < 80) if (is_pct and not lower_better) else False
        accent = theme.alert_red if is_warn else theme.primary_deep

        if not hide_frame:
            add_rect(slide, x, cy, cw, ch, fill=theme.white, border=theme.alert_red if is_warn else theme.border, border_pt=0.8, rounded=True, radius=0.05)
        if use_two_rows:
            add_textbox(slide, x + 0.22, cy + 0.16, max(1.0, cw - 0.44), 0.56, r[0], theme=theme, size_pt=11.0 * scale, bold=True, color=theme.black)
            add_textbox(slide, x + 0.22, cy + 0.72, max(1.0, cw - 0.44), 0.88, r[key_col] if key_col < len(r) else "—", theme=theme, size_pt=17.5 * scale, bold=True, color=accent)
            ratio = (v_num / denom) if (v_num is not None and denom > 0) else 0.0
            add_progress_bar(slide, x + 0.22, cy + min(ch - 0.52, 1.66), max(1.0, cw - 0.44), 0.18, ratio, theme=theme, color=accent)
            if ch >= 2.65:
                other_c = next((ci for ci in range(1, len(headers)) if ci != key_col), None)
                if other_c is not None and other_c < len(r):
                    add_textbox(slide, x + 0.22, cy + ch - 0.54, max(1.0, cw - 0.44), 0.44, f"{headers[other_c]}: {r[other_c]}", theme=theme, size_pt=9.0 * scale, color=theme.subtext)
            continue

        add_textbox(slide, x + 0.28, cy + 0.26, cw - 0.56, 0.72, r[0], theme=theme, size_pt=(13.0 if n <= 5 else 11.5) * scale, bold=True, color=theme.black)
        add_textbox(slide, x + 0.28, cy + 1.02, cw - 0.56, 0.48, headers[key_col], theme=theme, size_pt=9.5 * scale, color=theme.gray)
        add_textbox(slide, x + 0.28, cy + 1.50, cw - 0.56, 1.05, r[key_col] if key_col < len(r) else "—", theme=theme, size_pt=(20.0 if n <= 5 else 17.0) * scale, bold=True, color=accent)
        ratio = (v_num / denom) if (v_num is not None and denom > 0) else 0.0
        add_progress_bar(slide, x + 0.28, cy + 2.68, cw - 0.56, 0.20, ratio, theme=theme, color=accent)
        add_hline(slide, x + 0.28, cy + 3.16, cw - 0.56, color=theme.line_light, pt=0.75)

        other_cols = [ci for ci in range(1, len(headers)) if ci != key_col][:4]
        rem_h = max(1.0, ch - 3.35)
        step_m = min(1.18, rem_h / max(1, len(other_cols)))
        for mi, ci in enumerate(other_cols):
            my = cy + 3.30 + mi * step_m
            v_str = r[ci] if ci < len(r) else "—"
            add_textbox(slide, x + 0.28, my, cw * 0.56, step_m * 0.85, headers[ci], theme=theme, size_pt=9.5 * scale, color=theme.subtext, valign=MSO_ANCHOR.MIDDLE)
            add_textbox(slide, x + cw * 0.54, my, cw * 0.42 - 0.28, step_m * 0.85, v_str, theme=theme, size_pt=11.0 * scale, bold=True, color=theme.text, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)


def render_kpi_hero_rank(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """K2: Left Restrained Executive Hero Card (top theme accent bar) + Right Horizontal Bar Ranking."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    target_v = resolve_target_val(cfg, 90.0)
    is_pct = is_pct_col(headers[key_col], rows, key_col)
    lower_better = is_lower_better_col(headers[key_col])
    scale = eff_data_scale(rw, rh)
    hide_frame = bool(cfg.get("hide_frame"))
    hide_builtin = bool(cfg.get("hide_builtin_box"))

    nums = [to_num(r[key_col]) for r in rows if key_col < len(r)]
    valid = [v for v in nums if v is not None]
    kpis = cfg.get("kpis") or []
    hero_lbl = (kpis[0].get("label") if kpis else None) or f"总体{headers[key_col]}"
    hero_val = (kpis[0].get("value") if kpis else None) or (
        f"{sum(valid)/len(valid):.1f}%" if (valid and is_pct) else (fmt_num(sum(valid) / len(valid), 1) if valid else "—")
    )

    is_dark = theme.mood == "charcoal_executive"
    card_bg = theme.charcoal if is_dark else theme.white
    card_bd = None if (is_dark or hide_frame) else theme.border
    lbl_col = theme.primary_pale if is_dark else theme.subtext
    val_col = theme.primary_soft if is_dark else theme.primary_deep
    body_col = theme.white if is_dark else theme.text

    stacked = rw < 16.5
    if stacked:
        hero_h = min(2.35, rh * 0.24)
        add_rect(slide, rx, ry, rw, hero_h, fill=card_bg, border=card_bd, border_pt=0.85, rounded=True, radius=0.05)
        add_rect(slide, rx, ry, rw, 0.10, fill=theme.primary_main, border=None, rounded=False)
        add_textbox(slide, rx + 0.36, ry + 0.24, rw * 0.56, 0.56, str(hero_lbl), theme=theme, size_pt=11.5 * scale, bold=True, color=lbl_col)
        add_auto_pill(slide, rx + 0.36, ry + hero_h - 0.78, f"共统计 {len(rows)} 项", theme=theme, fill=theme.primary_deep, text_color=theme.white, size_pt=9.5 * scale)
        add_textbox(slide, rx + rw * 0.54, ry + 0.18, rw * 0.46 - 0.36, hero_h - 0.30, str(hero_val), theme=theme, size_pt=24.0 * scale, bold=True, color=val_col, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)
        lx_r, ry_r, rw_r, rh_r = rx, ry + hero_h + 0.32, rw, max(2.5, rh - hero_h - 0.32)
    else:
        lw = rw * 0.35
        add_rect(slide, rx, ry, lw, rh, fill=card_bg, border=card_bd, border_pt=0.85, rounded=True, radius=0.05)
        add_rect(slide, rx, ry, lw, 0.14, fill=theme.primary_main, border=None, rounded=False)
        add_textbox(slide, rx + 0.50, ry + 0.48, lw - 1.0, 0.65, str(hero_lbl), theme=theme, size_pt=13.0 * scale, bold=True, color=lbl_col)
        add_textbox(slide, rx + 0.50, ry + 1.25, lw - 1.0, 1.95, str(hero_val), theme=theme, size_pt=34.0 * scale, bold=True, color=val_col)
        add_auto_pill(slide, rx + 0.50, ry + 3.40, f"共统计 {len(rows)} 项", theme=theme, fill=theme.primary_deep, text_color=theme.white, size_pt=10.5 * scale)

        if not hide_builtin:
            add_hline(slide, rx + 0.50, ry + 4.32, lw - 1.0, color=theme.tint_line, pt=0.75)
            points = [str(p).strip() for p in (cfg.get("points") or []) if str(p).strip()]
            if not points and rows:
                ranked_p = sorted(
                    rows,
                    key=lambda r: (to_num(r[key_col]) if key_col < len(r) and to_num(r[key_col]) is not None else 1e9)
                    if lower_better
                    else -(to_num(r[key_col]) if key_col < len(r) and to_num(r[key_col]) is not None else -1e9),
                )
                points = [
                    f"标杆项：{ranked_p[0][0]}（{ranked_p[0][key_col] if key_col < len(ranked_p[0]) else '—'}）表现领先。",
                    f"关注项：{ranked_p[-1][0]}（{ranked_p[-1][key_col] if key_col < len(ranked_p[-1]) else '—'}）建议重点跟踪。",
                ]
            add_textbox(slide, rx + 0.50, ry + 4.62, lw - 1.0, 0.60, "核心发现：", theme=theme, size_pt=12.5 * scale, bold=True, color=val_col)
            add_textbox(
                slide,
                rx + 0.50,
                ry + 5.32,
                lw - 1.0,
                max(1.5, rh - 5.65),
                "\n".join(f"• {p.lstrip('0123456789、.• ')}" for p in points[:4]),
                theme=theme,
                size_pt=11.5 * scale,
                color=body_col,
                line_spacing=1.36,
                space_after_pt=6.0,
            )

        gap = 0.60
        lx_r, ry_r, rw_r, rh_r = rx + lw + gap, ry, max(5.0, rw - lw - gap), rh

    add_textbox(slide, lx_r, ry_r + 0.05, rw_r, 0.62, f"各{headers[0]} · {headers[key_col]}排行", theme=theme, size_pt=13.0 * scale, bold=True, color=theme.primary_deep)
    add_hline(slide, lx_r, ry_r + 0.72, rw_r, color=theme.primary_main, pt=1.2)

    ranked = sorted(
        rows,
        key=lambda r: (to_num(r[key_col]) if key_col < len(r) and to_num(r[key_col]) is not None else 1e9)
        if lower_better
        else -(to_num(r[key_col]) if key_col < len(r) and to_num(r[key_col]) is not None else -1e9),
    )[:8]
    max_v = max([abs(to_num(r[key_col]) or 0.0) for r in ranked if key_col < len(r)] + [1.0])
    step = (rh_r - 0.88) / max(1, len(ranked))
    num_w = 0.78 if stacked else 0.95
    name_w = max(2.0, rw_r * 0.24)
    val_w = min(2.35, rw_r * 0.20)
    bar_x = lx_r + num_w + name_w + 0.16
    bar_w = max(1.6, rw_r - num_w - name_w - val_w - 0.34)
    bar_h = min(0.40, step * 0.36)

    for idx, r in enumerate(ranked):
        y_i = ry_r + 0.86 + idx * step
        kv = r[key_col] if key_col < len(r) else "—"
        kn = to_num(kv)
        is_low = is_pct and (not lower_better) and kn is not None and kn < target_v
        is_first = idx == 0
        rk_col = theme.alert_red if is_low else (theme.primary_deep if is_first else theme.subtext)
        add_textbox(slide, lx_r, y_i, num_w, step, f"{idx + 1:02d}", theme=theme, size_pt=11.5 * scale, bold=True, color=rk_col, valign=MSO_ANCHOR.MIDDLE)
        add_textbox(slide, lx_r + num_w, y_i, name_w, step, r[0], theme=theme, size_pt=11.5 * scale, bold=True, color=theme.text, valign=MSO_ANCHOR.MIDDLE)
        by = y_i + (step - bar_h) / 2.0
        add_rect(slide, bar_x, by, bar_w, bar_h, fill=theme.track, border=None, rounded=True, radius=0.5)
        ratio = max(0.04, min(1.0, abs(kn or 0.0) / max_v))
        fill_c = theme.alert_red if is_low else (theme.primary_main if is_first else hex_or_taupe(theme))
        add_rect(slide, bar_x, by, bar_w * ratio, bar_h, fill=fill_c, border=None, rounded=True, radius=0.5)
        add_textbox(slide, lx_r + rw_r - val_w, y_i, val_w, step, kv, theme=theme, size_pt=12.5 * scale, bold=True, color=theme.alert_red if is_low else (theme.primary_deep if idx < 2 else theme.text), align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)


def hex_or_taupe(theme: RenderTheme):
    from backend.engine.theme import hex_to_rgb
    return hex_to_rgb(theme.taupe_hex)


def render_kpi_rank_table(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """K3: Full Detail Table + Optional Executive Anchor Card (expands full width when hide_builtin_box or attachments used)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:10]
    ncols = min(len(headers), 8)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)
    key_col = detect_key_col(headers[:ncols], shown, cfg)
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    scale = eff_data_scale(rw, rh)
    has_universal_att = bool(cfg.get("attachments") or cfg.get("att"))
    hide_builtin = bool(cfg.get("hide_builtin_box")) or has_universal_att
    fit_k3 = fit_table_pt(
        headers[:ncols],
        shown,
        rw,
        rh,
        variant="kpi_rank_table",
        has_summary=show_sum,
        col_widths=col_view.widths if col_view else None,
        has_builtin_box=not hide_builtin,
        key_col=key_col,
    )
    auto_k3 = min(float(fit_k3["pt"]), float(cfg["_sync_table_pt"])) if (cfg.get("_sync_table_pt") and not cfg.get("table_font_pt")) else float(fit_k3["pt"])
    fpt = resolve_table_font_pt(cfg, auto_k3)
    hide_frame = bool(cfg.get("hide_frame"))

    tw = rw if hide_builtin else rw * 0.67
    gap = 0.55
    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(tw), Cm(rh))
    tbl = t_shape.table
    weights = [1.5 if ci == 0 else 1.0 for ci in range(ncols)]

    for ci in range(ncols):
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.header_text,
            fill=theme.header_fill,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_main_hex,
            bottom_w=12700,
        )
    for ri, r in enumerate(shown, start=1):
        bg = theme.bg_soft if ri % 2 == 0 else theme.white
        for ci in range(ncols):
            val = r[ci] if ci < len(r) else "—"
            is_k = ci == key_col
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=(ci == 0 or is_k),
                color=theme.primary_deep if is_k else theme.text,
                fill=bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.line_light_hex,
            )

    if show_sum:
        sr = len(shown) + 1
        sum_vals = calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if ci == key_col else theme.black,
                fill=theme.tint_bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex,
                bottom_w=15875,
            )

    distribute_table_geometry(tbl, tw, rh, weights, col_view=col_view)

    if hide_builtin:
        return

    ax = rx + tw + gap
    aw = rw - tw - gap
    nums = [to_num(r[key_col]) for r in shown if key_col < len(r)]
    valid = [v for v in nums if v is not None]
    anchor_val = (
        f"{sum(valid)/len(valid):.1f}%"
        if (valid and is_pct)
        else (fmt_num(sum(valid), 1) if valid else "—")
    )
    top_h = min(4.2, rh * 0.36)
    add_rect(slide, ax, ry, aw, top_h, fill=theme.primary_deep, border=None, rounded=True, radius=0.06)
    add_textbox(slide, ax + 0.42, ry + 0.30, aw - 0.84, 0.58, f"{headers[key_col]}{'均值' if is_pct else '汇总'}", theme=theme, size_pt=11.5 * scale, color=theme.primary_pale)
    add_textbox(slide, ax + 0.42, ry + 0.96, aw - 0.84, 1.45, anchor_val, theme=theme, size_pt=27.0 * scale, bold=True, color=theme.white)
    add_textbox(slide, ax + 0.42, ry + top_h - 0.95, aw - 0.84, 0.72, f"涵盖 {len(shown)} 个统计维度", theme=theme, size_pt=10.5 * scale, color=theme.primary_pale)

    bot_y = ry + top_h + 0.34
    bot_h = max(2.2, rh - top_h - 0.34)
    if not hide_frame:
        add_rect(slide, ax, bot_y, aw, bot_h, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.06)
    add_textbox(slide, ax + 0.42, bot_y + 0.28, aw - 0.84, 0.65, str(cfg.get("side_title") or "核心解读与跟进"), theme=theme, size_pt=13.0 * scale, bold=True, color=theme.primary_deep)
    add_hline(slide, ax + 0.42, bot_y + 1.02, aw - 0.84, color=theme.tint_line, pt=0.75)
    pts = [str(p).strip() for p in (cfg.get("points") or []) if str(p).strip()]
    if not pts:
        pts = ["优先复盘核心指标领先单元的成功经验。", "针对落后项制定量化改善里程碑并月度跟踪。"]
    add_textbox(
        slide,
        ax + 0.42,
        bot_y + 1.24,
        aw - 0.84,
        max(1.0, bot_h - 1.45),
        "\n".join(f"{i + 1}. {p.lstrip('0123456789、. ')}" for i, p in enumerate(pts[:4])),
        theme=theme,
        size_pt=11.0 * scale,
        color=theme.subtext,
        line_spacing=1.32,
        space_after_pt=6.0,
    )


def render_kpi_capsule_rank(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """K4: Tiered Horizontal Capsule Ranking."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    key_col = detect_key_col(headers, rows, cfg)
    is_pct = is_pct_col(headers[key_col], rows, key_col)
    lower_better = is_lower_better_col(headers[key_col])
    scale = eff_data_scale(rw, rh)

    parsed = []
    for r in rows:
        kv = r[key_col] if key_col < len(r) else ""
        kn = to_num(kv)
        parsed.append((r[0], kv or "0", kn if kn is not None else 0.0))
    parsed.sort(key=lambda x: x[2] if lower_better else -x[2])
    shown = parsed[:8]
    raw_max = max([abs(x[2]) for x in shown] + [1.0])
    max_v = 100.0 if (is_pct and raw_max >= 40.0 and raw_max <= 105.0) else max(1e-6, raw_max * 1.15)

    step = min(1.68, rh / max(1, len(shown)))
    rank_w = 1.35 * scale
    name_w = rw * 0.22
    val_w = rw * 0.13
    bar_x = rx + rank_w + name_w + 0.55
    bar_w = max(3.0, rw - rank_w - name_w - val_w - 0.90)

    for idx, (nm, vtxt, vnum) in enumerate(shown):
        y_i = ry + idx * step
        is_top = idx == 0
        is_last = idx == len(shown) - 1 and len(shown) >= 4
        col = theme.primary_deep if is_top else (theme.primary_mid if idx in (1, 2) else (theme.alert_red if is_last else theme.gray))
        pill_bg = col if (idx < 2 or is_last) else theme.bg_soft
        pill_fg = theme.white if (idx < 2 or is_last) else theme.subtext
        add_auto_pill(slide, rx, y_i + (step - 0.62) / 2.0, f"0{idx + 1}", theme=theme, fill=pill_bg, text_color=pill_fg, size_pt=10.5 * scale, min_w_cm=rank_w)
        add_textbox(slide, rx + rank_w + 0.28, y_i, name_w, step, nm, theme=theme, size_pt=12.5 * scale, bold=(is_top or is_last), color=theme.black, valign=MSO_ANCHOR.MIDDLE)
        add_progress_bar(slide, bar_x, y_i + (step - 0.44) / 2.0, bar_w, min(0.46, step * 0.36), abs(vnum) / max_v, theme=theme, color=col)
        add_textbox(slide, bar_x + bar_w + 0.25, y_i, val_w, step, vtxt, theme=theme, size_pt=13.5 * scale, bold=True, color=col, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)


def _pick_delta_cols(headers, rows) -> Tuple[Optional[int], Optional[int]]:
    nums = select_chart_value_cols(headers, rows, exclude_summary=True, allow_mixed_pct=True, max_cols=20)
    if len(nums) < 2:
        return None, None
    curr = nums[-1]
    curr_pct = is_pct_col(headers[curr], rows, curr)
    same_unit = [c for c in nums[:-1] if is_pct_col(headers[c], rows, c) == curr_pct]
    return (same_unit[-1] if same_unit else nums[-2]), curr


def render_kpi_delta_rank(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """K5 (New): Period-over-Period Delta Leaderboard — auto-computes Prev -> Curr ▲/▼ improvement ranking."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    pc, cc = _pick_delta_cols(headers, rows)
    if pc is None or cc is None:
        render_tbl_three_line(slide, cfg, rect_cm=rect_cm, theme=theme, col_view=col_view)
        return

    lower_better = is_lower_better_col(headers[cc])
    items = []
    for r in rows:
        pv = to_num(r[pc] if pc < len(r) else "")
        cv = to_num(r[cc] if cc < len(r) else "")
        delta = (cv - pv) if (pv is not None and cv is not None) else None
        items.append((r[0] if r else "", r[pc] if pc < len(r) else "—", r[cc] if cc < len(r) else "—", delta))

    items.sort(key=lambda x: (x[3] is None, (x[3] or 0.0) if lower_better else -(x[3] or 0.0)))
    shown = items[:10]
    total_rows = 1 + len(shown)

    fit_k5 = fit_table_pt(headers, rows, rw, rh, variant="kpi_delta_rank")
    auto_k5 = min(float(fit_k5["pt"]), float(cfg["_sync_table_pt"])) if (cfg.get("_sync_table_pt") and not cfg.get("table_font_pt")) else float(fit_k5["pt"])
    fpt = resolve_table_font_pt(cfg, auto_k5)

    t_shape = slide.shapes.add_table(total_rows, 5, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [0.10, 0.30, 0.18, 0.18, 0.24]

    hdrs = ["名次", str(headers[0] or "单位"), str(headers[pc]), str(headers[cc]), "环比变化"]
    for c, htxt in enumerate(hdrs):
        style_clean_cell(
            tbl.cell(0, c),
            htxt,
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.primary_deep,
            fill=theme.white,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if c in (0, 1) else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_main_hex,
            bottom_w=19050,
        )

    for ri, (nm, p_str, c_str, d_val) in enumerate(shown):
        is_last = ri == len(shown) - 1
        if d_val is None:
            d_txt, d_col = "—", theme.gray
        elif abs(d_val) < 1e-9:
            d_txt, d_col = "持平", theme.gray
        else:
            improved = (d_val < 0) if lower_better else (d_val > 0)
            d_txt = f"{'▲' if d_val > 0 else '▼'} {fmt_num(abs(d_val), 1)}"
            d_col = theme.good_green if improved else theme.alert_red

        row_cells = [f"{ri + 1:02d}", nm, p_str, c_str, d_txt]
        for c, val in enumerate(row_cells):
            fg = d_col if c == 4 else (theme.primary_deep if (c == 0 and ri == 0) else theme.text)
            style_clean_cell(
                tbl.cell(ri + 1, c),
                val,
                theme=theme,
                size_pt=fpt,
                bold=c in (0, 1, 3, 4),
                color=fg,
                fill=theme.white,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if c in (0, 1) else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex if is_last else theme.line_light_hex,
                bottom_w=15875 if is_last else 6350,
            )

    distribute_table_geometry(tbl, rw, rh, weights)
