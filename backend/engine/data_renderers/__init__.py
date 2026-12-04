"""Backend data renderers: shared helpers, 22-style dispatcher, Column View, Universal Attachments & Multi-Block Composer."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_LEGEND_POSITION
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import qn
from pptx.util import Cm, Pt

from backend.engine.data_renderers.attachments import (
    compute_row_band_sync,
    render_universal_attachments,
)
from backend.engine.data_renderers.col_view import (
    OOXML_NUM_FORMATS,
    ColViewResult,
    apply_col_view,
)
from backend.engine.data_renderers.layout_math import (
    PT_CM,
    compute_auto_row_ratios,
    fit_table_pt,
)
from backend.engine.primitives import (
    add_rect,
    add_textbox,
    clean_placeholder_text,
    css_to_align,
    resolve_box_cm,
    set_run_font,
    to_num,
)
from backend.engine.theme import RenderTheme, hex_to_rgb

_SUMMARY_COL_KW = ("合计", "总计", "均分", "平均", "总分", "汇总", "total", "sum", "avg", "average")
_LOWER_BETTER_KW = ("逾期", "缺陷", "故障", "投诉", "异常", "返工", "报废", "流失", "延期", "积压", "未完成", "超时", "错误", "隐患", "重复", "扣分", "不合格")
_ANNOT_DEFAULT_TITLES = {"核心数据解读：", "核心数据解读:", "核心数据解读", "核心对比结论：", "核心对比结论:", "数据解读与注释：", "数据解读与注释:"}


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
    if any(k in hs for k in ("率", "得分", "总分", "均分", "合格", "完成", "达成", "闭环")):
        return False
    return any(k in hs for k in _LOWER_BETTER_KW)


def detect_key_col(headers: List[str], rows: List[List[str]], cfg: Dict[str, Any]) -> int:
    """Smartly locate the primary metric column (shared identical priority order with frontend data-profile.js)."""
    hc = cfg.get("highlight_col")
    if hc is not None and str(hc).strip() != "":
        try:
            idx = int(hc)
            if 1 <= idx < len(headers):
                return idx
        except (TypeError, ValueError):
            pass
    for ci in range(len(headers) - 1, 0, -1):
        if any(k in headers[ci] for k in ("率", "比", "得分", "总分", "均分", "达成", "完成", "分", "合计")):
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
    allow_mixed_pct: bool = False,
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
    if allow_mixed_pct:
        return numeric_cols[:max_cols]

    pct_cols = [ci for ci in numeric_cols if is_pct_col(headers[ci], rows, ci)]
    non_pct_cols = [ci for ci in numeric_cols if ci not in pct_cols]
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
    *,
    col_view: Optional[ColViewResult] = None,
    nhdr_rows: int = 1,
) -> None:
    """Proportionally distribute table column widths, per-column alignments & row heights."""
    eff_weights = list(col_weights)
    if col_view and col_view.widths and len(col_view.widths) >= len(table.columns):
        eff_weights = list(col_view.widths[: len(table.columns)])

    wsum = sum(eff_weights) or 1.0
    for ci, wt in enumerate(eff_weights):
        if ci < len(table.columns):
            table.columns[ci].width = Cm(max(0.8, total_w_cm * (wt / wsum)))

    if col_view and col_view.aligns:
        for ci, al in enumerate(col_view.aligns[: len(table.columns)]):
            if al is None:
                continue
            for ri in range(len(table.rows)):
                for para in table.cell(ri, ci).text_frame.paragraphs:
                    para.alignment = al

    nrows = len(table.rows)
    if nrows <= 0:
        return
    if nrows <= nhdr_rows:
        per = max(0.65, total_h_cm / nrows)
        for ri in range(nrows):
            table.rows[ri].height = Cm(per)
        return
    body_cnt = nrows - nhdr_rows
    units = header_ratio * nhdr_rows + body_cnt
    max_body_h = 1.58 if body_cnt <= 3 else (1.72 if body_cnt <= 6 else 1.45)
    hdr_h = min(1.55, max(0.70, total_h_cm * (header_ratio / units)))
    body_h = min(max_body_h, max(0.58, (total_h_cm - hdr_h * nhdr_rows) / body_cnt))
    for ri in range(nhdr_rows):
        table.rows[ri].height = Cm(hdr_h)
    for ri in range(nhdr_rows, nrows):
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
    series_colors: Optional[Dict[str, Any]] = None,
    num_format: Optional[str] = None,
) -> None:
    """Unified native PowerPoint chart styling: palette, per-series WPS labels, series_colors, num_format & <c:dTable>."""
    fn = theme.font_name
    ooxml_fmt = OOXML_NUM_FORMATS.get(str(num_format or "").strip())
    custom_colors = series_colors if isinstance(series_colors, dict) else {}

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
        if ooxml_fmt:
            va.tick_labels.number_format = ooxml_fmt
            va.tick_labels.number_format_is_linked = False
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
    total_pts = 0
    for si, ser in enumerate(chart.series):
        try:
            total_pts += len(list(ser.values))
        except Exception:
            pass
        custom_hx = str(custom_colors.get(ser.name) or "").strip().lstrip("#")
        has_custom = len(custom_hx) == 6
        col = hex_to_rgb(custom_hx) if has_custom else palette[si % len(palette)]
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
            if use_gradient and grad_pairs and not has_custom:
                c1, c2 = grad_pairs[si % len(grad_pairs)]
                apply_series_gradient(ser, c1, c2, angle_deg=0 if is_hbar else 270)
            else:
                ser.format.fill.solid()
                ser.format.fill.fore_color.rgb = col
            ser.format.line.fill.background()

    plot = chart.plots[0]
    plot.has_data_labels = bool(show_data_labels)
    if show_data_labels:
        # WPS ignores chart-level data_labels font size unless also written per-series!
        lbl_pt = 8.0 if total_pts >= 20 else (8.5 if total_pts >= 12 else max(8.5, font_pt - 1.0))
        dl = plot.data_labels
        dl.font.name = fn
        dl.font.size = Pt(lbl_pt)
        dl.font.color.rgb = theme.text
        if ooxml_fmt:
            try:
                dl.number_format = ooxml_fmt
                dl.number_format_is_linked = False
            except Exception:
                pass
        for ser in plot.series:
            try:
                ser.has_data_labels = True
                sdl = ser.data_labels
                sdl.font.name = fn
                sdl.font.size = Pt(lbl_pt)
                sdl.font.color.rgb = theme.text
                if ooxml_fmt:
                    sdl.number_format = ooxml_fmt
                    sdl.number_format_is_linked = False
            except Exception:
                pass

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

    for el in chart._chartSpace.iter():
        if el.tag.endswith(("}latin", "}ea", "}cs")) and el.get("typeface"):
            el.set("typeface", fn)


def _find_data_annot_tb(scfg: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    for tb in (scfg.get("extra_textboxes") or []):
        if isinstance(tb, dict) and (tb.get("role") == "data_annot" or tb.get("id") == "data_annot"):
            return tb
    return None


def _is_annot_empty(tb: Optional[Dict[str, Any]]) -> bool:
    if not isinstance(tb, dict):
        return True
    has_body = bool(clean_placeholder_text(tb.get("text_html")) or clean_placeholder_text(tb.get("text")))
    if has_body:
        return False
    ttl = clean_placeholder_text(tb.get("title_html")) or clean_placeholder_text(tb.get("title"))
    return (not ttl) or (ttl.strip() in _ANNOT_DEFAULT_TITLES)


def extract_sub_blocks(scfg: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Losslessly extract sub_blocks, merging slide-level defaults with full block-level properties."""
    sbs = scfg.get("sub_blocks")
    if isinstance(sbs, list) and sbs:
        out = []
        slide_skip = {"sub_blocks", "multi_layout", "split_ratio", "extra_textboxes", "box_overrides"}
        for bi, b in enumerate(sbs):
            if not isinstance(b, dict):
                continue
            merged = {k: v for k, v in scfg.items() if k not in slide_skip}
            for k, v in b.items():
                merged[k] = v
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
    """Compute exact main_rect & annot_rect in cm; respects user_moved 1:1 coordinates when dragged."""
    ovs = scfg.get("box_overrides") or {}
    main_ov = ovs.get("main_block")
    annot_tb = _find_data_annot_tb(scfg)
    dock = str(scfg.get("annot_dock") or "bottom")
    if dock not in ("bottom", "right", "top", "none"):
        dock = "bottom"
    annot_visible = (annot_tb is not None) and (not _is_annot_empty(annot_tb)) and dock != "none"

    safe_top = max(1.45, body_top_cm)
    safe_bot = sh_cm - 1.45  # ~17.60cm

    if not annot_visible:
        def_main = (1.30, safe_top, sw_cm - 2.60, max(5.5, safe_bot - safe_top))
        if isinstance(main_ov, dict) and any(main_ov.get(k) is not None for k in ("x", "y", "w", "h")):
            mx, my, mw, mh, _ = resolve_box_cm(main_ov, def_main, sw_cm, sh_cm)
            my = max(safe_top, my)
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

    user_moved = bool(annot_tb.get("user_moved"))
    if user_moved:
        ax, ay, aw, ah, ok = resolve_box_cm(annot_tb, a_rect, sw_cm, sh_cm)
        if ok:
            a_rect = (ax, ay, aw, ah)

    if isinstance(main_ov, dict) and any(main_ov.get(k) is not None for k in ("x", "y", "w", "h")):
        mx, my, mw, mh, _ = resolve_box_cm(main_ov, def_main, sw_cm, sh_cm)
        if user_moved:
            return (mx, my, mw, mh), a_rect
        my = max(safe_top, my)
        if dock == "bottom" and (my + mh) > a_rect[1] - 0.18:
            mh = max(4.5, a_rect[1] - 0.24 - my)
        return (mx, my, mw, mh), a_rect
    return def_main, a_rect


