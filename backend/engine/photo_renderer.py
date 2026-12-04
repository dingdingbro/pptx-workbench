"""5 auto-scaling Photo Report layouts with EXIF correction, 65% photo floor, top summary reflow, frameless & extra boxes."""
from __future__ import annotations

import html as _html_mod
from typing import Any, Dict, List, Optional

from pptx.enum.text import MSO_ANCHOR, PP_ALIGN

from backend.engine.primitives import (
    add_auto_pill,
    add_fitted_picture_bytes,
    add_hline,
    add_rect,
    add_textbox,
    clamp_font_pt,
    clean_placeholder_text,
    css_to_align,
    css_to_valign,
    resolve_box_cm,
    resolve_photo_bytes,
)
from backend.engine.rich_text import (
    add_rich_html_textbox,
    est_rich_height_cm,
    render_extra_textboxes,
)
from backend.engine.theme import RenderTheme
from backend.engine.typography import resolve_typography


def _default_card_header_html(it: Dict[str, Any], idx: int, theme: RenderTheme) -> str:
    tag = str(it.get("tag") or f"记录 {idx + 1}").strip()
    sub = str(it.get("subtitle") or "").replace("\n", " ").strip()
    desc = str(it.get("summary") or "").replace("\n", " ").strip()
    rest = " · ".join(x for x in (sub, desc) if x)
    tag_e = _html_mod.escape(tag)
    rest_e = _html_mod.escape(rest)
    pri = theme.primary_deep_hex
    if rest_e:
        return f'<span data-color="{pri}" style="color:{pri}"><b>{tag_e}</b></span> · {rest_e}'
    return f'<span data-color="{pri}" style="color:{pri}"><b>{tag_e}</b></span>'


def _resolve_card_header_html(it: Dict[str, Any], idx: int, theme: RenderTheme) -> str:
    if it.get("hide_card_header"):
        return ""
    explicit = clean_placeholder_text(it.get("header_html"))
    if explicit:
        return explicit
    return _default_card_header_html(it, idx, theme)


