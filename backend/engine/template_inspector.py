"""Generic .pptx template inspector: security checks, layout detection, bg preview & TOC spatial clustering."""
from __future__ import annotations

import io
import math
import re
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageOps
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn

from backend.config import BG_CACHE_MAX, MAX_TEMPLATE_BYTES, SLOTS_CACHE_MAX
from backend.engine.theme import extract_theme_colors_from_pptx

_BG_CACHE: Dict[Tuple[str, float, str], Optional[Tuple[bytes, str]]] = {}
_SLOTS_CACHE: Dict[Tuple[str, float], Dict[str, Any]] = {}

_TOC_NUM_RE = re.compile(r"^(?:0?[1-9]|1[0-2])[\.、]?$")
_TOC_HEADER_WORDS = ("目录", "contents", "content", "agenda", "outline", "目录导航")


def inspect_pptx_template(file_path: Path) -> Dict[str, Any]:
    """Validate an uploaded .pptx file for safety and auto-detect layouts, slides, and theme1.xml."""
    p = Path(file_path)
    if not p.is_file():
        raise ValueError("模板文件不存在")
    if p.stat().st_size > MAX_TEMPLATE_BYTES:
        raise ValueError(f"PPT 模板不能超过 {MAX_TEMPLATE_BYTES // (1024 * 1024)} MB")
    try:
        with zipfile.ZipFile(p, "r") as zf:
            names = set(zf.namelist())
            if "[Content_Types].xml" not in names or "ppt/presentation.xml" not in names:
                raise ValueError("不是有效的 .pptx 模板文件")
            for n in names:
                nl = n.lower()
                if nl.endswith("vbaproject.bin") or "/vbaproject" in nl:
                    raise ValueError("出于安全原因不支持包含 VBA 宏的模板，请另存为普通 .pptx")
    except zipfile.BadZipFile as e:
        raise ValueError(f"PPT 文件损坏或格式无效：{e}") from e

    prs = Presentation(str(p))
    layouts = [(i, lay.name or f"版式 {i + 1}") for i, lay in enumerate(prs.slide_layouts)]
    slides_meta = [(i, sl.slide_layout.name or "") for i, sl in enumerate(prs.slides)]

    def find_layout(keywords: Tuple[str, ...], fallback: int) -> int:
        for i, nm in layouts:
            low = nm.lower()
            for k in keywords:
                kl = k.lower()
                if kl.isascii() and kl.isalpha() and len(kl) <= 4:
                    if re.search(rf"\b{re.escape(kl)}\b", low):
                        return i
                elif kl in low:
                    return i
        return min(fallback, max(0, len(layouts) - 1))

    cover_layout = find_layout(("标题幻灯片", "封面", "title slide", "cover"), 0)
    toc_layout = find_layout(("目录", "agenda", "toc", "contents"), min(1, max(0, len(layouts) - 1)))
    content_layout = find_layout(("标题和内容", "内容", "正文", "title and content", "content"), min(2, max(0, len(layouts) - 1)))
    ending_layout = find_layout(("末尾", "结束", "封底", "谢谢", "感谢", "ending", "thank", "end"), max(0, len(layouts) - 1))

    cover_slide = 0 if len(prs.slides) >= 1 else None
    toc_slide = None
    for i, lnm in slides_meta:
        if any(k in lnm.lower() for k in ("目录", "agenda", "toc", "contents")):
            toc_slide = i
            break
    if toc_slide is None and len(prs.slides) >= 2:
        toc_slide = 1

    ending_slide = None
    for i, lnm in slides_meta:
        low = lnm.lower()
        if any(k in low for k in ("末尾", "结束", "封底", "谢谢", "感谢", "ending", "thank")) or re.search(r"\bend\b", low):
            ending_slide = i
    if ending_slide is None and len(prs.slides) >= 4:
        ending_slide = len(prs.slides) - 1

    theme_colors = extract_theme_colors_from_pptx(p)

    return {
        "slide_count": len(prs.slides),
        "width_cm": round(prs.slide_width.cm, 2),
        "height_cm": round(prs.slide_height.cm, 2),
        "layouts": [{"index": i, "name": nm} for i, nm in layouts],
        "layout_map": {
            "cover_slide": cover_slide,
            "toc_slide": toc_slide,
            "ending_slide": ending_slide,
            "cover_layout": cover_layout,
            "toc_layout": toc_layout,
            "content_layout": content_layout,
            "ending_layout": ending_layout,
        },
        "theme_colors": theme_colors,
    }