def _xfrm_cm(el) -> Optional[Tuple[float, float, float, float]]:
    off = el.find(".//" + qn("a:off"))
    ext = el.find(".//" + qn("a:ext"))
    if off is None or ext is None:
        return None
    try:
        return (
            int(off.get("x")) / 360000.0,
            int(off.get("y")) / 360000.0,
            int(ext.get("cx")) / 360000.0,
            int(ext.get("cy")) / 360000.0,
        )
    except (TypeError, ValueError):
        return None


def _enforce_single_solid_anchor(slide, new_elems: List[Any], theme: RenderTheme) -> None:
    """Decision #2 (Smart Single Anchor): keep at most 1 large solid brand card per slide; downgrade 2nd+ to tint_bg + top accent bar."""
    if theme.mood == "charcoal_executive":
        return
    brand_hexes = {theme.primary_deep_hex.lstrip("#").upper(), theme.primary_main_hex.lstrip("#").upper()}
    tint_hex = theme.tint_bg_hex.lstrip("#").upper()
    deep_hex = theme.primary_deep_hex.lstrip("#").upper()
    sub_hex = theme.subtext_hex.lstrip("#").upper()
    pale_hex = theme.primary_pale_hex.lstrip("#").upper()
    text_tags = {"rPr", "defRPr", "endParaRPr"}

    solid_cards = []
    for el in new_elems:
        if el.tag != qn("p:sp"):
            continue
        sppr = el.find(qn("p:spPr"))
        if sppr is None:
            continue
        sf = sppr.find(qn("a:solidFill"))
        clr = sf.find(qn("a:srgbClr")) if sf is not None else None
        if clr is None or str(clr.get("val") or "").upper() not in brand_hexes:
            continue
        box = _xfrm_cm(sppr)
        if not box or box[2] < 2.5 or box[3] < 1.2:
            continue
        solid_cards.append((round(box[1], 2), round(box[0], 2), el, box))

    if len(solid_cards) <= 1:
        return

    solid_cards.sort(key=lambda t: (t[0], t[1]))
    for _, _, el, (x, y, w, h) in solid_cards[1:]:
        clr = el.find(qn("p:spPr")).find(qn("a:solidFill")).find(qn("a:srgbClr"))
        clr.set("val", tint_hex)
        add_rect(slide, x, y, w, 0.10, fill=theme.primary_main, border=None, rounded=False)
        for other in new_elems:
            ob = _xfrm_cm(other)
            if not ob:
                continue
            cx, cy = ob[0] + ob[2] / 2.0, ob[1] + ob[3] / 2.0
            if other is not el and not (x <= cx <= x + w and y <= cy <= y + h):
                continue
            for r_clr in other.iter(qn("a:srgbClr")):
                par = r_clr.getparent()
                gp = par.getparent() if par is not None else None
                if gp is None or gp.tag.split("}")[-1] not in text_tags:
                    continue
                cur_v = str(r_clr.get("val") or "").upper()
                if cur_v == "FFFFFF":
                    r_clr.set("val", deep_hex)
                elif cur_v == pale_hex:
                    r_clr.set("val", sub_hex)


