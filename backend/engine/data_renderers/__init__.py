"""Backend data renderers: shared helpers, 16-style dispatcher & multi-block (stack_v/split_h/row_3/grid_4) composer."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_LEGEND_POSITION
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import qn
from pptx.util import Cm, Pt

from backend.engine.primitives import (
    add_rect,
    add_textbox,
    clean_placeholder_text,
    css_to_align,
    est_w_cm,
    resolve_box_cm,
    set_run_font,
    to_num,
)
from backend.engine.theme import RenderTheme

_SUMMARY_COL_KW = ("合计", "总计", "均分", "平均", "总分", "汇总", "total", "sum", "avg", "average")
_LOWER_BETTER_KW = ("逾期", "缺陷", "故障", "投诉", "异常", "返工", "报废", "流失", "延期", "积压", "未完成", "超时", "错误")


def norm_grid(cfg: Dict[str, Any]) -> Tuple[List[str], List[List[str]]]:
    headers = [str(x or "").strip() for x in (cfg.get("headers") or [])]
    rows = [[str(c or "").strip() for c in (r or [])] for r in (cfg.get("rows") or [])]
    rows = [r for r in rows if any(c != "" for c in r)]
    if not headers and rows:
        headers = [f"列{i + 1}" for i in range(len(rows[0]))]
    max_c = max([len(headers)] + [len(r) for r in rows] + [2])
    headers = headers + [f"列{i + 1}" for i in range(len(headers), max_c)]
    norm_rows = [r + [""] * (max_c - len(r)) for r in rows]
    return headers, norm_rows


def is_summary_col_header(h: str) -> bool:
    low = str(h or "").strip().lower()
    return any(k in low for k in _SUMMARY_COL_KW)


def is_pct_col(h: str, rows: List[List[str]], ci: int) -> bool:
    hs = str(h or "")
    if any(k in hs for k in ("率", "比", "%", "占比", "进度", "rate", "pct")):
        return True
    return any(ci < len(r) and "%" in str(r[ci]) for r in rows)


def is_lower_better_col(h: str) -> bool:
    hs = str(h or "")
    return any(k in hs for k in _LOWER_BETTER_KW)


def detect_key_col(headers: List[str], rows: List[List[str]], cfg: Dict[str, Any]) -> int:
    """Smartly locate the primary metric column (explicit highlight_col > last rate/score > last numeric)."""
    hc = cfg.get("highlight_col")
    if hc is not None and str(hc).strip() != "":
        try:
            idx = int(hc)
            if 1 <= idx < len(headers):
                return idx
        except (TypeError, ValueError):
            pass
    for ci in range(len(headers) - 1, 0, -1):
        if any(k in headers[ci] for k in ("率", "比", "得分", "总分", "均分", "达成", "完成", "分")):
            return ci
    for ci in range(len(headers) - 1, 0, -1):
        if any(to_num(r[ci]) is not None for r in rows if ci < len(r)):
            return ci
    return min(1, max(0, len(headers) - 1))


def select_chart_value_cols(
    headers: List[str],
    rows: List[List[str]],
    *,
    exclude_summary: bool = True,
    max_cols: int = 6,
) -> List[int]:
    """Select compatible numeric columns for charts: strips Total/Avg columns & avoids mixing counts with %."""
    numeric_cols: List[int] = []
    for ci in range(1, len(headers)):
        if exclude_summary and is_summary_col_header(headers[ci]):
            continue
        if any(to_num(r[ci]) is not None for r in rows if ci < len(r)):
            numeric_cols.append(ci)
    if not numeric_cols:
        for ci in range(1, len(headers)):
            if any(to_num(r[ci]) is not None for r in rows if ci < len(r)):
                numeric_cols.append(ci)
    if not numeric_cols:
        return [1] if len(headers) > 1 else []

    pct_cols = [ci for ci in numeric_cols if is_pct_col(headers[ci], rows, ci)]
    non_pct_cols = [ci for ci in numeric_cols if ci not in pct_cols]
    # Avoid flattening large count bars with tiny percentage columns in the same axis
    if len(non_pct_cols) >= 2 and pct_cols:
        return non_pct_cols[:max_cols]
    if pct_cols and not non_pct_cols:
        return pct_cols[:max_cols]
    return numeric_cols[:max_cols]


def resolve_target_val(cfg: Dict[str, Any], default_val: float = 90.0) -> float:
    tv = to_num(cfg.get("target_value"))
    return tv if (tv is not None and tv > 0) else default_val


def summary_mode(cfg: Dict[str, Any]) -> str:
    sm = str(cfg.get("summary_mode") or "").strip().lower()
    if sm in ("none", "sum", "avg"):
        return sm
    if cfg.get("show_summary_row") is True:
        return "sum"
    return "none"


def resolve_table_font_pt(cfg: Dict[str, Any], auto_pt: float) -> float:
    raw = cfg.get("table_font_pt")
    if raw is not None and str(raw).strip() != "":
        try:
            v = float(raw)
            if 7.0 <= v <= 24.0:
                return v
        except (TypeError, ValueError):
            pass
    return auto_pt


def resolve_table_align(cfg: Dict[str, Any], default_align):
    raw = str(cfg.get("table_align") or "").strip().lower()
    if raw in ("left", "center", "right"):
        return css_to_align(raw, default_align)
    return default_align


def eff_data_scale(rw0: float, rh0: float) -> float:
    return max(0.70, min(1.0, min(rw0 / 31.30, rh0 / 12.60) ** 0.42))


def style_clean_cell(
    cell,
    text: str,
    *,
    theme: RenderTheme,
    size_pt: float = 11.5,
    bold: bool = False,
    color: Optional[RGBColor] = None,
    fill: Optional[RGBColor] = None,
    align=PP_ALIGN.CENTER,
    top_hex: Optional[str] = None,
    top_w: int = 19050,
    bottom_hex: Optional[str] = "EAEAEA",
    bottom_w: int = 6350,
) -> None:
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Cm(0.14)
    cell.margin_right = Cm(0.14)
    cell.margin_top = Cm(0.05)
    cell.margin_bottom = Cm(0.05)
    if fill is not None:
        cell.fill.solid()
        cell.fill.fore_color.rgb = fill
    else:
        cell.fill.background()

    tf = cell.text_frame
    tf.word_wrap = True
    fg = color if color is not None else theme.text
    lines = str(text if text is not None else "").split("\n")
    for li, ln in enumerate(lines):
        p = tf.paragraphs[0] if li == 0 else tf.add_paragraph()
        p.alignment = align
        r = p.add_run()
        r.text = ln
        set_run_font(r, size_pt=size_pt, bold=bold, color=fg, font_name=theme.font_name)

    tcPr = cell._tc.get_or_add_tcPr()
    for edge in ("lnL", "lnR", "lnT", "lnB"):
        old = tcPr.find(qn(f"a:{edge}"))
        if old is not None:
            tcPr.remove(old)
        if edge == "lnT" and top_hex:
            ln = parse_xml(
                f'<a:lnT xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" w="{top_w}" cap="flat" cmpd="sng" algn="ctr">'
                f'<a:solidFill><a:srgbClr val="{top_hex.lstrip("#")}"/></a:solidFill></a:lnT>'
            )
        elif edge == "lnB" and bottom_hex:
            ln = parse_xml(
                f'<a:lnB xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" w="{bottom_w}" cap="flat" cmpd="sng" algn="ctr">'
                f'<a:solidFill><a:srgbClr val="{bottom_hex.lstrip("#")}"/></a:solidFill></a:lnB>'
            )
        else:
            ln = parse_xml(f'<a:{edge} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:noFill/></a:{edge}>')
        tcPr.append(ln)


def distribute_table_geometry(
    table,
    total_w_cm: float,
    total_h_cm: float,
    col_weights: List[float],
    header_ratio: float = 1.15,
) -> None:
    """Proportionally distribute table column widths & row heights to fill rect_cm cleanly with zero bottom gap."""
    wsum = sum(col_weights) or 1.0
    for ci, wt in enumerate(col_weights):
        if ci < len(table.columns):
            table.columns[ci].width = Cm(max(0.8, total_w_cm * (wt / wsum)))

    nrows = len(table.rows)
    if nrows <= 0:
        return
    if nrows == 1:
        table.rows[0].height = Cm(max(0.7, total_h_cm))
        return
    units = header_ratio + (nrows - 1)
    hdr_h = max(0.75, total_h_cm * (header_ratio / units))
    body_h = max(0.62, (total_h_cm - hdr_h) / (nrows - 1))
    table.rows[0].height = Cm(hdr_h)
    for ri in range(1, nrows):
        table.rows[ri].height = Cm(body_h)


def insert_grad_fill_in_spPr(spPr, gf_el) -> None:
    """Insert <a:gradFill> in strict OOXML CT_ShapeProperties order (after prstGeom, before ln)."""
    for tag in ("a:solidFill", "a:gradFill", "a:noFill"):
        old = spPr.find(qn(tag))
        if old is not None:
            spPr.remove(old)
    ln = spPr.find(qn("a:ln"))
    if ln is not None:
        ln.addprevious(gf_el)
        return
    geom = spPr.find(qn("a:prstGeom"))
    if geom is not None:
        geom.addnext(gf_el)
        return
    spPr.append(gf_el)


def apply_series_gradient(ser, start_hex: str, end_hex: str, angle_deg: int = 270) -> None:
    spPr = ser._element.get_or_add_spPr()
    ang = int(angle_deg * 60000)
    gf = parse_xml(
        f'<a:gradFill xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" flip="none" rotWithShape="1">'
        f'<a:gsLst>'
        f'<a:gs pos="0"><a:srgbClr val="{end_hex.lstrip("#")}"/></a:gs>'
        f'<a:gs pos="100000"><a:srgbClr val="{start_hex.lstrip("#")}"/></a:gs>'
        f'</a:gsLst>'
        f'<a:lin ang="{ang}" scaled="1"/>'
        f'</a:gradFill>'
    )
    insert_grad_fill_in_spPr(spPr, gf)


def set_doughnut_hole(chart, hole_pct: int = 66) -> None:
    d_chart = chart._chartSpace.find(".//" + qn("c:doughnutChart"))
    if d_chart is None:
        return
    hs = d_chart.find(qn("c:holeSize"))
    if hs is None:
        hs = parse_xml(f'<c:holeSize xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" val="{hole_pct}"/>')
        d_chart.append(hs)
    else:
        hs.set("val", str(hole_pct))


def set_chart_disp_blanks_gap(chart) -> None:
    """Inject <c:dispBlanksAs val='gap'/> so missing periods break the line instead of dropping to 0."""
    c_node = chart._chartSpace.find(qn("c:chart"))
    if c_node is None:
        return
    old = c_node.find(qn("c:dispBlanksAs"))
    if old is not None:
        old.set("val", "gap")
        return
    el = parse_xml('<c:dispBlanksAs xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" val="gap"/>')
    c_node.append(el)


def apply_chart_style(
    chart,
    *,
    theme: RenderTheme,
    is_line: bool = False,
    is_hbar: bool = False,
    show_data_labels: bool = False,
    show_data_table: bool = False,
    use_gradient: bool = False,
    x_title: str = "",
    y_title: str = "",
    min_scale: Optional[float] = None,
    max_scale: Optional[float] = None,
    font_pt: float = 10.5,
) -> None:
    """Unified native PowerPoint chart styling: palette, tri-font XML, labels, <c:dTable> & gradients."""
    fn = theme.font_name
    chart.has_legend = not show_data_table
    if chart.has_legend:
        chart.legend.position = XL_LEGEND_POSITION.TOP
        chart.legend.include_in_layout = False
        chart.legend.font.name = fn
        chart.legend.font.size = Pt(max(9.0, font_pt + 0.5))

    xt = str(x_title or "").strip()
    yt = str(y_title or "").strip()

    try:
        va = chart.value_axis
        va.has_major_gridlines = True
        va.major_gridlines.format.line.color.rgb = theme.line_light
        va.major_gridlines.format.line.width = Pt(0.75)
        va.format.line.fill.background()
        va.tick_labels.font.name = fn
        va.tick_labels.font.size = Pt(max(8.5, font_pt - 0.5))
        if min_scale is not None:
            va.minimum_scale = min_scale
        if max_scale is not None:
            va.maximum_scale = max_scale
        if yt:
            va.has_title = True
            p = va.axis_title.text_frame.paragraphs[0]
            p.clear()
            r = p.add_run()
            r.text = yt
            set_run_font(r, size_pt=font_pt, bold=True, color=theme.subtext, font_name=fn)
    except Exception:
        pass

    try:
        ca = chart.category_axis
        ca.format.line.color.rgb = theme.border
        ca.format.line.width = Pt(0.75)
        ca.tick_labels.font.name = fn
        ca.tick_labels.font.size = Pt(max(8.5, font_pt - 0.5))
        if xt and not show_data_table:
            ca.has_title = True
            p = ca.axis_title.text_frame.paragraphs[0]
            p.clear()
            r = p.add_run()
            r.text = xt
            set_run_font(r, size_pt=font_pt, bold=True, color=theme.subtext, font_name=fn)
    except Exception:
        pass

    palette = theme.chart_palette
    grad_pairs = theme.chart_grad_pairs
    for si, ser in enumerate(chart.series):
        col = palette[si % len(palette)]
        if is_line:
            ser.format.line.color.rgb = col
            ser.format.line.width = Pt(2.25)
            ser.smooth = bool(use_gradient)
            try:
                ser.marker.format.fill.solid()
                ser.marker.format.fill.fore_color.rgb = col
                ser.marker.format.line.color.rgb = theme.white
                ser.marker.format.line.width = Pt(0.75)
            except Exception:
                pass
        else:
            if use_gradient and grad_pairs:
                c1, c2 = grad_pairs[si % len(grad_pairs)]
                apply_series_gradient(ser, c1, c2, angle_deg=0 if is_hbar else 270)
            else:
                ser.format.fill.solid()
                ser.format.fill.fore_color.rgb = col
            ser.format.line.fill.background()

    plot = chart.plots[0]
    plot.has_data_labels = bool(show_data_labels)
    if show_data_labels:
        dl = plot.data_labels
        dl.font.name = fn
        dl.font.size = Pt(max(8.5, font_pt - 1.0))
        dl.font.color.rgb = theme.text

    plot_area = chart._chartSpace.find(".//" + qn("c:plotArea"))
    if plot_area is not None:
        old_dt = plot_area.find(qn("c:dTable"))
        if old_dt is not None:
            plot_area.remove(old_dt)
        if show_data_table:
            dtable = parse_xml(
                f'<c:dTable xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
                f'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                f'<c:showHorzBorder val="1"/><c:showVertBorder val="1"/>'
                f'<c:showOutline val="1"/><c:showKeys val="1"/>'
                f'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="950">'
                f'<a:solidFill><a:srgbClr val="262626"/></a:solidFill>'
                f'<a:latin typeface="{fn}"/><a:ea typeface="{fn}"/><a:cs typeface="{fn}"/>'
                f'</a:defRPr></a:pPr><a:endParaRPr lang="zh-CN"/></a:p></c:txPr>'
                f'</c:dTable>'
            )
            sp_pr = plot_area.find(qn("c:spPr"))
            if sp_pr is not None:
                sp_pr.addprevious(dtable)
            else:
                plot_area.append(dtable)

    # Enforce tri-font XML inside chartSpace
    for el in chart._chartSpace.iter():
        if el.tag.endswith(("}latin", "}ea", "}cs")) and el.get("typeface"):
            el.set("typeface", fn)


def _find_data_annot_tb(scfg: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    for tb in (scfg.get("extra_textboxes") or []):
        if isinstance(tb, dict) and tb.get("role") == "data_annot":
            return tb
    return None


def _is_annot_empty(tb: Optional[Dict[str, Any]]) -> bool:
    if not isinstance(tb, dict):
        return True
    return not (clean_placeholder_text(tb.get("text_html")) or clean_placeholder_text(tb.get("text")))


def extract_sub_blocks(scfg: Dict[str, Any]) -> List[Dict[str, Any]]:
    sbs = scfg.get("sub_blocks")
    if isinstance(sbs, list) and sbs:
        out = []
        for bi, b in enumerate(sbs):
            if not isinstance(b, dict):
                continue
            merged = dict(scfg)
            for k in (
                "id", "subtitle", "kind", "variant", "headers", "rows",
                "highlight_col", "table_font_pt", "table_align",
                "target_value", "summary_mode", "show_summary_row",
                "show_data_labels", "show_data_table", "use_gradient",
                "kpis", "points", "side_title", "summary_label",
                "summary_value", "summary_desc", "extra_title", "extra_value", "extra_desc",
                "x_axis_label", "y_axis_label",
            ):
                if k in b:
                    merged[k] = b[k]
            if bi > 0 and "note" not in b:
                merged["note"] = ""
            out.append(merged)
        if out:
            return out
    return [scfg]


def compute_data_regions(
    scfg: Dict[str, Any],
    body_top_cm: float,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
) -> Tuple[Tuple[float, float, float, float], Optional[Tuple[float, float, float, float]]]:
    """Compute exact main_rect & annot_rect in cm; auto-expands main_rect when annotation is empty/hidden."""
    ovs = scfg.get("box_overrides") or {}
    main_ov = ovs.get("main_block")
    annot_tb = _find_data_annot_tb(scfg)
    dock = str(scfg.get("annot_dock") or "bottom")
    if dock not in ("bottom", "right", "top", "none"):
        dock = "bottom"
    annot_visible = (annot_tb is not None) and (not _is_annot_empty(annot_tb)) and dock != "none"

    safe_top = max(3.40, body_top_cm)
    safe_bot = sh_cm - 1.45  # ~17.60cm

    if not annot_visible:
        def_main = (1.30, safe_top, sw_cm - 2.60, max(5.5, safe_bot - safe_top))
        if isinstance(main_ov, dict) and any(main_ov.get(k) is not None for k in ("x", "y", "w", "h")):
            mx, my, mw, mh, _ = resolve_box_cm(main_ov, def_main, sw_cm, sh_cm)
            my = max(safe_top, my)
            # If user removed/emptied annotation box, automatically stretch main_block to bottom
            if mh < 12.2 and my <= 4.6:
                mh = max(mh, safe_bot - my)
            return (mx, my, mw, min(mh, safe_bot - my + 0.25)), None
        return def_main, None

    if dock == "bottom":
        a_h = max(2.2, min(4.2, float(annot_tb.get("h", 16.5)) / 100.0 * sh_cm))
        a_rect = (1.30, safe_bot - a_h, sw_cm - 2.60, a_h)
        m_h = max(5.0, a_rect[1] - 0.30 - safe_top)
        def_main = (1.30, safe_top, sw_cm - 2.60, m_h)
    elif dock == "right":
        a_w = max(6.5, min(13.0, float(annot_tb.get("w", 28.2)) / 100.0 * sw_cm))
        a_rect = (sw_cm - 1.30 - a_w, safe_top, a_w, safe_bot - safe_top)
        def_main = (1.30, safe_top, max(12.0, a_rect[0] - 0.55 - 1.30), safe_bot - safe_top)
    else:  # top
        a_h = max(2.0, min(3.8, float(annot_tb.get("h", 15.2)) / 100.0 * sh_cm))
        a_rect = (1.30, safe_top, sw_cm - 2.60, a_h)
        m_y = safe_top + a_h + 0.30
        def_main = (1.30, m_y, sw_cm - 2.60, max(5.0, safe_bot - m_y))

    if isinstance(main_ov, dict) and any(main_ov.get(k) is not None for k in ("x", "y", "w", "h")):
        mx, my, mw, mh, _ = resolve_box_cm(main_ov, def_main, sw_cm, sh_cm)
        my = max(safe_top, my)
        if dock == "bottom" and (my + mh) > a_rect[1] - 0.18:
            mh = max(4.5, a_rect[1] - 0.24 - my)
        return (mx, my, mw, mh), a_rect
    return def_main, a_rect


def render_single_data_block(
    slide,
    cfg: Dict[str, Any],
    rect_cm: Tuple[float, float, float, float],
    *,
    theme: RenderTheme,
) -> None:
    from backend.engine.data_renderers.charts import (
        render_ins_chart_points,
        render_ins_stacked_alert,
        render_mat_bar_combo,
        render_mat_full_line,
    )
    from backend.engine.data_renderers.kpi import (
        render_kpi_capsule_rank,
        render_kpi_cards,
        render_kpi_hero_rank,
        render_kpi_rank_table,
    )
    from backend.engine.data_renderers.progress import (
        render_prog_bars_card,
        render_prog_donut_split,
        render_prog_kanban,
        render_prog_target_bar,
    )
    from backend.engine.data_renderers.tables import (
        render_mat_heat_table,
        render_tbl_focus_col,
        render_tbl_inline_bars,
        render_tbl_three_line,
    )

    v = str(cfg.get("variant") or "tbl_three_line").strip()
    dispatch = {
        # T1 ~ T4
        "tbl_three_line": render_tbl_three_line,
        "tbl_focus_col": render_tbl_focus_col,
        "tbl_inline_bars": render_tbl_inline_bars,
        "tbl_float_cards": render_tbl_inline_bars,  # V1.0 compat alias
        "mat_heat_table": render_mat_heat_table,
        # K1 ~ K4
        "kpi_cards": render_kpi_cards,
        "kpi_hero_rank": render_kpi_hero_rank,
        "kpi_rank_table": render_kpi_rank_table,
        "kpi_split_bars": render_kpi_rank_table,  # V1.0 compat alias
        "kpi_capsule_rank": render_kpi_capsule_rank,
        # P1 ~ P4
        "prog_bars_card": render_prog_bars_card,
        "prog_donut_split": render_prog_donut_split,
        "prog_donut_timeline": render_prog_donut_split,  # V1.0 compat alias
        "prog_target_bar": render_prog_target_bar,
        "prog_kanban": render_prog_kanban,
        # C1 ~ C4
        "mat_full_line": render_mat_full_line,
        "mat_line_rank": render_mat_full_line,  # compat alias
        "mat_bar_combo": render_mat_bar_combo,
        "ins_stacked_alert": render_ins_stacked_alert,
        "ins_chart_points": render_ins_chart_points,
        "ins_quad_cards": render_ins_chart_points,  # compat alias
    }
    fn = dispatch.get(v, render_tbl_three_line)
    fn(slide, cfg, rect_cm=rect_cm, theme=theme)


def render_data_slide(
    slide,
    cfg: Dict[str, Any],
    *,
    theme: RenderTheme,
    body_top_cm: float = 3.45,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
) -> Optional[Tuple[float, float, float, float]]:
    """Render single or multi-block (1~4) data slide cleanly within computed rect_cm; returns annot_rect."""
    main_rect, annot_rect = compute_data_regions(cfg, body_top_cm, sw_cm=sw_cm, sh_cm=sh_cm)
    blocks = extract_sub_blocks(cfg)

    if len(blocks) <= 1:
        render_single_data_block(slide, blocks[0], main_rect, theme=theme)
        return annot_rect

    rx0, ry0, rw0, rh0 = main_rect
    n = min(len(blocks), 4)
    default_lay = "stack_v" if n == 2 else ("row_3" if n == 3 else "grid_4")
    multi_lay = str(cfg.get("multi_layout") or default_lay)

    sub_rects: List[Tuple[float, float, float, float]] = []
    if n == 2 and multi_lay == "split_h":
        gap = 0.56
        cw = (rw0 - gap) / 2.0
        sub_rects = [(rx0, ry0, cw, rh0), (rx0 + cw + gap, ry0, cw, rh0)]
    elif n == 2:
        gap = 0.44
        ch = (rh0 - gap) / 2.0
        sub_rects = [(rx0, ry0, rw0, ch), (rx0, ry0 + ch + gap, rw0, ch)]
    elif n == 3 and multi_lay in ("row_3", "split_h"):
        gap = 0.44
        cw = (rw0 - gap * 2.0) / 3.0
        sub_rects = [(rx0 + i * (cw + gap), ry0, cw, rh0) for i in range(3)]
    else:
        gx, gy = 0.52, 0.42
        cw = (rw0 - gx) / 2.0
        ch = (rh0 - gy) / 2.0
        for i in range(n):
            sub_rects.append((rx0 + (i % 2) * (cw + gx), ry0 + (i // 2) * (ch + gy), cw, ch))

    for bi, blk in enumerate(blocks[:n]):
        sx, sy, sw, sh = sub_rects[bi]
        sub_ttl = clean_placeholder_text(blk.get("subtitle"))
        if sub_ttl:
            hdr_h = 0.62
            add_rect(slide, sx, sy + 0.10, 0.10, 0.38, fill=theme.primary_main, border=None, rounded=False)
            add_textbox(
                slide,
                sx + 0.24,
                sy,
                sw - 0.24,
                hdr_h,
                sub_ttl,
                theme=theme,
                size_pt=11.5,
                bold=True,
                color=theme.black,
                valign=MSO_ANCHOR.MIDDLE,
                margin_cm=0.02,
            )
            inner_rect = (sx, sy + hdr_h + 0.10, sw, max(2.2, sh - hdr_h - 0.10))
        else:
            inner_rect = (sx, sy, sw, sh)
        render_single_data_block(slide, blk, inner_rect, theme=theme)

    return annot_rect
