"""C1~C6 Native PowerPoint Chart Renderers (Line, Grouped Bar, Stacked Bar, Chart+Points, 100% Stacked Bar, Small Multiples)."""
from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Cm, Pt

from backend.engine.data_renderers import (
    apply_chart_style,
    eff_data_scale,
    norm_grid,
    resolve_table_font_pt,
    select_chart_value_cols,
    set_chart_disp_blanks_gap,
)
from backend.engine.data_renderers.col_view import ColViewResult
from backend.engine.data_renderers.layout_math import resolve_chart_labels_on
from backend.engine.data_renderers.tables import render_tbl_three_line
from backend.engine.primitives import (
    add_auto_pill,
    add_rect,
    add_textbox,
    add_vline,
    fmt_num,
    to_num,
)
from backend.engine.theme import RenderTheme, hex_to_rgb


def _cfg_bool(cfg: Dict[str, Any], primary: str, alias: str, default: bool) -> bool:
    if primary in cfg and cfg[primary] is not None:
        return bool(cfg[primary])
    if alias in cfg and cfg[alias] is not None:
        return bool(cfg[alias])
    return default


def render_mat_full_line(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C1: Multi-Period Native Line Chart with <c:dispBlanksAs val='gap'/> + optional <c:dTable>."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=12)
    cats = [headers[ci] for ci in val_cols] or ["期1"]

    cd = CategoryChartData()
    cd.categories = cats
    all_nums = []
    for r in rows[:6]:
        vals = [to_num(r[ci]) if ci < len(r) else None for ci in val_cols]
        all_nums.extend([v for v in vals if v is not None])
        cd.add_series(r[0], vals)

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.LINE_MARKERS, Cm(rx), Cm(ry), Cm(rw), Cm(rh), cd)
    min_s = max(0.0, float(int(min(all_nums) - 5) // 5 * 5)) if all_nums else None
    max_s = float(min(105, int(max(all_nums) + 5) // 5 * 5)) if (all_nums and max(all_nums) <= 105) else None
    set_chart_disp_blanks_gap(ch_sh.chart)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=True,
        show_data_labels=resolve_chart_labels_on(cfg, "mat_full_line", rw, min(6, len(rows)), len(cats)),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", False),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        min_scale=min_s,
        max_scale=max_s,
        font_pt=resolve_table_font_pt(cfg, 10.5),
        series_colors=cfg.get("series_colors"),
        num_format=cfg.get("num_format"),
    )


def render_mat_bar_combo(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C2: Smart Grouped Column Chart (strips summary cols & avoids mixing counts with %)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=6)

    cd = CategoryChartData()
    cd.categories = [r[0] for r in rows[:10]] or ["项1"]
    for ci in val_cols:
        cd.add_series(headers[ci], [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in rows[:10]])

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Cm(rx), Cm(ry), Cm(rw), Cm(rh), cd)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=False,
        show_data_labels=resolve_chart_labels_on(cfg, "mat_bar_combo", rw, len(val_cols), min(10, len(rows))),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", True),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.5),
        series_colors=cfg.get("series_colors"),
        num_format=cfg.get("num_format"),
    )
    if len(rows) <= 5:
        try:
            ch_sh.chart.plots[0].gap_width = 90
        except Exception:
            pass


def render_ins_stacked_alert(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C3: Stacked Column Chart (excludes Total/Avg cols; built-in KPI strip hides cleanly when attachments/hide_builtin_box active)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=5)
    scale = eff_data_scale(rw, rh)
    hide_builtin = bool(cfg.get("hide_builtin_box")) or bool(cfg.get("attachments") or cfg.get("att"))
    hide_frame = bool(cfg.get("hide_frame"))

    chart_y = ry
    chart_h = rh
    if not hide_builtin:
        kpis = list(cfg.get("kpis") or [])
        if not kpis and rows and val_cols:
            totals = [sum((to_num(r[ci]) or 0.0) for ci in val_cols if ci < len(r)) for r in rows]
            grand = sum(totals)
            top_i = totals.index(max(totals)) if totals else 0
            kpis = [
                {"label": "统计总量", "value": fmt_num(grand, 1), "accent": True},
                {"label": f"参与{headers[0]}", "value": f"{len(rows)} 个"},
                {"label": "最高构成项", "value": rows[top_i][0] if rows else "—", "alert": True},
            ]
        if kpis and rh >= 7.5:
            bh = min(2.05, rh * 0.20)
            add_rect(slide, rx, ry, rw, bh, fill=theme.tint_bg, border=None if hide_frame else theme.tint_line, border_pt=0.75, rounded=True, radius=0.08)
            kn = min(len(kpis), 4)
            sw = rw / kn
            for i, kp in enumerate(kpis[:kn]):
                sx = rx + i * sw
                if i > 0:
                    add_vline(slide, sx, ry + 0.30, bh - 0.60, color=theme.tint_line, pt=0.75)
                col = theme.alert_red if kp.get("alert") else (theme.primary_deep if kp.get("accent") else theme.black)
                add_textbox(slide, sx + 0.40, ry + 0.18, sw - 0.80, bh * 0.36, str(kp.get("label") or ""), theme=theme, size_pt=10.5 * scale, color=theme.subtext)
                add_textbox(slide, sx + 0.40, ry + bh * 0.44, sw - 0.80, bh * 0.50, str(kp.get("value") or "—"), theme=theme, size_pt=18.5 * scale, bold=True, color=col)
            chart_y = ry + bh + 0.28
            chart_h = max(3.6, rh - bh - 0.28)

    cd = CategoryChartData()
    cd.categories = [r[0] for r in rows[:10]] or ["项1"]
    for ci in val_cols:
        cd.add_series(headers[ci], [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in rows[:10]])

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_STACKED, Cm(rx), Cm(chart_y), Cm(rw), Cm(chart_h), cd)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=False,
        show_data_labels=resolve_chart_labels_on(cfg, "ins_stacked_alert", rw, len(val_cols), min(10, len(rows))),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", False),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.0),
        series_colors=cfg.get("series_colors"),
        num_format=cfg.get("num_format"),
    )