def tighten_tables_in_rect(
    slide,
    before_ids: set,
    max_bottom_cm: float,
    *,
    dense: bool = False,
) -> None:
    """Export-time safeguard: tighten table cell padding & clamp row heights so PowerPoint/WPS never pushes a table past its block bottom."""
    for sh in list(slide.shapes):
        if id(sh._element) in before_ids:
            continue
        if not (getattr(sh, "has_table", False) and sh.has_table):
            continue
        tbl = sh.table
        pad_v = Cm(0.02 if dense else 0.04)
        pad_h = Cm(0.10 if dense else 0.12)
        for row in tbl.rows:
            for cell in row.cells:
                cell.margin_top = pad_v
                cell.margin_bottom = pad_v
                cell.margin_left = pad_h
                cell.margin_right = pad_h
        try:
            top_cm = sh.top / 360000.0
            cur_h_cm = sh.height / 360000.0
            if top_cm + cur_h_cm > max_bottom_cm + 0.02:
                sh.height = Cm(max(0.8, max_bottom_cm - top_cm))
            frame_h = sh.height / 360000.0
            rows = list(tbl.rows)
            tot = sum(r.height / 360000.0 for r in rows)
            if tot > frame_h + 0.02 and rows:
                mins = []
                for r in rows:
                    pts = [
                        run.font.size.pt
                        for c in r.cells
                        for p in c.text_frame.paragraphs
                        for run in p.runs
                        if run.font.size is not None
                    ]
                    pt = max(pts) if pts else 9.0
                    mins.append(pt * PT_CM * 1.16 + (0.04 if dense else 0.08))
                sum_mins = sum(mins)
                if sum_mins >= frame_h:
                    scale_min = frame_h / max(0.5, sum_mins)
                    for r, mn in zip(rows, mins):
                        r.height = Cm(max(0.28, mn * scale_min))
                else:
                    k = frame_h / tot
                    scaled = [max(mn, (r.height / 360000.0) * k) for r, mn in zip(rows, mins)]
                    s_tot = sum(scaled)
                    if s_tot > frame_h + 0.01:
                        # Shrink excess above mins proportionally so sum(row.height) <= frame_h
                        excess = [max(0.0, hv - mn) for hv, mn in zip(scaled, mins)]
                        sum_ex = sum(excess) or 1.0
                        over = s_tot - frame_h
                        scaled = [hv - over * (ex / sum_ex) for hv, ex in zip(scaled, excess)]
                    for r, hv in zip(rows, scaled):
                        r.height = Cm(max(0.28, hv))
        except Exception:
            pass


