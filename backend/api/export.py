"""In-memory streaming .pptx export endpoint (zero disk temp files)."""
from __future__ import annotations

import re
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request, Response

from backend.engine.pipeline import render_pptx_bytes
from backend.schemas import ExportRequest

router = APIRouter(prefix="/api", tags=["export"])

_PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


@router.post("/export/pptx")
def export_pptx(payload: ExportRequest, request: Request) -> Response:
    store = request.app.state.template_store
    rec = store.get_template(payload.template_id)
    fpath = store.get_template_path(payload.template_id)
    if not rec or not fpath:
        # Fallback to first available default template if requested id was removed
        all_tpls = store.list_templates()
        if not all_tpls:
            raise HTTPException(status_code=404, detail="未找到可用母版模板")
        rec = next((t for t in all_tpls if t.get("is_default")), all_tpls[0])
        fpath = store.get_template_path(rec["id"])
        if not fpath:
            raise HTTPException(status_code=404, detail="模板文件不可读")

    try:
        pptx_bytes = render_pptx_bytes(
            template_path=fpath,
            layout_map=rec.get("layout_map") or {},
            draft=payload.draft,
            local_images=payload.local_images,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PPTX 渲染失败：{e}") from e

    raw_title = str(payload.draft.get("title") or "PPTX_Workbench_Deck").strip()
    safe_title = re.sub(r'[\\/:*?"<>|\r\n]+', "_", raw_title)[:80] or "PPTX_Workbench_Deck"
    filename_utf8 = f"{safe_title}.pptx"
    ascii_fallback = re.sub(r"[^A-Za-z0-9_\-.]+", "_", safe_title).strip("_") or "presentation"

    return Response(
        content=pptx_bytes,
        media_type=_PPTX_MIME,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{ascii_fallback}.pptx"; '
                f"filename*=UTF-8''{quote(filename_utf8)}"
            ),
            "Cache-Control": "no-store",
        },
    )