def render_ins_chart_points(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C4: Native Grouped Bar Chart + Optional Numbered Insight Cards (expands full width when hide_builtin_box or universal attachments used)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=4)
    scale = eff_data_scale(rw, rh)
    hide_builtin = bool(cfg.get("hide_builtin_box")) or bool(cfg.get("attachments") or cfg.get("att"))
    hide_frame = bool(cfg.get("hide_frame"))

    cw = rw if hide_builtin else rw * 0.58
    cd = CategoryChartData()
    cd.categories = [r[0] for r in rows[:8]] or ["项1"]
    for ci in val_cols:
        cd.add_series(headers[ci], [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in rows[:8]])

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Cm(rx), Cm(ry), Cm(cw), Cm(rh), cd)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=False,
        show_data_labels=resolve_chart_labels_on(cfg, "ins_chart_points", cw, len(val_cols), min(8, len(rows))),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", True),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.0),
        series_colors=cfg.get("series_colors"),
        num_format=cfg.get("num_format"),
    )

    if hide_builtin:
        return

    pts = [str(p).strip() for p in (cfg.get("points") or []) if str(p).strip()]
    if not pts:
        pts = [
            "核心指标整体趋势向好，重点区域保持稳定。",
            "局部波动环节已定位根因并启动专项追踪。",
            "建议下阶段统一复盘口径并落实闭环责任。",
        ]
    px = rx + cw + 0.55
    pw = max(3.5, rw - cw - 0.55)
    step = min(3.10, rh / max(1, len(pts[:4])))
    for idx, txt in enumerate(pts[:4]):
        py = ry + idx * step
        if not hide_frame:
            add_rect(slide, px, py, pw, step - 0.24, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.06)
        add_auto_pill(
            slide,
            px + 0.30,
            py + 0.26,
            f"0{idx + 1}",
            theme=theme,
            fill=theme.primary_deep if idx == 0 else theme.tint_bg,
            text_color=theme.white if idx == 0 else theme.primary_deep,
            size_pt=10.5 * scale,
            min_w_cm=1.0,
        )
        add_textbox(
            slide,
            px + 1.52,
            py + 0.16,
            pw - 1.82,
            max(0.8, step - 0.56),
            txt.lstrip("0123456789、. "),
            theme=theme,
            size_pt=11.5 * scale,
            color=theme.text,
            line_spacing=1.30,
            valign=MSO_ANCHOR.MIDDLE,
        )


