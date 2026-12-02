#!/usr/bin/env python3
"""Generate 2 MIT-licensed, 100% neutral corporate 16:9 .pptx master templates.

Templates generated into data/templates/:
1. corporate_slate_16x9.pptx    — Executive Slate Blue (circle TOC badges)
2. modern_terracotta_16x9.pptx  — Modern Terracotta (rounded-rect TOC badges)

Each template contains:
- Patched ppt/theme/theme1.xml matching its primary brand palette
- 4 cleanly structured slide layouts (Cover, Agenda/TOC, Content, Ending) with
  crisp 1920x1080 embedded p:bg background images (OOXML schema compliant)
- 4 sample slides (Cover, TOC with 4 spatially clusterable icon+num+title groups,
  Content slide with positioned title placeholder, Ending slide)
"""
from __future__ import annotations

import io
import zipfile
from pathlib import Path
from typing import Dict, Tuple

from lxml import etree
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import qn
from pptx.util import Cm, Pt

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT_DIR = ROOT / "data" / "templates"

SLIDE_W_CM = 33.8667
SLIDE_H_CM = 19.05
BG_W, BG_H = 1920, 1080


def _hex_rgb(hx: str) -> Tuple[int, int, int]:
    h = hx.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _rgb_color(hx: str) -> RGBColor:
    r, g, b = _hex_rgb(hx)
    return RGBColor(r, g, b)


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/STHeiti Medium.ttc" if bold else "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc" if bold else "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    ]
    for path in candidates:
        if Path(path).is_file():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _set_run_font_ea(run, size_pt: float, bold: bool, color: RGBColor, font_name: str = "SimHei") -> None:
    run.font.name = font_name
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.color.rgb = color
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = parse_xml(
                f'<{tag} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" typeface="{font_name}"/>'
            )
            rPr.append(el)
        else:
            el.set("typeface", font_name)


def _attach_bg_image(slide_layout, png_bytes: bytes) -> None:
    """Attach a crisp PNG image as OOXML <p:bg> on a SlideLayout (schema-compliant)."""
    _, rId = slide_layout.part.get_or_add_image_part(io.BytesIO(png_bytes))
    cSld = slide_layout._element.find(qn("p:cSld"))
    old_bg = cSld.find(qn("p:bg"))
    if old_bg is not None:
        cSld.remove(old_bg)
    bg_xml = parse_xml(
        f'<p:bg xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
        f'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        f'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<p:bgPr>'
        f'<a:blipFill dpi="0" rotWithShape="1">'
        f'<a:blip r:embed="{rId}"/>'
        f'<a:stretch><a:fillRect/></a:stretch>'
        f'</a:blipFill>'
        f'<a:effectLst/>'
        f'</p:bgPr>'
        f'</p:bg>'
    )
    # Per CT_CommonSlideData, p:bg must precede p:spTree
    cSld.insert(0, bg_xml)


