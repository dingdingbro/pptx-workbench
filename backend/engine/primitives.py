"""OOXML drawing primitives, East Asian tri-font enforcement, and HD image pipeline."""
from __future__ import annotations

import base64
import io
import re
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageFilter, ImageOps
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import qn
from pptx.util import Cm, Pt

from backend.config import DEFAULT_FONT_FAMILY, MAX_LOCAL_IMAGE_BYTES
from backend.engine.theme import RenderTheme

_LEGACY_PLACEHOLDERS = {
    "点击直接输入页面大标题",
    "点击直接输入二级小标题（留空则导出隐藏）",
    "点击直接填写本页数据结论、异常原因或下阶段跟进要求（支持局部改色/加粗/改字号）…",
    "双击此处输入详细讲解内容（支持 Enter 换行）…",
    "可选小标题（留空隐藏）",
    "点击输入标题",
    "点击输入正文内容",
}

_ALIGN_MAP = {
    "left": PP_ALIGN.LEFT,
    "center": PP_ALIGN.CENTER,
    "right": PP_ALIGN.RIGHT,
}

_VALIGN_MAP = {
    "top": MSO_ANCHOR.TOP,
    "middle": MSO_ANCHOR.MIDDLE,
    "bottom": MSO_ANCHOR.BOTTOM,
}


def css_to_align(val: Optional[str], default=PP_ALIGN.LEFT):
    return _ALIGN_MAP.get(str(val or "").strip().lower(), default)


def css_to_valign(val: Optional[str], default=MSO_ANCHOR.TOP):
    return _VALIGN_MAP.get(str(val or "").strip().lower(), default)


def clean_placeholder_text(val: Any) -> str:
    s = str(val or "")
    plain = re.sub(r"<[^>]+>", "", s).replace("&nbsp;", " ").strip()
    if not plain or plain in _LEGACY_PLACEHOLDERS:
        return ""
    return s


def to_num(v: Any) -> Optional[float]:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = (
        str(v)
        .strip()
        .replace(",", "")
        .replace("，", "")
        .replace("%", "")
        .replace("人", "")
        .replace("分", "")
        .replace("项", "")
        .strip()
    )
    if not s or s in ("—", "-", "/", "无", "N/A"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def fmt_num(v: Optional[float], dec: int = 1) -> str:
    if v is None:
        return "—"
    if abs(v - round(v)) < 1e-6:
        return str(int(round(v)))
    return f"{v:.{dec}f}"


def clamp_font_pt(val: Any, default_pt: float, lo: float = 8.0, hi: float = 64.0) -> float:
    try:
        v = float(val)
        if v > 0:
            return max(lo, min(hi, v))
    except (TypeError, ValueError):
        pass
    return default_pt


def parse_hex_rgb(val: Optional[str], default: RGBColor) -> RGBColor:
    if not val:
        return default
    s = str(val).strip().lower()
    m = re.match(r"^#([0-9a-f]{6})$", s)
    if m:
        hx = m.group(1)
        return RGBColor(int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))
    m3 = re.match(r"^#([0-9a-f]{3})$", s)
    if m3:
        hx = m3.group(1)
        return RGBColor(int(hx[0] * 2, 16), int(hx[1] * 2, 16), int(hx[2] * 2, 16))
    mrgb = re.match(r"^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", s)
    if mrgb:
        return RGBColor(
            min(255, int(mrgb.group(1))),
            min(255, int(mrgb.group(2))),
            min(255, int(mrgb.group(3))),
        )
    return default


def parse_hex_str(val: Optional[str]) -> Optional[str]:
    if not val:
        return None
    s = str(val).strip().lower()
    if s in ("transparent", "none", "initial", "inherit", ""):
        return None
    m = re.match(r"^#([0-9a-f]{6})$", s)
    if m:
        return m.group(1).upper()
    m3 = re.match(r"^#([0-9a-f]{3})$", s)
    if m3:
        hx = m3.group(1)
        return (hx[0] * 2 + hx[1] * 2 + hx[2] * 2).upper()
    mrgb = re.match(r"^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?", s)
    if mrgb:
        if mrgb.group(4) is not None and float(mrgb.group(4)) <= 0.01:
            return None
        return "{:02X}{:02X}{:02X}".format(
            min(255, int(mrgb.group(1))),
            min(255, int(mrgb.group(2))),
            min(255, int(mrgb.group(3))),
        )
    return None


