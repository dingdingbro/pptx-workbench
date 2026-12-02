"""C1~C4 Native PowerPoint Chart Renderers (Line w/ Gap Blanks, Grouped Bar, Stacked Bar w/o Summary Double-Count, Chart+Points)."""
from __future__ import annotations

from typing import Any, Dict, Tuple

from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.text import MSO_ANCHOR
from pptx.util import Cm

from backend.engine.data_renderers import (
    apply_chart_style,
    eff_data_scale,
    norm_grid,
    resolve_table_font_pt,
    select_chart_value_cols,
    set_chart_disp_blanks_gap,
)
from backend.engine.primitives import (
    add_auto_pill,
    add_rect,
    add_textbox,
    add_vline,
    fmt_num,
    to_num,
)
from backend.engine.theme import RenderTheme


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
        show_data_labels=_cfg_bool(cfg, "show_data_labels", "chart_show_labels", False),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", False),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        min_scale=min_s,
        max_scale=max_s,
        font_pt=resolve_table_font_pt(cfg, 10.5),
    )


def render_mat_bar_combo(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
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
        show_data_labels=_cfg_bool(cfg, "show_data_labels", "chart_show_labels", True),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", True),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.5),
    )


def render_ins_stacked_alert(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """C3 (V1.0 Fixed): KPI Strip + Native Stacked Column Chart (excludes Total/Avg cols to prevent double-stacking)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=5)
    scale = eff_data_scale(rw, rh)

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

    chart_y = ry
    chart_h = rh
    if kpis and rh >= 7.5:
        bh = min(2.05, rh * 0.20)
        add_rect(slide, rx, ry, rw, bh, fill=theme.tint_bg, border=theme.tint_line, border_pt=0.75, rounded=True, radius=0.08)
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
    cd.categories = [r[0] for r in rows[:9]] or ["项1"]
    for ci in val_cols:
        cd.add_series(headers[ci], [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in rows[:9]])

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_STACKED, Cm(rx), Cm(chart_y), Cm(rw), Cm(chart_h), cd)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=False,
        show_data_labels=_cfg_bool(cfg, "show_data_labels", "chart_show_labels", True),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", False),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.0),
    )


def render_ins_chart_points(
    slide,
    cfg: Dict[str, Any],
    *,
    rect_cm: Tuple[float, float, float, float],
    theme: RenderTheme,
) -> None:
    """C4: Native Grouped Bar Chart (Left 58%) + Numbered Insight Cards (Right 40%)."""
    rx, ry, rw, rh = rect_cm
    headers, rows = norm_grid(cfg)
    val_cols = select_chart_value_cols(headers, rows, exclude_summary=True, max_cols=4)
    scale = eff_data_scale(rw, rh)

    cw = rw * 0.58
    cd = CategoryChartData()
    cd.categories = [r[0] for r in rows[:8]] or ["项1"]
    for ci in val_cols:
        cd.add_series(headers[ci], [(to_num(r[ci]) if ci < len(r) else None) or 0.0 for r in rows[:8]])

    ch_sh = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Cm(rx), Cm(ry), Cm(cw), Cm(rh), cd)
    apply_chart_style(
        ch_sh.chart,
        theme=theme,
        is_line=False,
        show_data_labels=_cfg_bool(cfg, "show_data_labels", "chart_show_labels", True),
        show_data_table=_cfg_bool(cfg, "show_data_table", "chart_show_table", False),
        use_gradient=_cfg_bool(cfg, "use_gradient", "chart_gradient", True),
        x_title=str(cfg.get("x_axis_label") or ""),
        y_title=str(cfg.get("y_axis_label") or ""),
        font_pt=resolve_table_font_pt(cfg, 10.0),
    )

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
