"""T1~T4 Business Table Renderers (Three-Line, Focus Column, Inline Bars, True Heatmap Matrix)."""
from __future__ import annotations

from typing import Any, Dict, List, Tuple

from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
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
    summary_mode,
    style_clean_cell,
)
from backend.engine.primitives import add_rect, fmt_num, to_num
from backend.engine.theme import RenderTheme


def _calc_summary_row(headers: List[str], shown: List[List[str]], mode: str) -> List[str]:
    label = "合计" if mode == "sum" else "均值"
    out = [label]
    for ci in range(1, len(headers)):
        vals = [to_num(r[ci]) for r in shown if ci < len(r)]
        valid = [v for v in vals if v is not None]
        if not valid:
            out.append("—")
            continue
        is_rate = is_pct_col(headers[ci], shown, ci) or ("分" in headers[ci])
        if mode == "avg" or is_rate:
            av = sum(valid) / len(valid)
            has_pct = any(ci < len(r) and "%" in r[ci] for r in shown) or ("率" in headers[ci])
            out.append(f"{av:.1f}%" if has_pct else f"{av:.1f}")
        else:
            out.append(fmt_num(sum(valid), 1))
    return out


def render_tbl_three_line(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """T1: Restrained Academic Three-Line Table (pure white, charcoal top/bottom rules, optional summary row)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:10]
    ncols = min(len(headers), 9)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    scale = eff_data_scale(rw, rh)
    auto_pt = max(9.5, min(12.5, (12.5 if len(shown) <= 6 else 11.0) * scale))
    fpt = resolve_table_font_pt(cfg, auto_pt)
    key_col = detect_key_col(headers[:ncols], shown, cfg)

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.55 if ci == 0 else 1.0 for ci in range(ncols)]
    distribute_table_geometry(tbl, rw, rh, weights)

    for ci in range(ncols):
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.black,
            fill=None,
            align=al,
            top_hex=theme.charcoal_hex,
            top_w=19050,
            bottom_hex=theme.primary_main_hex,
            bottom_w=12700,
        )

    for ri, r in enumerate(shown, start=1):
        is_last = (ri == len(shown)) and not show_sum
        for ci in range(ncols):
            val = r[ci] if ci < len(r) else "—"
            num = to_num(val)
            is_k = ci == key_col
            def_al = PP_ALIGN.LEFT if ci == 0 else (PP_ALIGN.RIGHT if (num is not None or "%" in val) else PP_ALIGN.CENTER)
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=(ci == 0 or is_k),
                color=theme.primary_deep if is_k else theme.text,
                fill=None,
                align=resolve_table_align(cfg, def_al),
                bottom_hex=theme.charcoal_hex if is_last else theme.line_light_hex,
                bottom_w=19050 if is_last else 6350,
            )

    if show_sum:
        sr = len(shown) + 1
        sum_vals = _calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if ci == key_col else theme.black,
                fill=theme.bg_soft,
                align=al,
                top_hex=theme.border_hex,
                top_w=9525,
                bottom_hex=theme.charcoal_hex,
                bottom_w=19050,
            )


def render_tbl_focus_col(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """T2: Focus Column Highlight Table (restrained mood header + solid primary key column header + tinted column)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:10]
    ncols = min(len(headers), 9)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    scale = eff_data_scale(rw, rh)
    fpt = resolve_table_font_pt(cfg, max(9.5, min(12.5, 11.8 * scale)))
    key_col = detect_key_col(headers[:ncols], shown, cfg)

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.5 if ci == 0 else (1.28 if ci == key_col else 1.0) for ci in range(ncols)]
    distribute_table_geometry(tbl, rw, rh, weights)

    for ci in range(ncols):
        is_k = ci == key_col
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
        style_clean_cell(
            tbl.cell(0, ci),
            f"{headers[ci]} ★" if is_k else headers[ci],
            theme=theme,
            size_pt=fpt + (0.5 if is_k else 0.0),
            bold=True,
            color=theme.white if is_k else theme.header_text,
            fill=theme.primary_deep if is_k else theme.header_fill,
            align=al,
            bottom_hex=theme.primary_deep_hex if is_k else theme.tint_line_hex,
            bottom_w=12700,
        )

    for ri, r in enumerate(shown, start=1):
        row_bg = theme.bg_soft if ri % 2 == 0 else theme.white
        for ci in range(ncols):
            val = r[ci] if ci < len(r) else "—"
            is_k = ci == key_col
            al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt + (0.8 if is_k else 0.0),
                bold=(is_k or ci == 0),
                color=theme.primary_deep if is_k else (theme.text if ci == 0 else theme.subtext),
                fill=theme.tint_bg if is_k else row_bg,
                align=al,
                bottom_hex=theme.tint_line_hex if is_k else theme.line_light_hex,
                bottom_w=6350,
            )

    if show_sum:
        sr = len(shown) + 1
        sum_vals = _calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            is_k = ci == key_col
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if is_k else theme.black,
                fill=theme.primary_pale if is_k else theme.bg_soft,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex,
                bottom_w=12700,
            )


