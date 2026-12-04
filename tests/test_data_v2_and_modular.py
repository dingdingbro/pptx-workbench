"""Stage 1~3 Comprehensive Verification:
- 22 Business Data Styles (including T5, K5, P5, P6, C5, C6) & RenderTheme compliance
- Non-destructive Column View (hidden_cols, sort w/ pinned summary, col_widths 1:1 parity, col_align, num_format)
- Universal 4-Attachment Engine (kpi, side, points, alert + left/right & top/bottom)
- Multi-Block Split-Ratio, Smart Single Solid Anchor & user_moved 1:1 data_annot export
- Modular Element Hide, Header Space Reclamation, Frameless Cards & Centered Zero-Indent
"""
from __future__ import annotations

import io
import zipfile

import pytest
from pptx import Presentation
from pptx.enum.dml import MSO_FILL

from backend.engine.data_renderers.col_view import apply_col_view
from backend.engine.pipeline import render_pptx_bytes
from backend.engine.template_inspector import inspect_pptx_template
from scripts.generate_default_templates import generate_all_default_templates

NEW_6_VARIANTS = [
    "tbl_two_tier",
    "kpi_delta_rank",
    "prog_task_table",
    "prog_status_light",
    "chart_pct_stack",
    "chart_small_multiples",
]

ALL_22_VARIANTS = [
    "tbl_three_line",
    "tbl_focus_col",
    "tbl_inline_bars",
    "mat_heat_table",
    "tbl_two_tier",
    "kpi_cards",
    "kpi_hero_rank",
    "kpi_rank_table",
    "kpi_capsule_rank",
    "kpi_delta_rank",
    "prog_bars_card",
    "prog_donut_split",
    "prog_target_bar",
    "prog_kanban",
    "prog_task_table",
    "prog_status_light",
    "mat_full_line",
    "mat_bar_combo",
    "ins_stacked_alert",
    "ins_chart_points",
    "chart_pct_stack",
    "chart_small_multiples",
]


@pytest.fixture(scope="module")
def template_ctx(tmp_path_factory):
    d = tmp_path_factory.mktemp("tpls_v2")
    generate_all_default_templates(d)
    p = d / "corporate_slate_16x9.pptx"
    return p, inspect_pptx_template(p)["layout_map"]


def _build(template_ctx, draft):
    p, lmap = template_ctx
    return render_pptx_bytes(p, lmap, draft)


def _assert_zero_overflow(prs: Presentation, tol_cm: float = 0.22) -> None:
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


def _all_slide_texts(slide) -> str:
    texts = []
    for sh in slide.shapes:
        if sh.has_text_frame:
            texts.append(sh.text_frame.text)
        if sh.has_table:
            for row in sh.table.rows:
                for cell in row.cells:
                    texts.append(cell.text)
    return "\n".join(texts)


