# PPTX Workbench

**Template-First Native Editable `.pptx` Studio for Teams**

[中文 README](README.md) · [Download Desktop App (Releases)](https://github.com/dingdingbro/pptx-workbench/releases) · [Architecture Plan](docs/ARCHITECTURE_PLAN.md) · [Data V2 Responsive Spec](docs/DATA_V2_RESPONSIVE_LAYOUT_SPEC.md) · [Data Connector Guide](docs/CONNECTOR_GUIDE.md) · [Corporate Template Spec](docs/TEMPLATE_SPEC.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/dingdingbro/pptx-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/dingdingbro/pptx-workbench/actions/workflows/ci.yml)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](pyproject.toml)
[![Zero-Build Frontend](https://img.shields.io/badge/Frontend-Zero--Build%20ES%20Modules-0F766E.svg)](frontend/)
[![Desktop App](https://img.shields.io/badge/Desktop-macOS%20%26%20Windows%20App-D96B27.svg)](https://github.com/dingdingbro/pptx-workbench/releases)

> Built to solve the everyday enterprise reporting bottleneck: *"Our company mandates a fixed `.pptx` corporate master template, yet manually formatting data tables, charts, and field photos every week takes hours."*  
> PPTX Workbench clones your existing `.pptx` master in memory and exports **100% native, zero-corruption, fully editable PowerPoint & WPS `.pptx` decks** — zero screenshots, zero temp files on disk, zero login required.

![PPTX Workbench 3-Layer Studio Overview](docs/previews/pptx_workbench_overview.png)

---

## Key Capabilities & Three Dedicated Cabins

![PPTX Workbench Three Cabins Showcase](docs/previews/pptx_workbench_cabins_showcase.png)

### 1. Shell & FreeCanvas Cabin (Cover / TOC / Ending / Whiteboards)
- **Zero-Damage Corporate Master Cloning**: Upload any `.pptx` template (VBA macro-guarded); auto-extracts 4 slide layouts (`cover`, `toc`, `content`, `ending`) and `theme1.xml` accent colors while preserving the original Ending slide byte-for-byte.
- **Native XML TOC Icon Cloning**: Detects and clones your template's exact TOC number icons (`OVAL`, `ROUNDED_RECTANGLE`, etc.) for 1–8 agenda items (`1×N / 2×2 / 3×2 / 4×2`) with `280ms` FLIP transitions, `Enter` to add, empty `Backspace` to collapse, and multi-line paste auto-split.
- **Modular Visibility & Automatic Space Reclamation**: Independently hide cover presenter/date or content slide title/subtitle to reclaim vertical canvas space automatically; centered and right-aligned paragraphs automatically strip first-line indent XML to prevent alignment drift in WPS Office.
- **FreeCanvas Presets**: Summary/Plan two-column cards, borderless Section Dividers (`52pt/36pt`), and Free Whiteboards (`Ctrl+V` paste screenshots + multi-run rich text up to `64pt`).
- **Custom Outline Order & Fullscreen Preview**: Drag-reorder slides, click page numbers to jump, auto-skip empty placeholder slides on export, and press `E` in Fullscreen Preview to jump directly to editing that slide.

### 2. Data Studio V2 Cabin (22 Business Styles + Responsive Anti-Distortion + Multi-Block)

![Data Studio V2 Progressive UI Preview](docs/previews/data_v2_progressive_ui_preview.png)

![Data Studio V2 New Styles and Dynamic Theme Preview](docs/previews/data_v2_new_styles_and_theme_preview.png)

- **2-Choice Blank Onboarding**: Drag an interactive `8×8` table grid or paste directly from Excel/WPS (RFC-4180 TSV parser preserving empty `A1` leading tabs and multiline quoted headers), OR connect built-in/external HTTP JSON/CSV Data Connectors.
- **22 Native Editable Business Styles (100% Theme-Adaptive Across Any Corporate Master)**:
  - **Tables `T1–T5`**: Minimal 3-line table, Focus-column highlight, Inline data-bar table, Multi-period heat matrix, **Two-Tier Grouped Header Table (`T5`)**.
  - **KPI & Rankings `K1–K5`**: KPI summary cards, Hero + progress ranking, Compact ranked table, Adaptive capsule ranking, **Delta / MoM Change Ranking (`K5`)**.
  - **Progress & Targets `P1–P6`**: Progress card deck, Native Donut + breakdown (automatic "Other" long-tail grouping), Target baseline bar chart, Red/Amber/Green 3-tier kanban, **Task Progress Table (`P5`)**, **Status-Light Target Table (`P6`)**.
  - **Native Charts `C1–C6`**: Multi-period line chart (`<c:dispBlanksAs val="gap"/>`), Grouped column chart (`<c:dTable>` & `<a:gradFill>`), Stacked column + anomaly alert, Chart + insight cards, **100% Stacked Bar (`C5`)**, **Small Multiples Line Grid (`C6`, shared Y-axis scale)** — with per-series custom colors, number formats, and WPS-safe per-series data label sizing.
- **7-Shape Smart Recommender & L0/L1/L2 Progressive UI**: Profiles table shapes automatically, showcases Top 3 real-data mini previews with 120ms debounced zero-side-effect hover preview, and collapses unfit styles with explanations.
- **1:1 Frontend/Backend Responsive Anti-Distortion Engine**: Caps table row heights naturally, wraps KPI cards and fluid rank bars in narrow blocks, dynamically matches SVG `viewBox` aspect ratios (zero squashed text or circles), and enforces single-solid-anchor color restraint across multi-block slides.
- **5-Way Auto-Fit Universal Attachments**: Independently toggle Top KPI Strip, Conclusion Card, Numbered Points, and Alert Banner on any block with **`auto / left / right / bottom / top`** positioning, density-aware conclusion card auto-fit typography, and 1:1 horizontal bottom-card alignment across `split_h` rows.
- **Non-Destructive Column View**: Focus columns, hide/restore columns without losing underlying data, sort ascending/descending (automatically pinning summary/total rows at the bottom), per-column alignment, and 1:1 drag column-width parity.
- **Single-Slide Multi-Block Composer (1–4 Blocks) & Per-Block Live Sync**: Combine up to 4 blocks (`stack_v / split_h / row_3 / grid_4`) with draggable `split_ratio` dividers, lossless slide merge/split, and independent per-block Data Connector diff modals that **never silently overwrite your narrative or hand-edited cells**.

### 3. Photo Report Studio Cabin (5 Auto Layouts + Pure-Frontend Canvas Annotator)
- **5 Auto-Scaling Layouts**: Single Deep-Dive, Before/After Comparison, Theme + 2 Photos, Theme + 3 Photos, and 2×2 Photo Grid.
- **Image Quality, Frameless Cards & Overflow Guardrails**: Automatic EXIF orientation correction, 2× Lanczos + UnsharpMask PNG upscaling for small screenshots (`<500px`), strict **65% minimum photo height floor**, top multi-line summary auto push-down, hideable theme box, full-width text expansion when hiding the single deep photo, `frameless` cards, and pure-photo mode (`hide_card_header`).
- **60fps Bidirectional Row Linkage**: Optional toggle synchronizes row card bottom edges, width/neighbor spacing, and auto-growing card-anchored detail textboxes.
- **Pure-Frontend Canvas Photo Annotator**: Double-click any photo (works in both Photo Studio and FreeCanvas) to draw high-contrast **white-haloed red boxes and red arrows** with Thin/Med/Thick strokes, `⌘Z/Ctrl+Z` undo, and lossless *Restore Original*.
- **Local-First Storage**: `Ctrl+V` pastes screenshots directly into browser `IndexedDB` (`1600px / 0.84` compression), multi-draft box (up to 30 drafts in `localStorage` with smart month-increment clone), 50-step Undo/Redo, and portable `.deck.json` import/export.

### 4. Fixed WPS-Style Top Format Ribbon & CJK Font Fidelity
- **Zero Canvas Obstruction**: Fixed docked Layer-3 ribbon right above the 16:9 stage supports selection-level color, bold, italic, underline, OOXML highlight, font stepping, alignment, and bullets/numbering.
- **Guaranteed CJK Font Rendering**: Writes `a:latin`, `a:ea`, and `a:cs` XML tags on every text run so both Microsoft PowerPoint and WPS Office render consistently without fallback glitches.

---

## Quick Start (3 Deployment Modes)

### Option A: Native Desktop App (Recommended — macOS & Windows)

- **Direct Download**: Grab the prebuilt `PPTX-Workbench-macOS.zip` or `PPTX-Workbench-Windows.zip` bundle from [GitHub Releases](https://github.com/dingdingbro/pptx-workbench/releases), unzip, and launch — no Python setup required.
- **Or Run / Build from Source**:

```bash
git clone https://github.com/dingdingbro/pptx-workbench.git
cd pptx-workbench
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-desktop.txt
python desktop/app.py
```

- Opens a native desktop window (`pywebview`, `1440×900`) bound to an ephemeral localhost port; gracefully falls back to your default browser if `pywebview` is not installed.
- Package standalone macOS `.app` / Windows `.exe` bundles locally with `python desktop/build_desktop.py` (or push a `v*` Git tag to trigger automated macOS & Windows builds and GitHub Release publishing via `.github/workflows/release-desktop.yml`).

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

**54 automated tests** cover MIT template generation, VBA macro rejection, 1–8 item TOC icon cloning, all **22 business data styles**, 4 multi-block layouts & draggable `split_ratio`, non-destructive column view, 5-way auto-fit attachments & `split_h` horizontal alignment, modular visibility & space reclamation, native chart OOXML (`dispBlanksAs="gap"`, `dTable`, `gradFill`), all 5 photo layouts, EXIF transpose, `<500px` 2× upscale, mathematical zero-overflow bounding box checks, connectors API, and desktop server health.

---

## License

Released under the [MIT License](LICENSE). Both bundled neutral business templates (`corporate_slate_16x9.pptx` and `modern_terracotta_16x9.pptx`) are generated programmatically via `scripts/generate_default_templates.py` under the MIT License.
