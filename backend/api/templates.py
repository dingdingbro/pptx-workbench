"""Template management, slot/theme extraction, and background preview endpoints."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile

from backend.config import DEFAULT_FONT_FAMILY, SUPPORTED_FONTS
from backend.engine.template_inspector import extract_template_bg_image, extract_template_slots
from backend.engine.theme import list_theme_presets, resolve_render_theme
from backend.schemas import LayoutMapUpdate

router = APIRouter(prefix="/api", tags=["templates"])


def _store(request: Request):
    return request.app.state.template_store


@router.get("/config")
def get_app_config() -> Dict[str, Any]:
    return {
        "app_name": "PPTX Workbench",
        "version": "0.1.0",
        "default_font": DEFAULT_FONT_FAMILY,
        "fonts": SUPPORTED_FONTS,
        "theme_presets": list_theme_presets(),
        "moods": [
            {"id": "warm_layered", "label": "温润浅底分层"},
            {"id": "charcoal_executive", "label": "炭黑深头精工"},
        ],
    }


@router.get("/templates")
def list_templates(request: Request) -> Dict[str, Any]:
    items = _store(request).list_templates()
    return {"templates": items}


@router.post("/templates")
async def upload_template(
    request: Request,
    file: UploadFile = File(...),
    name: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    raw = await file.read()
    try:
        rec = _store(request).add_uploaded_template(file.filename or "template.pptx", raw, display_name=name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return {"template": rec}


@router.get("/templates/{template_id}/slots")
def get_template_slots(template_id: str, request: Request) -> Dict[str, Any]:
    store = _store(request)
    rec = store.get_template(template_id)
    fpath = store.get_template_path(template_id)
    if not rec or not fpath:
        raise HTTPException(status_code=404, detail="模板不存在")
    slots = extract_template_slots(fpath, rec.get("layout_map") or {})
    derived_theme = resolve_render_theme({"mode": "template"}, slots.get("theme_colors"))
    return {
        "template_id": template_id,
        "slots": slots,
        "derived_theme": derived_theme.to_frontend_dict(),
    }


@router.get("/templates/{template_id}/bg/{slot}")
def get_template_bg(template_id: str, slot: str, request: Request) -> Response:
    if slot not in ("cover", "toc", "content", "ending"):
        raise HTTPException(status_code=400, detail="无效的母版槽位")
    store = _store(request)
    rec = store.get_template(template_id)
    fpath = store.get_template_path(template_id)
    if not rec or not fpath:
        raise HTTPException(status_code=404, detail="模板不存在")
    res = extract_template_bg_image(fpath, rec.get("layout_map") or {}, slot)
    if not res:
        return Response(status_code=204)
    img_bytes, media_type = res
    return Response(
        content=img_bytes,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=600"},
    )


@router.put("/templates/{template_id}/layout-map")
def update_layout_map(template_id: str, payload: LayoutMapUpdate, request: Request) -> Dict[str, Any]:
    updated = _store(request).update_layout_map(template_id, payload.model_dump())
    if not updated:
        raise HTTPException(status_code=404, detail="模板不存在")
    return {"template": updated}


@router.post("/templates/{template_id}/default")
def set_default_template(template_id: str, request: Request) -> Dict[str, Any]:
    updated = _store(request).set_default(template_id)
    if not updated:
        raise HTTPException(status_code=404, detail="模板不存在")
    return {"template": updated}


@router.delete("/templates/{template_id}")
def delete_template(template_id: str, request: Request) -> Dict[str, Any]:
    try:
        ok = _store(request).delete_template(template_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    if not ok:
        raise HTTPException(status_code=404, detail="模板不存在")
    return {"deleted": True, "template_id": template_id}
