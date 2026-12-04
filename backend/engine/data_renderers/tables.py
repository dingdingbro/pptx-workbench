"""T1~T5 Business Table Renderers (Three-Line, Focus Column, Inline Bars, True Heatmap Matrix, Two-Tier Header)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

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
    style_clean_cell,
    summary_mode,
)
from backend.engine.data_renderers.col_view import ColViewResult
from backend.engine.data_renderers.layout_math import fit_table_pt
from backend.engine.primitives import add_rect, fmt_num, to_num
from backend.engine.theme import RenderTheme

MAX_TABLE_ROWS = 14
MAX_TABLE_COLS = 12


def calc_summary_row(headers: List[str], shown: List[List[str]], mode: str) -> List[str]:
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
            has_pct = any(ci < len(r) and "%" in r[ci] for r in shown) or ("率" in headers[ci]) or ("%" in headers[ci])
            out.append(f"{av:.1f}%" if has_pct else f"{av:.1f}")
        else:
            out.append(fmt_num(sum(valid), 1))
    return out


def _fit_tbl_pt(
    cfg: Dict[str, Any],
    headers: List[str],
    rows: List[List[str]],
    rw: float,
    rh: float,
    *,
    variant: str,
    show_sum: bool = False,
    col_view: Optional[ColViewResult] = None,
    key_col: int = 1,
) -> float:
    fit = fit_table_pt(
        headers,
        rows,
        rw,
        rh,
        variant=variant,
        has_summary=show_sum,
        col_widths=col_view.widths if col_view else None,
        key_col=key_col,
    )
    auto_pt = float(fit["pt"])
    if cfg.get("_sync_table_pt") and not cfg.get("table_font_pt"):
        auto_pt = min(auto_pt, float(cfg["_sync_table_pt"]))
    return resolve_table_font_pt(cfg, auto_pt)


def render_tbl_three_line(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """T1: Restrained Academic Three-Line Table (pure white, charcoal top/bottom rules, optional summary row)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:MAX_TABLE_ROWS]
    ncols = min(len(headers), MAX_TABLE_COLS)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    key_col = detect_key_col(headers[:ncols], shown, cfg)
    fpt = _fit_tbl_pt(cfg, headers[:ncols], shown, rw, rh, variant="tbl_three_line", show_sum=show_sum, col_view=col_view, key_col=key_col)
    hdr_pt = min(15.0, fpt + 0.4) if not cfg.get("table_font_pt") else fpt

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.55 if ci == 0 else 1.0 for ci in range(ncols)]

    for ci in range(ncols):
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=hdr_pt,
            bold=True,
            color=theme.black,
            fill=None,
            align=al,
            top_hex=theme.charcoal_hex,
            top_w=19050,
            bottom_hex=theme.primary_main_hex,
            bottom_w=15875,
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
        sum_vals = calc_summary_row(headers[:ncols], shown, sm)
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

    distribute_table_geometry(tbl, rw, rh, weights, col_view=col_view)