def extract_template_bg_image(
    file_path: Path,
    layout_map: Dict[str, Any],
    slot: str,
) -> Optional[Tuple[bytes, str]]:
    """Extract real master background image for cover / toc / content / ending (LRU cached)."""
    if slot not in ("cover", "toc", "content", "ending"):
        return None
    p = Path(file_path)
    if not p.is_file():
        return None
    try:
        mtime = p.stat().st_mtime
    except OSError:
        return None
    key = (str(p.resolve()), mtime, slot)
    if key in _BG_CACHE:
        return _BG_CACHE[key]

    lmap = layout_map or {}
    prs = Presentation(str(p))
    sw = int(prs.slide_width)
    sh = int(prs.slide_height)

    default_idx = {"cover": 0, "toc": 1, "content": 2, "ending": max(0, len(prs.slide_layouts) - 1)}[slot]
    lay_idx = min(int(lmap.get(f"{slot}_layout", default_idx)), max(0, len(prs.slide_layouts) - 1))

    def _find_bg_blob(container) -> Optional[bytes]:
        # 1) Check <p:bg> blipFill
        bg_el = container._element.find(".//" + qn("p:bg"))
        if bg_el is not None:
            for blip in bg_el.iter():
                if blip.tag.endswith("}blip"):
                    rid = blip.get(qn("r:embed"))
                    if rid and rid in container.part.rels:
                        return container.part.rels[rid].target_part.blob
        # 2) Check full-bleed background picture shape (>= 50% area)
        best_blob = None
        best_area = 0
        for shape in getattr(container, "shapes", []):
            area = int(shape.width) * int(shape.height)
            if sw > 0 and sh > 0 and area >= int(sw * sh * 0.50):
                for blip in shape._element.iter():
                    if blip.tag.endswith("}blip"):
                        rid = blip.get(qn("r:embed"))
                        if rid and rid in container.part.rels and area > best_area:
                            best_area = area
                            best_blob = container.part.rels[rid].target_part.blob
        if best_blob:
            return best_blob
        # 3) Fallback: first large embedded image
        for blip in container._element.iter():
            if blip.tag.endswith("}blip"):
                rid = blip.get(qn("r:embed"))
                if rid and rid in container.part.rels:
                    blob = container.part.rels[rid].target_part.blob
                    if len(blob) >= 15_000:
                        return blob
        return None

    blob = None
    if len(prs.slide_layouts) > lay_idx:
        lay = prs.slide_layouts[lay_idx]
        blob = _find_bg_blob(lay)
        if not blob and getattr(lay, "slide_master", None) is not None:
            blob = _find_bg_blob(lay.slide_master)
    if not blob:
        s_idx = lmap.get(f"{slot}_slide")
        if s_idx is not None and 0 <= int(s_idx) < len(prs.slides):
            blob = _find_bg_blob(prs.slides[int(s_idx)])

    result: Optional[Tuple[bytes, str]] = None
    if blob:
        try:
            with Image.open(io.BytesIO(blob)) as im:
                im = ImageOps.exif_transpose(im)
                if im.mode not in ("RGB", "L"):
                    im = im.convert("RGB")
                if im.width > 1440:
                    nh = max(1, int(im.height * (1440.0 / im.width)))
                    im = im.resize((1440, nh), Image.Resampling.LANCZOS)
                out = io.BytesIO()
                im.save(out, format="JPEG", quality=88, optimize=True)
                result = (out.getvalue(), "image/jpeg")
        except Exception:
            result = (blob, "image/jpeg")

    if len(_BG_CACHE) >= BG_CACHE_MAX:
        _BG_CACHE.clear()
    _BG_CACHE[key] = result
    return result


