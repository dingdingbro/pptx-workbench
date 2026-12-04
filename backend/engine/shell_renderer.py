"""Shell renderers: Cover 1:1 update, TOC 1~8 prototype XML cloning, and Content header prep."""
from __future__ import annotations

import copy
from typing import Any, Dict, List, Optional, Tuple

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Cm, Pt

from backend.engine.primitives import (
    add_auto_pill,
    add_textbox,
    apply_box_override,
    clean_placeholder_text,
    css_to_align,
    force_run_font,
    ov_font_pt,
)
from backend.engine.rich_text import (
    add_rich_html_textbox,
    est_rich_height_cm,
    has_explicit_rich_markup,
    write_rich_html_into_tf,
)
from backend.engine.template_inspector import discover_cover_shapes, discover_toc_groups
from backend.engine.theme import RenderTheme


def replace_text_preserving_style(
    shape,
    new_text: str,
    *,
    theme: RenderTheme,
    font_pt_override: Optional[float] = None,
    rich_html: Optional[str] = None,
    align_override=None,
    fallback_pt: float = 18.0,
    fallback_bold: bool = False,
    fallback_color: Optional[RGBColor] = None,
) -> None:
    """100% preserve original master shape XML styling for plain edits; write multi-run only when rich."""
    if not shape.has_text_frame or not shape.text_frame.paragraphs:
        return
    p = shape.text_frame.paragraphs[0]
    runs = list(p.runs)
    def_col = fallback_color if fallback_color is not None else theme.text

    if has_explicit_rich_markup(rich_html) or ("\n" in str(new_text or "")):
        base_pt = font_pt_override
        base_bold = fallback_bold
        base_col = def_col
        if runs:
            r0 = runs[0]
            if base_pt is None and r0.font.size is not None:
                base_pt = r0.font.size.pt
            if r0.font.bold is not None:
                base_bold = bool(r0.font.bold)
            try:
                if r0.font.color and r0.font.color.type == 1 and r0.font.color.rgb:
                    base_col = r0.font.color.rgb
            except Exception:
                pass
        write_rich_html_into_tf(
            shape.text_frame,
            str(rich_html or new_text),
            theme=theme,
            default_pt=float(base_pt if base_pt is not None else fallback_pt),
            default_color=base_col,
            default_bold=base_bold,
            align=align_override,
            line_spacing=1.20,
            space_after_pt=2.0,
            indent_exempt=True,
        )
        return

    if align_override is not None:
        p.alignment = align_override
    if runs:
        runs[0].text = str(new_text)
        force_run_font(runs[0], theme.font_name)
        if font_pt_override is not None:
            runs[0].font.size = Pt(float(font_pt_override))
        for extra in runs[1:]:
            extra._r.getparent().remove(extra._r)
        for extra_p in list(shape.text_frame.paragraphs)[1:]:
            extra_p._p.getparent().remove(extra_p._p)
    else:
        r = p.add_run()
        r.text = str(new_text)
        force_run_font(r, theme.font_name)
        if font_pt_override is not None:
            r.font.size = Pt(float(font_pt_override))


def update_cover_slide(
    slide,
    data: Dict[str, Any],
    *,
    theme: RenderTheme,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
) -> None:
    """Update cover slide generically while preserving master typography and optional overrides."""
    title = str(data.get("title") or "").strip()
    presenter = str(data.get("presenter") or "").strip()
    date_txt = str(data.get("date") or "").strip()
    ovs = data.get("box_overrides") or {}

    found = discover_cover_shapes(slide)

    if found["title"] is not None:
        ov = ovs.get("title")
        align_ov = css_to_align(ov.get("align"), None) if isinstance(ov, dict) and ov.get("align") else None
        replace_text_preserving_style(
            found["title"],
            title or "工作汇报",
            theme=theme,
            font_pt_override=ov_font_pt(ov),
            rich_html=data.get("title_html"),
            align_override=align_ov,
            fallback_pt=44.0,
            fallback_bold=True,
            fallback_color=theme.black,
        )
        apply_box_override(found["title"], ov, sw_cm, sh_cm)

    if found["presenter"] is not None:
        if bool(data.get("hide_presenter")):
            found["presenter"]._element.getparent().remove(found["presenter"]._element)
        else:
            ov = ovs.get("presenter")
            align_ov = css_to_align(ov.get("align"), None) if isinstance(ov, dict) and ov.get("align") else None
            txt = f"汇报人：{presenter}" if presenter and not presenter.startswith(("汇报人", "Presenter")) else presenter
            replace_text_preserving_style(
                found["presenter"],
                txt,
                theme=theme,
                font_pt_override=ov_font_pt(ov),
                rich_html=data.get("presenter_html"),
                align_override=align_ov,
                fallback_pt=18.0,
                fallback_bold=False,
                fallback_color=theme.subtext,
            )
            apply_box_override(found["presenter"], ov, sw_cm, sh_cm)

    if found["date"] is not None:
        if bool(data.get("hide_date")):
            found["date"]._element.getparent().remove(found["date"]._element)
        else:
            ov = ovs.get("date")
            align_ov = css_to_align(ov.get("align"), None) if isinstance(ov, dict) and ov.get("align") else None
            txt = f"日期：{date_txt}" if date_txt and not date_txt.startswith(("日期", "Date")) else date_txt
            replace_text_preserving_style(
                found["date"],
                txt,
                theme=theme,
                font_pt_override=ov_font_pt(ov),
                rich_html=data.get("date_html"),
                align_override=align_ov,
                fallback_pt=18.0,
                fallback_bold=False,
                fallback_color=theme.subtext,
            )
            apply_box_override(found["date"], ov, sw_cm, sh_cm)