def render_tbl_focus_col(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """T2: Focus Column Highlight Table (clean white/charcoal header + theme underline + tinted key column)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:MAX_TABLE_ROWS]
    ncols = min(len(headers), MAX_TABLE_COLS)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    key_col = detect_key_col(headers[:ncols], shown, cfg)
    fpt = _fit_tbl_pt(cfg, headers[:ncols], shown, rw, rh, variant="tbl_focus_col", show_sum=show_sum, col_view=col_view, key_col=key_col)
    hdr_pt = min(15.0, fpt + 0.4) if not cfg.get("table_font_pt") else fpt
    is_dark = theme.mood == "charcoal_executive"

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.5 if ci == 0 else (1.28 if ci == key_col else 1.0) for ci in range(ncols)]

    for ci in range(ncols):
        is_k = ci == key_col
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
        hdr_bg = (theme.primary_deep if is_k else theme.charcoal) if is_dark else (theme.tint_bg if is_k else theme.white)
        hdr_fg = theme.white if is_dark else theme.primary_deep
        style_clean_cell(
            tbl.cell(0, ci),
            f"{headers[ci]} ★" if is_k else headers[ci],
            theme=theme,
            size_pt=hdr_pt,
            bold=True,
            color=hdr_fg,
            fill=hdr_bg,
            align=al,
            bottom_hex=theme.primary_main_hex,
            bottom_w=19050,
        )

    for ri, r in enumerate(shown, start=1):
        is_last = (ri == len(shown)) and not show_sum
        row_bg = theme.bg_soft if (is_dark and ri % 2 == 0) else theme.white
        for ci in range(ncols):
            val = r[ci] if ci < len(r) else "—"
            is_k = ci == key_col
            al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt + (0.6 if is_k else 0.0),
                bold=(is_k or ci == 0),
                color=theme.primary_deep if is_k else theme.text,
                fill=theme.tint_bg if is_k else row_bg,
                align=al,
                bottom_hex=theme.primary_deep_hex if is_last else (theme.tint_line_hex if is_k else theme.line_light_hex),
                bottom_w=12700 if is_last else 6350,
            )

    if show_sum:
        sr = len(shown) + 1
        sum_vals = calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            is_k = ci == key_col
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if is_k else theme.black,
                fill=theme.primary_pale if is_k else theme.tint_bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex,
                bottom_w=15875,
            )

    distribute_table_geometry(tbl, rw, rh, weights, col_view=col_view)


def render_tbl_inline_bars(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """T3: Full-Column Table with Embedded Inline Horizontal Data Bars + Summary Row Support."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:12]
    ncols = min(len(headers), 9)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)
    key_col = detect_key_col(headers[:ncols], shown, cfg)

    fpt = _fit_tbl_pt(cfg, headers[:ncols], shown, rw, rh, variant="tbl_inline_bars", show_sum=show_sum, col_view=col_view, key_col=key_col)

    t_shape = slide.shapes.add_table(total_rows, ncols + 1, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    bar_col = ncols
    base_weights = list(col_view.widths[:ncols]) if (col_view and col_view.widths and len(col_view.widths) >= ncols) else [1.45 if ci == 0 else (1.05 if ci == key_col else 0.90) for ci in range(ncols)]
    avg_w = (sum(base_weights) / max(1, len(base_weights))) or 1.0
    weights = base_weights + [avg_w * 1.65]
    distribute_table_geometry(tbl, rw, rh, weights)

    for ci in range(ncols):
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
        if col_view and col_view.aligns and ci < len(col_view.aligns) and col_view.aligns[ci] is not None:
            al = col_view.aligns[ci]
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
        align=resolve_table_align(cfg, PP_ALIGN.LEFT),
        bottom_hex=theme.primary_main_hex,
        bottom_w=12700,
    )

    nums = [to_num(r[key_col]) for r in shown if key_col < len(r)]
    valid = [v for v in nums if v is not None]
    is_pct = is_pct_col(headers[key_col], shown, key_col)
    raw_max = max(valid) if valid else 100.0
    max_v = 100.0 if (is_pct and raw_max >= 40.0 and raw_max <= 105.0) else max(1e-6, raw_max * 1.12)

    bar_x0 = rx + sum(tbl.columns[c].width.cm for c in range(bar_col)) + 0.16
    bar_avail_w = max(1.2, tbl.columns[bar_col].width.cm - 0.34)
    cur_y = ry + tbl.rows[0].height.cm

    for ri, r in enumerate(shown, start=1):
        row_bg = theme.bg_soft if ri % 2 == 0 else theme.white
        row_h = tbl.rows[ri].height.cm
        for ci in range(ncols):
            val = r[ci] if ci < len(r) else "—"
            is_k = ci == key_col
            al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
            if col_view and col_view.aligns and ci < len(col_view.aligns) and col_view.aligns[ci] is not None:
                al = col_view.aligns[ci]
            style_clean_cell(
                tbl.cell(ri, ci),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=(ci == 0 or is_k),
                color=theme.primary_deep if is_k else theme.text,
                fill=row_bg,
                align=al,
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

    if show_sum:
        sr = len(shown) + 1
        sum_vals = calc_summary_row(headers[:ncols], shown, sm)
        for ci in range(ncols):
            al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
            if col_view and col_view.aligns and ci < len(col_view.aligns) and col_view.aligns[ci] is not None:
                al = col_view.aligns[ci]
            style_clean_cell(
                tbl.cell(sr, ci),
                sum_vals[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if ci == key_col else theme.black,
                fill=theme.tint_bg,
                align=al,
                bottom_hex=theme.primary_deep_hex,
                bottom_w=15875,
            )
        style_clean_cell(
            tbl.cell(sr, bar_col),
            "",
            theme=theme,
            size_pt=fpt,
            fill=theme.tint_bg,
            bottom_hex=theme.primary_deep_hex,
            bottom_w=15875,
        )


def render_mat_heat_table(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """T4: True Numeric Heatmap Matrix (score-band or quantile shading per cell)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    shown = rows[:MAX_TABLE_ROWS]
    ncols = min(len(headers), MAX_TABLE_COLS)
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 1 + len(shown) + (1 if show_sum else 0)

    fpt = _fit_tbl_pt(cfg, headers[:ncols], shown, rw, rh, variant="mat_heat_table", show_sum=show_sum, col_view=col_view)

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
        if val_num >= q3:
            return theme.primary_pale, theme.primary_deep, True
        if val_num >= q2:
            return theme.tint_bg, theme.primary_deep, False
        return theme.white, theme.text, False

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.55 if ci == 0 else 1.0 for ci in range(ncols)]

    is_dark = theme.mood == "charcoal_executive"
    for ci in range(ncols):
        style_clean_cell(
            tbl.cell(0, ci),
            headers[ci],
            theme=theme,
            size_pt=min(14.5, fpt + 0.4) if not cfg.get("table_font_pt") else fpt,
            bold=True,
            color=theme.white if is_dark else theme.primary_deep,
            fill=(theme.primary_deep if ci > 0 else theme.charcoal) if is_dark else theme.tint_bg,
            align=resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER),
            bottom_hex=theme.primary_main_hex,
            bottom_w=15875,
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
        sum_vals = calc_summary_row(headers[:ncols], shown, sm)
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
                bottom_w=15875,
            )

    distribute_table_geometry(tbl, rw, rh, weights, col_view=col_view)


def _split_two_tier_header(h: str) -> Tuple[Optional[str], str]:
    txt = str(h or "").strip()
    for sep in ("\n", "-", "－", "—", "·", "/", "｜", "|"):
        if sep in txt:
            left, right = txt.split(sep, 1)
            if left.strip() and right.strip():
                return left.strip(), right.strip()
    return None, txt


def render_tbl_two_tier(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """T5 (New): Two-Tier Grouped Header Table — auto-splits 'Group-Metric' headers & horizontally merges groups."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    ncols = min(len(headers), MAX_TABLE_COLS)
    headers = headers[:ncols]
    shown = [r[:ncols] + [""] * max(0, ncols - len(r[:ncols])) for r in rows[:13]]
    sm = summary_mode(cfg)
    show_sum = sm in ("sum", "avg") and len(shown) >= 2
    total_rows = 2 + len(shown) + (1 if show_sum else 0)

    parts = [_split_two_tier_header(h) for h in headers]
    groups: List[Optional[str]] = [None] + [p[0] for p in parts[1:]]
    subs: List[str] = [p[1] for p in parts]
    if not any(groups[1:]) and ncols > 1:
        groups = [None] + ["核心指标组"] * (ncols - 1)

    key_col = detect_key_col(headers, shown, cfg)
    fpt = _fit_tbl_pt(cfg, headers, shown, rw, rh, variant="tbl_two_tier", show_sum=show_sum, col_view=col_view, key_col=key_col)

    t_shape = slide.shapes.add_table(total_rows, ncols, Cm(rx), Cm(ry), Cm(rw), Cm(rh))
    tbl = t_shape.table
    weights = [1.45 if ci == 0 else 1.0 for ci in range(ncols)]

    ci = 0
    while ci < ncols:
        g = groups[ci]
        al = resolve_table_align(cfg, PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.CENTER)
        if g is None:
            c0 = tbl.cell(0, ci)
            c0.merge(tbl.cell(1, ci))
            style_clean_cell(
                c0,
                subs[ci],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep,
                fill=theme.white,
                align=al,
                bottom_hex=theme.primary_main_hex,
                bottom_w=19050,
            )
            ci += 1
            continue
        cj = ci
        while cj + 1 < ncols and groups[cj + 1] == g:
            cj += 1
        top_cell = tbl.cell(0, ci)
        if cj > ci:
            top_cell.merge(tbl.cell(0, cj))
        style_clean_cell(
            top_cell,
            g,
            theme=theme,
            size_pt=fpt,
            bold=True,
            color=theme.primary_deep,
            fill=theme.tint_bg,
            align=PP_ALIGN.CENTER,
            bottom_hex=theme.tint_line_hex,
            bottom_w=9525,
        )
        for k in range(ci, cj + 1):
            style_clean_cell(
                tbl.cell(1, k),
                subs[k],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep,
                fill=theme.white,
                align=resolve_table_align(cfg, PP_ALIGN.CENTER),
                bottom_hex=theme.primary_main_hex,
                bottom_w=19050,
            )
        ci = cj + 1

    for ri, r in enumerate(shown):
        is_last = (ri == len(shown) - 1) and not show_sum
        for c in range(ncols):
            is_k = c == key_col
            val = r[c] if c < len(r) else ""
            style_clean_cell(
                tbl.cell(ri + 2, c),
                val or "—",
                theme=theme,
                size_pt=fpt,
                bold=(c == 0 or is_k),
                color=theme.primary_deep if (is_k and val) else theme.text,
                fill=theme.white,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex if is_last else theme.line_light_hex,
                bottom_w=15875 if is_last else 6350,
            )

    if show_sum:
        sr = len(shown) + 2
        sum_vals = calc_summary_row(headers, shown, sm)
        for c in range(ncols):
            style_clean_cell(
                tbl.cell(sr, c),
                sum_vals[c],
                theme=theme,
                size_pt=fpt,
                bold=True,
                color=theme.primary_deep if c == key_col else theme.black,
                fill=theme.tint_bg,
                align=resolve_table_align(cfg, PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER),
                bottom_hex=theme.primary_deep_hex,
                bottom_w=15875,
            )

    distribute_table_geometry(tbl, rw, rh, weights, col_view=col_view, nhdr_rows=2)
