"""Whitelist HTML rich-text parser, WPS height estimator, and multi-run OOXML writer."""
from __future__ import annotations

import re
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Cm

from backend.engine.primitives import (
    add_rect,
    clamp_font_pt,
    clean_placeholder_text,
    css_to_align,
    css_to_valign,
    parse_hex_rgb,
    parse_hex_str,
    set_run_font,
)
from backend.engine.theme import RenderTheme
from backend.engine.typography import apply_para_typography, resolve_typography

# Run tuple: (text, font_pt, bold, color_rgb, italic, underline, highlight_hex)
RichRun = Tuple[str, float, bool, RGBColor, bool, bool, Optional[str]]


def parse_rich_html(
    html_or_text: str,
    *,
    default_pt: float = 12.0,
    default_color: Optional[RGBColor] = None,
    default_bold: bool = False,
    default_italic: bool = False,
    default_underline: bool = False,
) -> List[List[RichRun]]:
    """Parse whitelist rich HTML into native PowerPoint paragraphs of typed runs."""
    def_col = default_color if default_color is not None else RGBColor(0x26, 0x26, 0x26)
    raw = str(html_or_text or "")
    if not raw:
        return [[("", default_pt, default_bold, def_col, default_italic, default_underline, None)]]
    if "<" not in raw and "&" not in raw:
        lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        return [[(ln, default_pt, default_bold, def_col, default_italic, default_underline, None)] for ln in lines]

    class _RichParser(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.paras: List[List[RichRun]] = [[]]
            self.stack: List[Tuple[str, float, bool, RGBColor, bool, bool, Optional[str]]] = [
                ("root", default_pt, default_bold, def_col, default_italic, default_underline, None)
            ]

        def _cur(self):
            _, pt, bd, col, it, ul, hl = self.stack[-1]
            return pt, bd, col, it, ul, hl

        def handle_starttag(self, tag: str, attrs):
            t = tag.lower()
            ad = {k.lower(): (v or "") for k, v in attrs}
            if t == "br":
                self.paras.append([])
                return
            if t in ("div", "p", "li"):
                if self.paras[-1]:
                    self.paras.append([])
            pt, bd, col, it, ul, hl = self._cur()
            if t in ("b", "strong"):
                bd = True
            elif t in ("i", "em"):
                it = True
            elif t == "u":
                ul = True
            elif t == "mark":
                hl = hl or "FFF3B0"

            if "data-pt" in ad:
                pt = clamp_font_pt(ad["data-pt"], pt, 8.0, 72.0)
            if "data-color" in ad:
                col = parse_hex_rgb(ad["data-color"], col)
            if "data-bg" in ad:
                hl = parse_hex_str(ad["data-bg"])
            if t == "font" and "color" in ad:
                col = parse_hex_rgb(ad["color"], col)

            sty = ad.get("style", "")
            if sty:
                for decl in sty.split(";"):
                    if ":" not in decl:
                        continue
                    k, v = decl.split(":", 1)
                    k, v = k.strip().lower(), v.strip().lower()
                    if k == "color":
                        col = parse_hex_rgb(v, col)
                    elif k in ("background-color", "background") and "data-bg" not in ad:
                        parsed_bg = parse_hex_str(v)
                        if parsed_bg:
                            hl = parsed_bg
                    elif k == "font-weight":
                        if v in ("bold", "bolder") or (v.isdigit() and int(v) >= 600):
                            bd = True
                        elif v in ("normal", "400", "500"):
                            bd = False
                    elif k == "font-style":
                        if "italic" in v or "oblique" in v:
                            it = True
                        elif v == "normal":
                            it = False
                    elif k in ("text-decoration", "text-decoration-line"):
                        if "underline" in v:
                            ul = True
                        elif v == "none":
                            ul = False
                    elif k == "font-size" and "data-pt" not in ad:
                        mpt = re.match(r"^([\d.]+)\s*pt$", v)
                        if mpt:
                            pt = clamp_font_pt(mpt.group(1), pt, 8.0, 72.0)
            self.stack.append((t, pt, bd, col, it, ul, hl))

        def handle_endtag(self, tag: str):
            t = tag.lower()
            if t == "br":
                return
            for i in range(len(self.stack) - 1, 0, -1):
                if self.stack[i][0] == t:
                    self.stack.pop(i)
                    break

        def handle_data(self, data: str):
            if not data:
                return
            pt, bd, col, it, ul, hl = self._cur()
            parts = data.replace("\r\n", "\n").replace("\r", "\n").split("\n")
            for pi, seg in enumerate(parts):
                if pi > 0:
                    self.paras.append([])
                if seg:
                    self.paras[-1].append((seg, pt, bd, col, it, ul, hl))

    parser = _RichParser()
    parser.feed(raw)
    parser.close()
    while len(parser.paras) > 1 and not parser.paras[-1]:
        parser.paras.pop()
    return parser.paras or [[("", default_pt, default_bold, def_col, default_italic, default_underline, None)]]


def has_explicit_rich_markup(html_str: Optional[str]) -> bool:
    rh = str(html_str or "")
    if not rh:
        return False
    return any(
        tok in rh
        for tok in (
            "data-color=",
            "data-pt=",
            "data-bg=",
            "<b>",
            "<strong>",
            "<i>",
            "<em>",
            "<u>",
            "<mark",
            "font-weight:",
            "font-style:",
            "text-decoration:",
            "background-color:",
        )
    )


def est_rich_height_cm(
    html_or_text: str,
    width_cm: float,
    default_pt: float,
    *,
    line_spacing: float = 1.28,
    pad_v: float = 0.28,
    space_after_pt: float = 2.5,
    indent_em: float = 0.0,
) -> float:
    """Estimate multiline rich-text box height in cm (1.15x WPS safety margin, matches frontend geometry.js)."""
    paras = parse_rich_html(html_or_text, default_pt=default_pt)
    usable_w = max(1.2, width_cm - 0.16)
    ind_cm = max(0.0, float(indent_em)) * (default_pt * 0.03528)
    total_h = 0.0
    for pi, runs in enumerate(paras):
        if pi > 0 and space_after_pt:
            total_h += space_after_pt * 0.03528
        if not runs or all(not r[0] for r in runs):
            total_h += default_pt * 0.03528 * line_spacing * 1.12
            continue
        cur_w = min(usable_w * 0.5, ind_cm)
        line_max_pt = default_pt
        for txt, pt, _, _, _, _, _ in runs:
            c_cm = pt * 0.03528 * 1.15
            for ch in txt:
                cw = c_cm if ord(ch) > 127 else c_cm * 0.58
                if cur_w + cw > usable_w and cur_w > 0:
                    total_h += line_max_pt * 0.03528 * line_spacing * 1.12
                    cur_w = cw
                    line_max_pt = pt
                else:
                    cur_w += cw
                    if pt > line_max_pt:
                        line_max_pt = pt
        total_h += line_max_pt * 0.03528 * line_spacing * 1.12
    return total_h + pad_v


def write_rich_html_into_tf(
    tf,
    html_or_text: str,
    *,
    theme: RenderTheme,
    default_pt: float,
    default_color: Optional[RGBColor] = None,
    default_bold: bool = False,
    align=None,
    line_spacing: float = 1.24,
    space_after_pt: float = 2.0,
    indent_em: float = 0.0,
    indent_exempt: bool = False,
) -> None:
    """Write parsed rich runs into an existing text_frame."""
    orig_align = align
    if orig_align is None and tf.paragraphs:
        orig_align = tf.paragraphs[0].alignment
    def_col = default_color if default_color is not None else theme.text
    paras = parse_rich_html(
        html_or_text,
        default_pt=default_pt,
        default_color=def_col,
        default_bold=default_bold,
    )
    tf.clear()
    for pi, runs in enumerate(paras):
        p = tf.paragraphs[0] if pi == 0 else tf.add_paragraph()
        if orig_align is not None:
            p.alignment = orig_align
        eff_exempt = indent_exempt or (orig_align in (PP_ALIGN.CENTER, PP_ALIGN.RIGHT))
        apply_para_typography(
            p,
            default_pt,
            line_spacing=line_spacing,
            indent_em=indent_em,
            space_after_pt=space_after_pt if pi < len(paras) - 1 else 0.0,
            exempt=eff_exempt,
        )
        if not runs:
            r = p.add_run()
            r.text = ""
            set_run_font(r, size_pt=default_pt, bold=default_bold, color=def_col, font_name=theme.font_name)
        else:
            for seg, pt, bd, col, it, ul, hl in runs:
                r = p.add_run()
                r.text = seg
                set_run_font(
                    r,
                    size_pt=pt,
                    bold=bd,
                    color=col,
                    font_name=theme.font_name,
                    italic=it,
                    underline=ul,
                    highlight_hex=hl,
                )


def add_rich_html_textbox(
    slide,
    l: float,
    t: float,
    w: float,
    h: float,
    html_or_text: str,
    *,
    theme: RenderTheme,
    default_pt: float = 12.0,
    default_color: Optional[RGBColor] = None,
    default_bold: bool = False,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing: float = 1.28,
    space_after_pt: float = 2.0,
    indent_em: float = 0.0,
    indent_exempt: bool = False,
):
    sh = slide.shapes.add_textbox(Cm(l), Cm(t), Cm(max(0.8, w)), Cm(max(0.5, h)))
    tf = sh.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Cm(0.04)
    tf.margin_right = Cm(0.04)
    tf.margin_top = Cm(0.02)
    tf.margin_bottom = Cm(0.02)
    write_rich_html_into_tf(
        tf,
        html_or_text,
        theme=theme,
        default_pt=default_pt,
        default_color=default_color,
        default_bold=default_bold,
        align=align,
        line_spacing=line_spacing,
        space_after_pt=space_after_pt,
        indent_em=indent_em,
        indent_exempt=indent_exempt,
    )
    return sh


def render_extra_textboxes(
    slide,
    cfg: Dict[str, Any],
    *,
    theme: RenderTheme,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
    draft: Optional[Dict[str, Any]] = None,
) -> None:
    """Render extra/free/anchored/annotation textboxes with full WPS typography (up to 64pt)."""
    boxes = cfg.get("extra_textboxes") or []
    if not isinstance(boxes, list):
        return
    for tb in boxes:
        if not isinstance(tb, dict):
            continue
        title_html = clean_placeholder_text(tb.get("title_html"))
        title_s = clean_placeholder_text(tb.get("title"))
        body_html = clean_placeholder_text(tb.get("text_html"))
        body_s = clean_placeholder_text(tb.get("text"))
        is_annot = tb.get("role") == "data_annot" or tb.get("id") == "data_annot"
        # Skip empty data annotation boxes cleanly
        if is_annot and not (body_html or body_s):
            continue
        if not (title_html or title_s or body_html or body_s):
            continue
        try:
            x = max(0.3, min(sw_cm - 2.0, float(tb.get("x", 4.0)) / 100.0 * sw_cm))
            y = max(0.3, min(sh_cm - 1.0, float(tb.get("y", 70.0)) / 100.0 * sh_cm))
            w = max(2.2, min(sw_cm - x - 0.3, float(tb.get("w", 44.0)) / 100.0 * sw_cm))
            h = max(0.9, min(sh_cm - y - 0.3, float(tb.get("h", 20.0)) / 100.0 * sh_cm))
        except (TypeError, ValueError):
            continue

        style = str(tb.get("style") or "card")
        font_pt = clamp_font_pt(tb.get("font_pt"), 12.0, 8.0, 64.0)
        is_bold = bool(tb.get("bold", False))
        align = css_to_align(tb.get("align"), PP_ALIGN.LEFT)
        valign = css_to_valign(tb.get("valign"), MSO_ANCHOR.TOP)

        bid = f"etb:{tb.get('id', '')}"
        role = "annot" if is_annot else "etb_body"
        typo = resolve_typography(draft, cfg, bid, role, obj=tb)
        # Large display textboxes (>24pt), transparent boxes, and centered/right-aligned paragraphs are exempt from first-line indent
        indent_exempt = (
            font_pt >= 24.0
            or style == "transparent"
            or bool(tb.get("frameless"))
            or align in (PP_ALIGN.CENTER, PP_ALIGN.RIGHT)
        )

        if bool(tb.get("frameless")) or style == "transparent":
            style = "transparent"
        elif style in ("tint", "peach"):
            add_rect(slide, x, y, w, h, fill=theme.tint_bg, border=theme.tint_line, border_pt=0.85, rounded=True, radius=0.05)
        elif style == "accent_bar":
            add_rect(slide, x, y, w, h, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
            add_rect(slide, x, y, 0.12, h, fill=theme.primary_main, border=None, rounded=False)
        elif style == "card":
            add_rect(slide, x, y, w, h, fill=theme.white, border=theme.border, border_pt=0.80, rounded=True, radius=0.05)

        pad_x = 0.36 if style != "transparent" else 0.10
        pad_y = 0.18 if style != "transparent" else 0.06
        sh = slide.shapes.add_textbox(
            Cm(x + pad_x),
            Cm(y + pad_y),
            Cm(max(1.2, w - pad_x * 2)),
            Cm(max(0.6, h - pad_y * 2)),
        )
        tf = sh.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = valign
        tf.margin_left = Cm(0.04)
        tf.margin_right = Cm(0.04)
        tf.margin_top = Cm(0.02)
        tf.margin_bottom = Cm(0.02)

        first = True
        if title_html or title_s:
            t_paras = parse_rich_html(
                title_html or title_s,
                default_pt=min(64.0, font_pt + 0.5),
                default_color=theme.primary_deep,
                default_bold=True,
            )
            for tp in t_paras:
                p = tf.paragraphs[0] if first else tf.add_paragraph()
                first = False
                p.alignment = align
                apply_para_typography(p, font_pt + 0.5, line_spacing=1.24, space_after_pt=3.0, exempt=True)
                for seg, pt, bd, col, it, ul, hl in tp:
                    r = p.add_run()
                    r.text = seg
                    set_run_font(
                        r,
                        size_pt=pt,
                        bold=bd,
                        color=col,
                        font_name=theme.font_name,
                        italic=it,
                        underline=ul,
                        highlight_hex=hl,
                    )

        if body_html or body_s:
            b_paras = parse_rich_html(
                body_html or body_s,
                default_pt=font_pt,
                default_color=theme.text,
                default_bold=is_bold,
            )
            for li, bp in enumerate(b_paras):
                p = tf.paragraphs[0] if first else tf.add_paragraph()
                first = False
                p.alignment = align
                apply_para_typography(
                    p,
                    font_pt,
                    line_spacing=typo["line_spacing"],
                    indent_em=typo["indent_em"],
                    space_after_pt=typo["space_after_pt"] if li < len(b_paras) - 1 else 0.0,
                    exempt=indent_exempt,
                )
                if not bp:
                    r = p.add_run()
                    r.text = ""
                    set_run_font(r, size_pt=font_pt, bold=is_bold, color=theme.text, font_name=theme.font_name)
                else:
                    for seg, pt, bd, col, it, ul, hl in bp:
                        r = p.add_run()
                        r.text = seg
                        set_run_font(
                            r,
                            size_pt=pt,
                            bold=bd,
                            color=col,
                            font_name=theme.font_name,
                            italic=it,
                            underline=ul,
                            highlight_hex=hl,
                        )
