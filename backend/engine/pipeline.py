"""Main in-memory streaming .pptx rendering pipeline (zero temp files on disk)."""
from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from pptx import Presentation
from pptx.opc.packuri import PackURI

from backend.engine.data_renderers import render_data_slide
from backend.engine.free_canvas_renderer import render_free_canvas_slide
from backend.engine.photo_renderer import render_photo_report_slide
from backend.engine.primitives import clean_placeholder_text, force_run_font
from backend.engine.rich_text import render_extra_textboxes
from backend.engine.shell_renderer import (
    prepare_content_slide,
    update_cover_slide,
    update_toc_slide,
)
from backend.engine.theme import extract_theme_colors_from_pptx, resolve_render_theme


def is_effectively_empty_slide(scfg: Dict[str, Any]) -> bool:
    """Detect blank placeholder slides so export never leaks unfinished empty pages."""
    kind = str(scfg.get("kind") or "")
    if kind in ("cover", "toc", "ending"):
        return False
    if kind == "free_canvas":
        has_hdr = (not bool(scfg.get("hide_header"))) and (
            (not bool(scfg.get("hide_title")) and bool(clean_placeholder_text(scfg.get("title_html")) or clean_placeholder_text(scfg.get("title"))))
            or (not bool(scfg.get("hide_subtitle")) and bool(clean_placeholder_text(scfg.get("subtitle_html")) or clean_placeholder_text(scfg.get("subtitle"))))
        )
        has_tbs = any(
            isinstance(tb, dict)
            and (
                clean_placeholder_text(tb.get("text_html"))
                or clean_placeholder_text(tb.get("text"))
                or clean_placeholder_text(tb.get("title_html"))
                or clean_placeholder_text(tb.get("title"))
            )
            for tb in (scfg.get("extra_textboxes") or [])
        )
        has_imgs = any(
            isinstance(im, dict) and bool(str(im.get("src") or "").strip())
            for im in (scfg.get("free_images") or [])
        )
        return not (has_hdr or has_tbs or has_imgs)
    if kind == "photo_report":
        items = scfg.get("items") or []
        tbs = [
            tb
            for tb in (scfg.get("extra_textboxes") or [])
            if isinstance(tb, dict)
            and (
                clean_placeholder_text(tb.get("text_html"))
                or clean_placeholder_text(tb.get("text"))
                or clean_placeholder_text(tb.get("title"))
            )
        ]
        th = clean_placeholder_text(scfg.get("theme_html")) or clean_placeholder_text(scfg.get("theme_text"))
        return (len(items) == 0) and (len(tbs) == 0) and (not th)
    if kind.startswith("data_"):
        blocks = scfg.get("sub_blocks") if isinstance(scfg.get("sub_blocks"), list) and scfg.get("sub_blocks") else [scfg]
        for b in blocks:
            rows = b.get("rows") or []
            if any(any(str(c or "").strip() for c in r) for r in rows if isinstance(r, (list, tuple))):
                return False
            if b.get("kpis") or b.get("points"):
                return False
        return True
    return False


def _add_slide_safe(prs: Presentation, slide_layout):
    """Add a slide while guaranteeing a unique /ppt/slides/slide{N}.xml PackURI (prevents zip collisions)."""
    used_nums = set()
    used_names = set()
    for sl in prs.slides:
        pn = str(sl.part.partname)
        used_names.add(pn)
        m = re.search(r"slide(\d+)\.xml$", pn)
        if m:
            used_nums.add(int(m.group(1)))
    new_sl = prs.slides.add_slide(slide_layout)
    if str(new_sl.part.partname) in used_names:
        next_n = max(used_nums, default=len(prs.slides)) + 1
        while f"/ppt/slides/slide{next_n}.xml" in used_names:
            next_n += 1
        new_sl.part.partname = PackURI(f"/ppt/slides/slide{next_n}.xml")
    return new_sl


