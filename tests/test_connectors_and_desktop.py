"""Phase 4 Verification: Data Connectors API, Full Multi-Cabin Export & Form 3 Desktop Server Smoke Test."""
from __future__ import annotations

import base64
import io
import zipfile

from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation

from backend.main import app
from desktop.app import EmbeddedBackendServer, find_free_port

client = TestClient(app)


def _tiny_jpeg_data_url(rgb: tuple = (37, 99, 235)) -> str:
    img = Image.new("RGB", (640, 400), rgb)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_connectors_api_samples_and_url_guard():
    r = client.get("/api/connectors/samples")
    assert r.status_code == 200
    datasets = r.json()["datasets"]
    assert len(datasets) == 4

    for ds in datasets:
        r2 = client.get(f"/api/connectors/samples/{ds['id']}")
        assert r2.status_code == 200
        body = r2.json()
        assert len(body["headers"]) >= 4
        assert len(body["rows"]) >= 4

    r404 = client.get("/api/connectors/samples/nonexistent_id")
    assert r404.status_code == 404

    # Reject non-http(s) schemes for security
    r_bad = client.post("/api/connectors/fetch-url", json={"url": "file:///etc/passwd"})
    assert r_bad.status_code == 400


def test_full_multi_cabin_end_to_end_export():
    tpls = client.get("/api/templates").json()["templates"]
    tid = tpls[0]["id"]
    local_images = {
        "local:img1": _tiny_jpeg_data_url((37, 99, 235)),
        "local:img2": _tiny_jpeg_data_url((22, 163, 74)),
    }

    draft = {
        "schema_version": "1.1",
        "title": "Q3 综合运营复盘报告",
        "theme": {"mode": "template", "mood": "warm_layered", "font_family": "黑体"},
        "typography": {"line_spacing": 1.3, "first_line_indent_em": 0, "space_after_pt": 3},
        "slides": [
            {"id": "s_cov", "kind": "cover", "title": "Q3 综合运营复盘报告", "presenter": "运营分析组", "date": "2026-10-01"},
            {"id": "s_toc", "kind": "toc", "toc_layout": "auto", "toc_order": "row", "items": ["营收指标", "趋势分析", "现场实拍", "下阶段计划"]},
            {
                "id": "s_sec",
                "kind": "free_canvas",
                "free_preset": "section",
                "hide_header": True,
                "extra_textboxes": [
                    {"id": "t1", "x": 10, "y": 24, "w": 20, "h": 15, "text": "01", "font_pt": 52, "bold": True, "style": "transparent"},
                    {"id": "t2", "x": 10, "y": 46, "w": 72, "h": 16, "text": "核心经营数据洞察", "font_pt": 36, "bold": True, "style": "transparent"},
                ],
            },
            {
                "id": "s_data_mb",
                "kind": "data_sheet",
                "title": "区域营收与履约双表对比",
                "multi_layout": "split_h",
                "sub_blocks": [
                    {
                        "id": "b1",
                        "subtitle": "区域营收达成",
                        "variant": "tbl_focus_col",
                        "headers": ["区域", "目标", "实际", "达成率"],
                        "rows": [["华东", "1200", "1344", "112%"], ["华南", "950", "988", "104%"]],
                    },
                    {
                        "id": "b2",
                        "subtitle": "按期率进度",
                        "variant": "prog_target_bar",
                        "headers": ["团队", "按期率"],
                        "rows": [["交付一组", "96.9%"], ["交付二组", "94.2%"]],
                        "target_value": 95,
                    },
                ],
                "annot_dock": "bottom",
                "extra_textboxes": [
                    {"id": "data_annot", "x": 3.8, "y": 76.2, "w": 92.4, "h": 16.5, "title": "核心结论：", "text": "营收与履约双达标。", "font_pt": 12.5, "style": "accent_bar"}
                ],
            },
            {
                "id": "s_photo",
                "kind": "photo_report",
                "layout": "photo_before_after",
                "title": "标杆区域改善前后对比",
                "items": [
                    {
                        "id": "p1",
                        "tag": "示范区 01",
                        "summary": "定置定位改造完成，通道净宽提升 35%",
                        "action": "全区推广标准化模板",
                        "before_photo": "local:img1",
                        "after_photo": "local:img2",
                    }
                ],
            },
            {
                "id": "s_sum",
                "kind": "free_canvas",
                "free_preset": "summary",
                "title": "下阶段重点计划",
                "extra_textboxes": [
                    {
                        "id": "e1", "x": 4, "y": 21, "w": 92, "h": 65,
                        "title": "关键里程碑",
                        "text_html": '1. <b>全面推广</b> <span data-color="#DC2626" style="color:#DC2626">数据自动同步</span><br>2. <span data-bg="#FEF08A">完成全员模板培训</span>',
                        "font_pt": 14, "style": "accent_bar",
                    }
                ],
            },
            {"id": "s_end", "kind": "ending"},
        ],
    }

    r = client.post("/api/export/pptx", json={"template_id": tid, "draft": draft, "local_images": local_images})
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.openxmlformats-officedocument.presentationml")

    raw = r.content
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 7

    # Ensure zero duplicate zip entries and EA CJK font written cleanly
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = zf.namelist()
        assert len(names) == len(set(names)), "Duplicate ZIP entry detected!"
        slide_xmls = "\n".join(zf.read(n).decode("utf-8", errors="ignore") for n in names if n.startswith("ppt/slides/slide"))
        assert 'typeface="黑体"' in slide_xmls


def test_desktop_embedded_server_ephemeral_port_smoke():
    p = find_free_port()
    assert p > 1024
    srv = EmbeddedBackendServer(host="127.0.0.1", port=0)
    try:
        assert srv.start() is True
        assert srv.port > 1024
    finally:
        srv.stop()