def _align_to_css(align) -> str:
    if align == PP_ALIGN.RIGHT:
        return "right"
    if align == PP_ALIGN.CENTER:
        return "center"
    return "left"


def _shape_meta(
    shape,
    sw: float,
    sh_h: float,
    fallback_pt: float,
    fallback_bold: bool = False,
    fallback_color: str = "#262626",
    fallback_valign: str = "middle",
    fallback_spc: float = 0.0,
) -> Dict[str, Any]:
    pt = fallback_pt
    align = "left"
    bold = fallback_bold
    color = fallback_color
    valign = fallback_valign
    if shape.has_text_frame:
        anc = shape.text_frame.vertical_anchor
        if anc == MSO_ANCHOR.TOP:
            valign = "top"
        elif anc == MSO_ANCHOR.BOTTOM:
            valign = "bottom"
        elif anc == MSO_ANCHOR.MIDDLE:
            valign = "middle"
        if shape.text_frame.paragraphs:
            p0 = shape.text_frame.paragraphs[0]
            align = _align_to_css(p0.alignment)
            for r in p0.runs:
                if r.font.size is not None:
                    pt = round(r.font.size.pt, 1)
                if r.font.bold is not None:
                    bold = bool(r.font.bold)
                try:
                    if r.font.color and r.font.color.type == 1 and r.font.color.rgb:
                        color = "#" + str(r.font.color.rgb)
                except Exception:
                    pass
                break
    return {
        "x": round(shape.left.cm / sw * 100.0, 2),
        "y": round(shape.top.cm / sh_h * 100.0, 2),
        "w": round(shape.width.cm / sw * 100.0, 2),
        "h": round(shape.height.cm / sh_h * 100.0, 2),
        "font_pt": pt,
        "bold": bold,
        "color": color,
        "letter_spacing_pt": fallback_spc,
        "align": align,
        "valign": valign,
    }


def _extract_shape_colors(shape) -> Tuple[Optional[str], Optional[str]]:
    stroke_hex: Optional[str] = None
    fill_hex: Optional[str] = None
    try:
        if shape.line and shape.line.fill and shape.line.fill.type == 1 and shape.line.color and shape.line.color.rgb:
            stroke_hex = "#" + str(shape.line.color.rgb)
    except Exception:
        pass
    try:
        if shape.fill and shape.fill.type == 1 and shape.fill.fore_color and shape.fill.fore_color.rgb:
            fill_hex = "#" + str(shape.fill.fore_color.rgb)
    except Exception:
        pass
    return stroke_hex, fill_hex


def _shape_kind_label(shape) -> str:
    try:
        if shape.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE:
            at = shape.auto_shape_type
            if at == MSO_SHAPE.OVAL:
                return "oval"
            if at == MSO_SHAPE.ROUNDED_RECTANGLE:
                return "round_rect"
            return "rect"
    except Exception:
        pass
    return "oval"


