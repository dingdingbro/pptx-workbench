"""FastAPI entry point for PPTX Workbench."""
from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.api.connectors import router as connectors_router
from backend.api.export import router as export_router
from backend.api.templates import router as templates_router
from backend.config import FRONTEND_DIR, TEMPLATES_DIR
from backend.storage.template_store import TemplateStore


def create_app(templates_dir: Optional[Path] = None) -> FastAPI:
    app = FastAPI(
        title="PPTX Workbench",
        description="Template-First Native PPTX Studio — Zero-build ES Modules + FastAPI Streaming Engine.",
        version="0.1.0",
    )

    app.state.template_store = TemplateStore(templates_dir or TEMPLATES_DIR)

    app.include_router(templates_router)
    app.include_router(export_router)
    app.include_router(connectors_router)

    @app.middleware("http")
    async def _no_stale_static_cache(request, call_next):
        resp = await call_next(request)
        if request.url.path == "/" or request.url.path.startswith("/static/"):
            resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.get("/api/health")
    def health():
        return {"status": "ok", "app": "pptx-workbench"}

    if FRONTEND_DIR.is_dir():
        app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

        @app.get("/", include_in_schema=False)
        def serve_index():
            return FileResponse(str(FRONTEND_DIR / "index.html"))

    return app


app = create_app()
