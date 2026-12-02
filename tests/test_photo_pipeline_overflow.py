"""Phase 3 Verification: 5 Photo Report layouts, EXIF transpose, <500px 2x upscale, 65% floor, hide header & zero overflow."""
from __future__ import annotations

import base64
import io
from pathlib import Path

import pytest
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from backend.engine.pipeline import render_pptx_bytes
from backend.engine.primitives import add_fitted_picture_bytes
from backend.engine.template_inspector import inspect_pptx_template
from backend.engine.theme import resolve_render_theme
from scripts.generate_default_templates import generate_all_default_templates


def _make_data_url(w: int, h: int, color: tuple, *, exif_orientation: int = 1, fmt: str = "JPEG") -> str:
    img = Image.new("RGB", (w, h), color)
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, w - 9, h - 9], outline=(255, 255, 255), width=4)
    buf = io.BytesIO()
    save_kwargs = {"format": fmt}
    if fmt == "JPEG":
        exif = img.getexif()
        exif[274] = exif_orientation  # 274 = EXIF Orientation tag
        save_kwargs["exif"] = exif.tobytes()
        save_kwargs["quality"] = 88
    img.save(buf, **save_kwargs)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    mime = "image/jpeg" if fmt == "JPEG" else "image/png"
    return f"data:{mime};base64,{b64}"


@pytest.fixture(scope="module")
def template_ctx(tmp_path_factory):
    d = tmp_path_factory.mktemp("tpls_photo")
    generate_all_default_templates(d)
    p = d / "modern_terracotta_16x9.pptx"
    return p, inspect_pptx_template(p)["layout_map"]


def _build(template_ctx, draft, local_images):
    p, lmap = template_ctx
    return render_pptx_bytes(p, lmap, draft, local_images)


def _assert_zero_overflow(prs: Presentation, tol_cm: float = 0.20) -> None:
    sw = prs.slide_width.cm
    sh = prs.slide_height.cm
    for si, sl in enumerate(prs.slides):
        for sh_obj in sl.shapes:
            l = sh_obj.left.cm
            t = sh_obj.top.cm
            r = l + sh_obj.width.cm
            b = t + sh_obj.height.cm
            assert l >= -tol_cm, f"Slide {si + 1} overflow left: {l:.2f}cm"
            assert t >= -tol_cm, f"Slide {si + 1} overflow top: {t:.2f}cm"
            assert r <= sw + tol_cm, f"Slide {si + 1} overflow right: {r:.2f} > {sw:.2f}cm"
            assert b <= sh + tol_cm, f"Slide {si + 1} overflow bottom: {b:.2f} > {sh:.2f}cm"