def discover_cover_shapes(slide) -> Dict[str, Any]:
    """Generic discovery of cover title, presenter, and date text shapes without hardcoded names."""
    text_shapes = [sh for sh in slide.shapes if sh.has_text_frame]
    result: Dict[str, Any] = {"title": None, "presenter": None, "date": None}
    used = set()

    # Pass 1: explicit placeholders & strong semantic keywords
    for sh in text_shapes:
        raw = (sh.text_frame.text or "").strip()
        low = raw.lower()
        nm = (sh.name or "").lower()
        if result["title"] is None and (
            (sh.is_placeholder and sh.placeholder_format.idx == 0)
            or any(k in nm for k in ("cover title", "主标题"))
            or any(k in raw for k in ("工作汇报", "年度汇报", "季度汇报", "项目汇报"))
        ):
            result["title"] = sh
            used.add(id(sh))
        elif result["presenter"] is None and (
            any(k in raw for k in ("汇报人", "演讲人", "主讲", "报告人"))
            or any(k in low for k in ("presenter", "speaker", "author"))
            or any(k in nm for k in ("presenter", "汇报人"))
        ):
            result["presenter"] = sh
            used.add(id(sh))
        elif result["date"] is None and (
            any(k in raw for k in ("日期", "时间", "年", "202"))
            or any(k in low for k in ("date",))
            or any(k in nm for k in ("date", "日期"))
        ):
            result["date"] = sh
            used.add(id(sh))

    # Pass 2: font-size & vertical order heuristics for remaining unmatched cover slots
    remaining = [sh for sh in text_shapes if id(sh) not in used]

    def _font_size_of(sh) -> float:
        try:
            for p in sh.text_frame.paragraphs:
                for r in p.runs:
                    if r.font.size is not None:
                        return r.font.size.pt
        except Exception:
            pass
        return sh.height.cm * 7.5

    if result["title"] is None and remaining:
        remaining.sort(key=lambda s: (-_font_size_of(s), s.top.cm))
        result["title"] = remaining.pop(0)

    remaining.sort(key=lambda s: s.top.cm)
    if result["presenter"] is None and remaining:
        result["presenter"] = remaining.pop(0)
    if result["date"] is None and remaining:
        result["date"] = remaining.pop(0)

    return result


def discover_toc_groups(slide, sw_cm: float, sh_cm: float) -> List[Dict[str, Any]]:
    """Generic spatial clustering to discover repeating TOC (icon, num, title) groups on any template."""
    slide_area = max(1.0, sw_cm * sh_cm)

    icon_candidates = []
    num_candidates = []
    text_candidates = []

    for sh in slide.shapes:
        w, h = sh.width.cm, sh.height.cm
        x, y = sh.left.cm, sh.top.cm
        area = w * h
        # Ignore full-slide background shapes or hairline decorative bars
        if area >= slide_area * 0.40 or min(w, h) < 0.35:
            continue

        txt = (sh.text_frame.text or "").strip() if sh.has_text_frame else ""
        low = txt.lower()

        # Ignore top static header ("目录" / "CONTENTS")
        if y < sh_cm * 0.24 and any(hw == low or (len(low) <= 12 and hw in low) for hw in _TOC_HEADER_WORDS):
            continue

        is_compact_shape = (
            sh.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE
            and 0.6 <= w <= 4.6
            and 0.6 <= h <= 4.6
            and 0.55 <= (w / max(0.1, h)) <= 2.1
        )
        is_num_text = bool(txt and _TOC_NUM_RE.fullmatch(txt))

        if is_compact_shape:
            icon_candidates.append(sh)
            if is_num_text:
                # Icon carries number directly inside its own text_frame
                pass
            continue

        if sh.has_text_frame:
            if is_num_text and w <= 4.8 and h <= 4.2:
                num_candidates.append(sh)
            elif txt or (w >= 3.5 and h >= 0.7):
                text_candidates.append(sh)

    def _center(sh) -> Tuple[float, float]:
        return sh.left.cm + sh.width.cm / 2.0, sh.top.cm + sh.height.cm / 2.0

    groups: List[Dict[str, Any]] = []
    used_nums = set()
    used_texts = set()

    # Strategy 1: Pair compact icon shapes -> optional overlapping number box -> closest right title box
    for ico in icon_candidates:
        icx, icy = _center(ico)
        iw, ih = ico.width.cm, ico.height.cm
        ico_txt = (ico.text_frame.text or "").strip() if ico.has_text_frame else ""
        num_inside = bool(ico_txt and _TOC_NUM_RE.fullmatch(ico_txt))

        best_num = None
        if not num_inside:
            best_d = 999.0
            for nm in num_candidates:
                if id(nm) in used_nums:
                    continue
                ncx, ncy = _center(nm)
                dist = math.hypot(ncx - icx, ncy - icy)
                if dist <= max(iw, ih) * 0.75 and dist < best_d:
                    best_d = dist
                    best_num = nm

        # Find nearest title textbox to the right (vertically aligned with icon)
        best_txt = None
        best_score = 999.0
        for tx in text_candidates:
            if id(tx) in used_texts:
                continue
            tcx, tcy = _center(tx)
            dx = tx.left.cm - (ico.left.cm + iw)
            dy = abs(tcy - icy)
            if -0.8 <= dx <= 4.8 and dy <= max(ih, tx.height.cm) * 0.95:
                score = abs(dx) + dy * 2.2
                if score < best_score:
                    best_score = score
                    best_txt = tx

        if best_txt is not None:
            if best_num is not None:
                used_nums.add(id(best_num))
            used_texts.add(id(best_txt))
            groups.append({
                "icon": ico,
                "num": best_num,
                "text": best_txt,
                "num_inside_icon": num_inside,
            })

    # Strategy 2: If no vector icon shapes paired, pair number textboxes -> title textboxes
    if len(groups) < 2 and len(num_candidates) >= 2:
        groups = []
        used_texts = set()
        for nm in num_candidates:
            _, ncy = _center(nm)
            best_txt = None
            best_score = 999.0
            for tx in text_candidates:
                if id(tx) in used_texts:
                    continue
                _, tcy = _center(tx)
                dx = tx.left.cm - (nm.left.cm + nm.width.cm)
                dy = abs(tcy - ncy)
                if -0.8 <= dx <= 4.8 and dy <= max(nm.height.cm, tx.height.cm) * 0.95:
                    score = abs(dx) + dy * 2.2
                    if score < best_score:
                        best_score = score
                        best_txt = tx
            if best_txt is not None:
                used_texts.add(id(best_txt))
                groups.append({"icon": None, "num": nm, "text": best_txt, "num_inside_icon": False})

    # Sort discovered groups in natural reading order (by row band, then x)
    def _sort_key(g: Dict[str, Any]) -> Tuple[int, float]:
        anchor = g["icon"] or g["num"] or g["text"]
        return (int(round(anchor.top.cm / 2.2)), anchor.left.cm)

    groups.sort(key=_sort_key)
    return groups


