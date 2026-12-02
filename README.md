# PPTX Workbench

**企业母版优先的原生可编辑 `.pptx` 制作工作台（Template-First Native PPTX Studio）**

[English README](README.en.md) · [架构规划](docs/ARCHITECTURE_PLAN.md) · [数据连接器开发指南](docs/CONNECTOR_GUIDE.md) · [企业母版适配规范](docs/TEMPLATE_SPEC.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](pyproject.toml)
[![Zero-Build Frontend](https://img.shields.io/badge/Frontend-Zero--Build%20ES%20Modules-0F766E.svg)](frontend/)
[![Desktop App](https://img.shields.io/badge/Desktop-pywebview%20%2B%20PyInstaller-D96B27.svg)](desktop/app.py)

> 专门解决「公司强制要求使用固定 `.pptx` 母版，但手工排数据图表与现场实拍照片极度耗时」的痛点。  
> 面向需要向管理层交付高水准、**WPS / PowerPoint 零乱码、零变形、100% 原生可编辑 `.pptx`** 的运营、工程、品控、项目管理与咨询团队。

![PPTX Workbench 3-Layer Studio Overview](docs/previews/pptx_workbench_overview.png)

---

## 核心特色与三大独立工作舱

![PPTX Workbench Three Cabins Showcase](docs/previews/pptx_workbench_cabins_showcase.png)

### 1. 封面 / 目录 / 封底与自由白板（Shell & FreeCanvas）
- **企业母版 1:1 零破坏克隆**：上传任意公司 `.pptx` 母版，自动校验无 VBA 宏、解析 4 种核心版式（封面 / 目录 / 正文 / 封底）与 `theme1.xml` 主题色；封底页原样搬运。
- **目录原版图标 XML 深度克隆**：自动识别母版目录中的原版序号图形（圆形、圆角矩形等）并 1~8 项自适应排版（`1×N / 2×2 / 3×2 / 4×2`），支持 `280ms` FLIP 丝滑切换、Enter 回车增项、空行 Backspace 收缩与多行粘贴自动拆项。
- **自由图文白板**：内置「总结/计划双栏卡」「章节过渡页（无页眉 + 52pt/36pt 大字）」「自由白板（最高 64pt + `Ctrl+V` 贴图）」。
- **全片自定义页序 & 全屏预览**：左侧大纲支持拖拽调序、页码直跳、空页导出自动跳过；内置纯前端全屏预览（按 `E` 键直达当前页编辑）。

### 2. 数据工作台（Data Studio — 16 套商务风格 + 单页多表）
- **画布 2 选 1 极速起表**：空白页支持 `8×8` 交互拉表 + RFC-4180 Excel 剪贴板粘贴（完整保留空 A1 首列与表头单元格内换行），或一键接入内置/外部 HTTP JSON/CSV Data Connector。
- **16 套商务可视化风格 + 智能推荐**：
  - 表格类 `T1~T4`（极简三线表、高亮核心列、内嵌数据条、多期热力矩阵）
  - KPI 排行类 `K1~K4`（KPI 汇总大卡、主卡+榜单、精简榜单表、自适应胶囊排行）
  - 进度目标类 `P1~P4`（进度条卡组、原生环形图+拆解、目标红线基准图、红黄绿三栏看板）
  - 原生图表类 `C1~C4`（多期折线图含 `<c:dispBlanksAs val="gap"/>` 缺月断线、分组对比柱图含 `<c:dTable>` 与渐变填充、堆叠柱+异常预警、主图+要点卡）
  - 右侧画廊支持 **数据画像自动标注「推荐 / 不适用」** 与 **120ms 防抖零副作用悬停预演**。
- **三态交互彻底解耦**：表格单元格单击直接改字（`Alt/Shift+Enter` 换行，`Enter/Tab` 跳转并自动扩容），仅拖拽边框 / 8 手柄 / 左上角 `⠿` 把手移动整块；图表/卡片类通过底部改数浮层精准编辑。
- **同页多表组合（1~4 块）**：支持 `stack_v / split_h / row_3 / grid_4` 排布、将多页数据页一键合并对比或拆回独立页。
- **可停靠解读框 & 60fps 自动避让**：支持底 / 右 / 顶停靠或一键彻底移除释放全页空间；拖拽缩放时 60fps 自动避让防重叠。
- **克制型实时数据同步**：数据源更新时仅展示差异核对条与逐格 Diff 弹窗，**绝不静默覆盖你的讲解文字或手工调整**。

### 3. 图文实拍工作台（Photo Report Studio — 5 套版式 + 纯前端圈画）
- **5 套自动图文排版**：单页深度说明、前后对比双大图、主题+双图、主题+三图、四宫格图文。
- **照片画质与零溢出保障**：EXIF 自动纠偏、`<500px` 截图 2× Lanczos+UnsharpMask 锐化放大、严格 **65% 照片高度保底**、顶部多行总结自动下推、支持「隐标题（纯图模式）」。
- **60fps 同行详解双向联动**：开启「同行详解与照片统一联动」后，拖动照片底边、调整列宽或输入超长详解文本时，同行卡片与下方对齐详解框自动保持齐平与防重叠。
- **纯前端 Canvas 现场圈画标注器**：双击任意照片（同时支持实拍工作台与自由白板配图）即可绘制高对比度**白底双描边红框与红箭头**，支持细/中/粗线宽、`⌘Z/Ctrl+Z` 撤销与无损「恢复原图」。
- **零登录本地图片库**：`Ctrl+V` 直接粘贴截图压缩入浏览器 `IndexedDB`（`1600px / 0.84`），支持多草稿箱（30 份 + 月份自动顺延复制）、50 步撤销/重做及便携 `.deck.json` 工程导入导出。

### 4. 全局中文字体与 WPS 风格零遮挡格式条
- **WPS 固定顶置格式条（Layer 3）**：固定停靠在 16:9 画布正上方，彻底告别遮挡画布内容的暗色悬浮条；支持局部划词改色、加粗、斜体、下划线、OOXML 荧光高亮、字号步进、对齐与项目符号/编号。
- **中文字体零回落**：默认黑体（支持切换微软雅黑 / 思源黑体 / 苹方 / 宋体 / Arial / Calibri），导出时强制写入每个 Run 的 `a:latin` / `a:ea` / `a:cs` XML 属性，WPS 与 Microsoft PowerPoint 双端一致。

---

## 快速开始（三种运行形态）

### 方式 A：原生桌面应用（推荐，免记网址 · macOS / Windows）

```bash
git clone https://github.com/dingdingbro/pptx-workbench.git
cd pptx-workbench
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-desktop.txt
python desktop/app.py
```

- 已安装 `pywebview` 时将直接以独立原生桌面窗口（`1440×900`）启动并自动绑定本地空闲端口；未安装时自动优雅回退至默认浏览器。
- 也可直接双击仓库根目录的 `start_mac.command`（macOS）或 `start_win.bat`（Windows）。
- 本地打包独立 `.app` / `.exe` 安装包：
  ```bash
  python desktop/build_desktop.py
  ```
- 推送 `v*` 标签至 GitHub 时，`.github/workflows/release-desktop.yml` 将自动构建 macOS 与 Windows 原生桌面安装包并挂载到 GitHub Release。

### 方式 B：轻量本地 Web 工作台（零前端打包）

```bash
pip install -r requirements.txt
python run.py
# 浏览器自动打开 http://127.0.0.1:8000
```

### 方式 C：Docker 团队内网部署

```bash
docker compose up -d --build
# 访问 http://localhost:8000 （上传的企业母版持久化保存在 ./data/templates）
```

---

## 目录结构

```text
pptx-workbench/
├── backend/                     # Python 3.11+ FastAPI 后端（全内存 BytesIO 流式导出）
│   ├── api/                     # templates.py / export.py / connectors.py
│   ├── engine/                  # template_inspector / theme / typography / rich_text /
│   │   ├── data_renderers/      # tables(T1~4) / kpi(K1~4) / progress(P1~4) / charts(C1~4)
│   │   ├── shell_renderer.py    # 封面 1:1 + 目录原版图标 XML 克隆 + 封底原样搬运
│   │   ├── free_canvas_renderer.py
│   │   ├── photo_renderer.py    # 5 套图文实拍布局 + 65% 保底 + EXIF
│   │   └── pipeline.py          # 全内存流式组装管道
│   └── storage/                 # template_store.py（零数据库 JSON+文件存储）
├── frontend/                    # 零打包原生 ES Modules（32 模块）+ 纯 CSS
│   ├── css/                     # tokens / base / ribbon / stage / data-studio / photo-studio
│   └── js/
│       ├── core/                # store(50步撤销) / rich-text / excel-parser / theme / typography
│       ├── storage/             # api-client / image-db(IndexedDB) / draft-manager(.deck.json)
│       ├── canvas/              # stage / ribbon / drag-resize / avoidance / photo-linkage
│       ├── slides/              # outline / shell / free-canvas / data-* / photo-* / multi-block
│       ├── connectors/          # registry / sample / rest / live-sync-ui
│       └── tools/               # fullscreen-preview / photo-annotator(Canvas圈画)
├── desktop/                     # Form 3 桌面应用（pywebview 启动器 + PyInstaller 构建脚本）
├── scripts/                     # MIT 中性商务母版生成脚本（内置 2 套 16:9 母版）
├── tests/                       # 40 项自动化 pytest（全 16 风格、5 图文布局、零溢出、OOXML）
├── Dockerfile & docker-compose.yml
└── .github/workflows/           # ci.yml + release-desktop.yml (macOS & Windows)
```

---

## 自动化测试

```bash
pytest -v
```

覆盖 40 项自动化用例：
- 内置 MIT 模板生成、VBA 宏拦截与损坏 ZIP 校验；
- 封面/目录 1~8 项原版图标克隆（OVAL / ROUNDED_RECTANGLE）与封底搬运；
- 全 16 套商务数据风格 + 4 种同页多表布局导出 + 原生图表 XML（`<c:dispBlanksAs val="gap"/>`、`<c:dTable>`、`<a:gradFill>`）；
- 全 5 套图文实拍布局、EXIF 旋转纠偏、`<500px` 2× 锐化放大、65% 高度保底与全形状数学零溢出断言；
- Data Connectors API 与 Form 3 嵌入式桌面服务空闲端口健康自检。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源；内置的 2 套默认商务母版（`corporate_slate_16x9.pptx` 与 `modern_terracotta_16x9.pptx`）由 `scripts/generate_default_templates.py` 自动生成，100% 通用中性且完全遵循 MIT 协议，可放心用于商业与企业内部演示汇报。