def _make_bg_images(spec: Dict[str, str]) -> Dict[str, bytes]:
    """Render 4 crisp 1920x1080 master backgrounds (cover/toc/content/ending) as PNG bytes."""
    pri = "#" + spec["accent1"].lstrip("#")
    deep = "#" + spec["accent2"].lstrip("#")
    dark = "#" + spec["dark_panel"].lstrip("#")
    soft = "#" + spec["soft_tint"].lstrip("#")
    pale = "#" + spec["pale_line"].lstrip("#")
    style = spec["bg_style"]

    out: Dict[str, bytes] = {}

    # 1. COVER
    im = Image.new("RGB", (BG_W, BG_H), "#FFFFFF")
    d = ImageDraw.Draw(im)
    if style == "slate":
        # Left architectural deep slate-blue panel with angled edge
        d.polygon([(0, 0), (650, 0), (540, BG_H), (0, BG_H)], fill=dark)
        d.polygon([(590, 0), (656, 0), (546, BG_H), (480, BG_H)], fill=pri)
        # Subtle geometric accent lines on left panel
        for i in range(6):
            y0 = 140 + i * 150
            d.line([(60, y0), (380 - i * 24, y0)], fill=deep, width=3)
        # Bottom right accent rule
        d.rectangle([546, BG_H - 18, BG_W, BG_H], fill=pri)
        # Minimalist neutral emblem top-left
        d.rounded_rectangle([76, 74, 134, 132], radius=10, fill=pri)
        d.rounded_rectangle([148, 86, 174, 112], radius=5, fill="#93C5FD")
    else:
        # Warm editorial terracotta layout: clean left vertical accent band + warm top panel
        d.rectangle([0, 0, 116, BG_H], fill=pri)
        d.rectangle([116, 0, 140, BG_H], fill=soft)
        # Subtle warm architectural blocks at bottom-left
        d.rectangle([140, BG_H - 220, 620, BG_H], fill=soft)
        d.rectangle([140, BG_H - 18, BG_W, BG_H], fill=dark)
        d.rounded_rectangle([192, 76, 250, 134], radius=12, fill=dark)
        d.rounded_rectangle([264, 90, 290, 116], radius=6, fill=pri)

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    out["cover"] = buf.getvalue()

    # 2. TOC / AGENDA
    im = Image.new("RGB", (BG_W, BG_H), "#FFFFFF")
    d = ImageDraw.Draw(im)
    if style == "slate":
        d.rectangle([0, 0, 32, BG_H], fill=dark)
        d.rectangle([32, 0, 44, BG_H], fill=pri)
    else:
        d.rectangle([0, 0, 36, BG_H], fill=pri)
        d.rectangle([36, 0, 50, BG_H], fill=soft)
    # Clean top-left Agenda header visual
    d.text((120, 96), "CONTENTS", font=_load_font(26, bold=True), fill=pri)
    d.text((120, 132), "目录", font=_load_font(56, bold=True), fill="#18181B")
    d.rectangle([120, 214, 240, 222], fill=pri)
    d.line([(120, 222), (BG_W - 100, 222)], fill=pale, width=2)
    d.rectangle([0, BG_H - 14, BG_W, BG_H], fill=pri)

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    out["toc"] = buf.getvalue()

    # 3. CONTENT (Clean master canvas with subtle header bar & footer line)
    im = Image.new("RGB", (BG_W, BG_H), "#FFFFFF")
    d = ImageDraw.Draw(im)
    # Top header band (top 11.2% => ~121px)
    d.rectangle([0, 0, BG_W, 118], fill="#FAFBFC" if style == "slate" else "#FDFBF9")
    d.rectangle([0, 118, BG_W, 123], fill=pri)
    # Left small vertical accent bar in header
    d.rectangle([42, 34, 54, 88], fill=pri)
    # Minimalist neutral geometric brand mark top-right (non-specific)
    d.rounded_rectangle([BG_W - 122, 38, BG_W - 76, 84], radius=8, fill=soft, outline=pri, width=3)
    d.rectangle([BG_W - 106, 52, BG_W - 92, 70], fill=pri)
    # Subtle footer line
    d.rectangle([0, BG_H - 12, BG_W, BG_H], fill=pri)

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    out["content"] = buf.getvalue()

    # 4. ENDING
    im = Image.new("RGB", (BG_W, BG_H), dark)
    d = ImageDraw.Draw(im)
    if style == "slate":
        d.polygon([(0, 0), (260, 0), (140, BG_H), (0, BG_H)], fill=pri)
        d.polygon([(BG_W - 180, 0), (BG_W, 0), (BG_W, BG_H), (BG_W - 300, BG_H)], fill=deep)
    else:
        d.rectangle([0, 0, BG_W, 24], fill=pri)
        d.rectangle([0, BG_H - 24, BG_W, BG_H], fill=pri)
        d.rectangle([0, 0, 56, BG_H], fill=pri)

    f_big = _load_font(86, bold=True)
    f_sub = _load_font(34, bold=False)
    t1 = "THANK YOU"
    t2 = "感谢聆听  ·  敬请指正"
    bb1 = d.textbbox((0, 0), t1, font=f_big)
    bb2 = d.textbbox((0, 0), t2, font=f_sub)
    d.text(((BG_W - (bb1[2] - bb1[0])) / 2, 405), t1, font=f_big, fill="#FFFFFF")
    d.rectangle([(BG_W - 140) // 2, 524, (BG_W + 140) // 2, 532], fill=pri)
    d.text(((BG_W - (bb2[2] - bb2[0])) / 2, 566), t2, font=f_sub, fill="#E2E8F0")

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    out["ending"] = buf.getvalue()

    return out


def _patch_theme_xml(pptx_path: Path, clr_map: Dict[str, str]) -> None:
    """Patch ppt/theme/theme1.xml <a:clrScheme> inside the saved .pptx zip."""
    with zipfile.ZipFile(pptx_path, "r") as zin:
        items = {name: zin.read(name) for name in zin.namelist()}

    theme_key = "ppt/theme/theme1.xml"
    if theme_key in items:
        root = etree.fromstring(items[theme_key])
        ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        clr_scheme = root.find(".//a:clrScheme", ns)
        if clr_scheme is not None:
            clr_scheme.set("name", clr_map.get("scheme_name", "PPTXWorkbench"))
            for slot in ("dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"):
                val = clr_map.get(slot)
                if not val:
                    continue
                node = clr_scheme.find(f"a:{slot}", ns)
                if node is None:
                    continue
                for child in list(node):
                    node.remove(child)
                srgb = etree.SubElement(node, qn("a:srgbClr"))
                srgb.set("val", val.lstrip("#").upper())
        items[theme_key] = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)

    with zipfile.ZipFile(pptx_path, "w", compression=zipfile.ZIP_DEFLATED) as zout:
        for name, data in items.items():
            zout.writestr(name, data)


def _clear_layout_placeholders(layout, keep_title: bool = False) -> None:
    for sh in list(layout.shapes):
        if keep_title and sh.is_placeholder and sh.placeholder_format.idx == 0:
            sh.left = Cm(1.30)
            sh.top = Cm(0.38)
            sh.width = Cm(28.50)
            sh.height = Cm(1.42)
            continue
        sh._element.getparent().remove(sh._element)


def _build_template(out_path: Path, spec: Dict[str, str]) -> Path:
    prs = Presentation()
    prs.slide_width = Cm(SLIDE_W_CM)
    prs.slide_height = Cm(SLIDE_H_CM)

    bgs = _make_bg_images(spec)

    # Configure layouts 0..3 cleanly
    lay_cover = prs.slide_layouts[0]
    lay_toc = prs.slide_layouts[1]
    lay_content = prs.slide_layouts[2]
    lay_ending = prs.slide_layouts[3]

    lay_cover.name = "Title Slide / 封面"
    lay_toc.name = "Agenda / 目录"
    lay_content.name = "Title and Content / 正文"
    lay_ending.name = "Ending / 封底"

    _clear_layout_placeholders(lay_cover, keep_title=False)
    _clear_layout_placeholders(lay_toc, keep_title=False)
    _clear_layout_placeholders(lay_content, keep_title=True)
    _clear_layout_placeholders(lay_ending, keep_title=False)

    _attach_bg_image(lay_cover, bgs["cover"])
    _attach_bg_image(lay_toc, bgs["toc"])
    _attach_bg_image(lay_content, bgs["content"])
    _attach_bg_image(lay_ending, bgs["ending"])

    pri_c = _rgb_color(spec["accent1"])
    deep_c = _rgb_color(spec["accent2"])
    soft_c = _rgb_color(spec["soft_tint"])
    ink_c = _rgb_color("#18181B")
    sub_c = _rgb_color("#52525B")

    # ---- Slide 0: Cover ----
    sl_cover = prs.slides.add_slide(lay_cover)
    if spec["bg_style"] == "slate":
        tx, tw, align = 12.20, 19.60, PP_ALIGN.RIGHT
        px, pw, palign = 19.80, 12.00, PP_ALIGN.RIGHT
    else:
        tx, tw, align = 4.20, 26.80, PP_ALIGN.LEFT
        px, pw, palign = 4.20, 14.00, PP_ALIGN.LEFT

    tb_t = sl_cover.shapes.add_textbox(Cm(tx), Cm(5.40), Cm(tw), Cm(3.60))
    tb_t.name = "Cover Title"
    tf = tb_t.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = "工作汇报"
    _set_run_font_ea(r, 44.0, True, ink_c)

    tb_p = sl_cover.shapes.add_textbox(Cm(px), Cm(9.80), Cm(pw), Cm(1.40))
    tb_p.name = "Cover Presenter"
    tf = tb_p.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = palign
    r = p.add_run()
    r.text = "汇报人：团队名称"
    _set_run_font_ea(r, 18.0, False, sub_c)

    tb_d = sl_cover.shapes.add_textbox(Cm(px), Cm(11.40), Cm(pw), Cm(1.20))
    tb_d.name = "Cover Date"
    tf = tb_d.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    p = tf.paragraphs[0]
    p.alignment = palign
    r = p.add_run()
    r.text = "日期：2026-01-01"
    _set_run_font_ea(r, 18.0, False, sub_c)

    # ---- Slide 1: TOC (4 spatially clusterable icon + num + title groups) ----
    sl_toc = prs.slides.add_slide(lay_toc)
    toc_titles = ["核心指标总览", "业务趋势分析", "项目推进复盘", "下阶段行动计划"]
    col_xs = [5.80, 18.80]
    row_ys = [6.30, 10.60]
    ring = 2.05
    for idx, title in enumerate(toc_titles):
        cx = col_xs[idx % 2]
        cy = row_ys[idx // 2]

        # Icon badge shape (OVAL for slate, ROUNDED_RECTANGLE for terracotta)
        if spec["bg_style"] == "slate":
            badge = sl_toc.shapes.add_shape(MSO_SHAPE.OVAL, Cm(cx), Cm(cy), Cm(ring), Cm(ring))
            badge.fill.solid()
            badge.fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            badge.line.color.rgb = pri_c
            badge.line.width = Pt(2.0)
        else:
            badge = sl_toc.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Cm(cx), Cm(cy), Cm(ring), Cm(ring))
            if len(badge.adjustments) > 0:
                badge.adjustments[0] = 0.24
            badge.fill.solid()
            badge.fill.fore_color.rgb = soft_c
            badge.line.color.rgb = pri_c
            badge.line.width = Pt(1.75)
        badge.shadow.inherit = False
        badge.name = f"TOC Icon {idx + 1}"

        # Index number textbox centered on badge
        tb_num = sl_toc.shapes.add_textbox(Cm(cx - 0.15), Cm(cy), Cm(ring + 0.30), Cm(ring))
        tb_num.name = f"TOC Num {idx + 1}"
        tfn = tb_num.text_frame
        tfn.vertical_anchor = MSO_ANCHOR.MIDDLE
        pn = tfn.paragraphs[0]
        pn.alignment = PP_ALIGN.CENTER
        rn = pn.add_run()
        rn.text = f"0{idx + 1}"
        _set_run_font_ea(rn, 28.0, True, deep_c)

        # Title textbox right of badge
        tb_txt = sl_toc.shapes.add_textbox(Cm(cx + ring + 0.65), Cm(cy), Cm(9.50), Cm(ring))
        tb_txt.name = f"TOC Title {idx + 1}"
        tft = tb_txt.text_frame
        tft.word_wrap = True
        tft.vertical_anchor = MSO_ANCHOR.MIDDLE
        pt = tft.paragraphs[0]
        pt.alignment = PP_ALIGN.LEFT
        rt = pt.add_run()
        rt.text = title
        _set_run_font_ea(rt, 28.0, False, ink_c)

    # ---- Slide 2: Content ----
    sl_content = prs.slides.add_slide(lay_content)
    for sh in sl_content.shapes:
        if sh.is_placeholder and sh.placeholder_format.idx == 0:
            p = sh.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            r = p.add_run()
            r.text = "正文页面标题"
            _set_run_font_ea(r, 24.0, True, ink_c)

    # ---- Slide 3: Ending ----
    prs.slides.add_slide(lay_ending)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(out_path))
    _patch_theme_xml(out_path, spec)
    return out_path