def compute_toc_grid_cm(
    items: List[str],
    toc_layout: str = "auto",
    toc_order: str = "row",
) -> Tuple[str, List[Dict[str, Any]]]:
    """Compute golden-ratio 1~8 TOC grid in cm (100% shared math with frontend geometry.js)."""
    n = max(1, min(8, len(items)))
    max_len = max((len(str(t or "").strip()) for t in items[:n]), default=0)
    lay = str(toc_layout or "auto").strip().lower()
    if lay == "single":
        eff_mode = "single"
    elif lay == "double" and n >= 2:
        eff_mode = "double"
    else:
        eff_mode = "single" if (n <= 3 or (n == 4 and max_len >= 10)) else "double"

    order = "col" if str(toc_order or "row").strip().lower() == "col" else "row"
    y_safe_top, y_safe_bot = 5.45, 16.95
    y_mid = (y_safe_top + y_safe_bot) / 2.0

    specs_out: List[Dict[str, Any]] = []
    if eff_mode == "single":
        single_tbl = {
            1: (2.10, 30.0, 3.80),
            2: (2.10, 30.0, 3.80),
            3: (2.10, 30.0, 3.30),
            4: (1.95, 27.0, 2.72),
            5: (1.72, 23.5, 2.26),
            6: (1.52, 20.5, 1.90),
            7: (1.36, 18.5, 1.62),
            8: (1.24, 17.0, 1.42),
        }
        ring, fpt, pitch = single_tbl[n]
        num_pt = min(30.0, round(ring / 2.10 * 30.0, 1))
        gap = round(ring * 0.36, 3)
        total_h = (n - 1) * pitch + ring
        y0 = max(y_safe_top, y_mid - total_h / 2.0)
        rx = 7.60
        total_w = 22.80
        for i in range(n):
            ry = y0 + i * pitch
            specs_out.append({
                "idx": i,
                "num": f"0{i + 1}",
                "rx": rx,
                "ry": ry,
                "ring": ring,
                "gap": gap,
                "tx": rx + ring + gap,
                "tw": total_w - ring - gap,
                "total_w": total_w,
                "fpt": fpt,
                "num_pt": num_pt,
            })
    else:
        rows = (n + 1) // 2
        double_tbl = {
            1: (2.10, 28.0, 3.60),
            2: (2.10, 28.0, 3.60),
            3: (1.88, 25.0, 3.15),
            4: (1.64, 22.0, 2.58),
        }
        ring, fpt, pitch = double_tbl.get(rows, (1.64, 22.0, 2.58))
        if rows == 2 and max_len >= 8:
            fpt = 24.0
        num_pt = min(28.0, round(ring / 2.10 * 28.0, 1))
        gap = round(ring * 0.34, 3)
        total_h = (rows - 1) * pitch + ring
        y0 = max(y_safe_top, y_mid - total_h / 2.0)
        col_xs = [5.60, 18.80]
        col_ws = [12.40, 12.60]
        for i in range(n):
            if order == "col":
                col = 0 if i < rows else 1
                row = i if i < rows else i - rows
            else:
                row = i // 2
                col = i % 2
            rx = col_xs[col]
            total_w = col_ws[col]
            ry = y0 + row * pitch
            specs_out.append({
                "idx": i,
                "num": f"0{i + 1}",
                "rx": rx,
                "ry": ry,
                "ring": ring,
                "gap": gap,
                "tx": rx + ring + gap,
                "tw": total_w - ring - gap,
                "total_w": total_w,
                "fpt": fpt,
                "num_pt": num_pt,
            })
    return eff_mode, specs_out


