"""Phase 1 end-to-end test suite: MIT templates, security inspector, Shell/TOC cloning, FreeCanvas, typography & API."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

from backend.engine.pipeline import render_pptx_bytes
from backend.engine.template_inspector import (
    extract_template_bg_image,
    extract_template_slots,
    inspect_pptx_template,
)


def test_builtin_templates_generated_and_inspected(client, test_templates_dir: Path):
    resp = client.get("/api/templates")
    assert resp.status_code == 200
    tpls = resp.json()["templates"]
    assert len(tpls) == 2

    ids = {t["id"] for t in tpls}
    assert ids == {"builtin_corporate_slate", "builtin_modern_terracotta"}

    for t in tpls:
        fpath = test_templates_dir / t["filename"]
        assert fpath.is_file()
        info = inspect_pptx_template(fpath)
        assert info["slide_count"] == 4
        assert abs(info["width_cm"] - 33.87) < 0.2
        assert abs(info["height_cm"] - 19.05) < 0.2
        assert info["theme_colors"].get("accent1") in ("#2563EB", "#D96B27")

        # Verify all 4 background slots extract cleanly
        for slot in ("cover", "toc", "content", "ending"):
            bg = extract_template_bg_image(fpath, info["layout_map"], slot)
            assert bg is not None, f"Missing bg for {t['id']}:{slot}"
            assert len(bg[0]) > 2000

        # Verify generic TOC prototype clustering detects exact template icon shape
        slots = extract_template_slots(fpath, info["layout_map"])
        assert slots["toc_style"]["has_prototype"] is True
        expected_shape = "oval" if t["id"] == "builtin_corporate_slate" else "round_rect"
        assert slots["toc_style"]["shape_kind"] == expected_shape
        assert len(slots["toc"]) == 4


def test_inspector_rejects_vba_macros_and_corrupt_zip(tmp_path: Path, test_templates_dir: Path):
    # Corrupt ZIP
    bad = tmp_path / "corrupt.pptx"
    bad.write_bytes(b"not a zip at all")
    with pytest.raises(ValueError, match="损坏|无效"):
        inspect_pptx_template(bad)

    # Inject fake vbaProject.bin into a copy of builtin template
    src = test_templates_dir / "corporate_slate_16x9.pptx"
    macro_pptx = tmp_path / "macro.pptx"
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(macro_pptx, "w") as zout:
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.writestr("ppt/vbaProject.bin", b"FAKE_VBA")

    with pytest.raises(ValueError, match="VBA"):
        inspect_pptx_template(macro_pptx)


@pytest.mark.parametrize(
    "tpl_filename,expected_auto_shape,toc_count",
    [
        ("corporate_slate_16x9.pptx", MSO_SHAPE.OVAL, 2),
        ("corporate_slate_16x9.pptx", MSO_SHAPE.OVAL, 6),
        ("corporate_slate_16x9.pptx", MSO_SHAPE.OVAL, 8),
        ("modern_terracotta_16x9.pptx", MSO_SHAPE.ROUNDED_RECTANGLE, 3),
        ("modern_terracotta_16x9.pptx", MSO_SHAPE.ROUNDED_RECTANGLE, 7),
    ],
)
def test_shell_cover_toc_cloning_and_ending_relocation(
    test_templates_dir: Path,
    tpl_filename: str,
    expected_auto_shape,
    toc_count: int,
):
    tpl_path = test_templates_dir / tpl_filename
    info = inspect_pptx_template(tpl_path)
    items = [f"第 {i + 1} 章节核心主题" for i in range(toc_count)]

    draft = {
        "title": "Q3 季度运营复盘",
        "theme": {"mode": "template", "font_family": "黑体"},
        "slides": [
            {"id": "c", "kind": "cover", "title": "Q3 季度运营复盘", "presenter": "项目组", "date": "2026-10-15"},
            {"id": "t", "kind": "toc", "toc_layout": "auto", "toc_order": "col", "items": items},
            {"id": "e", "kind": "ending"},
        ],
    }

    out_bytes = render_pptx_bytes(tpl_path, info["layout_map"], draft)
    prs = Presentation(io.BytesIO(out_bytes))
    assert len(prs.slides) == 3

    # Cover text updated cleanly
    cover_txt = "\n".join(sh.text_frame.text for sh in prs.slides[0].shapes if sh.has_text_frame)
    assert "Q3 季度运营复盘" in cover_txt
    assert "项目组" in cover_txt

    # TOC cloned exact template icon shape DNA with unique cNvPr ids and zero orphaned custDataLst
    toc_sl = prs.slides[1]
    icon_shapes = [
        sh
        for sh in toc_sl.shapes
        if sh.shape_type == 1 and sh.auto_shape_type == expected_auto_shape
    ]
    assert len(icon_shapes) == toc_count

    cNvPr_ids = [
        el.get("id")
        for el in toc_sl._element.iter()
        if el.tag.endswith("}cNvPr") and el.get("id")
    ]
    assert len(cNvPr_ids) == len(set(cNvPr_ids)), "Duplicate cNvPr ids detected after TOC cloning!"
    assert not list(toc_sl._element.findall(".//" + qn("p:custDataLst")))

    toc_text = "\n".join(sh.text_frame.text for sh in toc_sl.shapes if sh.has_text_frame)
    assert f"0{toc_count}" in toc_text
    assert f"第 {toc_count} 章节核心主题" in toc_text

    # Ending slide preserved as last slide
    assert prs.slides[-1].slide_layout.name == prs.slide_layouts[info["layout_map"]["ending_layout"]].name


def test_free_canvas_rich_text_typography_ea_fonts_and_empty_skip(
    test_templates_dir: Path,
    sample_png_data_url: str,
    sample_exif_rotated_jpeg_data_url: str,
):
    tpl_path = test_templates_dir / "corporate_slate_16x9.pptx"
    info = inspect_pptx_template(tpl_path)

    draft = {
        "title": "自由页与排版全检",
        "theme": {"mode": "preset", "preset_id": "emerald_finance", "font_family": "微软雅黑"},
        "typography": {"line_spacing": 1.5, "first_line_indent_em": 2.0, "space_after_pt": 6.0},
        "slides": [
            {"id": "c", "kind": "cover", "title": "自由页与排版全检", "presenter": "分析团队", "date": "2026-10-15"},
            {
                "id": "sec",
                "kind": "free_canvas",
                "free_preset": "section",
                "hide_header": True,
                "extra_textboxes": [
                    {"id": "n1", "x": 10, "y": 24, "w": 20, "h": 15, "text": "01", "font_pt": 52, "bold": True, "style": "transparent"},
                    {"id": "t1", "x": 10, "y": 46, "w": 70, "h": 16, "text": "章节一：经营分析", "font_pt": 36, "bold": True, "style": "transparent"},
                ],
            },
            {
                "id": "sum",
                "kind": "free_canvas",
                "free_preset": "summary",
                "hide_header": False,
                "title": "多行大标题第一行\n第二行测试",
                "subtitle": "副标题不缩进",
                "extra_textboxes": [
                    {
                        "id": "b1",
                        "x": 4, "y": 22, "w": 45, "h": 65,
                        "title": "关键结论",
                        "text_html": '常规正文 <span data-color="#D9262A" data-bg="#FFF3B0" style="font-style:italic;text-decoration:underline"><b>重点警示词</b></span> 结尾',
                        "font_pt": 14,
                        "style": "accent_bar",
                    }
                ],
                "free_images": [
                    {"id": "i1", "src": "local:small_png", "x": 52, "y": 22, "w": 42, "h": 30, "fit": "contain"},
                    {"id": "i2", "src": "local:rot_jpg", "x": 52, "y": 55, "w": 42, "h": 32, "fit": "contain"},
                ],
            },
            # Empty placeholder slide should be skipped automatically!
            {"id": "empty_free", "kind": "free_canvas", "hide_header": True, "extra_textboxes": [], "free_images": []},
            {"id": "e", "kind": "ending"},
        ],
    }

    out_bytes = render_pptx_bytes(
        tpl_path,
        info["layout_map"],
        draft,
        local_images={
            "local:small_png": sample_png_data_url,
            "local:rot_jpg": sample_exif_rotated_jpeg_data_url,
        },
    )
    prs = Presentation(io.BytesIO(out_bytes))
    # 5 slides in draft minus 1 empty slide => 4 slides!
    assert len(prs.slides) == 4

    # Check Section slide: 52pt & 36pt preserved, no header placeholder
    sec_sl = prs.slides[1]
    pts = [
        r.font.size.pt
        for sh in sec_sl.shapes
        if sh.has_text_frame
        for p in sh.text_frame.paragraphs
        for r in p.runs
        if r.font.size is not None
    ]
    assert 52.0 in pts and 36.0 in pts

    # Check Summary slide: rich highlight XML, italic/underline, first-line indent on body ONLY, EA font XML, and 2 pictures
    sum_sl = prs.slides[2]
    highlights = list(sum_sl._element.findall(".//" + qn("a:highlight")))
    assert len(highlights) >= 1, "Expected native OOXML <a:highlight> on highlighted run"

    # Verify tri-font XML (a:latin / a:ea / a:cs) set to 微软雅黑 on content slide
    ea_fonts = {el.get("typeface") for el in sum_sl._element.iter() if el.tag.endswith("}ea") and el.get("typeface")}
    assert "微软雅黑" in ea_fonts

    # Verify body paragraph received <a:pPr indent="..."> while title did NOT
    indented_texts = []
    for sh in sum_sl.shapes:
        if not sh.has_text_frame:
            continue
        for p in sh.text_frame.paragraphs:
            pPr = p._p.find(qn("a:pPr"))
            if pPr is not None and pPr.get("indent"):
                indented_texts.append(p.text)
    assert any("常规正文" in t for t in indented_texts)
    assert not any("多行大标题" in t for t in indented_texts)

    # Verify 2 embedded pictures (one 2x upscaled small PNG + one EXIF-transposed portrait JPEG)
    pics = [sh for sh in sum_sl.shapes if sh.shape_type == 13]
    assert len(pics) == 2
    # EXIF transposed JPEG should be taller-ratio (width < height) inside its box
    assert pics[1].width.cm < pics[1].height.cm


def test_fastapi_endpoints_end_to_end(client, test_templates_dir: Path):
    assert client.get("/api/health").status_code == 200
    assert client.get("/").status_code == 200

    cfg = client.get("/api/config").json()
    assert cfg["app_name"] == "PPTX Workbench"
    assert len(cfg["theme_presets"]) == 5

    # Slots & BG endpoints
    r_slots = client.get("/api/templates/builtin_corporate_slate/slots")
    assert r_slots.status_code == 200
    assert r_slots.json()["derived_theme"]["primary_main"]

    r_bg = client.get("/api/templates/builtin_corporate_slate/bg/cover")
    assert r_bg.status_code == 200
    assert r_bg.headers["content-type"].startswith("image/")

    # Streaming export endpoint
    payload = {
        "template_id": "builtin_modern_terracotta",
        "draft": {
            "title": "接口流式导出测试",
            "slides": [
                {"id": "c", "kind": "cover", "title": "接口流式导出测试", "presenter": "测试组", "date": "2026-10-15"},
                {"id": "t", "kind": "toc", "items": ["概述", "数据", "总结"]},
                {"id": "e", "kind": "ending"},
            ],
        },
        "local_images": {},
    }
    r_exp = client.post("/api/export/pptx", json=payload)
    assert r_exp.status_code == 200
    assert "presentationml" in r_exp.headers["content-type"]
    prs = Presentation(io.BytesIO(r_exp.content))
    assert len(prs.slides) == 3

    # Upload VBA macro rejection via API
    src = test_templates_dir / "corporate_slate_16x9.pptx"
    buf = io.BytesIO()
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(buf, "w") as zout:
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.writestr("ppt/vbaProject.bin", b"BAD")
    r_bad = client.post(
        "/api/templates",
        files={"file": ("evil.pptx", buf.getvalue(), "application/octet-stream")},
    )
    assert r_bad.status_code == 400
    assert "VBA" in r_bad.json()["detail"]