def render_photo_report_slide(
    slide,
    cfg: Dict[str, Any],
    local_images: Dict[str, str],
    *,
    theme: RenderTheme,
    body_top_cm: float = 3.45,
    sw_cm: float = 33.8667,
    sh_cm: float = 19.05,
    draft: Optional[Dict[str, Any]] = None,
) -> None:
    """Render all 5 Photo Report Studio layouts with strict 65% photo floor, frameless toggle & zero overflow."""
    layout = str(cfg.get("layout") or "photo_theme_2")
    fit_mode = cfg.get("photo_fit") if cfg.get("photo_fit") in ("stretch", "contain", "cover") else "stretch"
    theme_text = clean_placeholder_text(cfg.get("theme_text"))
    theme_html = clean_placeholder_text(cfg.get("theme_html"))
    items: List[Dict[str, Any]] = list(cfg.get("items") or [])
    ovs = cfg.get("box_overrides") or {}
    raw_gap = cfg.get("card_gap_cm")
    page_card_pt = cfg.get("card_font_pt")

    safe_top = max(1.45, body_top_cm)
    safe_bot = sh_cm - 1.25  # 17.80cm
    full_w = sw_cm - 2.60    # 31.27cm
    slide_frameless = bool(cfg.get("hide_frame"))
    theme_transparent = str(cfg.get("theme_style") or "") == "transparent"

    def _is_card_frameless(box_key: str) -> bool:
        ov = ovs.get(box_key)
        return slide_frameless or bool(isinstance(ov, dict) and ov.get("frameless"))

    def _card_gap(default_cm: float) -> float:
        try:
            if raw_gap is not None and str(raw_gap).strip() != "":
                return max(0.20, min(2.00, float(raw_gap)))
        except (TypeError, ValueError):
            pass
        return default_cm

    def _card_font(idx: int, default_pt: float) -> float:
        ov = ovs.get(f"card_{idx}")
        if isinstance(ov, dict) and ov.get("font_pt") is not None:
            return clamp_font_pt(ov.get("font_pt"), default_pt, 9.0, 22.0)
        if page_card_pt is not None and str(page_card_pt).strip() != "":
            return clamp_font_pt(page_card_pt, default_pt, 9.0, 22.0)
        return default_pt

    def _pick_img(it: Dict[str, Any], force_slot: Optional[str] = None) -> Optional[bytes]:
        slot = force_slot or it.get("photo_slot") or "before"
        if slot == "after":
            ref = it.get("after_photo") or it.get("before_photo") or it.get("local_photo")
        elif slot == "local":
            ref = it.get("local_photo") or it.get("before_photo")
        else:
            ref = it.get("before_photo") or it.get("local_photo") or it.get("after_photo")
        return resolve_photo_bytes(ref, local_images)

    def _place_photo(
        it: Dict[str, Any],
        img_b: Optional[bytes],
        l: float,
        t: float,
        w: float,
        h: float,
        *,
        frameless: bool = False,
    ) -> None:
        item_fit = it.get("photo_fit") if it.get("photo_fit") in ("stretch", "contain", "cover") else fit_mode
        if item_fit != "stretch" and not frameless:
            add_rect(slide, l, t, w, h, fill=theme.bg_soft, border=theme.line_light, border_pt=0.6, rounded=False)
            add_fitted_picture_bytes(slide, img_b, l + 0.08, t + 0.08, max(0.5, w - 0.16), max(0.5, h - 0.16), theme=theme, mode=item_fit)
        else:
            add_fitted_picture_bytes(slide, img_b, l, t, w, h, theme=theme, mode=item_fit)

    if layout in ("photo_single_deep", "photo_1_deep", "insp_single_warn"):
        it = items[0] if items else {}
        hide_photo = bool(cfg.get("hide_deep_photo") or cfg.get("hide_warn_photo"))
        gap_s = _card_gap(0.60)
        lw_def = full_w if hide_photo else (full_w - gap_s) * 0.50
        rw_def = 0.0 if hide_photo else (full_w - gap_s - lw_def)
        avail_h = max(6.0, safe_bot - safe_top)

        det_ov = (
            ovs.get("detail_0")
            if isinstance(ovs.get("detail_0"), dict)
            else (ovs.get("card_0") if isinstance(ovs.get("card_0"), dict) else {})
        )
        lx, ly, lw, lh, _ = resolve_box_cm(
            ovs.get("detail_0") or (ovs.get("card_0") if hide_photo else None),
            (1.30, safe_top, lw_def, avail_h),
            sw_cm,
            sh_cm,
        )
        ly = max(safe_top, ly)
        lh = min(lh, safe_bot - ly)
        body_pt = clamp_font_pt(det_ov.get("font_pt"), _card_font(0, 12.5), 9.0, 24.0)
        d_align = css_to_align(det_ov.get("align"), PP_ALIGN.LEFT)
        d_valign = css_to_valign(det_ov.get("valign"), MSO_ANCHOR.TOP)
        det_frameless = _is_card_frameless("detail_0") or _is_card_frameless("card_0")

        if not det_frameless:
            add_rect(slide, lx, ly, lw, lh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
        rich_body = clean_placeholder_text(it.get("detail_html")) or clean_placeholder_text(it.get("rich_html"))
        typo = resolve_typography(draft, cfg, "card_0", "warn_body")
        if rich_body:
            add_rich_html_textbox(
                slide,
                lx + 0.42,
                ly + 0.34,
                lw - 0.84,
                max(2.0, lh - 0.68),
                rich_body,
                theme=theme,
                default_pt=body_pt,
                default_color=theme.text,
                align=d_align,
                valign=d_valign,
                line_spacing=typo["line_spacing"],
                space_after_pt=typo["space_after_pt"],
                indent_em=typo["indent_em"],
            )
        else:
            tag = str(it.get("tag") or "重点案例").strip()
            sub = str(it.get("subtitle") or "现场点位 / 项目节点").strip()
            if d_align == PP_ALIGN.LEFT:
                add_auto_pill(slide, lx + 0.42, ly + 0.34, tag, theme=theme, fill=theme.primary_deep, text_color=theme.white, size_pt=10.5, max_w_cm=max(4.0, lw - 0.84))
                add_textbox(slide, lx + 0.42, ly + 1.16, lw - 0.84, 0.82, sub, theme=theme, size_pt=min(20.0, body_pt + 2.5), bold=True, color=theme.black, valign=MSO_ANCHOR.MIDDLE)
                add_hline(slide, lx + 0.42, ly + 2.08, lw - 0.84, color=theme.tint_line, pt=0.75)
                body_y, body_h = ly + 2.30, max(2.0, lh - 2.65)
            else:
                add_textbox(slide, lx + 0.42, ly + 0.40, lw - 0.84, 0.90, f"{tag} · {sub}", theme=theme, size_pt=min(20.0, body_pt + 2.5), bold=True, color=theme.black, align=d_align, valign=MSO_ANCHOR.MIDDLE)
                body_y, body_h = ly + 1.45, max(2.0, lh - 1.80)
            lines = [f"一、现场概况\n{it.get('summary') or it.get('description') or '双击直接填写深度说明与核心观察。'}"]
            if theme_text:
                lines.append(f"二、分析结论\n{theme_text}")
            act_txt = it.get("action") or it.get("measure")
            if act_txt:
                lines.append(f"{'三' if theme_text else '二'}、后续措施\n{act_txt}")
            add_textbox(
                slide,
                lx + 0.42,
                body_y,
                lw - 0.84,
                body_h,
                "\n\n".join(lines),
                theme=theme,
                size_pt=body_pt,
                color=theme.text,
                align=d_align,
                valign=d_valign,
                line_spacing=typo["line_spacing"],
            )

        if not hide_photo:
            rx, ry, rw, rh, _ = resolve_box_cm(ovs.get("photo_0"), (1.30 + lw_def + gap_s, safe_top, rw_def, avail_h), sw_cm, sh_cm)
            ry = max(safe_top, ry)
            rh = min(rh, safe_bot - ry)
            ph_frameless = _is_card_frameless("photo_0") or _is_card_frameless("card_0")
            if not ph_frameless:
                add_rect(slide, rx, ry, rw, rh, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
            _place_photo(it, _pick_img(it), rx + 0.24, ry + 0.24, rw - 0.48, max(2.0, rh - 0.48), frameless=ph_frameless)

    elif layout in ("photo_before_after", "insp_before_after"):
        it = items[0] if items else {}
        hide_th = bool(cfg.get("hide_theme_box"))
        if not hide_th:
            th_ov = ovs.get("theme_box") if isinstance(ovs.get("theme_box"), dict) else {}
            th_pt = clamp_font_pt(th_ov.get("font_pt"), 12.5, 9.5, 22.0)
            th_src = theme_html or theme_text
            if not th_src:
                tag_e = _html_mod.escape(f"{it.get('tag') or '对比案例'} · {it.get('subtitle') or ''}".strip(" ·"))
                desc_e = _html_mod.escape(str(it.get("summary") or it.get("description") or "改善前状态记录"))
                act_e = _html_mod.escape(str(it.get("action") or it.get("measure") or "改善后闭环效果验证"))
                pri = theme.primary_deep_hex
                th_src = f'<span data-color="{pri}" style="color:{pri}"><b>{tag_e}</b></span>  改善前：{desc_e}<br><span data-color="#52525B" style="color:#52525B">改善后：{act_e}</span>'

            th_typo = resolve_typography(draft, cfg, "theme_box", "theme_box")
            auto_th_h = max(1.65, min(4.60, est_rich_height_cm(th_src, full_w - 0.76, th_pt, line_spacing=th_typo["line_spacing"], pad_v=0.40, indent_em=th_typo["indent_em"])))
            tx, ty, tw, th, _ = resolve_box_cm(ovs.get("theme_box"), (1.30, safe_top, full_w, auto_th_h), sw_cm, sh_cm)
            ty = max(safe_top, ty)
            th = max(th, auto_th_h)

            if not (theme_transparent or _is_card_frameless("theme_box")):
                add_rect(slide, tx, ty, tw, th, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
                add_rect(slide, tx, ty, 0.11, th, fill=theme.primary_main, border=None, rounded=False)
            add_rich_html_textbox(
                slide,
                tx + 0.36,
                ty + 0.14,
                tw - 0.72,
                max(0.8, th - 0.24),
                th_src,
                theme=theme,
                default_pt=th_pt,
                default_color=theme.text,
                align=css_to_align(th_ov.get("align"), PP_ALIGN.LEFT),
                valign=css_to_valign(th_ov.get("valign"), MSO_ANCHOR.TOP),
                line_spacing=th_typo["line_spacing"],
                space_after_pt=th_typo["space_after_pt"],
                indent_em=th_typo["indent_em"],
            )
            ba_y = ty + th + 0.28
        else:
            ba_y = safe_top

        gap_ba = _card_gap(0.60)
        pw_ba = (full_w - gap_ba) / 2.0
        ba_h = max(5.2, safe_bot - ba_y)
        for idx, (lbl, pcol, slot) in enumerate([("对比前 · 现场记录", theme.alert_red, "before"), ("对比后 · 改善成果", theme.primary_deep, "after")]):
            def_r = (1.30 + idx * (pw_ba + gap_ba), ba_y, pw_ba, ba_h)
            px, py, pw, ph, has_c = resolve_box_cm(ovs.get(f"card_{idx}"), def_r, sw_cm, sh_cm)
            if not has_c or py < ba_y - 0.05:
                py = max(ba_y, py)
                ph = min(ph, max(4.8, safe_bot - py))
            c_fl = _is_card_frameless(f"card_{idx}")
            if not c_fl:
                add_rect(slide, px, py, pw, ph, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
            add_auto_pill(slide, px + (0.04 if c_fl else 0.28), py + (0.08 if c_fl else 0.22), lbl, theme=theme, fill=pcol, text_color=theme.white, size_pt=10.5)
            pic_y = py + (0.82 if c_fl else 0.94)
            pic_h = max(2.2, ph - (0.90 if c_fl else 1.14))
            _place_photo(it, _pick_img(it, force_slot=slot), px + (0.0 if c_fl else 0.24), pic_y, pw - (0.0 if c_fl else 0.48), pic_h, frameless=c_fl)

    elif layout in ("photo_theme_2", "photo_theme_3", "insp_theme_2", "insp_theme_3"):
        n_cols = 2 if layout in ("photo_theme_2", "insp_theme_2") else 3
        shown = items[:n_cols]
        has_theme = (not bool(cfg.get("hide_theme_box"))) and bool(theme_html or theme_text)

        if has_theme:
            th_ov = ovs.get("theme_box") if isinstance(ovs.get("theme_box"), dict) else {}
            th_pt = clamp_font_pt(th_ov.get("font_pt"), 12.5, 9.5, 22.0)
            th_src = theme_html or theme_text
            th_typo = resolve_typography(draft, cfg, "theme_box", "theme_box")
            auto_th_h = max(1.65, min(4.60, est_rich_height_cm(th_src, full_w - 0.80, th_pt, line_spacing=th_typo["line_spacing"], pad_v=0.40, indent_em=th_typo["indent_em"])))
            tx, ty, tw, th, _ = resolve_box_cm(ovs.get("theme_box"), (1.30, safe_top, full_w, auto_th_h), sw_cm, sh_cm)
            ty = max(safe_top, ty)
            th = max(th, auto_th_h)
            if not (theme_transparent or _is_card_frameless("theme_box")):
                add_rect(slide, tx, ty, tw, th, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.05)
                add_rect(slide, tx, ty, 0.11, th, fill=theme.primary_main, border=None, rounded=False)
            add_rich_html_textbox(
                slide,
                tx + 0.38,
                ty + 0.14,
                tw - 0.76,
                max(0.8, th - 0.24),
                th_src,
                theme=theme,
                default_pt=th_pt,
                default_color=theme.text,
                align=css_to_align(th_ov.get("align"), PP_ALIGN.LEFT),
                valign=css_to_valign(th_ov.get("valign"), MSO_ANCHOR.TOP),
                line_spacing=th_typo["line_spacing"],
                space_after_pt=th_typo["space_after_pt"],
                indent_em=th_typo["indent_em"],
            )
            card_y_def = ty + th + 0.28
            card_h_def = max(5.2, (safe_bot - 0.55) - card_y_def)
        else:
            card_y_def = safe_top
            card_h_def = max(6.0, (safe_bot - 0.55) - safe_top)

        gap = _card_gap(0.60 if n_cols == 2 else 0.48)
        pw_def = (full_w - gap * (n_cols - 1)) / n_cols

        specs = []
        row_extra_need = 0.0
        for idx in range(min(n_cols, len(shown))):
            it = shown[idx]
            ov = ovs.get(f"card_{idx}")
            def_r = (1.30 + idx * (pw_def + gap), card_y_def, pw_def, card_h_def)
            px, py, pw, ph, has_custom = resolve_box_cm(ov, def_r, sw_cm, sh_cm)
            py = max(card_y_def if has_theme else safe_top, py)
            ph = min(ph, safe_bot - py)
            fpt = _card_font(idx, 12.0 if n_cols == 2 else 11.2)
            hdr_html = _resolve_card_header_html(it, idx, theme)
            tw_h = max(2.0, pw - 0.52)
            if hdr_html:
                th_h = est_rich_height_cm(hdr_html, tw_h, fpt, line_spacing=1.26, pad_v=0.18)
                head_h = max(0.92, 0.22 + th_h)
                base_head = 1.25 if n_cols == 2 else 1.45
                if not has_custom:
                    row_extra_need = max(row_extra_need, max(0.0, head_h - base_head))
            else:
                head_h = 0.0
            specs.append((idx, it, px, py, pw, ph, has_custom, fpt, hdr_html, tw_h, head_h))

        avail_expand = max(0.0, safe_bot - (card_y_def + card_h_def))
        row_expand = min(row_extra_need, avail_expand)

        for (idx, it, px, py, pw, ph, has_custom, fpt, hdr_html, tw_h, head_h) in specs:
            actual_ph = ph if has_custom else min(safe_bot - py, ph + row_expand)
            bottom_pad = 0.20
            c_ov = ovs.get(f"card_{idx}") if isinstance(ovs.get(f"card_{idx}"), dict) else {}
            c_fl = _is_card_frameless(f"card_{idx}")
            c_align = css_to_align(c_ov.get("align"), PP_ALIGN.LEFT)
            if not c_fl:
                add_rect(slide, px, py, pw, actual_ph, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)

            if hdr_html:
                # Strict 65% minimum photo height protection!
                min_pic_h = actual_ph * 0.65
                max_head_h = max(0.85, actual_ph - min_pic_h - bottom_pad - 0.14)
                clamped_head_h = min(head_h, max_head_h)
                add_rich_html_textbox(
                    slide,
                    px + (0.04 if c_fl else 0.26),
                    py + 0.16,
                    pw - (0.08 if c_fl else 0.52),
                    max(0.60, clamped_head_h - 0.14),
                    hdr_html,
                    theme=theme,
                    default_pt=fpt,
                    default_color=theme.text,
                    default_bold=True,
                    align=c_align,
                    valign=MSO_ANCHOR.TOP,
                    line_spacing=1.24,
                    space_after_pt=2.0,
                    indent_exempt=True,
                )
                pic_y = py + clamped_head_h + 0.06
                pic_h = max(min_pic_h, actual_ph - clamped_head_h - bottom_pad - 0.08)
            else:
                # Pure photo mode (hidden header)
                pic_y = py + (0.04 if c_fl else 0.18)
                pic_h = max(2.0, actual_ph - (0.08 if c_fl else 0.36))

            _place_photo(it, _pick_img(it), px + (0.0 if c_fl else 0.24), pic_y, pw - (0.0 if c_fl else 0.48), pic_h, frameless=c_fl)

    else:
        # photo_grid_4: 2x2 left-photo / right-text grid
        shown = items[:4]
        gx4 = _card_gap(0.48)
        gy4 = max(0.24, min(1.10, gx4 * 0.84))
        cw4 = (full_w - gx4) / 2.0
        ch4 = (safe_bot - safe_top - gy4) / 2.0
        for idx, it in enumerate(shown):
            def_r = (1.30 + (idx % 2) * (cw4 + gx4), safe_top + (idx // 2) * (ch4 + gy4), cw4, ch4)
            c_ov = ovs.get(f"card_{idx}") if isinstance(ovs.get(f"card_{idx}"), dict) else {}
            c_fl = _is_card_frameless(f"card_{idx}")
            c_align = css_to_align(c_ov.get("align"), PP_ALIGN.LEFT)
            x, y, w, h, _ = resolve_box_cm(ovs.get(f"card_{idx}"), def_r, sw_cm, sh_cm)
            y = max(safe_top, y)
            h = min(h, safe_bot - y)
            fpt = _card_font(idx, 11.0)
            if not c_fl:
                add_rect(slide, x, y, w, h, fill=theme.white, border=theme.border, border_pt=0.75, rounded=True, radius=0.04)
            pic_w = max(3.6, w * 0.52)
            _place_photo(it, _pick_img(it), x + (0.04 if c_fl else 0.22), y + (0.04 if c_fl else 0.22), pic_w, max(1.8, h - (0.08 if c_fl else 0.44)), frameless=c_fl)
            tx = x + (0.26 if c_fl else 0.44) + pic_w
            tw = max(2.2, w - pic_w - (0.34 if c_fl else 0.66))
            card_html = clean_placeholder_text(it.get("card_html"))
            if not card_html:
                pri = theme.primary_deep_hex
                t_e = _html_mod.escape(str(it.get("tag") or f"案例 {idx + 1}"))
                s_e = _html_mod.escape(str(it.get("subtitle") or "现场节点")[:24])
                d_e = _html_mod.escape(str(it.get("summary") or it.get("description") or "点击补充现场观察")[:56])
                a_e = _html_mod.escape(str(it.get("action") or it.get("measure") or "明确跟进动作与时间节点")[:44])
                card_html = (
                    f'<span data-color="{pri}" style="color:{pri}"><b>{t_e}</b></span><br>'
                    f'<b>{s_e}</b><br>'
                    f'{d_e}<br>'
                    f'<span data-color="#64748B" style="color:#64748B">措施：{a_e}</span>'
                )
            add_rich_html_textbox(
                slide,
                tx,
                y + 0.22,
                tw,
                max(1.4, h - 0.44),
                card_html,
                theme=theme,
                default_pt=fpt,
                default_color=theme.text,
                align=c_align,
                valign=MSO_ANCHOR.TOP,
                line_spacing=1.26,
                space_after_pt=2.5,
                indent_exempt=True,
            )

    render_extra_textboxes(slide, cfg, theme=theme, sw_cm=sw_cm, sh_cm=sh_cm, draft=draft)