def _clone_shape_on_slide(slide, src_shape, next_id: int, new_name: str):
    """Deep-clone a native shape XML on the same slide with unique cNvPr id and cleaned custDataLst."""
    sp_tree = slide.shapes._spTree
    cloned = copy.deepcopy(src_shape._element)
    cNvPr = cloned.find(".//" + qn("p:cNvPr"))
    if cNvPr is not None:
        cNvPr.set("id", str(next_id))
        cNvPr.set("name", new_name)
    for cust in list(cloned.findall(".//" + qn("p:custDataLst"))):
        parent = cust.getparent()
        if parent is not None:
            parent.remove(cust)
    sp_tree.append(cloned)
    return slide.shapes[-1]


def update_toc_slide(
    slide,
    toc_cfg: Dict[str, Any],
    *,
    theme: RenderTheme,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
) -> None:
    """Update TOC slide: generically discovers & clones template's icon DNA for 1~8 items."""
    raw_items = list(toc_cfg.get("items") or []) if isinstance(toc_cfg, dict) else list(toc_cfg or [])
    raw_htmls = list(toc_cfg.get("items_html") or []) if isinstance(toc_cfg, dict) else []
    ovs = (toc_cfg.get("box_overrides") or {}) if isinstance(toc_cfg, dict) else {}
    toc_layout = str((toc_cfg.get("toc_layout") if isinstance(toc_cfg, dict) else None) or "auto")
    toc_order = str((toc_cfg.get("toc_order") if isinstance(toc_cfg, dict) else None) or "row")

    active_entries: List[Tuple[int, str, str]] = []
    max_len = max(len(raw_items), len(raw_htmls))
    for i in range(max_len):
        tv = str(raw_items[i]).strip() if i < len(raw_items) else ""
        hv = str(raw_htmls[i]).strip() if i < len(raw_htmls) else ""
        if tv or hv:
            active_entries.append((i, tv, hv))
        if len(active_entries) >= 8:
            break

    discovered = discover_toc_groups(slide, sw_cm, sh_cm)

    if discovered:
        if not active_entries:
            for grp in discovered:
                for k in ("icon", "num", "text"):
                    if grp[k] is not None:
                        grp[k]._element.getparent().remove(grp[k]._element)
            return

        _, grid = compute_toc_grid_cm([x[1] for x in active_entries], toc_layout=toc_layout, toc_order=toc_order)

        # Compute max shape id on slide for safe cloning
        max_sp_id = 100
        for el in slide._element.iter():
            if el.tag.endswith("}cNvPr"):
                try:
                    max_sp_id = max(max_sp_id, int(el.get("id") or 0))
                except ValueError:
                    pass

        proto = discovered[0]
        assigned: List[Dict[str, Any]] = []
        for gi in range(len(active_entries)):
            if gi < len(discovered):
                assigned.append(discovered[gi])
            else:
                new_grp: Dict[str, Any] = {
                    "icon": None,
                    "num": None,
                    "text": None,
                    "num_inside_icon": proto["num_inside_icon"],
                }
                if proto["icon"] is not None:
                    max_sp_id += 1
                    new_grp["icon"] = _clone_shape_on_slide(slide, proto["icon"], max_sp_id, f"TOC_Icon_Ext_{gi + 1}")
                if proto["num"] is not None:
                    max_sp_id += 1
                    new_grp["num"] = _clone_shape_on_slide(slide, proto["num"], max_sp_id, f"TOC_Num_Ext_{gi + 1}")
                max_sp_id += 1
                new_grp["text"] = _clone_shape_on_slide(slide, proto["text"], max_sp_id, f"TOC_Text_Ext_{gi + 1}")
                assigned.append(new_grp)

        # Remove unused excess prototype groups when active items < template count
        for gi in range(len(active_entries), len(discovered)):
            for k in ("icon", "num", "text"):
                sh = discovered[gi][k]
                if sh is not None and sh._element.getparent() is not None:
                    sh._element.getparent().remove(sh._element)

        for gi, (orig_idx, txt_val, html_val) in enumerate(active_entries):
            spec = grid[gi]
            grp = assigned[gi]
            ov = ovs.get(f"toc_{gi}") or ovs.get(f"toc_{orig_idx}")

            ring = spec["ring"]
            rx, ry = spec["rx"], spec["ry"]
            tx, tw = spec["tx"], spec["tw"]
            fpt = ov_font_pt(ov) or spec["fpt"]
            num_pt = spec["num_pt"]

            if isinstance(ov, dict):
                if ov.get("x") is not None:
                    rx = float(ov["x"]) / 100.0 * sw_cm
                if ov.get("y") is not None:
                    ry = float(ov["y"]) / 100.0 * sh_cm
                tx = rx + ring + spec["gap"]
                if ov.get("w") is not None:
                    tw = max(2.5, float(ov["w"]) / 100.0 * sw_cm - (ring + spec["gap"]))

            ico_sh = grp["icon"]
            nm_sh = grp["num"]
            tx_sh = grp["text"]

            if ico_sh is not None:
                ico_sh.left = Cm(rx)
                ico_sh.top = Cm(ry)
                ico_sh.width = Cm(ring)
                ico_sh.height = Cm(ring)
                if grp["num_inside_icon"] and ico_sh.has_text_frame:
                    ico_sh.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
                    replace_text_preserving_style(
                        ico_sh,
                        spec["num"],
                        theme=theme,
                        font_pt_override=num_pt,
                        fallback_pt=num_pt,
                        fallback_bold=True,
                        fallback_color=theme.primary_deep,
                    )

            if nm_sh is not None:
                nm_sh.left = Cm(rx - 0.20)
                nm_sh.top = Cm(ry)
                nm_sh.width = Cm(ring + 0.40)
                nm_sh.height = Cm(ring)
                if nm_sh.has_text_frame:
                    nm_sh.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
                    nm_sh.text_frame.margin_left = Cm(0.02)
                    nm_sh.text_frame.margin_right = Cm(0.02)
                    nm_sh.text_frame.margin_top = Cm(0.02)
                    nm_sh.text_frame.margin_bottom = Cm(0.02)
                    replace_text_preserving_style(
                        nm_sh,
                        spec["num"],
                        theme=theme,
                        font_pt_override=num_pt,
                        fallback_pt=num_pt,
                        fallback_bold=True,
                        fallback_color=theme.primary_deep,
                    )

            tx_h = max(ring, float(ov["h"]) / 100.0 * sh_cm) if (isinstance(ov, dict) and ov.get("h") is not None) else ring
            tx_sh.left = Cm(tx)
            tx_sh.top = Cm(ry)
            tx_sh.width = Cm(tw)
            tx_sh.height = Cm(tx_h)
            if tx_sh.has_text_frame:
                tx_sh.text_frame.word_wrap = True
                tx_sh.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
                tx_sh.text_frame.margin_left = Cm(0.04)
                tx_sh.text_frame.margin_right = Cm(0.04)
                tx_sh.text_frame.margin_top = Cm(0.02)
                tx_sh.text_frame.margin_bottom = Cm(0.02)
                align_ov = css_to_align(ov.get("align"), None) if isinstance(ov, dict) and ov.get("align") else None
                replace_text_preserving_style(
                    tx_sh,
                    txt_val,
                    theme=theme,
                    font_pt_override=fpt,
                    rich_html=html_val or None,
                    align_override=align_ov,
                    fallback_pt=fpt,
                    fallback_bold=False,
                    fallback_color=theme.black,
                )
        return

    # Graceful fallback when template TOC slide has no recognizable repeating icon group
    clean_items = [x[1] for x in active_entries] or ["核心指标总览", "趋势与复盘"]
    _, grid = compute_toc_grid_cm(clean_items, toc_layout=toc_layout, toc_order=toc_order)
    for gi, spec in enumerate(grid):
        add_auto_pill(
            slide,
            spec["rx"],
            spec["ry"] + (spec["ring"] - 0.95) / 2.0,
            spec["num"],
            theme=theme,
            fill=theme.primary_main,
            text_color=theme.white,
            size_pt=max(14.0, spec["num_pt"] * 0.65),
            min_w_cm=spec["ring"],
        )
        add_textbox(
            slide,
            spec["tx"],
            spec["ry"],
            spec["tw"],
            spec["ring"],
            clean_items[gi],
            theme=theme,
            size_pt=spec["fpt"],
            bold=False,
            color=theme.text,
            valign=MSO_ANCHOR.MIDDLE,
        )


