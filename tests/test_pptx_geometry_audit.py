"""Real .pptx geometry & overflow audit suite (Phase 1 P0 hard gate).

Verifies:
1. Pure-function layout_math parity, fit_table_pt restrained scaling & narrow/wide CJK+EN handling
2. Two-stage alloc_min_want row height allocation for stack_v & grid_4 (sparse vs dense blocks)
3. Export-time real .pptx shape audit across all 22 variants, narrow multi-block layouts,
   mixed CJK+English wide tables, manual table_font_pt override, and multi-theme export:
   - Zero out-of-bounds shapes beyond slide edges
   - Zero table row-height overflow pushing past slide bottom
   - Reasonable attachment/card text fit
"""
from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Dict, List

import pytest
from pptx import Presentation

from backend.engine.data_renderers.layout_math import (
    PT_CM,
    alloc_min_want,
    compute_auto_row_ratios,
    count_lines,
    fit_table_pt,
)
from backend.engine.pipeline import render_pptx_bytes
from backend.engine.template_inspector import inspect_pptx_template
from scripts.generate_default_templates import generate_all_default_templates

CM = 360000.0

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


def _builtin_tpl(tmp_path: Path) -> tuple[Path, dict]:
    tpls = generate_all_default_templates(tmp_path)
    tpl_path = tpls[0]
    lmap = inspect_pptx_template(tpl_path).get("layout_map") or {}
    return tpl_path, lmap


def _audit_pptx_slides(pptx_bytes: bytes) -> List[str]:
    prs = Presentation(io.BytesIO(pptx_bytes))
    sw_cm = prs.slide_width / CM
    sh_cm = prs.slide_height / CM
    issues: List[str] = []

    for si, sl in enumerate(prs.slides):
        for sh in sl.shapes:
            x = sh.left / CM
            y = sh.top / CM
            w = sh.width / CM
            h = sh.height / CM
            # 1) Slide boundary check (allow small template background art that covers full slide)
            if x < -0.15 or y < -0.15 or (x + w) > sw_cm + 0.15 or (y + h) > sh_cm + 0.15:
                issues.append(f"Slide {si+1}: shape out-of-bounds ({x:.2f},{y:.2f},{w:.2f}x{h:.2f})")

            # 2) Table total row height check: must not exceed frame height or slide safe bottom
            if getattr(sh, "has_table", False) and sh.has_table:
                tbl = sh.table
                row_sum = sum(r.height / CM for r in tbl.rows)
                if row_sum > h + 0.35:
                    issues.append(
                        f"Slide {si+1}: table row height sum {row_sum:.2f}cm exceeds frame {h:.2f}cm"
                    )
                if y + row_sum > sh_cm - 0.30:
                    issues.append(
                        f"Slide {si+1}: table bottom {y + row_sum:.2f}cm exceeds slide safe bottom {sh_cm - 0.30:.2f}cm"
                    )
    return issues


def test_fit_table_pt_restrained_and_width_aware():
    # Sparse 3-row table: scales up gently but never cartoonishly huge (<= 15.0pt)
    sparse = fit_table_pt(
        ["区域", "目标", "实际", "达成率"],
        [["华东", "120", "132", "110%"], ["华南", "100", "98", "98%"], ["华北", "90", "88", "97.8%"]],
        30.0,
        11.0,
        variant="tbl_three_line",
    )
    assert 13.0 <= sparse["pt"] <= 15.0
    assert sparse["dense"] is False

    # Wide 7-col CJK + English mixed table in narrow 13cm half-slide: shrinks cleanly to avoid breaking headers
    wide_narrow = fit_table_pt(
        ["Product Line", "Q1 Rev", "Q2 Rev", "Q3 Rev", "Q4 Rev", "YoY%", "Status"],
        [
            ["Cloud Platform", "$1,240K", "$1,380K", "$1,520K", "$1,690K", "+36.3%", "On Track"],
            ["AI Analytics", "$820K", "$910K", "$1,040K", "$1,180K", "+43.9%", "Exceed"],
            ["Mobile Suite", "$640K", "$620K", "$660K", "$710K", "+10.9%", "Watch"],
            ["Security Ops", "$490K", "$530K", "$575K", "$610K", "+24.5%", "On Track"],
            ["Data Mesh", "$310K", "$355K", "$410K", "$480K", "+54.8%", "Exceed"],
            ["Edge Runtime", "$220K", "$240K", "$265K", "$290K", "+31.8%", "On Track"],
            ["Legacy Core", "$410K", "$390K", "$370K", "$350K", "-14.6%", "Risk"],
            ["Partner API", "$180K", "$210K", "$235K", "$270K", "+50.0%", "Exceed"],
        ],
        13.0,
        7.0,
        variant="tbl_three_line",
    )
    assert 7.5 <= wide_narrow["pt"] <= 10.5