def _auto_stack_v_ratios(blocks: List[Dict[str, Any]], area_w_cm: float = 31.3, area_h_cm: float = 12.6) -> List[float]:
    if len(blocks) < 2:
        return [0.5, 0.5]
    return compute_auto_row_ratios(blocks, "stack_v", area_w_cm, area_h_cm)


def _resolve_split_ratios(cfg: Dict[str, Any], eff_lay: str, n: int) -> Optional[List[float]]:
    sr = cfg.get("split_ratio")
    if not isinstance(sr, dict) or str(sr.get("lay") or "") != eff_lay:
        return None
    raw = sr.get("r")
    need = 3 if eff_lay == "row_3" else 2
    if not isinstance(raw, list) or len(raw) != need:
        return None
    try:
        vals = [max(0.15, float(x)) for x in raw]
    except (TypeError, ValueError):
        return None
    tot = sum(vals)
    if tot <= 0:
        return None
    return [v / tot for v in vals]


def render_single_data_block(
    slide,
    cfg: Dict[str, Any],
    rect_cm: Tuple[float, float, float, float],
    *,
    theme: RenderTheme,
    row_sync: Optional[Dict[str, Any]] = None,
) -> None:
    from backend.engine.data_renderers.charts import (
        render_chart_pct_stack,
        render_chart_small_multiples,
        render_ins_chart_points,
        render_ins_stacked_alert,
        render_mat_bar_combo,
        render_mat_full_line,
    )
    from backend.engine.data_renderers.kpi import (
        render_kpi_capsule_rank,
        render_kpi_cards,
        render_kpi_delta_rank,
        render_kpi_hero_rank,
        render_kpi_rank_table,
    )
    from backend.engine.data_renderers.progress import (
        render_prog_bars_card,
        render_prog_donut_split,
        render_prog_kanban,
        render_prog_status_light,
        render_prog_target_bar,
        render_prog_task_table,
    )
    from backend.engine.data_renderers.tables import (
        render_mat_heat_table,
        render_tbl_focus_col,
        render_tbl_inline_bars,
        render_tbl_three_line,
        render_tbl_two_tier,
    )

    view_cfg, col_view = apply_col_view(cfg)
    headers, rows = norm_grid(view_cfg)
    key_col = detect_key_col(headers, rows, view_cfg)
    is_pct = is_pct_col(headers[key_col], rows, key_col) if key_col < len(headers) else False
    lower_b = is_lower_better_col(headers[key_col]) if key_col < len(headers) else False
    scale_f = eff_data_scale(rect_cm[2], rect_cm[3])

    inner_rect = render_universal_attachments(
        slide,
        view_cfg,
        rect_cm,
        theme=theme,
        headers=headers,
        rows=rows,
        key_col=key_col,
        is_pct=is_pct,
        lower_better=lower_b,
        scale_f=scale_f,
        row_sync=row_sync,
    )

    v = str(view_cfg.get("variant") or "tbl_three_line").strip()
    dispatch = {
        # T1 ~ T5
        "tbl_three_line": render_tbl_three_line,
        "tbl_focus_col": render_tbl_focus_col,
        "tbl_inline_bars": render_tbl_inline_bars,
        "tbl_float_cards": render_tbl_inline_bars,
        "mat_heat_table": render_mat_heat_table,
        "tbl_two_tier": render_tbl_two_tier,
        # K1 ~ K5
        "kpi_cards": render_kpi_cards,
        "kpi_hero_rank": render_kpi_hero_rank,
        "kpi_rank_table": render_kpi_rank_table,
        "kpi_split_bars": render_kpi_rank_table,
        "kpi_capsule_rank": render_kpi_capsule_rank,
        "kpi_delta_rank": render_kpi_delta_rank,
        # P1 ~ P6
        "prog_bars_card": render_prog_bars_card,
        "prog_donut_split": render_prog_donut_split,
        "prog_donut_timeline": render_prog_donut_split,
        "prog_target_bar": render_prog_target_bar,
        "prog_kanban": render_prog_kanban,
        "prog_task_table": render_prog_task_table,
        "prog_status_light": render_prog_status_light,
        # C1 ~ C6
        "mat_full_line": render_mat_full_line,
        "mat_line_rank": render_mat_full_line,
        "mat_bar_combo": render_mat_bar_combo,
        "ins_stacked_alert": render_ins_stacked_alert,
        "ins_chart_points": render_ins_chart_points,
        "ins_quad_cards": render_ins_chart_points,
        "chart_pct_stack": render_chart_pct_stack,
        "chart_small_multiples": render_chart_small_multiples,
    }
    fn = dispatch.get(v, render_tbl_three_line)
    before_tbl_refs = list(slide.shapes._spTree)
    before_tbl_ids = {id(el) for el in before_tbl_refs}
    # Pass optional row-synced table font size to table renderers without mutating caller cfg
    exec_cfg = view_cfg
    if row_sync and row_sync.get("sync_table_pt") and not view_cfg.get("table_font_pt"):
        exec_cfg = dict(view_cfg, _sync_table_pt=float(row_sync["sync_table_pt"]))
    fn(slide, exec_cfg, rect_cm=inner_rect, theme=theme, col_view=col_view)
    fit_info = fit_table_pt(
        headers,
        rows,
        inner_rect[2],
        inner_rect[3],
        variant=v,
        has_summary=(summary_mode(view_cfg) in ("sum", "avg") and len(rows) >= 2),
        col_widths=col_view.widths if col_view else None,
        has_builtin_box=(v == "kpi_rank_table" and not view_cfg.get("hide_builtin_box") and not (view_cfg.get("attachments") or view_cfg.get("att"))),
        key_col=key_col,
    )
    tighten_tables_in_rect(
        slide,
        before_tbl_ids,
        max_bottom_cm=inner_rect[1] + inner_rect[3],
        dense=bool(fit_info.get("dense")),
    )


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

    before_refs = list(slide.shapes._spTree)
    before_ids = {id(el) for el in before_refs}

    if len(blocks) <= 1:
        render_single_data_block(slide, blocks[0], main_rect, theme=theme)
        new_elems = [el for el in slide.shapes._spTree if id(el) not in before_ids]
        _enforce_single_solid_anchor(slide, new_elems, theme)
        return annot_rect

    rx0, ry0, rw0, rh0 = main_rect
    n = min(len(blocks), 4)
    default_lay = "stack_v" if n == 2 else ("row_3" if n == 3 else "grid_4")
    raw_lay = str(cfg.get("multi_layout") or default_lay)
    if n == 2:
        eff_lay = "split_h" if raw_lay == "split_h" else "stack_v"
    elif n == 3:
        eff_lay = "row_3" if raw_lay in ("row_3", "split_h") else "grid_4"
    else:
        eff_lay = "grid_4"

    ratios = _resolve_split_ratios(cfg, eff_lay, n)
    sub_rects: List[Tuple[float, float, float, float]] = []

    if n == 2 and eff_lay == "split_h":
        gap = 0.56
        avail = rw0 - gap
        r = ratios or [0.5, 0.5]
        w1 = avail * r[0]
        sub_rects = [(rx0, ry0, w1, rh0), (rx0 + w1 + gap, ry0, avail - w1, rh0)]
    elif n == 2:
        gap = 0.44
        avail = rh0 - gap
        r = ratios or _auto_stack_v_ratios(blocks, rw0, rh0)
        h1 = avail * r[0]
        sub_rects = [(rx0, ry0, rw0, h1), (rx0, ry0 + h1 + gap, rw0, avail - h1)]
    elif n == 3 and eff_lay == "row_3":
        gap = 0.44
        avail = rw0 - gap * 2.0
        r = ratios or [1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0]
        cur_x = rx0
        for i in range(3):
            cw = avail * r[i]
            sub_rects.append((cur_x, ry0, cw, rh0))
            cur_x += cw + gap
    else:
        gx, gy = 0.52, 0.42
        avail_w = rw0 - gx
        r = ratios or [0.5, 0.5]
        avail_h = rh0 - gy
        row_ratios = compute_auto_row_ratios(blocks[:n], "grid_4", rw0, rh0, r)
        row_hs = [avail_h * row_ratios[0], avail_h * row_ratios[1]] if len(row_ratios) >= 2 else [rh0]
        for i in range(n):
            col = i % 2
            row_i = i // 2
            cw = avail_w * r[col]
            sx = rx0 if col == 0 else (rx0 + avail_w * r[0] + gx)
            sy = ry0 if row_i == 0 else (ry0 + row_hs[0] + gy)
            sub_rects.append((sx, sy, cw, row_hs[row_i]))

    row_groups: List[List[int]] = []
    if eff_lay == "split_h" and n >= 2:
        row_groups = [[0, 1]]
    elif eff_lay == "row_3" and n >= 2:
        row_groups = [list(range(min(3, n)))]
    elif eff_lay == "grid_4" and n >= 2:
        row_groups = [[0, 1], [2, 3]] if n >= 4 else [[0, 1]]

    slide_sub = clean_placeholder_text(cfg.get("subtitle"))
    raw_sub_ttls: List[str] = []
    for bi, blk in enumerate(blocks[:n]):
        sub_ttl = clean_placeholder_text(blk.get("subtitle"))
        if sub_ttl and slide_sub and sub_ttl == slide_sub and len(sub_ttl) > 16:
            ds_lbl = (blk.get("data_source") or {}).get("label") if isinstance(blk.get("data_source"), dict) else ""
            sub_ttl = str(ds_lbl or f"数据块 {bi + 1}")
        raw_sub_ttls.append(sub_ttl)

    # Row-level header band alignment: if any sibling in a horizontal row has a subtitle, all siblings reserve identical header height
    row_hdr_by_idx: Dict[int, float] = {}
    for grp in row_groups:
        if any(raw_sub_ttls[idx] for idx in grp if idx < n):
            max_h = max(0.66 if sub_rects[idx][2] < 18.0 else 0.72 for idx in grp if idx < n)
            for idx in grp:
                row_hdr_by_idx[idx] = max_h

    prepared: List[Dict[str, Any]] = []
    for bi, blk in enumerate(blocks[:n]):
        sx, sy, sw, sh = sub_rects[bi]
        sub_ttl = raw_sub_ttls[bi]
        hdr_h = row_hdr_by_idx.get(bi, (0.66 if sw < 18.0 else 0.72) if sub_ttl else 0.0)
        if hdr_h > 0:
            inner_rect = (sx, sy + hdr_h + 0.10, sw, max(2.2, sh - hdr_h - 0.10))
        else:
            inner_rect = (sx, sy, sw, sh)
        view_cfg, _ = apply_col_view(blk)
        b_headers, b_rows = norm_grid(view_cfg)
        b_key = detect_key_col(b_headers, b_rows, view_cfg)
        b_pct = is_pct_col(b_headers[b_key], b_rows, b_key) if b_key < len(b_headers) else False
        b_low = is_lower_better_col(b_headers[b_key]) if b_key < len(b_headers) else False
        prepared.append(
            {
                "blk": blk,
                "cfg": view_cfg,
                "sub_ttl": sub_ttl,
                "hdr_h": hdr_h,
                "sub_rect": (sx, sy, sw, sh),
                "rect_cm": inner_rect,
                "headers": b_headers,
                "rows": b_rows,
                "key_col": b_key,
                "is_pct": b_pct,
                "lower_better": b_low,
                "scale_f": eff_data_scale(inner_rect[2], inner_rect[3]),
            }
        )

    row_sync_by_idx: Dict[int, Dict[str, Any]] = {}
    for grp in row_groups:
        sync = compute_row_band_sync([prepared[idx] for idx in grp if idx < len(prepared)])
        if sync:
            for idx in grp:
                row_sync_by_idx[idx] = sync

    for bi, item in enumerate(prepared):
        sx, sy, sw, sh = item["sub_rect"]
        sub_ttl = item["sub_ttl"]
        if sub_ttl:
            hdr_h = item["hdr_h"]
            add_rect(slide, sx, sy + 0.12, 0.10, 0.42, fill=theme.primary_main, border=None, rounded=False)
            add_textbox(
                slide,
                sx + 0.24,
                sy + 0.02,
                sw - 0.24,
                hdr_h,
                sub_ttl,
                theme=theme,
                size_pt=12.0 if sw < 18.0 else 13.5,
                bold=True,
                color=theme.black,
                valign=MSO_ANCHOR.MIDDLE,
                margin_cm=0.02,
            )
        render_single_data_block(
            slide,
            item["blk"],
            item["rect_cm"],
            theme=theme,
            row_sync=row_sync_by_idx.get(bi),
        )

    new_elems = [el for el in slide.shapes._spTree if id(el) not in before_ids]
    _enforce_single_solid_anchor(slide, new_elems, theme)
    return annot_rect