def set_run_font(
    run,
    size_pt: float,
    bold: bool = False,
    color: Optional[RGBColor] = None,
    font_name: str = DEFAULT_FONT_FAMILY,
    italic: bool = False,
    underline: bool = False,
    highlight_hex: Optional[str] = None,
) -> None:
    """Apply font style and strictly write a:latin, a:ea, a:cs XML + optional <a:highlight>."""
    fn = str(font_name or DEFAULT_FONT_FAMILY).strip() or DEFAULT_FONT_FAMILY
    run.font.name = fn
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    if italic:
        run.font.italic = True
    if underline:
        run.font.underline = True
    if color is not None:
        run.font.color.rgb = color

    rPr = run._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = parse_xml(
                f'<{tag} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" typeface="{fn}"/>'
            )
            rPr.append(el)
        else:
            el.set("typeface", fn)

    if highlight_hex:
        hx = re.sub(r"[^0-9A-Fa-f]", "", str(highlight_hex)).upper()
        if len(hx) == 6:
            old_hl = rPr.find(qn("a:highlight"))
            if old_hl is not None:
                rPr.remove(old_hl)
            hl_el = parse_xml(
                f'<a:highlight xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                f'<a:srgbClr val="{hx}"/></a:highlight>'
            )
            # Per CT_TextCharacterProperties, a:highlight sits right after fill/effect and before font tags
            latin_el = rPr.find(qn("a:latin"))
            if latin_el is not None:
                latin_el.addprevious(hl_el)
            else:
                rPr.append(hl_el)


def force_run_font(run, font_name: str = DEFAULT_FONT_FAMILY) -> None:
    """Enforce a:latin / a:ea / a:cs on an existing run without touching its size, bold, or color."""
    fn = str(font_name or DEFAULT_FONT_FAMILY).strip() or DEFAULT_FONT_FAMILY
    run.font.name = fn
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = parse_xml(
                f'<{tag} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" typeface="{fn}"/>'
            )
            rPr.append(el)
        else:
            el.set("typeface", fn)


def est_w_cm(text: str, size_pt: float, safety: float = 1.18) -> float:
    em_cm = (size_pt / 72.0) * 2.54
    units = sum(0.56 if ord(ch) < 128 else 1.0 for ch in str(text or ""))
    return units * em_cm * safety


def add_textbox(
    slide,
    l: float,
    t: float,
    w: float,
    h: float,
    text: str,
    *,
    theme: RenderTheme,
    size_pt: float = 12.0,
    bold: bool = False,
    color: Optional[RGBColor] = None,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing: float = 1.24,
    space_after_pt: float = 0.0,
    margin_cm: float = 0.04,
):
    tb = slide.shapes.add_textbox(Cm(l), Cm(t), Cm(max(0.4, w)), Cm(max(0.3, h)))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Cm(margin_cm)
    tf.margin_right = Cm(margin_cm)
    tf.margin_top = Cm(margin_cm * 0.4)
    tf.margin_bottom = Cm(margin_cm * 0.4)
    fg = color if color is not None else theme.text
    lines = str(text or "").split("\n")
    for idx, line in enumerate(lines):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        if space_after_pt > 0 and idx < len(lines) - 1:
            p.space_after = Pt(space_after_pt)
        r = p.add_run()
        r.text = line
        set_run_font(r, size_pt=size_pt, bold=bold, color=fg, font_name=theme.font_name)
    return tb