def prepare_content_slide(
    slide,
    title: str,
    subtitle: Optional[str] = None,
    *,
    theme: RenderTheme,
    title_html: Optional[str] = None,
    subtitle_html: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    hide_header: bool = False,
    hide_title: bool = False,
    hide_subtitle: bool = False,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
) -> float:
    """Prepare a content slide header, prevent xfrm cx=0 collapse, and return safe body_top_cm."""
    ovs = overrides or {}
    eff_hide_title = bool(hide_header or hide_title)
    eff_hide_sub = bool(hide_header or hide_subtitle)

    title_ph = None
    for sh in list(slide.shapes):
        if not eff_hide_title and sh.is_placeholder and sh.placeholder_format.idx == 0:
            title_ph = sh
        else:
            sh._element.getparent().remove(sh._element)

    if eff_hide_title and eff_hide_sub:
        return 1.45

    t_ov = ovs.get("title")
    t_pt = ov_font_pt(t_ov) or 24.0
    t_src = "" if eff_hide_title else (clean_placeholder_text(title_html) or clean_placeholder_text(title))
    t_align = css_to_align(t_ov.get("align"), PP_ALIGN.LEFT) if isinstance(t_ov, dict) else PP_ALIGN.LEFT

    # Guard against python-pptx xfrm cx="0" bug on reused layout placeholders:
    # always ensure explicit non-zero left/top/width/height when modifying title_ph.
    def_tx, def_ty, def_tw, def_th = 1.30, 0.36, 28.50, 1.44
    est_th = max(def_th, min(3.40, est_rich_height_cm(t_src or "标题", def_tw, t_pt, line_spacing=1.18, pad_v=0.22)))
    t_bottom = 1.15 if eff_hide_title else (def_ty + est_th)

    if t_src:
        if title_ph is not None:
            # Explicitly materialize xfrm coordinates before applying overrides
            if title_ph.width.cm <= 0.5 or title_ph.height.cm <= 0.3:
                title_ph.left, title_ph.top, title_ph.width, title_ph.height = Cm(def_tx), Cm(def_ty), Cm(def_tw), Cm(est_th)
            else:
                title_ph.left = title_ph.left
                title_ph.top = title_ph.top
                title_ph.width = title_ph.width
                title_ph.height = Cm(max(title_ph.height.cm, est_th))
            title_ph.text_frame.word_wrap = True
            title_ph.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
            write_rich_html_into_tf(
                title_ph.text_frame,
                t_src,
                theme=theme,
                default_pt=t_pt,
                default_color=theme.black,
                default_bold=True,
                align=t_align,
                line_spacing=1.18,
                space_after_pt=1.0,
                indent_exempt=True,
            )
            apply_box_override(title_ph, t_ov, sw_cm, sh_cm)
            t_bottom = title_ph.top.cm + title_ph.height.cm
        else:
            tb = add_rich_html_textbox(
                slide,
                def_tx,
                def_ty,
                def_tw,
                est_th,
                t_src,
                theme=theme,
                default_pt=t_pt,
                default_color=theme.black,
                default_bold=True,
                align=t_align,
                valign=MSO_ANCHOR.MIDDLE,
                line_spacing=1.18,
                space_after_pt=1.0,
                indent_exempt=True,
            )
            apply_box_override(tb, t_ov, sw_cm, sh_cm)
            t_bottom = tb.top.cm + tb.height.cm
    elif title_ph is not None:
        title_ph._element.getparent().remove(title_ph._element)
        t_bottom = 1.45 if eff_hide_title else 2.00

    body_top = max(1.45 if eff_hide_title else 2.35, t_bottom + 0.30)

    s_src = "" if eff_hide_sub else (clean_placeholder_text(subtitle_html) or clean_placeholder_text(subtitle))
    if s_src:
        s_ov = ovs.get("subtitle")
        s_pt = ov_font_pt(s_ov) or 14.5
        s_align = css_to_align(s_ov.get("align"), PP_ALIGN.LEFT) if isinstance(s_ov, dict) else PP_ALIGN.LEFT
        s_y = max(1.30 if eff_hide_title else 2.36, t_bottom + 0.20)
        est_sh = max(0.82, min(2.40, est_rich_height_cm(s_src, 30.8, s_pt, line_spacing=1.20, pad_v=0.16)))
        sb = add_rich_html_textbox(
            slide,
            1.30,
            s_y,
            30.8,
            est_sh,
            s_src,
            theme=theme,
            default_pt=s_pt,
            default_color=theme.primary_main,
            default_bold=True,
            align=s_align,
            valign=MSO_ANCHOR.MIDDLE,
            line_spacing=1.20,
            space_after_pt=1.0,
            indent_exempt=True,
        )
        apply_box_override(sb, s_ov, sw_cm, sh_cm)
        body_top = max(body_top, sb.top.cm + sb.height.cm + 0.24)

    if eff_hide_sub or eff_hide_title:
        return max(1.45, min(6.20, body_top))
    return max(3.40, min(6.20, body_top))