def test_alloc_min_want_and_grid4_elastic_rows():
    # Dense 10-row top table vs sparse 2-row bottom table in stack_v & grid_4
    dense_blk = {
        "variant": "tbl_three_line",
        "subtitle": "全量明细（10行）",
        "headers": ["部门", "预算", "实际", "达成率"],
        "rows": [[f"业务部{i}", "100", str(90 + i), f"{90+i}%"] for i in range(1, 11)],
    }
    sparse_blk = {
        "variant": "tbl_three_line",
        "subtitle": "汇总摘要（2行）",
        "headers": ["汇总项", "数值", "达成率"],
        "rows": [["核心业务", "820", "104%"], ["创新业务", "240", "96%"]],
    }
    sv = compute_auto_row_ratios([dense_blk, sparse_blk], "stack_v", 31.3, 12.6)
    assert sv[0] > 0.56 and sv[1] < 0.44
    assert abs(sum(sv) - 1.0) < 0.01

    g4 = compute_auto_row_ratios([dense_blk, dense_blk, sparse_blk, sparse_blk], "grid_4", 31.3, 12.6)
    assert g4[0] > 0.56 and g4[1] < 0.44
    assert abs(sum(g4) - 1.0) < 0.01

    # Direct alloc_min_want sanity: guarantees mins then distributes wants
    out = alloc_min_want(10.0, [2.0, 2.0], [7.0, 3.0])
    assert out[0] > out[1]
    assert abs(sum(out) - 10.0) < 0.01


def test_real_pptx_audit_all_22_variants_and_multiblock(tmp_path: Path):
    tpl_path, lmap = _builtin_tpl(tmp_path)
    headers = ["区域", "4月", "5月", "6月", "7月", "达成率"]
    rows = [
        ["华东区", "88", "91", "93", "96", "96.0%"],
        ["华南区", "82", "85", "88", "91", "91.0%"],
        ["华北区", "79", "80", "83", "86", "86.0%"],
        ["西南区", "74", "76", "79", "82", "82.0%"],
        ["西北区", "70", "72", "74", "78", "78.0%"],
    ]

    slides: List[Dict[str, Any]] = []
    # All 22 variants in narrow split_h pairs (11 slides) + attachments
    for i in range(0, len(ALL_22_VARIANTS), 2):
        v1 = ALL_22_VARIANTS[i]
        v2 = ALL_22_VARIANTS[i + 1]
        slides.append(
            {
                "id": f"audit_pair_{i}",
                "kind": "data_sheet",
                "title": f"窄双栏审计：{v1} + {v2}",
                "multi_layout": "split_h",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": f"b_{i}_0",
                        "subtitle": f"左块 {v1}",
                        "variant": v1,
                        "headers": headers,
                        "rows": rows,
                        "attachments": {"kpi": True, "side": True, "side_pos": "auto"},
                    },
                    {
                        "id": f"b_{i}_1",
                        "subtitle": f"右块 {v2}",
                        "variant": v2,
                        "headers": headers,
                        "rows": rows,
                        "attachments": {"side": True, "side_pos": "bottom"},
                    },
                ],
            }
        )

    # Dense 12-row + sparse 3-row grid_4 slide + wide English/Chinese mixed table
    dense_rows = [[f"Region-{r} 事业部", f"${r*120}K", f"${r*135}K", f"{80+r}%", "已完成" if r % 2 == 0 else "推进中"] for r in range(1, 13)]
    sparse_rows = [["Alpha", "120", "138", "115%"], ["Beta", "95", "92", "96.8%"]]
    slides.append(
        {
            "id": "audit_grid4_elastic",
            "kind": "data_sheet",
            "title": "四宫格疏密弹性行高与防撑破审计",
            "multi_layout": "grid_4",
            "annot_dock": "none",
            "sub_blocks": [
                {"id": "g0", "subtitle": "密集12行表", "variant": "tbl_three_line", "headers": ["团队", "预算", "实际", "达成率", "状态"], "rows": dense_rows},
                {"id": "g1", "subtitle": "任务状态表", "variant": "prog_task_table", "headers": ["团队", "预算", "实际", "达成率", "状态"], "rows": dense_rows[:10]},
                {"id": "g2", "subtitle": "稀疏2行表", "variant": "tbl_focus_col", "headers": ["组别", "目标", "实际", "达成率"], "rows": sparse_rows, "attachments": {"side": True, "side_pos": "bottom"}},
                {"id": "g3", "subtitle": "灯号达标表", "variant": "prog_status_light", "headers": ["组别", "目标", "实际", "达成率"], "rows": sparse_rows, "attachments": {"side": True, "side_pos": "bottom"}},
            ],
        }
    )

    # Manual table_font_pt override respected AND tightened against bottom overflow
    slides.append(
        {
            "id": "audit_manual_pt",
            "kind": "data_sheet",
            "title": "手动字号覆盖与导出防撑破测试",
            "variant": "tbl_three_line",
            "headers": ["团队", "预算", "实际", "达成率", "状态"],
            "rows": dense_rows,
            "table_font_pt": 14,
            "annot_dock": "none",
        }
    )

    for mood in ("clean_editorial", "charcoal_executive"):
        draft = {
            "theme": {"mood": mood},
            "slides": [
                {"id": "cov", "kind": "cover", "title": "Geometry Audit Deck", "subtitle": mood},
                *slides,
                {"id": "end", "kind": "ending"},
            ],
        }
        raw = render_pptx_bytes(tpl_path, lmap, draft)
        assert len(raw) > 20_000
        issues = _audit_pptx_slides(raw)
        assert not issues, f"Geometry audit issues under theme={mood}:\n" + "\n".join(issues)

    # Confirm manual table_font_pt=14 was respected on the manual slide
    prs = Presentation(io.BytesIO(raw))
    manual_slide = prs.slides[-2]
    tbl_shapes = [sh for sh in manual_slide.shapes if getattr(sh, "has_table", False) and sh.has_table]
    assert tbl_shapes
    cell_pts = [
        run.font.size.pt
        for r in tbl_shapes[0].table.rows
        for c in r.cells
        for p in c.text_frame.paragraphs
        for run in p.runs
        if run.font.size is not None
    ]
    assert any(abs(pt - 14.0) < 0.2 for pt in cell_pts), f"Manual table_font_pt=14 not preserved: {cell_pts[:5]}"