def add_rect(
    slide,
    l: float,
    t: float,
    w: float,
    h: float,
    *,
    fill: Optional[RGBColor] = None,
    border: Optional[RGBColor] = None,
    border_pt: float = 0.75,
    rounded: bool = True,
    radius: float = 0.05,
):
    stype = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(stype, Cm(l), Cm(t), Cm(max(0.05, w)), Cm(max(0.05, h)))
    if rounded and len(sh.adjustments) > 0:
        sh.adjustments[0] = radius
    if fill is not None:
        sh.fill.solid()
        sh.fill.fore_color.rgb = fill
    else:
        sh.fill.background()
    if border is not None:
        sh.line.color.rgb = border
        sh.line.width = Pt(border_pt)
    else:
        sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def add_auto_pill(
    slide,
    l: float,
    t: float,
    text: str,
    *,
    theme: RenderTheme,
    fill: Optional[RGBColor] = None,
    text_color: Optional[RGBColor] = None,
    size_pt: float = 10.0,
    min_w_cm: float = 1.5,
    max_w_cm: float = 10.0,
    right_align_at: Optional[float] = None,
) -> float:
    w_cm = min(max_w_cm, max(min_w_cm, est_w_cm(text, size_pt, safety=1.22) + 0.42))
    h_cm = max(0.54, (size_pt / 72.0) * 2.54 * 1.62)
    left = (right_align_at - w_cm) if right_align_at is not None else l
    sh = add_rect(
        slide,
        left,
        t,
        w_cm,
        h_cm,
        fill=fill if fill is not None else theme.primary_deep,
        border=None,
        rounded=True,
        radius=0.25,
    )
    tf = sh.text_frame
    tf.word_wrap = False
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = Cm(0.06)
    tf.margin_right = Cm(0.06)
    tf.margin_top = Cm(0.02)
    tf.margin_bottom = Cm(0.02)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = str(text)
    set_run_font(
        r,
        size_pt=size_pt,
        bold=True,
        color=text_color if text_color is not None else theme.white,
        font_name=theme.font_name,
    )
    return w_cm


def add_hline(slide, l: float, t: float, w: float, color: RGBColor, pt: float = 0.75):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Cm(l), Cm(t), Cm(w), Pt(pt))
    sh.fill.solid()
    sh.fill.fore_color.rgb = color
    sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def add_vline(slide, l: float, t: float, h: float, color: RGBColor, pt: float = 0.75):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Cm(l), Cm(t), Pt(pt), Cm(h))
    sh.fill.solid()
    sh.fill.fore_color.rgb = color
    sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def add_progress_bar(
    slide,
    l: float,
    t: float,
    w: float,
    h: float,
    ratio: float,
    *,
    theme: RenderTheme,
    color: Optional[RGBColor] = None,
) -> None:
    rc = max(0.0, min(1.0, ratio))
    add_rect(slide, l, t, w, h, fill=theme.track, border=None, rounded=True, radius=0.45)
    if rc > 0.01:
        fw = min(w, max(h * 1.1, w * rc))
        add_rect(
            slide,
            l,
            t,
            fw,
            h,
            fill=color if color is not None else theme.primary_deep,
            border=None,
            rounded=True,
            radius=0.45,
        )


def resolve_box_cm(
    ov: Optional[Dict[str, Any]],
    default_rect: Tuple[float, float, float, float],
    sw_cm: float,
    sh_cm: float,
) -> Tuple[float, float, float, float, bool]:
    """Convert percentage override {x, y, w, h} directly to physical cm."""
    dx, dy, dw, dh = default_rect
    if not isinstance(ov, dict):
        return dx, dy, dw, dh, False
    if not any(k in ov and ov[k] is not None for k in ("x", "y", "w", "h")):
        return dx, dy, dw, dh, False
    try:
        x = (float(ov["x"]) / 100.0 * sw_cm) if ov.get("x") is not None else dx
        y = (float(ov["y"]) / 100.0 * sh_cm) if ov.get("y") is not None else dy
        w = max(1.8, (float(ov["w"]) / 100.0 * sw_cm) if ov.get("w") is not None else dw)
        h = max(0.8, (float(ov["h"]) / 100.0 * sh_cm) if ov.get("h") is not None else dh)
        return x, y, w, h, True
    except (TypeError, ValueError):
        return dx, dy, dw, dh, False


def apply_box_override(shape, ov: Optional[Dict[str, Any]], sw_cm: float, sh_cm: float) -> None:
    if not isinstance(ov, dict):
        return
    if ov.get("x") is not None:
        shape.left = Cm(float(ov["x"]) / 100.0 * sw_cm)
    if ov.get("y") is not None:
        shape.top = Cm(float(ov["y"]) / 100.0 * sh_cm)
    if ov.get("w") is not None:
        shape.width = Cm(max(1.2, float(ov["w"]) / 100.0 * sw_cm))
    if ov.get("h") is not None:
        shape.height = Cm(max(0.6, float(ov["h"]) / 100.0 * sh_cm))


def ov_font_pt(ov: Optional[Dict[str, Any]]) -> Optional[float]:
    if not isinstance(ov, dict) or ov.get("font_pt") is None:
        return None
    try:
        v = float(ov["font_pt"])
        return v if 6.0 <= v <= 96.0 else None
    except (TypeError, ValueError):
        return None