BUILTIN_SPECS = [
    {
        "filename": "corporate_slate_16x9.pptx",
        "id": "builtin_corporate_slate",
        "name": "Corporate Slate（商务深蓝 16:9）",
        "description": "MIT 中性商务深蓝母版，适合咨询、运营与管理层季度复盘（圆形目录图标）。",
        "bg_style": "slate",
        "scheme_name": "CorporateSlate",
        "dk1": "18181B",
        "lt1": "FFFFFF",
        "dk2": "0F172A",
        "lt2": "F8FAFC",
        "accent1": "2563EB",
        "accent2": "1D4ED8",
        "accent3": "475569",
        "accent4": "60A5FA",
        "accent5": "334155",
        "accent6": "94A3B8",
        "dark_panel": "#0F172A",
        "soft_tint": "#EFF6FF",
        "pale_line": "#DBEAFE",
    },
    {
        "filename": "modern_terracotta_16x9.pptx",
        "id": "builtin_modern_terracotta",
        "name": "Modern Terracotta（暖陶现代 16:9）",
        "description": "MIT 中性暖陶现代母版，适合工程、制造、品控与项目复盘（圆角徽章目录图标）。",
        "bg_style": "terracotta",
        "scheme_name": "ModernTerracotta",
        "dk1": "1C1917",
        "lt1": "FFFFFF",
        "dk2": "292524",
        "lt2": "FAF8F5",
        "accent1": "D96B27",
        "accent2": "B85014",
        "accent3": "44403C",
        "accent4": "E89C6B",
        "accent5": "78716C",
        "accent6": "A8A29E",
        "dark_panel": "#292524",
        "soft_tint": "#FDF3EB",
        "pale_line": "#F3D9C6",
    },
]


def generate_all_default_templates(out_dir: Path = DEFAULT_OUT_DIR) -> list[Path]:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    generated: list[Path] = []
    for spec in BUILTIN_SPECS:
        target = out_dir / spec["filename"]
        _build_template(target, spec)
        generated.append(target)
    return generated


if __name__ == "__main__":
    paths = generate_all_default_templates()
    for p in paths:
        print(f"Generated MIT template: {p} ({p.stat().st_size / 1024:.1f} KB)")