def render_pptx_bytes(
    template_path: Path,
    layout_map: Dict[str, Any],
    draft: Dict[str, Any],
    local_images: Optional[Dict[str, str]] = None,
) -> bytes:
    """Clone template_path in memory, render all slides with dynamic theme & EA font XML, return bytes."""
    tpl_path = Path(template_path)
    prs = Presentation(str(tpl_path))
    local_map = local_images or {}
    lmap = layout_map or {}

    tpl_theme_colors = extract_theme_colors_from_pptx(tpl_path)
    theme = resolve_render_theme(draft.get("theme"), tpl_theme_colors)

    cover_idx = lmap.get("cover_slide", 0)
    toc_idx = lmap.get("toc_slide", 1 if len(prs.slides) >= 2 else None)
    content_layout_idx = min(int(lmap.get("content_layout", 2)), max(0, len(prs.slide_layouts) - 1))
    ending_layout_idx = min(int(lmap.get("ending_layout", len(prs.slide_layouts) - 1)), max(0, len(prs.slide_layouts) - 1))
    ending_idx = lmap.get("ending_slide")
    if ending_idx is None:
        for si, sl in enumerate(prs.slides):
            if sl.slide_layout == prs.slide_layouts[ending_layout_idx] and si not in (cover_idx, toc_idx):
                ending_idx = si

    slides_cfg: List[Dict[str, Any]] = list(draft.get("slides") or [])
    cover_cfg = next((s for s in slides_cfg if s.get("kind") == "cover"), None)
    toc_cfg = next((s for s in slides_cfg if s.get("kind") == "toc"), None)
    has_ending = any(s.get("kind") == "ending" for s in slides_cfg)

    # Strictly preserve user's custom slide order while filtering empty placeholder pages
    content_cfgs = [
        s
        for s in slides_cfg
        if s.get("kind") not in ("cover", "toc", "ending") and not is_effectively_empty_slide(s)
    ]

    sw_cm, sh_cm = prs.slide_width.cm, prs.slide_height.cm

    # 1. Update Cover & TOC in-place on master slides
    if cover_cfg and cover_idx is not None and 0 <= int(cover_idx) < len(prs.slides):
        update_cover_slide(prs.slides[int(cover_idx)], cover_cfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm)
    if toc_cfg and toc_idx is not None and 0 <= int(toc_idx) < len(prs.slides):
        update_toc_slide(prs.slides[int(toc_idx)], toc_cfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm)

    # 2. Keep only active shell slides + optional 1 reusable content slide; remove template sample clutter
    keep_indices = set()
    if cover_cfg and cover_idx is not None and 0 <= int(cover_idx) < len(prs.slides):
        keep_indices.add(int(cover_idx))
    if toc_cfg and toc_idx is not None and 0 <= int(toc_idx) < len(prs.slides):
        keep_indices.add(int(toc_idx))

    preserved_ending_sld_id = None
    if (
        has_ending
        and ending_idx is not None
        and 0 <= int(ending_idx) < len(prs.slides)
        and int(ending_idx) not in keep_indices
    ):
        keep_indices.add(int(ending_idx))
        preserved_ending_sld_id = list(prs.slides._sldIdLst)[int(ending_idx)]

    reusable_content_slide = None
    for cand_idx in range(len(prs.slides)):
        if cand_idx in keep_indices:
            continue
        if content_cfgs and prs.slides[cand_idx].slide_layout == prs.slide_layouts[content_layout_idx]:
            keep_indices.add(cand_idx)
            reusable_content_slide = prs.slides[cand_idx]
            break

    for idx in range(len(prs.slides) - 1, -1, -1):
        if idx not in keep_indices:
            sldIdLst = prs.slides._sldIdLst
            sldId = list(sldIdLst)[idx]
            prs.part.drop_rel(sldId.rId)
            sldIdLst.remove(sldId)

    # Record untouched shell slides so the content-slide font sweep never alters master branding typography
    protected_shell_slides = set()
    if cover_cfg and cover_idx is not None and len(prs.slides) >= 1:
        protected_shell_slides.add(prs.slides[0]._element)
    if toc_cfg and toc_idx is not None:
        t_pos = 1 if (cover_cfg and cover_idx is not None) else 0
        if t_pos < len(prs.slides):
            protected_shell_slides.add(prs.slides[t_pos]._element)

    # 3. Render content slides in exact user-defined order
    for ci, scfg in enumerate(content_cfgs):
        if ci == 0 and reusable_content_slide is not None:
            sl = reusable_content_slide
        else:
            sl = _add_slide_safe(prs, prs.slide_layouts[content_layout_idx])

        kind = str(scfg.get("kind") or "")
        hide_hdr = bool(scfg.get("hide_header"))
        body_top_cm = prepare_content_slide(
            sl,
            scfg.get("title") or "",
            scfg.get("subtitle") or "",
            theme=theme,
            title_html=scfg.get("title_html"),
            subtitle_html=scfg.get("subtitle_html"),
            overrides=scfg.get("box_overrides"),
            hide_header=hide_hdr,
            hide_title=bool(scfg.get("hide_title")),
            hide_subtitle=bool(scfg.get("hide_subtitle")),
            sw_cm=sw_cm,
            sh_cm=sh_cm,
        )

        if kind == "free_canvas":
            render_free_canvas_slide(sl, scfg, local_map, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm, draft=draft)
        elif kind == "photo_report":
            render_photo_report_slide(
                sl,
                scfg,
                local_map,
                theme=theme,
                body_top_cm=body_top_cm,
                sw_cm=sw_cm,
                sh_cm=sh_cm,
                draft=draft,
            )
        elif kind.startswith("data_"):
            annot_rect = render_data_slide(
                sl,
                scfg,
                theme=theme,
                body_top_cm=body_top_cm,
                sw_cm=sw_cm,
                sh_cm=sh_cm,
            )
            # Sync computed annot_rect back into a temporary copy of extra_textboxes; omit empty/hidden data_annot so it never leaks to .pptx
            render_cfg = scfg
            if isinstance(scfg.get("extra_textboxes"), list):
                patched = []
                for tb in scfg["extra_textboxes"]:
                    is_annot = isinstance(tb, dict) and (tb.get("role") == "data_annot" or tb.get("id") == "data_annot")
                    if is_annot:
                        if annot_rect is None:
                            continue
                        ax, ay, aw, ah = annot_rect
                        cp = dict(tb)
                        cp["x"] = round(ax / sw_cm * 100.0, 2)
                        cp["y"] = round(ay / sh_cm * 100.0, 2)
                        cp["w"] = round(aw / sw_cm * 100.0, 2)
                        cp["h"] = round(ah / sh_cm * 100.0, 2)
                        patched.append(cp)
                    else:
                        patched.append(tb)
                render_cfg = dict(scfg, extra_textboxes=patched)
            render_extra_textboxes(sl, render_cfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm, draft=draft)
        else:
            render_extra_textboxes(sl, scfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm, draft=draft)

    # 4. Relocate 1:1 original Ending slide to final position (byte-preserving)
    if has_ending:
        if preserved_ending_sld_id is not None:
            sldIdLst = prs.slides._sldIdLst
            sldIdLst.remove(preserved_ending_sld_id)
            sldIdLst.append(preserved_ending_sld_id)
            protected_shell_slides.add(prs.slides[-1]._element)
        else:
            end_sl = _add_slide_safe(prs, prs.slide_layouts[ending_layout_idx])
            for sh in list(end_sl.shapes):
                if sh.is_placeholder:
                    sh._element.getparent().remove(sh._element)
            protected_shell_slides.add(end_sl._element)

    # 5. Global East Asian font safeguard on content slides (strictly skipping untouched shell slides)
    for sl in prs.slides:
        if sl._element in protected_shell_slides:
            continue
        for sh in sl.shapes:
            if sh.has_text_frame:
                for p in sh.text_frame.paragraphs:
                    for r in p.runs:
                        if r.text:
                            force_run_font(r, theme.font_name)
        for el in sl._element.iter():
            if el.tag.endswith(("}latin", "}ea", "}cs")) and el.get("typeface"):
                el.set("typeface", theme.font_name)

    out = io.BytesIO()
    prs.save(out)
    return out.getvalue()