def test_exif_transpose_and_small_image_2x_upscale():
    prs = Presentation()
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    theme = resolve_render_theme({}, {})

    # 1) Rotated portrait photo (800x400 with EXIF Orientation=6 -> transposed to 400x800!)
    rot_url = _make_data_url(800, 400, (37, 99, 235), exif_orientation=6)
    raw_rot = base64.b64decode(rot_url.split(",", 1)[1])
    add_fitted_picture_bytes(sl, raw_rot, 1.0, 1.0, 10.0, 10.0, theme=theme, mode="contain")

    # 2) Small screenshot (<500px max edge, 320x200 -> 2x Lanczos upscale to 640x400 PNG!)
    small_url = _make_data_url(320, 200, (217, 107, 39), exif_orientation=1)
    raw_small = base64.b64decode(small_url.split(",", 1)[1])
    add_fitted_picture_bytes(sl, raw_small, 12.0, 1.0, 10.0, 6.0, theme=theme, mode="stretch")

    pics = [sh for sh in sl.shapes if sh.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert len(pics) == 2
    assert pics[0].image.size == (400, 800)
    assert pics[1].image.size == (640, 400)
    assert pics[1].image.ext == "png"


@pytest.mark.parametrize("layout", [
    "photo_single_deep",
    "photo_before_after",
    "photo_theme_2",
    "photo_theme_3",
    "photo_grid_4",
])
def test_all_5_photo_layouts_export_and_zero_overflow(template_ctx, layout: str):
    local_images = {
        "local:p1": _make_data_url(960, 640, (30, 64, 175)),
        "local:p2": _make_data_url(960, 640, (22, 163, 74)),
        "local:p3": _make_data_url(960, 640, (217, 119, 6)),
        "local:p4": _make_data_url(960, 640, (124, 58, 237)),
    }
    items = [
        {
            "id": f"it{i}",
            "tag": f"点位 0{i}",
            "subtitle": f"区域巡检节点 {i}",
            "summary": "现场标识清晰，物料定置定位符合标准规范要求。",
            "action": "保持常态化巡检并沉淀标准图示。",
            "before_photo": f"local:p{i}",
            "after_photo": f"local:p{(i % 4) + 1}",
        }
        for i in range(1, 5)
    ]
    draft = {
        "title": f"Photo {layout}",
        "theme": {"mode": "template", "font_family": "黑体"},
        "slides": [
            {
                "id": "ph1",
                "kind": "photo_report",
                "layout": layout,
                "title": f"图文实拍验证：{layout}",
                "subtitle": "自动 EXIF 纠偏与零溢出校验",
                "theme_text": "顶部多行主题总结：第一行概述本阶段现场亮点；第二行明确下阶段重点整改方向与责任闭环节点。",
                "photo_fit": "stretch",
                "items": items,
            }
        ],
    }
    raw = _build(template_ctx, draft, local_images)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 1
    pics = [sh for sh in prs.slides[0].shapes if sh.shape_type == MSO_SHAPE_TYPE.PICTURE]
    expected_min_pics = {"photo_single_deep": 1, "photo_before_after": 2, "photo_theme_2": 2, "photo_theme_3": 3, "photo_grid_4": 4}[layout]
    assert len(pics) >= expected_min_pics
    _assert_zero_overflow(prs)


def test_65_percent_photo_floor_top_summary_reflow_and_pure_photo_mode(template_ctx):
    local_images = {
        "local:a": _make_data_url(1000, 700, (37, 99, 235)),
        "local:b": _make_data_url(1000, 700, (16, 185, 129)),
    }
    long_header = "超长卡片标题测试：" + "这是一个故意写得很长的现场发现描述用于验证即使标题自动换行很多行也不会把照片压扁低于65%保底高度。" * 3
    long_theme = "第一段总体复盘：本季度开展多轮跨部门专项巡检。\n第二段重点发现：标准化作业面貌大幅改善，局部标识仍需微调。\n第三段后续计划：本周内完成全部复核并沉淀案例手册。"

    draft = {
        "title": "Photo Protection Tests",
        "theme": {"mode": "template", "font_family": "黑体"},
        "slides": [
            {
                "id": "ph_floor",
                "kind": "photo_report",
                "layout": "photo_theme_2",
                "title": "65% 照片保底与纯图模式对比",
                "theme_text": long_theme,
                "photo_fit": "stretch",
                "items": [
                    {
                        "id": "i1",
                        "tag": "左卡（超长标题）",
                        "summary": long_header,
                        "before_photo": "local:a",
                        "hide_card_header": False,
                    },
                    {
                        "id": "i2",
                        "tag": "右卡（纯图模式）",
                        "summary": long_header,
                        "before_photo": "local:b",
                        "hide_card_header": True,
                    },
                ],
            }
        ],
    }
    raw = _build(template_ctx, draft, local_images)
    prs = Presentation(io.BytesIO(raw))
    _assert_zero_overflow(prs)

    # Identify pictures sorted left-to-right (skip slide background picture if any by width < 25cm)
    pics = sorted(
        [sh for sh in prs.slides[0].shapes if sh.shape_type == MSO_SHAPE_TYPE.PICTURE and sh.width.cm < 25.0],
        key=lambda x: x.left.cm,
    )
    assert len(pics) == 2
    left_pic, right_pic = pics[0], pics[1]

    # Top multi-line summary pushed cards down well below safe_top (3.45cm + >2.0cm theme_box)
    assert left_pic.top.cm > 5.5
    # Right card (pure photo mode, hide_card_header=True) is taller than left card (with header)
    assert right_pic.height.cm > left_pic.height.cm + 0.5
    # Left card still protects >= 65% of its card height (~>= 6.0cm even after long header + theme box)
    assert left_pic.height.cm >= 5.5
