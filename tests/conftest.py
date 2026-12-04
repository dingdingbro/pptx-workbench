"""Shared pytest fixtures for PPTX Workbench."""
from __future__ import annotations

import base64
import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.main import create_app


def pytest_configure(config: pytest.Config) -> None:
    """Ensure parent directory of configured --basetemp exists on fresh checkouts."""
    basetemp = getattr(config.option, "basetemp", None)
    if basetemp:
        Path(basetemp).parent.mkdir(parents=True, exist_ok=True)


@pytest.fixture(scope="session")
def test_templates_dir(tmp_path_factory) -> Path:
    return tmp_path_factory.mktemp("pptx_workbench_templates")


@pytest.fixture(scope="session")
def client(test_templates_dir: Path) -> TestClient:
    app = create_app(templates_dir=test_templates_dir)
    return TestClient(app)


@pytest.fixture
def sample_png_data_url() -> str:
    im = Image.new("RGB", (320, 200), (37, 99, 235))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


@pytest.fixture
def sample_exif_rotated_jpeg_data_url() -> str:
    """Create a 400x200 JPEG with EXIF Orientation=6 (90 deg CW -> should become 200x400 after transpose)."""
    im = Image.new("RGB", (400, 200), (217, 107, 39))
    exif = im.getexif()
    exif[274] = 6
    buf = io.BytesIO()
    im.save(buf, format="JPEG", exif=exif.tobytes())
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