def render_chart_pct_stack(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C5 (New): Native 100% Horizontal Stacked Bar Chart — compares structural share across entities."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=6)
    if not val_cols:
        render_tbl_three_line(slide, cfg, rect_cm=rect_cm, theme=theme, col_view=col_view)
        return

    shown = rows[:10]
    cd = CategoryChartData()
    cd.categories = [str(r[0]).replace("\n", " ") for r in reversed(shown)] or ["项1"]
    for ci in val_cols:
        cd.add_series(str(headers[ci]).replace("\n", " "), [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in reversed(shown)])

    hide_frame = bool(cfg.get("hide_frame"))
    if not hide_frame:
        add_rect(slide, rx, ry, rw, rh, fill=theme.bg_soft, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
    pad = 0.0 if hide_frame else 0.16
    ch_sh = slide.shapes.add_chart(
        XL_CHART_TYPE.BAR_STACKED_100,
        Cm(rx + pad),
        Cm(ry + pad),
        Cm(max(2.0, rw - pad * 2)),
        Cm(max(2.0, rh - pad * 2)),
        cd,
    )
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_hbar=True,
        show_data_labels=resolve_chart_labels_on(cfg, "chart_pct_stack", rw, len(val_cols), len(shown)),
        show_data_table=False,
        use_gradient=False,
        font_pt=resolve_table_font_pt(cfg, 10.0),
        series_colors=cfg.get("series_colors"),
        num_format=cfg.get("num_format"),
    )
    try:
        ch_sh.chart.plots[0].gap_width = 60
        ch_sh.chart.plots[0].overlap = 100
    except Exception:
        pass


def render_chart_small_multiples(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
    col_view: Optional[ColViewResult] = None,
) -> None:
    """C6 (New): Small-Multiples Line Grid — up to 6 native mini line charts sharing an identical Y-axis scale."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    tcols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=12)
    if len(tcols) < 2 or not rows:
        render_tbl_three_line(slide, cfg, rect_cm=rect_cm, theme=theme, col_view=col_view)
        return

    shown = rows[:6]
    n = len(shown)
    gc = min(2, n) if rw < 17.0 else (3 if n > 4 else (2 if n > 1 else 1))
    gr = (n + gc - 1) // gc
    gap = 0.40
    cw = (rw - gap * (gc - 1)) / gc
    chh = (rh - gap * (gr - 1)) / gr

    all_v = [v for r in shown for v in (to_num(r[c] if c < len(r) else "") for c in tcols) if v is not None]
    lo = min(all_v) if all_v else 0.0
    hi = max(all_v) if all_v else 100.0
    span = max(1e-6, hi - lo)
    mn = round(max(0.0, lo - span * 0.15) if lo >= 0 else (lo - span * 0.15), 2)
    mx = round(hi + span * 0.15, 2)

    scale_f = eff_data_scale(rw, rh)
    cats = [str(headers[c]).replace("\n", " ") for c in tcols]
    hide_frame = bool(cfg.get("hide_frame"))
    slate_rgb = hex_to_rgb(theme.slate_hex)

    for idx, r in enumerate(shown):
        x = rx + (idx % gc) * (cw + gap)
        y = ry + (idx // gc) * (chh + gap)
        is_first = idx == 0
        if not hide_frame:
            add_rect(slide, x, y, cw, chh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
        add_rect(slide, x, y, cw, 0.08, fill=theme.primary_main if is_first else theme.primary_soft, border=None, rounded=False)

        vals = [to_num(r[c] if c < len(r) else "") for c in tcols]
        last_v = next((v for v in reversed(vals) if v is not None), None)
        add_textbox(slide, x + 0.24, y + 0.14, cw * 0.60, 0.58, str(r[0]).replace("\n", " "), theme=theme, size_pt=11.8 * scale_f, bold=True, color=theme.text)
        add_textbox(
            slide,
            x + cw * 0.54,
            y + 0.10,
            cw * 0.42,
            0.66,
            "" if last_v is None else fmt_num(last_v, 1),
            theme=theme,
            size_pt=13.8 * scale_f,
            bold=True,
            color=theme.primary_deep,
            align=PP_ALIGN.RIGHT,
        )

        cd = CategoryChartData()
        cd.categories = cats
        cd.add_series(str(r[0]).replace("\n", " "), vals)
        ch_sh = slide.shapes.add_chart(
            XL_CHART_TYPE.LINE_MARKERS,
            Cm(x + 0.10),
            Cm(y + 0.80),
            Cm(max(1.5, cw - 0.20)),
            Cm(max(1.2, chh - 0.90)),
            cd,
        )
        set_chart_disp_blanks_gap(ch_sh.chart)
        apply_chart_style(
            ch_sh.chart,
            theme=theme,
            is_line=True,
            show_data_labels=False,
            show_data_table=False,
            use_gradient=False,
            min_scale=mn,
            max_scale=mx,
            font_pt=8.5,
            series_colors=cfg.get("series_colors"),
            num_format=cfg.get("num_format"),
        )
        c_obj = ch_sh.chart
        c_obj.has_legend = False
        try:
            ser = c_obj.plots[0].series[0]
            line_col = theme.primary_main if is_first else slate_rgb
            custom_map = cfg.get("series_colors") if isinstance(cfg.get("series_colors"), dict) else {}
            custom_hex = str(custom_map.get(ser.name) or "").strip()
            if custom_hex:
                line_col = hex_to_rgb(custom_hex)
            ser.format.line.color.rgb = line_col
            ser.marker.format.fill.solid()
            ser.marker.format.fill.fore_color.rgb = line_col
            ser.marker.format.line.color.rgb = line_col
            c_obj.value_axis.tick_labels.font.size = Pt(8)
            c_obj.category_axis.tick_labels.font.size = Pt(8)
        except Exception:
            pass