def extract_template_slots(file_path: Path, layout_map: Dict[str, Any]) -> Dict[str, Any]:
    """Extract exact percentage cover slots, TOC prototype visual style & theme colors for 1:1 preview."""
    p = Path(file_path)
    if not p.is_file():
        return {}
    try:
        mtime = p.stat().st_mtime
    except OSError:
        return {}
    key = (str(p.resolve()), mtime)
    if key in _SLOTS_CACHE:
        return _SLOTS_CACHE[key]

    lmap = layout_map or {}
    prs = Presentation(str(p))
    sw = max(1.0, prs.slide_width.cm)
    sh_h = max(1.0, prs.slide_height.cm)
    theme_colors = extract_theme_colors_from_pptx(p)
    pri_hex = theme_colors.get("accent1") or "#2563EB"

    cover_slots: Dict[str, Any] = {
        "title": {"x": 36.0, "y": 28.4, "w": 57.9, "h": 18.9, "font_pt": 44.0, "bold": True, "color": "#18181B", "letter_spacing_pt": 1.5, "align": "right", "valign": "middle"},
        "presenter": {"x": 58.5, "y": 51.4, "w": 35.4, "h": 7.4, "font_pt": 18.0, "bold": False, "color": "#52525B", "letter_spacing_pt": 0.0, "align": "right", "valign": "middle"},
        "date": {"x": 58.5, "y": 59.8, "w": 35.4, "h": 6.3, "font_pt": 18.0, "bold": False, "color": "#52525B", "letter_spacing_pt": 0.0, "align": "right", "valign": "top"},
    }
    cover_idx = lmap.get("cover_slide", 0)
    if cover_idx is not None and 0 <= int(cover_idx) < len(prs.slides):
        found_c = discover_cover_shapes(prs.slides[int(cover_idx)])
        if found_c["title"] is not None:
            cover_slots["title"] = _shape_meta(found_c["title"], sw, sh_h, 44.0, fallback_bold=True, fallback_color="#18181B", fallback_valign="middle", fallback_spc=1.5)
        if found_c["presenter"] is not None:
            cover_slots["presenter"] = _shape_meta(found_c["presenter"], sw, sh_h, 18.0, fallback_bold=False, fallback_color="#52525B", fallback_valign="middle")
        if found_c["date"] is not None:
            cover_slots["date"] = _shape_meta(found_c["date"], sw, sh_h, 18.0, fallback_bold=False, fallback_color="#52525B", fallback_valign="top")

    toc_style: Dict[str, Any] = {
        "shape_kind": "oval",
        "stroke": pri_hex,
        "fill": "#FFFFFF",
        "num_color": pri_hex,
        "num_pt": 28.0,
        "text_color": "#18181B",
        "font_pt": 28.0,
        "has_prototype": False,
    }
    toc_slots: List[Dict[str, Any]] = []
    toc_idx = lmap.get("toc_slide", 1)
    if toc_idx is not None and 0 <= int(toc_idx) < len(prs.slides):
        groups = discover_toc_groups(prs.slides[int(toc_idx)], sw, sh_h)
        if groups:
            g0 = groups[0]
            ico0 = g0["icon"]
            nm0 = g0["num"] or (ico0 if g0["num_inside_icon"] else None)
            tx0 = g0["text"]
            stroke0, fill0 = _extract_shape_colors(ico0) if ico0 is not None else (pri_hex, "#FFFFFF")
            nm_meta = _shape_meta(nm0, sw, sh_h, 28.0, fallback_bold=True, fallback_color=pri_hex) if nm0 is not None else {"font_pt": 28.0, "color": pri_hex, "bold": True}
            tx_meta = _shape_meta(tx0, sw, sh_h, 28.0, fallback_bold=False, fallback_color="#18181B")
            toc_style = {
                "shape_kind": _shape_kind_label(ico0) if ico0 is not None else "oval",
                "stroke": stroke0 or pri_hex,
                "fill": fill0 or "#FFFFFF",
                "num_color": nm_meta["color"],
                "num_pt": nm_meta["font_pt"],
                "text_color": tx_meta["color"],
                "font_pt": tx_meta["font_pt"],
                "has_prototype": True,
            }
            for gi, grp in enumerate(groups):
                anchor = grp["icon"] or grp["num"] or grp["text"]
                tx_s = grp["text"]
                tm = _shape_meta(tx_s, sw, sh_h, 28.0, fallback_bold=False, fallback_color="#18181B")
                gx = anchor.left.cm / sw * 100.0
                gy = anchor.top.cm / sh_h * 100.0
                right_pct = (tx_s.left.cm + tx_s.width.cm) / sw * 100.0
                toc_slots.append({
                    "id": f"toc_{gi}",
                    "num": f"0{gi + 1}",
                    "x": round(gx, 2),
                    "y": round(gy, 2),
                    "w": round(max(18.0, right_pct - gx), 2),
                    "h": round(max(anchor.height.cm, tx_s.height.cm) / sh_h * 100.0, 2),
                    "font_pt": tm["font_pt"],
                    "color": tm["color"],
                })

    res = {
        "width_cm": round(sw, 3),
        "height_cm": round(sh_h, 3),
        "theme_colors": theme_colors,
        "cover": cover_slots,
        "toc_style": toc_style,
        "toc": toc_slots,
    }
    if len(_SLOTS_CACHE) >= SLOTS_CACHE_MAX:
        _SLOTS_CACHE.clear()
    _SLOTS_CACHE[key] = res
    return res