def test_phase2_general_purpose_fact_profiles_and_deduplication():
    from backend.engine.data_renderers.attachments import _compute_auto_facts, _resolve_attachment_content

    # Profile 1: Pure text status schedule — must NOT fabricate percentages or averages
    f_txt = _compute_auto_facts(
        ["任务", "负责人", "状态"],
        [["需求评审", "张三", "已完成"], ["接口联调", "李四", "推进中"], ["压测上线", "王五", "延期预警"]],
        key_col=2,
        is_pct=False,
        lower_better=False,
    )
    assert f_txt["profile"] == "text_status"
    res_txt = _resolve_attachment_content({}, {"kpi": True, "alert": True, "side": True, "points": True}, f_txt, "prog_task_table")
    assert "延期" in res_txt["alert_txt"] or "风险" in res_txt["alert_txt"]
    assert "达到目标" not in res_txt["side_inline_txt"]

    # Profile 2: Rate / Target — KPI shows avg/best/worst/count, so Side & Points must pick complementary facts (above/hit/spread)!
    f_rate = _compute_auto_facts(
        ["大区", "达成率"],
        [["华东", "105%"], ["华南", "96%"], ["华北", "88%"], ["西南", "82%"]],
        key_col=1,
        is_pct=True,
        lower_better=False,
        cfg={"target_value": 90},
    )
    assert f_rate["profile"] == "rate_or_target"
    res_rate = _resolve_attachment_content({}, {"kpi": True, "alert": True, "side": True, "points": True}, f_rate, "tbl_three_line")
    assert res_rate["has_hero"] is False  # avg already shown in KPI band!
    assert "标杆表现" not in res_rate["side_body_txt"]  # best already shown in KPI band!
    assert ("高于均值" in res_rate["side_body_txt"]) or ("达到目标" in res_rate["side_body_txt"])
    assert res_rate["pts"] and res_rate["pts"][0] != res_rate["side_body_txt"]

    # Profile 3: Absolute financial metric — must use total / share / spread, NEVER fake "90% target" or "百分点"
    f_abs = _compute_auto_facts(
        ["产品线", "季度营收(万)"],
        [["云平台", "520"], ["AI引擎", "340"], ["安全产品", "180"], ["基础底座", "110"]],
        key_col=1,
        is_pct=False,
        lower_better=False,
    )
    assert f_abs["profile"] == "absolute_metric"
    res_abs = _resolve_attachment_content({}, {"kpi": True, "side": True, "points": True}, f_abs, "tbl_three_line")
    combined = res_abs["side_body_txt"] + " ".join(res_abs["pts"])
    assert "百分点" not in combined
    assert "达到目标 90" not in combined
    assert "头部集中度" in combined or "高于均值" in combined or "首末相差" in combined