@pytest.mark.parametrize("variant", NEW_6_VARIANTS)
def test_new_6_styles_render_cleanly_and_obey_theme(template_ctx, variant: str):
    if variant == "tbl_two_tier":
        headers = ["大区", "营收-目标", "营收-实际", "利润-目标", "利润-实际"]
        rows = [
            ["华东区", "1200", "1350", "240", "285"],
            ["华南区", "950", "980", "190", "198"],
            ["华北区", "800", "760", "160", "145"],
        ]
    elif variant == "prog_task_table":
        headers = ["专项模块", "负责人", "当前状态", "完成进度"]
        rows = [
            ["核心引擎重构", "张工", "已完成", "100%"],
            ["多表分栏手柄", "李工", "推进中", "85%"],
            ["旧版接口下线", "王工", "延期预警", "45%"],
        ]
    else:
        headers = ["产线", "4月", "5月", "6月", "7月"]
        rows = [
            ["一车间", "88", "91", "93", "96"],
            ["二车间", "92", "90", "94", "95"],
            ["三车间", "85", "86", "84", "82"],
            ["四车间", "79", "83", "88", "91"],
        ]

    draft = {
        "title": f"V2 Style {variant}",
        "theme": {"mode": "preset", "preset_id": "executive_slate", "mood": "warm_layered", "font_family": "黑体"},
        "slides": [
            {
                "id": "s1",
                "kind": "data_sheet",
                "title": f"V2 新样式验证：{variant}",
                "subtitle": "主题自适应零硬编码校验",
                "variant": variant,
                "headers": headers,
                "rows": rows,
                "target_value": 90,
                "summary_mode": "sum",
                "annot_dock": "none",
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 1
    assert len(prs.slides[0].shapes) >= 2
    _assert_zero_overflow(prs)

    # Verify zero hardcoded legacy orange #EF7627 in slide/chart XML when using executive_slate
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        xml_blobs = [
            zf.read(n).decode("utf-8", errors="ignore")
            for n in zf.namelist()
            if n.startswith("ppt/slides/slide") or n.startswith("ppt/charts/chart")
        ]
    joined = "\n".join(xml_blobs).upper()
    assert "EF7627" not in joined


def test_col_view_non_destructive_sort_pin_and_1to1_width_parity(template_ctx):
    cfg = {
        "variant": "tbl_focus_col",
        "headers": ["区域", "内部编码", "目标", "实际", "达成率"],
        "rows": [
            ["华北", "N-03", "800", "720", "90.0%"],
            ["华东", "E-01", "1200", "1380", "115.0%"],
            ["华南", "S-02", "950", "969", "102.0%"],
            ["合计", "ALL", "2950", "3069", "104.0%"],
        ],
        "hidden_cols": [1],  # Hide '内部编码' non-destructively
        "sort": {"col": 4, "dir": "desc"},  # Sort by 达成率 desc, pin 合计 at bottom!
        "col_widths": [1.8, 1.0, 1.0, 1.2, 1.5],  # Visible cols [0,2,3,4] -> [1.8, 1.0, 1.2, 1.5] (sum = 5.5)
        "col_align": {"0": "left", "3": "right", "4": "center"},
        "num_format": "int",
        "highlight_col": "4",
    }

    out_cfg, cv = apply_col_view(cfg)
    assert cv is not None
    assert out_cfg["headers"] == ["区域", "目标", "实际", "达成率"]
    assert [r[0] for r in out_cfg["rows"]] == ["华东", "华南", "华北", "合计"]
    assert out_cfg["rows"][0][3] == "115%"  # num_format == 'int'
    assert out_cfg["highlight_col"] == "3"  # Remapped from raw index 4 -> visible index 3!

    draft = {
        "title": "ColView Parity",
        "slides": [
            dict(
                cfg,
                id="cv1",
                kind="data_sheet",
                title="列视图 1:1 几何与置底校验",
                annot_dock="none",
            )
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    sl = prs.slides[0]
    tbl_shapes = [sh for sh in sl.shapes if sh.has_table]
    assert len(tbl_shapes) == 1
    tbl = tbl_shapes[0].table
    assert len(tbl.columns) == 4
    assert tbl.cell(1, 0).text == "华东"
    assert tbl.cell(4, 0).text == "合计"

    total_w_cm = sum(c.width.cm for c in tbl.columns)
    expected_ratios = [1.8 / 5.5, 1.0 / 5.5, 1.2 / 5.5, 1.5 / 5.5]
    for idx, col in enumerate(tbl.columns):
        expected_cm = total_w_cm * expected_ratios[idx]
        assert abs(col.width.cm - expected_cm) <= 0.05


def test_universal_4_attachments_and_donut_other_grouping(template_ctx):
    # Test all 4 attachments simultaneously + P2 >6 slices auto-grouped into '其他'
    draft = {
        "title": "Attachments & P2 Grouping",
        "slides": [
            {
                "id": "att1",
                "kind": "data_sheet",
                "title": "四类通用挂件自由挂载",
                "variant": "tbl_three_line",
                "headers": ["部门", "预算", "执行率"],
                "rows": [
                    ["研发部", "520", "98.5%"],
                    ["市场部", "340", "92.0%"],
                    ["供应链", "280", "81.5%"],
                ],
                "attachments": {
                    "kpi": True,
                    "side": True,
                    "points": True,
                    "alert": True,
                    "side_pos": "left",
                    "alert_pos": "top",
                },
                "side_title": "管理层摘要",
                "side_text": "研发执行率最高，供应链需加快验收。",
                "alert_text": "供应链执行率低于 85% 预警线",
                "annot_dock": "none",
            },
            {
                "id": "p2_many",
                "kind": "data_sheet",
                "title": "超过6项环形图自动归并其他",
                "variant": "prog_donut_split",
                "headers": ["品类", "销售额"],
                "rows": [[f"品类{i}", str(100 - i * 8)] for i in range(1, 9)],
                "annot_dock": "none",
            },
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 2
    _assert_zero_overflow(prs)
    txt0 = _all_slide_texts(prs.slides[0])
    assert "管理层摘要" in txt0
    assert "供应链执行率低于 85% 预警线" in txt0
    txt1 = _all_slide_texts(prs.slides[1])
    assert "其他" in txt1


def test_multiblock_split_ratio_single_solid_anchor_and_user_moved_annot(template_ctx):
    # Two kpi_rank_table (K3) blocks on the same slide: 1st keeps solid primary_deep card, 2nd auto-downgrades!
    # Plus split_ratio 65:35 and user_moved 1:1 data_annot coordinates!
    draft = {
        "title": "Split Ratio & Single Solid Anchor",
        "theme": {"mode": "preset", "preset_id": "executive_slate", "font_family": "黑体"},
        "slides": [
            {
                "id": "mb_anchor",
                "kind": "data_sheet",
                "title": "多表自定义分栏比例与单锚点降级",
                "multi_layout": "split_h",
                "split_ratio": {"lay": "split_h", "r": [0.65, 0.35]},
                "sub_blocks": [
                    {
                        "id": "b1",
                        "subtitle": "主营业务排行",
                        "variant": "kpi_rank_table",
                        "headers": ["大区", "达成率"],
                        "rows": [["华东", "112%"], ["华南", "103%"], ["华北", "91%"]],
                    },
                    {
                        "id": "b2",
                        "subtitle": "创新业务排行",
                        "variant": "kpi_rank_table",
                        "headers": ["大区", "达成率"],
                        "rows": [["华东", "125%"], ["华南", "96%"], ["华北", "88%"]],
                    },
                ],
                "annot_dock": "bottom",
                "extra_textboxes": [
                    {
                        "id": "data_annot",
                        "role": "data_annot",
                        "user_moved": True,
                        "x": 12.0,
                        "y": 78.0,
                        "w": 70.0,
                        "h": 14.0,
                        "title": "自由拖放解读框：",
                        "text": "验证 user_moved=True 严格 1:1 坐标导出。",
                        "style": "accent_bar",
                    }
                ],
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    sl = prs.slides[0]
    _assert_zero_overflow(prs)

    sw_cm = prs.slide_width.cm
    sh_cm = prs.slide_height.cm
    expected_left = sw_cm * 0.12 + 0.36  # card left + inner text pad_x (0.36cm)
    expected_top = sh_cm * 0.78 + 0.18   # card top + inner text pad_y (0.18cm)
    annot_shapes = [
        sh for sh in sl.shapes
        if sh.has_text_frame and "自由拖放解读框" in sh.text_frame.text
    ]
    assert len(annot_shapes) >= 1
    assert any(abs(sh.left.cm - expected_left) < 0.12 and abs(sh.top.cm - expected_top) < 0.12 for sh in annot_shapes)

    # Verify Smart Single Anchor policy: at most 1 large solid primary rectangle (>2.5cm wide & >2.0cm tall)
    from backend.engine.theme import resolve_render_theme
    rtheme = resolve_render_theme(draft["theme"], None)
    brand_hexes = {rtheme.primary_main_hex.lstrip("#").upper(), rtheme.primary_deep_hex.lstrip("#").upper()}
    large_solid_rects = [
        sh for sh in sl.shapes
        if not sh.has_table and sh.width.cm >= 2.5 and sh.height.cm >= 2.0
        and sh.fill.type == MSO_FILL.SOLID
        and str(sh.fill.fore_color.rgb).upper() in brand_hexes
    ]
    assert len(large_solid_rects) == 1


def test_modular_visibility_space_reclamation_frameless_and_centered_zero_indent(template_ctx, sample_png_data_url):
    draft = {
        "title": "Modular Controls & Zero Indent",
        "typography": {"line_spacing": 1.35, "first_line_indent_em": 2.0, "space_after_pt": 4},
        "slides": [
            {
                "id": "cov1",
                "kind": "cover",
                "title": "精简无落款封面",
                "presenter": "不应出现的汇报人",
                "date": "2099-12-31",
                "hide_presenter": True,
                "hide_date": True,
            },
            {
                "id": "ds_reclaim",
                "kind": "data_sheet",
                "title": "隐藏主副标题的数据页",
                "subtitle": "隐藏的副标题",
                "hide_title": True,
                "hide_subtitle": True,
                "hide_frame": True,
                "variant": "tbl_three_line",
                "headers": ["指标", "数值"],
                "rows": [["营收", "1280"], ["利润", "310"]],
                "annot_dock": "none",
            },
            {
                "id": "ph_deep_full",
                "kind": "photo_report",
                "layout": "photo_single_deep",
                "title": "无配图全宽深度汇报页",
                "hide_subtitle": True,
                "hide_deep_photo": True,
                "items": [
                    {
                        "header_html": "重点整改结论",
                        "detail_html": "隐藏左侧照片后，右侧深度文字卡自动扩展至全页宽度。",
                    }
                ],
                "box_overrides": {"detail_0": {"frameless": True}},
            },
            {
                "id": "fc_center",
                "kind": "free_canvas",
                "free_preset": "section",
                "hide_header": True,
                "hide_section_accent": True,
                "free_images": [
                    {"id": "im1", "src": "img_1", "x": 60, "y": 25, "w": 30, "h": 40, "fit": "contain", "show_border": False}
                ],
                "extra_textboxes": [
                    {
                        "id": "center_tb",
                        "x": 15,
                        "y": 35,
                        "w": 40,
                        "h": 20,
                        "title": "",
                        "text": "居中对齐标题不应首行缩进",
                        "font_pt": 22,
                        "align": "center",
                        "style": "card",
                    },
                    {
                        "id": "left_tb",
                        "x": 15,
                        "y": 60,
                        "w": 40,
                        "h": 20,
                        "title": "",
                        "text": "左对齐有框正文应当保留两字符首行缩进",
                        "font_pt": 14,
                        "align": "left",
                        "style": "card",
                    },
                ],
            },
        ],
        "images": {"img_1": sample_png_data_url},
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 4
    _assert_zero_overflow(prs)

    # 1. Cover presenter & date hidden
    cov_txt = _all_slide_texts(prs.slides[0])
    assert "不应出现的汇报人" not in cov_txt
    assert "2099-12-31" not in cov_txt

    # 2. Data slide reclaimed top header space (table starts near ~1.45cm instead of ~3.45cm)
    ds_tbl = [sh for sh in prs.slides[1].shapes if sh.has_table][0]
    assert ds_tbl.top.cm <= 1.85

    # 3. Photo 1-deep with hide_deep_photo expands detail card to full width (> 28cm)
    ph_wide_shapes = [
        sh for sh in prs.slides[2].shapes
        if sh.has_text_frame and "全页宽度" in sh.text_frame.text
    ]
    assert len(ph_wide_shapes) >= 1
    assert ph_wide_shapes[0].width.cm >= 28.0

    # 4. Centered textbox auto-exempts <a:pPr indent="..."> while left-aligned card keeps indent
    slide4_xml = prs.slides[3]._element.xml
    assert 'algn="ctr"' in slide4_xml
    idx_ctr = slide4_xml.index("居中对齐标题不应首行缩进")
    p_start_ctr = slide4_xml.rfind("<a:p>", 0, idx_ctr)
    para_before_ctr = slide4_xml[p_start_ctr:idx_ctr]
    assert 'indent="' not in para_before_ctr

    idx_left = slide4_xml.index("左对齐有框正文应当保留两字符首行缩进")
    p_start_left = slide4_xml.rfind("<a:p>", 0, idx_left)
    para_before_left = slide4_xml[p_start_left:idx_left]
    assert 'indent="' in para_before_left


def test_narrow_multiblock_attachments_dock_bottom_and_deduplicate(template_ctx):
    """In split_h (<19.5cm per block), side conclusion card docks to bottom so the 5-col table keeps full block width."""
    draft = {
        "title": "Narrow Multi-Block Anti-Crowding",
        "slides": [
            {
                "id": "mb_crowding",
                "kind": "data_sheet",
                "title": "区域季度营收与达成率总览",
                "subtitle": "右侧栏支持 22 套商务风格实时预演、非破坏列视图与 4 类挂件 · 点击单元格原地编辑",
                "multi_layout": "split_h",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": "b1",
                        "subtitle": "右侧栏支持 22 套商务风格实时预演、非破坏列视图与 4 类挂件 · 点击单元格原地编辑",
                        "variant": "prog_status_light",
                        "headers": ["区域", "目标(万)", "实际(万)", "同比", "达成率"],
                        "rows": [
                            ["华东区", "1200", "1344", "+14.2%", "112.0%"],
                            ["华南区", "950", "988", "+9.8%", "104.0%"],
                            ["华北区", "820", "779", "+4.1%", "95.0%"],
                            ["西南区", "600", "528", "-2.3%", "88.0%"],
                            ["西北区", "450", "378", "+1.5%", "84.0%"],
                        ],
                        "target_value": 90,
                        "attachments": {"kpi": True, "side": True, "side_pos": "auto"},
                    },
                    {
                        "id": "b2",
                        "subtitle": "数据块 2",
                        "variant": "tbl_three_line",
                        "headers": ["维度", "目标", "实际", "达成率"],
                        "rows": [
                            ["华东区", "120", "132", "110%"],
                            ["华南区", "100", "98", "98%"],
                            ["华北区", "90", "84", "93%"],
                        ],
                        "attachments": {"side": True, "side_pos": "right"},
                    },
                ],
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    sl = prs.slides[0]
    _assert_zero_overflow(prs)

    tbls = [sh for sh in sl.shapes if sh.has_table]
    assert len(tbls) == 2
    # Left table (5-col prog_status_light with side_pos='auto') auto-docks side to bottom -> retains full ~15.3cm width!
    left_tbl = min(tbls, key=lambda sh: sh.left.cm)
    assert left_tbl.width.cm >= 14.5, f"Left table crushed to {left_tbl.width.cm:.2f}cm"
    # Right table (explicit side_pos='right') honors right-side placement with elastic width (~10-12cm, zero overflow)!
    right_tbl = max(tbls, key=lambda sh: sh.left.cm)
    assert 9.5 <= right_tbl.width.cm <= 12.5, f"Right table elastic width unexpected: {right_tbl.width.cm:.2f}cm"

    # Legacy duplicate slide subtitle on block 1 should be sanitized to '数据块 1'
    txt = _all_slide_texts(sl)
    assert "数据块 1" in txt
    assert "核心结论" in txt
    # In narrow mode (<19.5cm), auto KPI trims to 3 cells (dropping '统计项数')
    assert "统计项数" not in txt


def test_all_22_styles_narrow_split_h_with_attachments_zero_overflow(template_ctx):
    """Every single one of the 22 styles must export cleanly with zero overflow in narrow split_h + attachments."""
    headers = ["产线", "营收-Q1", "营收-Q2", "营收-Q3", "达成率"]
    rows = [
        ["华东区", "120", "135", "148", "112.0%"],
        ["华南区", "95", "102", "108", "104.0%"],
        ["华北区", "88", "84", "82", "95.0%"],
        ["西南区", "70", "68", "66", "88.0%"],
        ["西北区", "60", "58", "54", "84.0%"],
    ]
    slides = []
    for i in range(0, len(ALL_22_VARIANTS), 2):
        v1 = ALL_22_VARIANTS[i]
        v2 = ALL_22_VARIANTS[i + 1] if i + 1 < len(ALL_22_VARIANTS) else ALL_22_VARIANTS[0]
        slides.append(
            {
                "id": f"n22_{i}",
                "kind": "data_sheet",
                "title": f"窄双栏压力测试：{v1} vs {v2}",
                "multi_layout": "split_h",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": f"b_{i}_a",
                        "subtitle": v1,
                        "variant": v1,
                        "headers": headers,
                        "rows": rows,
                        "attachments": {"side": True, "side_pos": "auto"},
                    },
                    {
                        "id": f"b_{i}_b",
                        "subtitle": v2,
                        "variant": v2,
                        "headers": headers,
                        "rows": rows,
                        "attachments": {"side": True, "side_pos": "right"},
                    },
                ],
            }
        )
    raw = _build(template_ctx, {"title": "All 22 Narrow Responsive", "slides": slides})
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == len(slides)
    _assert_zero_overflow(prs)


def test_conclusion_card_autofit_dense_vs_sparse_and_balanced_gap(template_ctx):
    """Option A auto-fit: long text expands conclusion card height, sparse table keeps moderate breathing gap (no giant void)."""
    long_text = (
        "1. 华东与华南区超额完成季度目标（112% / 104%），高毛利大客户签约同比提升 14%，成为本季核心增长引擎；\n"
        "2. 华北、华中与东北区稳健达标（92%~95%），但新客转化周期拉长，需强化中腰部渠道复购转化；\n"
        "3. 西南与西北区受供应链排期与交付节拍影响暂低于 90% 基准线，下月将启动区域专项督导并倾斜交付资源。"
    )
    short_text = "三线整体稳健，核心产品线达标率领跑。"
    draft = {
        "title": "Dense vs Sparse Auto-Fit",
        "slides": [
            {
                "id": "cmp_stack",
                "kind": "data_sheet",
                "title": "结论卡自适应对比：数据多+说明多 vs 数据少+说明少",
                "multi_layout": "stack_v",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": "dense_top",
                        "subtitle": "密集场景：7 行明细 + 长业务点评",
                        "variant": "prog_status_light",
                        "headers": ["区域", "目标(万)", "实际(万)", "同比", "达成率"],
                        "rows": [
                            ["华东区", "1200", "1344", "+14.2%", "112.0%"],
                            ["华南区", "950", "988", "+9.8%", "104.0%"],
                            ["华北区", "820", "779", "+4.1%", "95.0%"],
                            ["华中区", "760", "714", "+2.6%", "94.0%"],
                            ["东北区", "520", "478", "+0.8%", "91.9%"],
                            ["西南区", "600", "528", "-2.3%", "88.0%"],
                            ["西北区", "450", "378", "+1.5%", "84.0%"],
                        ],
                        "target_value": 90,
                        "attachments": {"side": True, "side_pos": "bottom"},
                        "side_text": long_text,
                    },
                    {
                        "id": "sparse_bot",
                        "subtitle": "精简场景：3 行摘要 + 短句结论",
                        "variant": "tbl_focus_col",
                        "headers": ["产品线", "目标", "实际", "达成率"],
                        "rows": [
                            ["核心引擎", "120", "132", "110%"],
                            ["数据平台", "100", "98", "98%"],
                            ["移动端", "90", "84", "93%"],
                        ],
                        "attachments": {"side": True, "side_pos": "bottom"},
                        "side_text": short_text,
                    },
                ],
            },
            {
                "id": "sparse_right",
                "kind": "data_sheet",
                "title": "少行表右侧结论卡高度贴合校验",
                "variant": "tbl_three_line",
                "headers": ["产品线", "目标", "实际", "达成率"],
                "rows": [
                    ["核心引擎", "120", "132", "110%"],
                    ["数据平台", "100", "98", "98%"],
                    ["移动端", "90", "84", "93%"],
                ],
                "attachments": {"side": True, "side_pos": "right"},
                "side_text": short_text,
                "annot_dock": "none",
            },
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 2
    _assert_zero_overflow(prs)

    # Slide 1: long conclusion box must be taller than short conclusion box
    sl0 = prs.slides[0]
    long_box = next(sh for sh in sl0.shapes if sh.has_text_frame and "核心增长引擎" in sh.text_frame.text)
    short_box = next(sh for sh in sl0.shapes if sh.has_text_frame and "核心产品线达标率领跑" in sh.text_frame.text)
    assert long_box.height.cm > short_box.height.cm

    # Slide 2: sparse 3-row table right-side conclusion card should NOT blindly stretch to full ~13cm slide height!
    sl1 = prs.slides[1]
    side_box = next(sh for sh in sl1.shapes if sh.has_text_frame and "核心产品线达标率领跑" in sh.text_frame.text)
    assert side_box.height.cm <= 7.5, f"Sparse right card over-stretched to {side_box.height.cm:.2f}cm"


def test_split_h_bottom_conclusion_cards_auto_align_1to1(template_ctx):
    """In split_h (table + KPI on left, chart on right), both bottom conclusion cards must auto-align top, bottom, height & font."""
    draft = {
        "title": "Split-H Auto Bottom Alignment",
        "slides": [
            {
                "id": "p3_align",
                "kind": "data_sheet",
                "title": "区域季度营收与达成率总览",
                "multi_layout": "split_h",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": "blk_l",
                        "subtitle": "数据块 1",
                        "variant": "prog_status_light",
                        "headers": ["区域", "目标", "实际", "同比", "达成率"],
                        "rows": [
                            ["华东区", "1200", "1344", "+14%", "112.0%"],
                            ["华南区", "950", "988", "+9%", "104.0%"],
                            ["华北区", "820", "779", "+4%", "95.0%"],
                            ["西南区", "600", "528", "-2%", "88.0%"],
                            ["西北区", "450", "378", "+1%", "84.0%"],
                        ],
                        "target_value": 90,
                        "attachments": {"kpi": True, "side": True, "side_pos": "auto"},
                    },
                    {
                        "id": "blk_r",
                        "subtitle": "数据块 2",
                        "variant": "mat_bar_combo",
                        "headers": ["维度", "目标", "实际", "达成率"],
                        "rows": [
                            ["华东区", "120", "132", "110%"],
                            ["华南区", "100", "98", "98%"],
                            ["华北区", "90", "84", "93%"],
                        ],
                        "attachments": {"kpi": False, "side": True, "side_pos": "auto"},
                    },
                ],
            }
        ],
    }
    raw = _build(template_ctx, draft)
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 1
    _assert_zero_overflow(prs)

    sl = prs.slides[0]
    # Locate the two "核心结论" pill shapes and the two conclusion textboxes (left vs right halves)
    pills = sorted(
        [sh for sh in sl.shapes if sh.has_text_frame and sh.text_frame.text.strip() == "核心结论"],
        key=lambda s: s.left.cm,
    )
    assert len(pills) == 2
    assert abs(pills[0].top.cm - pills[1].top.cm) <= 0.08, (
        f"Conclusion pills not aligned: left={pills[0].top.cm:.2f}cm vs right={pills[1].top.cm:.2f}cm"
    )

    body_boxes = sorted(
        [
            sh
            for sh in sl.shapes
            if sh.has_text_frame
            and sh.text_frame.text.strip() != "核心结论"
            and any(abs(sh.top.cm - p.top.cm) < 1.2 and sh.left.cm > p.left.cm and sh.left.cm - p.left.cm < 4.0 for p in pills)
        ],
        key=lambda s: s.left.cm,
    )
    assert len(body_boxes) == 2
    # Left block has KPI strip enabled so its conclusion deduplicates to complementary facts; right block has no KPI
    assert "高于均值" in body_boxes[0].text_frame.text or "首末差距" in body_boxes[0].text_frame.text
    assert "标杆表现" in body_boxes[1].text_frame.text
    assert abs(body_boxes[0].top.cm - body_boxes[1].top.cm) <= 0.08
    assert abs(body_boxes[0].height.cm - body_boxes[1].height.cm) <= 0.08
    assert abs((body_boxes[0].top.cm + body_boxes[0].height.cm) - (body_boxes[1].top.cm + body_boxes[1].height.cm)) <= 0.08