def resolve_photo_bytes(photo_ref: Optional[str], local_images: Dict[str, str]) -> Optional[bytes]:
    """Safely decode a local image reference (local:* or raw data:image/*) into bytes."""
    if not photo_ref:
        return None
    ref = str(photo_ref).strip()
    if not ref:
        return None
    b64_val = None
    if ref.startswith("data:image/"):
        b64_val = ref
    elif ref.startswith("local:"):
        b64_val = local_images.get(ref) or local_images.get(ref[6:])
    elif ref in local_images:
        b64_val = local_images[ref]
    if not b64_val:
        return None
    if "," in b64_val:
        b64_val = b64_val.split(",", 1)[1]
    try:
        raw = base64.b64decode(b64_val, validate=False)
        return raw if len(raw) <= MAX_LOCAL_IMAGE_BYTES else None
    except Exception:
        return None


def add_fitted_picture_bytes(
    slide,
    img_bytes: Optional[bytes],
    l: float,
    t: float,
    w: float,
    h: float,
    *,
    theme: RenderTheme,
    mode: str = "stretch",
) -> None:
    """Embed an image with EXIF correction, stretch/contain/cover fit, lossless passthrough & 2x upscale."""
    if not img_bytes:
        add_textbox(
            slide,
            l,
            t,
            w,
            h,
            "（暂无图片）",
            theme=theme,
            size_pt=11.5,
            color=theme.gray,
            align=PP_ALIGN.CENTER,
            valign=MSO_ANCHOR.MIDDLE,
        )
        return
    try:
        Image.MAX_IMAGE_PIXELS = 40_000_000
        with Image.open(io.BytesIO(img_bytes)) as raw_im:
            orig_fmt = (raw_im.format or "").upper()
            exif_orient = 1
            try:
                exif_orient = raw_im.getexif().get(274, 1)
            except Exception:
                exif_orient = 1
            im = ImageOps.exif_transpose(raw_im)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            iw, ih = im.size
            if iw <= 0 or ih <= 0:
                return

            box_ratio = max(0.05, w) / max(0.05, h)
            img_ratio = iw / ih
            needs_crop = False
            if mode == "stretch":
                dl, dt, dw, dh = l, t, w, h
            elif mode == "cover":
                needs_crop = True
                if img_ratio > box_ratio:
                    nw = max(1, int(round(ih * box_ratio)))
                    x0 = max(0, (iw - nw) // 2)
                    im = im.crop((x0, 0, x0 + nw, ih))
                else:
                    nh = max(1, int(round(iw / box_ratio)))
                    y0 = max(0, (ih - nh) // 2)
                    im = im.crop((0, y0, iw, y0 + nh))
                dl, dt, dw, dh = l, t, w, h
            else:
                if img_ratio > box_ratio:
                    dw = w
                    dh = w / img_ratio
                else:
                    dh = h
                    dw = h * img_ratio
                dl = l + (w - dw) / 2
                dt = t + (h - dh) / 2

            cw, ch = im.size
            if max(cw, ch) < 500:
                im = im.resize((cw * 2, ch * 2), Image.Resampling.LANCZOS)
                im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=115, threshold=3))
                buf = io.BytesIO()
                im.save(buf, format="PNG", optimize=True)
                buf.seek(0)
                slide.shapes.add_picture(buf, Cm(dl), Cm(dt), width=Cm(dw), height=Cm(dh))
                return

            if (
                not needs_crop
                and exif_orient == 1
                and orig_fmt in ("JPEG", "PNG")
                and max(iw, ih) <= 2400
                and len(img_bytes) <= 4 * 1024 * 1024
            ):
                buf = io.BytesIO(img_bytes)
                buf.seek(0)
                slide.shapes.add_picture(buf, Cm(dl), Cm(dt), width=Cm(dw), height=Cm(dh))
                return

            if max(cw, ch) > 2400:
                im.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            if orig_fmt == "PNG" and im.mode == "RGBA":
                im.save(buf, format="PNG", optimize=True)
            else:
                im.convert("RGB").save(buf, format="JPEG", quality=93, subsampling=0)
            buf.seek(0)
            slide.shapes.add_picture(buf, Cm(dl), Cm(dt), width=Cm(dw), height=Cm(dh))
    except Exception:
        add_textbox(
            slide,
            l,
            t,
            w,
            h,
            "（图片读取失败）",
            theme=theme,
            size_pt=11.5,
            color=theme.gray,
            align=PP_ALIGN.CENTER,
            valign=MSO_ANCHOR.MIDDLE,
        )