def render_tbl_inline_bars(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """T3 (V1.0 Upgrade): Full-Column Table with Embedded Inline Horizontal Data Bars in the Key Column."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:9]
    ncols = min(len(headers), 8)
    key_col = detect_key_col(headers[:ncols], shown, cfg)

    scale = eff_data_scale(rw, rh)
    fpt = resolve_table_font_pt(cfg, max(9.5, min(12.0, 11.5 * scale)))

    # Add clean native table reserving an extra visual bar column right beside key_col (all original columns preserved!)
    t_shape = slide.shapes.add_table(len(shown) + 1, ncols + 1, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    bar_col = ncols
    weights = [1.45 if ci == 0 else (1.05 if ci == key_col else 0.90) for ci in range(ncols)] + [1.65]
    distribute_table_geometry(tbl, rw, rh, weights)

    for ci in range(ncols):
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.header_text,
            fill=theme.header_fill,
            align=al,
            bottom_hex=theme.primary_main_hex,
            bottom_w=12700,
        )
    style_clean_cell(
        tbl.cell(0, bar_col),
        f"{headers[key_col]} 对比条",
        theme=theme,
        size_pt=fpt,
        bold=True,
        color=theme.header_text,
        fill=theme.header_fill,
        align=PP_ALIGN.LEFT,
        bottom_hex=theme.primary_main_hex,
        bottom_w=12700,
    )

    nums = [to_num(r[key_col]) for r in shown if key_col < len(r)]
    valid = [v for v in nums if v is not None]
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    raw_max = max(valid) if valid else 100.0
    max_v = 100.0 if (is_pct and raw_max >= 40.0 and raw_max <= 105.0) else max(1e-6, raw_max * 1.12)

    # Calculate exact pixel/cm coordinates of the inline bar column
    bar_x0 = rx + sum(tbl.columns[c].width.cm for c in range(bar_col)) + 0.16
    bar_avail_w = max(1.2, tbl.columns[bar_col].width.cm - 0.34)
    cur_y = ry + tbl.rows[0].height.cm

    for ri, r in enumerate(shown, start=1):
        row_bg = theme.bg_soft if ri % 2 == 0 else theme.white
        row_h = tbl.rows[ri].height.cm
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
                fill=row_bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.line_light_hex,
            )
        style_clean_cell(
            tbl.cell(ri, bar_col),
            "",
            theme=theme,
            size_pt=fpt,
            fill=row_bg,
            bottom_hex=theme.line_light_hex,
        )
        v = nums[ri - 1] if (ri - 1) < len(nums) else None
        if v is not None and v > 0:
            ratio = max(0.03, min(1.0, v / max_v))
            bh = min(0.36, row_h * 0.42)
            by = cur_y + (row_h - bh) / 2.0
            add_rect(slide, bar_x0, by, bar_avail_w, bh, fill=theme.track, border=None, rounded=True, radius=0.45)
            bar_col_rgb = theme.primary_deep if ratio >= 0.72 else theme.primary_mid
            add_rect(slide, bar_x0, by, max(0.24, bar_avail_w * ratio), bh, fill=bar_col_rgb, border=None, rounded=True, radius=0.45)
        cur_y += row_h


def render_mat_heat_table(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """T4 (V1.0 Upgrade): True Numeric Heatmap Matrix (score-band or quantile shading per cell)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:10]
    ncols = min(len(headers), 10)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    scale = eff_data_scale(rw, rh)
    fpt = resolve_table_font_pt(cfg, max(9.0, min(12.0, 11.2 * scale)))

    # Collect numeric distribution across non-summary data cells for true quantile heat shading
    all_vals: List[float] = []
    for r in shown:
        for ci in range(1, ncols):
            if ci < len(r):
                v = to_num(r[ci])
                if v is not None:
                    all_vals.append(v)
    all_vals.sort()
    is_score_like = bool(all_vals and min(all_vals) >= 40 and max(all_vals) <= 105)
    lower_better = any(is_lower_better_col(h) for h in headers[1:ncols])

    def _heat_style(val_num: float) -> Tuple[RGBColor, RGBColor, bool]:
        if is_score_like and not lower_better:
            if val_num >= 90:
                return theme.good_bg, theme.good_green, True
            if val_num >= 85:
                return theme.tint_bg, theme.primary_deep, False
            if val_num >= 80:
                return theme.primary_pale, theme.primary_deep, True
            return theme.alert_bg, theme.alert_red, True
        # Quantile-based monochrome heatmap (higher values darker, or reversed for lower-better metrics)
        if not all_vals:
            return theme.white, theme.text, False
        q1 = all_vals[len(all_vals) // 4]
        q2 = all_vals[len(all_vals) // 2]
        q3 = all_vals[(len(all_vals) * 3) // 4]
        if lower_better:
            if val_num >= q3 and val_num > 0:
                return theme.alert_bg, theme.alert_red, True
            if val_num >= q2 and val_num > 0:
                return theme.primary_pale, theme.primary_deep, False
            if val_num <= q1:
                return theme.good_bg, theme.good_green, False
            return theme.white, theme.text, False
        else:
            if val_num >= q3:
                return theme.primary_pale, theme.primary_deep, True
            if val_num >= q2:
                return theme.tint_bg, theme.primary_deep, False
            return theme.white, theme.text, False

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.55 if ci == 0 else 1.0 for ci in range(ncols)]
    distribute_table_geometry(tbl, rw, rh, weights)

    for ci in range(ncols):
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.white,
            fill=theme.primary_deep if ci > 0 else theme.charcoal,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_deep_hex,
            bottom_w=12700,
        )

    for ri, r in enumerate(shown, start=1):
        style_clean_cell(
            tbl.cell(ri, 0),
            r[0] or "—",
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.text,
            fill=theme.bg_soft if ri % 2 == 0 else theme.white,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT),
            bottom_hex=theme.line_light_hex,
        )
        for ci in range(1, ncols):
            val = r[ci] if ci < len(r) else "—"
            num = to_num(val)
            if num is None:
                c_bg, c_fg, c_bd = theme.white, theme.gray, False
            else:
                c_bg, c_fg, c_bd = _heat_style(num)
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=c_bd,
                color=c_fg,
                fill=c_bg,
                align=resolve_table_align(cfg, PP_ALIGN.CENTER),
                bottom_hex=theme.line_light_hex,
            )

    if show_sum:
        sr = len(shown) + 1
        sum_vals = _calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if ci > 0 else theme.black,
                fill=theme.tint_bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex,
                bottom_w=12700,
            )
