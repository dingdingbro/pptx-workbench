"""Pydantic v2 request and response schemas for PPTX Workbench."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class ThemeConfig(BaseModel):
    mode: str = "template"  # "template" | "preset" | "custom"
    preset_id: str = "executive_slate"
    custom_primary: Optional[str] = None
    mood: str = "warm_layered"  # "warm_layered" | "charcoal_executive"
    font_family: str = "黑体"


class TypographyConfig(BaseModel):
    line_spacing: float = Field(default=1.30, ge=0.8, le=3.0)
    first_line_indent_em: float = Field(default=0.0, ge=0.0, le=6.0)
    space_after_pt: float = Field(default=3.0, ge=0.0, le=36.0)


class LayoutMapUpdate(BaseModel):
    cover_slide: Optional[int] = None
    toc_slide: Optional[int] = None
    ending_slide: Optional[int] = None
    cover_layout: int = 0
    toc_layout: int = 1
    content_layout: int = 2
    ending_layout: int = 3


class ExportRequest(BaseModel):
    template_id: str
    draft: Dict[str, Any]
    local_images: Dict[str, str] = Field(default_factory=dict)
