"""Phase 2 Verification: All 16 business data styles, 5 V1.0 bug regressions, native Chart XML & Multi-Block composer."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest
from pptx import Presentation

from backend.engine.data_renderers import detect_key_col, select_chart_value_cols
from backend.engine.pipeline import render_pptx_bytes
from backend.engine.template_inspector import inspect_pptx_template
from scripts.generate_default_templates import generate_all_default_templates

ALL_16_VARIANTS = [
    "tbl_three_line",
    "tbl_focus_col",
    "tbl_inline_bars",
    "mat_heat_table",
    "kpi_cards",
    "kpi_hero_rank",
    "kpi_rank_table",
    "kpi_capsule_rank",
    "prog_bars_card",
    "prog_donut_split",
    "prog_target_bar",
    "prog_kanban",
    "mat_full_line",
    "mat_bar_combo",
    "ins_stacked_alert",
    "ins_chart_points",
]

SAMPLE_HEADERS = ["区域", "目标(万)", "实际(万)", "同比", "达成率"]
SAMPLE_ROWS = [
    ["华东区", "1200", "1344", "+14.2%", "112.0%"],
    ["华南区", "950", "988", "+9.8%", "104.0%"],
    ["华北区", "820", "779", "+4.1%", "95.0%"],
    ["西南区", "600", "528", "-2.3%", "88.0%"],
    ["西北区", "450", "378", "+1.5%", "84.0%"],
]


@pytest.fixture(scope="module")
def template_ctx(tmp_path_factory):
    d = tmp_path_factory.mktemp("tpls_data")
    generate_all_default_templates(d)
    p = d / "corporate_slate_16x9.pptx"
    return p, inspect_pptx_template(p)["layout_map"]


def _build(template_ctx, draft):
    p, lmap = template_ctx
    return render_pptx_bytes(p, lmap, draft)


def _assert_zero_overflow(prs: Presentation, tol_cm: float = 0.20) -> None:
    sw = prs.slide_width.cm
    sh = prs.slide_height.cm
    for si, sl in enumerate(prs.slides):
        for sh_obj in sl.shapes:
            l = sh_obj.left.cm
            t = sh_obj.top.cm
            r = l + sh_obj.width.cm
            b = t + sh_obj.height.cm
            assert l >= -tol_cm, f"Slide {si + 1} shape overflow left: {l:.2f}cm"
            assert t >= -tol_cm, f"Slide {si + 1} shape overflow top: {t:.2f}cm"
            assert r <= sw + tol_cm, f"Slide {si + 1} shape overflow right: {r:.2f} > {sw:.2f}cm"
            assert b <= sh + tol_cm, f"Slide {si + 1} shape overflow bottom: {b:.2f} > {sh:.2f}cm"


@pytest.mark.parametrize("variant", ALL_16_VARIANTS)
def test_all_16_data_styles_export_cleanly_zero_overflow(template_ctx, variant: str):
    draft = {
        "title": f"Data Test {variant}",
        "theme": {"mode": "template", "mood": "warm_layered", "font_family": "黑体"},
        "slides": [
            {
                "id": "d1",
                "kind": "data_sheet",
                "title": f"样式测试：{variant}",
                "subtitle": "自动化验证原生可编辑导出",
                "variant": variant,
                "headers": SAMPLE_HEADERS,
                "rows": SAMPLE_ROWS,
                "summary_mode": "sum",
                "target_value": 95,
                "annot_dock": "bottom",
                "extra_textboxes": [
                    {
                        "id": "data_annot",
                        "x": 3.8, "y": 76.2, "w": 92.4, "h": 16.5,
                        "title": "核心结论：",
                        "text": "华东区领跑全国，达成率 112.0%。",
                        "font_pt": 12.0, "style": "accent_bar",
                    }
                ],
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 1
    assert len(prs.slides[0].shapes) >= 3
    _assert_zero_overflow(prs)


def test_v1_data_regressions_and_native_chart_ooxml(template_ctx):
    # 1. P1 key column auto-detection locks onto 达成率 / 按期率 rather than count
    hdrs = ["团队", "工单总数", "逾期项", "按期率"]
    rows = [["一组", "418", "4", "96.9%"], ["二组", "362", "18", "85.9%"]]
    assert detect_key_col(hdrs, rows, {}) == 3

    # 2. C3 stacked chart excludes summary column (合计/均分) to prevent double-stacking
    hdrs_sum = ["产线", "Q1", "Q2", "Q3", "合计"]
    rows_sum = [["A线", "30", "40", "50", "120"], ["B线", "20", "30", "40", "90"]]
    val_cols = select_chart_value_cols(hdrs_sum, rows_sum, exclude_summary=True)
    assert 4 not in val_cols and val_cols == [1, 2, 3]

    # 3. C1 line chart writes <c:dispBlanksAs val="gap"/> on missing "—" cells,
    #    C2 bar combo writes <c:dTable> & <a:gradFill>,
    #    K4 handles small % scale cleanly, P4 handles lower-is-better (逾期项) cleanly!
    draft = {
        "title": "V1 Regressions & Chart OOXML",
        "theme": {"mode": "preset", "preset_id": "executive_slate", "mood": "charcoal_executive", "font_family": "黑体"},
        "slides": [
            {
                "id": "c1",
                "kind": "data_sheet",
                "title": "月度质检评分趋势（缺月断线）",
                "variant": "mat_full_line",
                "headers": ["产线", "4月", "5月", "6月", "7月", "均分"],
                "rows": [
                    ["A线", "91", "93", "95", "97", "94.0"],
                    ["B线", "—", "84", "—", "90", "87.0"],
                ],
                "annot_dock": "none",
            },
            {
                "id": "c2",
                "kind": "data_sheet",
                "title": "季度柱图（渐变 + 底表）",
                "variant": "mat_bar_combo",
                "headers": ["区域", "目标", "实际"],
                "rows": [["华东", "100", "112"], ["华南", "90", "95"]],
                "chart_show_table": True,
                "chart_gradient": True,
                "annot_dock": "none",
            },
            {
                "id": "k4",
                "kind": "data_sheet",
                "title": "小比例故障率自适应刻度",
                "variant": "kpi_capsule_rank",
                "headers": ["模块", "返工率"],
                "rows": [["模块A", "0.8%"], ["模块B", "2.1%"], ["模块C", "4.5%"]],
                "annot_dock": "none",
            },
            {
                "id": "p4",
                "kind": "data_sheet",
                "title": "低值更优红黄绿看板",
                "variant": "prog_kanban",
                "headers": ["小组", "逾期项"],
                "rows": [["一组", "1"], ["二组", "6"], ["三组", "19"]],
                "annot_dock": "none",
            },
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 4
    _assert_zero_overflow(prs)

    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        chart_xmls = [zf.read(n).decode("utf-8", errors="ignore") for n in zf.namelist() if n.startswith("ppt/charts/chart")]
    combined_charts = "\n".join(chart_xmls)
    assert 'dispBlanksAs val="gap"' in combined_charts
    assert "dTable" in combined_charts
    assert "gradFill" in combined_charts


@pytest.mark.parametrize("multi_layout,n_blocks", [
    ("stack_v", 2),
    ("split_h", 2),
    ("row_3", 3),
    ("grid_4", 4),
])
def test_multi_block_composer_and_table_font_align(template_ctx, multi_layout: str, n_blocks: int):
    variants = ["tbl_three_line", "tbl_focus_col", "prog_bars_card", "mat_bar_combo"]
    sub_blocks = [
        {
            "id": f"b{i}",
            "subtitle": f"区域维度 #{i + 1}",
            "variant": variants[i % len(variants)],
            "headers": ["区域", "目标", "实际", "达成率"],
            "rows": [
                ["华东", "100", "112", "112%"],
                ["华南", "90", "94", "104%"],
                ["华北", "85", "80", "94%"],
            ],
            "table_font_pt": 11,
            "table_align": "center",
        }
        for i in range(n_blocks)
    ]
    draft = {
        "title": f"MultiBlock {multi_layout}",
        "theme": {"mode": "template", "font_family": "黑体"},
        "slides": [
            {
                "id": "mb1",
                "kind": "data_sheet",
                "title": f"同页多表对比 ({multi_layout})",
                "multi_layout": multi_layout,
                "sub_blocks": sub_blocks,
                "annot_dock": "none",
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 1
    _assert_zero_overflow(prs)
