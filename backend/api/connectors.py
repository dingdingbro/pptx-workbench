"""Backend Data Connector endpoints: 100% neutral sample datasets + optional CORS-safe JSON/CSV proxy."""
from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict, List
from urllib.parse import urlparse
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/api/connectors", tags=["connectors"])

SAMPLE_DATASETS: Dict[str, Dict[str, Any]] = {
    "regional_sales": {
        "id": "regional_sales",
        "name": "区域季度营收与达成率",
        "hint": "5 大区目标 / 实际 / 达成率 / 同比",
        "headers": ["区域", "目标(万)", "实际(万)", "同比", "达成率"],
        "rows": [
            ["华东区", "1200", "1344", "+14.2%", "112.0%"],
            ["华南区", "950", "988", "+9.8%", "104.0%"],
            ["华北区", "820", "779", "+4.1%", "95.0%"],
            ["西南区", "600", "528", "-2.3%", "88.0%"],
            ["西北区", "450", "378", "+1.5%", "84.0%"],
        ],
    },
    "ops_sla": {
        "id": "ops_sla",
        "name": "服务团队月度 SLA 履约总览",
        "hint": "订单量 / 按期交付 / 逾期项 / 按期率",
        "headers": ["团队", "工单总数", "按期完成", "逾期项", "返工项", "按期率"],
        "rows": [
            ["交付一组", "418", "405", "4", "3", "96.9%"],
            ["交付二组", "362", "341", "9", "5", "94.2%"],
            ["交付三组", "295", "270", "12", "7", "91.5%"],
            ["交付四组", "241", "207", "18", "11", "85.9%"],
            ["支持中心", "168", "161", "3", "2", "95.8%"],
        ],
    },
    "quality_trend": {
        "id": "quality_trend",
        "name": "产线质检月度评分趋势",
        "hint": "5 产线 4~9 月得分矩阵 + 历史均分（含缺月断线）",
        "headers": ["产线", "4月", "5月", "6月", "7月", "8月", "9月", "均分"],
        "rows": [
            ["A 产线", "91", "93", "94", "95", "96", "97", "94.3"],
            ["B 产线", "86", "88", "87", "90", "91", "93", "89.2"],
            ["C 产线", "—", "84", "86", "85", "88", "90", "86.6"],
            ["D 产线", "82", "79", "83", "84", "86", "88", "83.7"],
            ["E 产线", "78", "76", "79", "81", "83", "85", "80.3"],
        ],
    },
    "project_milestones": {
        "id": "project_milestones",
        "name": "重点项目交付里程碑看板",
        "hint": "需求 / 研发 / 联调 / 上线状态与完成率",
        "headers": ["项目模块", "负责人", "完成率", "当前状态", "计划节点"],
        "rows": [
            ["核心引擎重构", "研发一组", "100%", "已完成", "09-15"],
            ["数据总线对接", "平台团队", "100%", "已完成", "09-22"],
            ["报表导出压测", "质量团队", "85%", "推进中", "10-10"],
            ["权限审计改造", "安全团队", "62%", "滞后预警", "10-05"],
            ["客户试点上线", "交付团队", "92%", "推进中", "10-20"],
        ],
    },
}


class RestFetchRequest(BaseModel):
    url: str
    headers_key: str = "headers"
    rows_key: str = "rows"


@router.get("/samples")
def list_sample_datasets() -> Dict[str, Any]:
    return {
        "datasets": [
            {"id": d["id"], "name": d["name"], "hint": d["hint"]}
            for d in SAMPLE_DATASETS.values()
        ]
    }


@router.get("/samples/{dataset_id}")
def get_sample_dataset(dataset_id: str) -> Dict[str, Any]:
    ds = SAMPLE_DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="示例数据集不存在")
    return ds


@router.post("/fetch-url")
def fetch_external_table(payload: RestFetchRequest) -> Dict[str, Any]:
    """Fetch a JSON ({headers, rows} or list-of-objects) or CSV table from an HTTP(S) endpoint."""
    parsed = urlparse(payload.url.strip())
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="仅支持 http:// 或 https:// 数据接口地址")
    try:
        req = UrlRequest(payload.url.strip(), headers={"User-Agent": "PPTX-Workbench-Connector/1.0"})
        with urlopen(req, timeout=8) as resp:
            raw = resp.read(2 * 1024 * 1024).decode("utf-8-sig", errors="replace")
            ctype = (resp.headers.get("Content-Type") or "").lower()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"拉取外部数据源失败：{e}") from e

    # Try JSON first
    if "json" in ctype or raw.lstrip().startswith(("{", "[")):
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict) and isinstance(obj.get(payload.headers_key), list) and isinstance(obj.get(payload.rows_key), list):
                return {
                    "headers": [str(x) for x in obj[payload.headers_key]],
                    "rows": [[str(c) for c in r] for r in obj[payload.rows_key] if isinstance(r, list)],
                }
            if isinstance(obj, list) and obj and isinstance(obj[0], dict):
                hdrs = list(obj[0].keys())
                return {
                    "headers": [str(k) for k in hdrs],
                    "rows": [[str(item.get(k, "")) for k in hdrs] for item in obj[:60] if isinstance(item, dict)],
                }
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"JSON 数据格式解析失败：{e}") from e

    # Fallback: CSV
    reader = list(csv.reader(io.StringIO(raw)))
    reader = [r for r in reader if any(str(c).strip() for c in r)]
    if len(reader) < 2:
        raise HTTPException(status_code=400, detail="返回内容不足 2 行有效表格数据")
    return {
        "headers": [str(c).strip() for c in reader[0]],
        "rows": [[str(c).strip() for c in r] for r in reader[1:61]],
    }
