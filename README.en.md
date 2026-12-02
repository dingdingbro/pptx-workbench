# PPTX Workbench

**Template-First Native Editable `.pptx` Studio for Teams**

[中文 README](README.md) · [Architecture Plan](docs/ARCHITECTURE_PLAN.md) · [Data Connector Guide](docs/CONNECTOR_GUIDE.md) · [Corporate Template Spec](docs/TEMPLATE_SPEC.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](pyproject.toml)
[![Zero-Build Frontend](https://img.shields.io/badge/Frontend-Zero--Build%20ES%20Modules-0F766E.svg)](frontend/)
[![Desktop App](https://img.shields.io/badge/Desktop-pywebview%20%2B%20PyInstaller-D96B27.svg)](desktop/app.py)

> Built to solve the everyday enterprise reporting bottleneck: *"Our company mandates a fixed `.pptx` corporate master template, yet manually formatting data tables, charts, and field photos every week takes hours."*  
> PPTX Workbench clones your existing `.pptx` master in memory and exports **100% native, zero-corruption, fully editable PowerPoint & WPS `.pptx` decks** — zero screenshots, zero temp files on disk, zero login required.

![PPTX Workbench 3-Layer Studio Overview](docs/previews/pptx_workbench_overview.png)

---

## Key Capabilities & Three Dedicated Cabins

![PPTX Workbench Three Cabins Showcase](docs/previews/pptx_workbench_cabins_showcase.png)

### 1. Shell & FreeCanvas Cabin (Cover / TOC / Ending / Whiteboards)
- **Zero-Damage Corporate Master Cloning**: Upload any `.pptx` template (VBA macro-guarded); auto-extracts 4 slide layouts (`cover`, `toc`, `content`, `ending`) and `theme1.xml` accent colors while preserving the original Ending slide byte-for-byte.
- **Native XML TOC Icon Cloning**: Detects and clones your template's exact TOC number icons (`OVAL`, `ROUNDED_RECTANGLE`, etc.) for 1–8 agenda items (`1×N / 2×2 / 3×2 / 4×2`) with `280ms` FLIP transitions, `Enter` to add, empty `Backspace` to collapse, and multi-line paste auto-split.
- **FreeCanvas Presets**: Summary/Plan two-column cards, borderless Section Dividers (`52pt/36pt`), and Free Whiteboards (`Ctrl+V` paste screenshots + multi-run rich text up to `64pt`).
- **Custom Outline Order & Fullscreen Preview**: Drag-reorder slides, click page numbers to jump, auto-skip empty placeholder slides on export, and press `E` in Fullscreen Preview to jump directly to editing that slide.

### 2. Data Studio Cabin (16 Business Styles + Single-Slide Multi-Block)
- **2-Choice Blank Onboarding**: Drag an interactive `8×8` table grid or paste directly from Excel/WPS (RFC-4180 TSV parser preserving empty `A1` leading tabs and multiline quoted headers), OR connect built-in/external HTTP JSON/CSV Data Connectors.
- **16 Native Editable Business Styles + Smart Recommender**:
  - Tables `T1–T4`: Minimal 3-line table, Focus-column highlight, Inline data-bar table, Multi-period heat matrix.
  - KPI & Rankings `K1–K4`: KPI summary cards, Hero + progress ranking, Compact ranked table, Adaptive capsule ranking.
  - Progress & Targets `P1–P4`: Progress card deck, Native Donut + breakdown, Target baseline bar chart, Red/Amber/Green 3-tier kanban (supports lower-is-better metrics).
  - Native Charts `C1–C4`: Multi-period line chart (`<c:dispBlanksAs val="gap"/>`), Grouped column chart (`<c:dTable>` & `<a:gradFill>`), Stacked column + anomaly alert (excludes summary columns to avoid double-stacking), Chart + insight cards.
  - Right-side gallery shows automatic **Recommended / Unfit** badges based on data shape and **120ms debounced zero-side-effect hover preview**.
- **Single-Slide Multi-Block Composer (1–4 Blocks)**: Combine up to 4 tables/charts on one slide (`stack_v / split_h / row_3 / grid_4`), merge existing data slides, or split back anytime.
- **Dockable Annotation Box & 60fps Collision Avoidance**: Dock bottom / right / top or cleanly remove; resizing either block smoothly pushes the sibling without overlap.
- **Restrained Live Data Sync**: Detects upstream connector changes via visual cell-diff modal — **never silently overwrites your narrative or hand-edited cells**.

### 3. Photo Report Studio Cabin (5 Auto Layouts + Pure-Frontend Canvas Annotator)
- **5 Auto-Scaling Layouts**: Single Deep-Dive, Before/After Comparison, Theme + 2 Photos, Theme + 3 Photos, and 2×2 Photo Grid.
- **Image Quality & Overflow Guardrails**: Automatic EXIF orientation correction, 2× Lanczos + UnsharpMask PNG upscaling for small screenshots (`<500px`), strict **65% minimum photo height floor**, top multi-line summary auto push-down, and pure-photo mode (`hide_card_header`).
- **60fps Bidirectional Row Linkage**: Optional toggle synchronizes row card bottom edges, width/neighbor spacing, and auto-growing card-anchored detail textboxes.
- **Pure-Frontend Canvas Photo Annotator**: Double-click any photo (works in both Photo Studio and FreeCanvas) to draw high-contrast **white-haloed red boxes and red arrows** with Thin/Med/Thick strokes, `⌘Z/Ctrl+Z` undo, and lossless *Restore Original*.
- **Local-First Storage**: `Ctrl+V` pastes screenshots directly into browser `IndexedDB` (`1600px / 0.84` compression), multi-draft box (up to 30 drafts in `localStorage` with smart month-increment clone), 50-step Undo/Redo, and portable `.deck.json` import/export.

### 4. Fixed WPS-Style Top Format Ribbon & CJK Font Fidelity
- **Zero Canvas Obstruction**: Fixed docked Layer-3 ribbon right above the 16:9 stage supports selection-level color, bold, italic, underline, OOXML highlight, font stepping, alignment, and bullets/numbering.
- **Guaranteed CJK Font Rendering**: Writes `a:latin`, `a:ea`, and `a:cs` XML tags on every text run so both Microsoft PowerPoint and WPS Office render consistently without fallback glitches.

---

## Quick Start (3 Deployment Modes)

### Option A: Native Desktop App (Recommended — macOS & Windows)

```bash
git clone https://github.com/dingdingbro/pptx-workbench.git
cd pptx-workbench
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-desktop.txt
python desktop/app.py
```

- Opens a native desktop window (`pywebview`, `1440×900`) bound to an ephemeral localhost port; gracefully falls back to your default browser if `pywebview` is not installed.
- Package standalone macOS `.app` / Windows `.exe` bundles locally with `python desktop/build_desktop.py` (or push a `v*` Git tag to trigger automated macOS & Windows builds via `.github/workflows/release-desktop.yml`).

### Option B: Lightweight Local Web Studio (Zero Frontend Build)

```bash
pip install -r requirements.txt
python run.py
# Opens http://127.0.0.1:8000
```

### Option C: Docker Self-Hosted Deployment

```bash
docker compose up -d --build
# Visit http://localhost:8000 (uploaded templates persist in ./data/templates)
```

---

## Running Tests

```bash
pytest -v
```

40 automated tests cover MIT template generation, VBA macro rejection, 1–8 item TOC icon cloning, all 16 business data styles, 4 multi-block layouts, native chart OOXML (`dispBlanksAs="gap"`, `dTable`, `gradFill`), all 5 photo layouts, EXIF transpose, `<500px` 2× upscale, mathematical zero-overflow bounding box checks, connectors API, and desktop server health.

---

## License

Released under the [MIT License](LICENSE). Both bundled neutral business templates (`corporate_slate_16x9.pptx` and `modern_terracotta_16x9.pptx`) are generated programmatically via `scripts/generate_default_templates.py` under the MIT License.