def test_phase2_full_row_sync_and_horizontal_points_grid(tmp_path: Path):
    from backend.engine.data_renderers.layout_math import fit_restrained_side_pt, pick_horizontal_points_grid

    # Horizontal points auto-column selection: narrow area collapses to 1-2 cols so sentences never chop into slivers
    wide_g = pick_horizontal_points_grid(["第一条要点内容", "第二条要点内容", "第三条要点内容"], 26.0, 10.4)
    narrow_g = pick_horizontal_points_grid(["第一条较长核心要点结论", "第二条较长核心要点结论", "第三条较长核心要点结论"], 10.0, 10.4)
    assert wide_g["cols"] == 3
    assert narrow_g["cols"] <= 2

    # Side card font stays restrained (never 18pt giant poster text)
    side_pt = fit_restrained_side_pt("短结论一句。", 6.0, 9.0, 10.8)
    assert 9.6 <= side_pt <= 12.5

    # Export a split_h slide where Left is wide-col auto (docks bottom) & Right is narrow-col auto (links to bottom!),
    # plus Left has subtitle and Right has empty subtitle -> both main areas should align top & bottom cleanly
    tpl_path, lmap = _builtin_tpl(tmp_path)
    draft = {
        "theme": {"mood": "clean_editorial"},
        "slides": [
            {
                "id": "p2_sync",
                "kind": "data_sheet",
                "title": "阶段二全维度同行对齐测试",
                "multi_layout": "split_h",
                "annot_dock": "none",
                "sub_blocks": [
                    {
                        "id": "l",
                        "subtitle": "左表（有小标题 + KPI + 底部说明）",
                        "variant": "tbl_three_line",
                        "headers": ["区域", "Q1", "Q2", "Q3", "Q4", "达成率"],
                        "rows": [["华东", "100", "110", "120", "130", "108%"], ["华南", "90", "95", "98", "102", "102%"], ["华北", "85", "88", "90", "92", "94%"]],
                        "attachments": {"kpi": True, "side": True, "points": True, "side_pos": "auto"},
                    },
                    {
                        "id": "r",
                        "subtitle": "",
                        "variant": "prog_bars_card",
                        "headers": ["区域", "达成率"],
                        "rows": [["华东", "108%"], ["华南", "102%"], ["华北", "94%"]],
                        "attachments": {"kpi": True, "side": True, "side_pos": "auto"},
                    },
                ],
            }
        ],
    }
    raw = render_pptx_bytes(tpl_path, lmap, draft)
    issues = _audit_pptx_slides(raw)
    assert not issues, f"Phase 2 export audit issues: {issues}"


def test_phase3_3state_chart_labels_and_zero_leak_empty_annot(tmp_path: Path):
    from backend.engine.data_renderers.layout_math import resolve_chart_labels_on

    # Auto mode hides labels on crowded 6-series narrow line/bar charts, shows on clean 2-series wide charts
    assert resolve_chart_labels_on({"data_labels_mode": "auto"}, "mat_full_line", 28.0, 2, 6) is True
    assert resolve_chart_labels_on({"data_labels_mode": "auto"}, "mat_full_line", 12.0, 5, 8) is False
    assert resolve_chart_labels_on({"data_labels_mode": "auto"}, "mat_bar_combo", 13.0, 4, 8) is False
    assert resolve_chart_labels_on({"data_labels_mode": "on"}, "mat_bar_combo", 13.0, 4, 8) is True
    assert resolve_chart_labels_on({"data_labels_mode": "off"}, "mat_bar_combo", 28.0, 2, 4) is False

    # Empty data_annot (default title + empty text) must NOT leak into exported .pptx
    tpl_path, lmap = _builtin_tpl(tmp_path)
    draft = {
        "theme": {"mood": "clean_editorial"},
        "slides": [
            {
                "id": "p3_ghost",
                "kind": "data_sheet",
                "title": "阶段三幽灵解读框与三档标签测试",
                "variant": "mat_bar_combo",
                "headers": ["大区", "Q1", "Q2", "Q3", "Q4"],
                "rows": [["华东", "100", "110", "120", "130"], ["华南", "90", "95", "98", "102"], ["华北", "85", "88", "90", "92"]],
                "data_labels_mode": "auto",
                "annot_dock": "bottom",
                "extra_textboxes": [
                    {"id": "data_annot", "role": "data_annot", "x": 3.8, "y": 76.2, "w": 92.4, "h": 16.5, "title": "核心数据解读：", "text": ""}
                ],
            }
        ],
    }
    raw = render_pptx_bytes(tpl_path, lmap, draft)
    issues = _audit_pptx_slides(raw)
    assert not issues
    prs = Presentation(io.BytesIO(raw))
    all_texts = [sh.text_frame.text for sh in prs.slides[0].shapes if sh.has_text_frame]
    assert not any("核心数据解读" in t for t in all_texts), f"Empty data_annot leaked into .pptx: {all_texts}"
