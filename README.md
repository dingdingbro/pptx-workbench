# PPTX Workbench

**企业母版优先的原生可编辑 `.pptx` 制作工作台（Template-First Native PPTX Studio）**

[English README](README.en.md) · [下载桌面版 (Releases)](https://github.com/dingdingbro/pptx-workbench/releases) · [架构规划](docs/ARCHITECTURE_PLAN.md) · [Data V2 自适应布局规范](docs/DATA_V2_RESPONSIVE_LAYOUT_SPEC.md) · [通用演进路线 (V2.5)](docs/DATA_V2_5_GENERAL_PURPOSE_ROADMAP.md) · [数据连接器开发指南](docs/CONNECTOR_GUIDE.md) · [企业母版适配规范](docs/TEMPLATE_SPEC.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/dingdingbro/pptx-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/dingdingbro/pptx-workbench/actions/workflows/ci.yml)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](pyproject.toml)
[![Zero-Build Frontend](https://img.shields.io/badge/Frontend-Zero--Build%20ES%20Modules-0F766E.svg)](frontend/)
[![Desktop App](https://img.shields.io/badge/Desktop-macOS%20%26%20Windows%20App-D96B27.svg)](https://github.com/dingdingbro/pptx-workbench/releases)

> 专门解决「公司强制要求使用固定 `.pptx` 母版，但手工排数据图表与现场实拍照片极度耗时」的痛点。  
> 面向需要向管理层交付高水准、**WPS / PowerPoint 零乱码、零变形、100% 原生可编辑 `.pptx`** 的运营、工程、品控、项目管理与咨询团队。

![PPTX Workbench 3-Layer Studio Overview](docs/previews/pptx_workbench_overview.png)

---

## 核心特色与三大独立工作舱

![PPTX Workbench Three Cabins Showcase](docs/previews/pptx_workbench_cabins_showcase.png)

### 1. 封面 / 目录 / 封底与自由白板（Shell & FreeCanvas）
- **企业母版 1:1 零破坏克隆**：上传任意公司 `.pptx` 母版，自动校验无 VBA 宏、解析 4 种核心版式（封面 / 目录 / 正文 / 封底）与 `theme1.xml` 主题色；封底页原样搬运。
- **目录原版图标 XML 深度克隆**：自动识别母版目录中的原版序号图形（圆形、圆角矩形等）并 1~8 项自适应排版（`1×N / 2×2 / 3×2 / 4×2`），支持 `280ms` FLIP 丝滑切换、Enter 回车增项、空行 Backspace 收缩与多行粘贴自动拆项。
- **全舱室模块化显隐与空间自动回收**：封面支持独立隐藏汇报人/日期；所有内容页支持独立隐藏主/副标题并自动上提正文顶线释放纵向有效面积；居中/右对齐段落自动豁免首行缩进 XML，根除 WPS 居中偏移问题。
- **自由图文白板**：内置「总结/计划双栏卡」「章节过渡页（无页眉 + 52pt/36pt 大字）」「自由白板（最高 64pt + `Ctrl+V` 贴图）」。
- **全片自定义页序 & 全屏预览**：左侧大纲支持拖拽调序、页码直跳、空页导出自动跳过；内置纯前端全屏预览（按 `E` 键直达当前页编辑）。

### 2. 数据工作台 V2.5（Data Studio — 22 套商务风格 + 通用纯函数排版 + 零重复智能挂件）

![Data Studio V2 三层渐进式界面与画布交互预览](docs/previews/data_v2_progressive_ui_preview.png)

![新增高阶商务样式与多母版动态主题自适应预览](docs/previews/data_v2_new_styles_and_theme_preview.png)

- **画布 2 选 1 极速起表**：空白页支持 `8×8` 交互拉表 + RFC-4180 Excel 剪贴板粘贴（完整保留空 A1 首列与表头单元格内换行），或一键接入内置/外部 HTTP JSON/CSV Data Connector。
- **22 套原生可编辑商务可视化风格（全部动态跟随企业母版主题色）**：
  - **表格类 `T1~T5`**：极简三线表、高亮核心列、内嵌数据条、多期热力矩阵、**双层表头表（`T5`）**
  - **KPI 排行类 `K1~K5`**：KPI 汇总大卡、主卡+榜单、精简榜单表、自适应胶囊排行、**环比变化榜（`K5`）**
  - **进度目标类 `P1~P6`**：进度条卡组、原生环形图+拆解（长尾自动聚合「其他」）、目标红线基准图、红黄绿三栏看板、**任务进度表（`P5`）**、**达标灯号表（`P6`）**
  - **原生图表类 `C1~C6`**：多期折线图（含 `<c:dispBlanksAs val="gap"/>` 缺月断线）、分组对比柱图（含 `<c:dTable>` 与渐变填充）、堆叠柱+异常预警、主图+要点卡、**百分比堆叠条（`C5`）**、**小倍数折线矩阵（`C6`，统一纵轴刻度）**；支持系列级自定义配色、数值格式、**三档图表数据标签（`自动 / 开 / 关` 按宽度与系列数自动避挤）**与 WPS 系列级标签字号。
- **7 类数据形状智能推荐 + L0/L1/L2 三层渐进式界面**：按数据结构自动推荐最适配风格，右侧画廊顶部展示 Top 3 真数据微缩预演与 120ms 防抖零副作用悬停预演，底部折叠不适用风格并解释原因。
- **前后端 1:1 纯函数排版数学层 + 22 款真响应式防变形引擎**：
  - 双端镜像纯函数层（`data-layout-math.js` / `layout_math.py`）支持**中英/数字字符宽感知的表格自适应字号（`fitTablePt`）**（短表头不断字、少行表克制放大至 ≤15pt、尊重手动字号）与后端导出 **`tighten_tables` 防撑破兜底**；
  - **两阶段弹性行高分配（`allocMinWant`）**：`stack_v` 与 `grid_4` 上下行按内容疏密自动合理分高（支持拖拽分割线 100% 尊重自定义比例）；
  - 窄块真响应式重构（KPI 折网、排行/环形图切上下、看板切紧凑三段、动态宽高比 SVG）+ 智能单主色锚点控制。
- **5 向自适应可拆卸挂件 + 三大通用数据画像去重**：
  - 每个数据块均可独立开关「顶部 KPI 汇总带 / 结论卡 / 编号要点 / 重点关注横幅」，说明类挂件支持 **`自动 / 左 / 右 / 底 / 顶` 5 态定位**，属性栏支持多表一键「**全表加结论 / 全表关说明**」；
  - **通用数据画像事实池 + `shown` 全链路自动去重**：自动区分*百分比/达标类*、*金额/体量绝对值类*、*纯文本排期状态类*三大数据画像，按序消费互补洞察（如高于均值、达标数、头部集中度、首末差距），四类挂件同开也绝不复读；
  - **全维度同行齐平**：横向同行（`split_h / row_3 / grid_4`）自动统一小标题带顶边、KPI/横幅高、底部结论卡顶底基线与字号、相近表格字号（差 ≤1.5pt 取齐）及 `auto` 说明栏联动退底；横向编号要点自动择优 1~3 列，侧边结论卡采用克制字号微调与短文案视觉居中；
  - **整页解读框「留空零占位」幽灵入口**：新建数据页默认释放 100% 纵向空间，留空时不占位、不导出，编辑态仅在左下角保留轻量「`＋ 添加整页数据解读`」幽灵按钮，点击即展开输入。
- **无损列视图（Column View）与三态解耦交互**：单击列头把手即可聚焦高亮、无损隐藏/恢复列、列升降序（自动锁定末尾合计/均值行不重排）、单列对齐与拖拽列宽 1:1 导出；表格单元格单击直接改字（输入态冻结排序防跳位），拖拽边框/8 手柄/左外侧紧凑 6 点把手移动整块。
- **同页多表拖拽分栏（1~4 块）+ 子表独立实时同步**：支持 `stack_v / split_h / row_3 / grid_4` 排布与画布拖拽分栏比例（`split_ratio`），支持多页无损合并/拆回；每个子表支持独立外部数据源与逐格 Diff 弹窗核对，**绝不静默覆盖你的讲解文字或手工调整**。

### 3. 图文实拍工作台（Photo Report Studio — 5 套版式 + 纯前端圈画）
- **5 套自动图文排版**：单页深度说明、前后对比双大图、主题+双图、主题+三图、四宫格图文。
- **照片画质、去框与零溢出保障**：EXIF 自动纠偏、`<500px` 截图 2× Lanczos+UnsharpMask 锐化放大、严格 **65% 照片高度保底**、顶部多行总结自动下推；支持隐藏顶部摘要框、单图深度页隐藏照片后卡片自动全宽铺展、单卡去外框（`frameless`）及「隐标题（纯图模式）」。
- **60fps 同行详解双向联动**：开启「同行详解与照片统一联动」后，拖动照片底边、调整列宽或输入超长详解文本时，同行卡片与下方对齐详解框自动保持齐平与防重叠。
- **纯前端 Canvas 现场圈画标注器**：双击任意照片（同时支持实拍工作台与自由白板配图）即可绘制高对比度**白底双描边红框与红箭头**，支持细/中/粗线宽、`⌘Z/Ctrl+Z` 撤销与无损「恢复原图」。
- **零登录本地图片库**：`Ctrl+V` 直接粘贴截图压缩入浏览器 `IndexedDB`（`1600px / 0.84`），支持多草稿箱（30 份 + 月份自动顺延复制）、50 步撤销/重做及便携 `.deck.json` 工程导入导出。

### 4. 全局中文字体与 WPS 风格零遮挡格式条
- **WPS 固定顶置格式条（Layer 3）**：固定停靠在 16:9 画布正上方，彻底告别遮挡画布内容的暗色悬浮条；支持局部划词改色、加粗、斜体、下划线、OOXML 荧光高亮、字号步进、对齐与项目符号/编号。
- **中文字体零回落**：默认黑体（支持切换微软雅黑 / 思源黑体 / 苹方 / 宋体 / Arial / Calibri），导出时强制写入每个 Run 的 `a:latin` / `a:ea` / `a:cs` XML 属性，WPS 与 Microsoft PowerPoint 双端一致。

---

## 快速开始（三种运行形态）

### 方式 A：原生桌面应用（推荐，免装环境 · macOS / Windows）

- **直接下载安装包**：前往 [GitHub Releases](https://github.com/dingdingbro/pptx-workbench/releases) 下载对应系统的压缩包（`PPTX-Workbench-macOS.zip` 或 `PPTX-Workbench-Windows.zip`），解压即可双击运行原生桌面窗口，无需安装 Python。
- **或从源码运行 / 本地打包**：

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
- 推送 `v*` 标签至 GitHub 时，`.github/workflows/release-desktop.yml` 将自动构建 macOS 与 Windows 原生桌面安装包并统一发布到 GitHub Release。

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
│   │   ├── data_renderers/      # tables(T1~5) / kpi(K1~5) / progress(P1~6) / charts(C1~6) /
│   │   │                        # layout_math.py (纯函数排版数学) / attachments.py (5向去重挂件) / col_view.py
│   │   ├── shell_renderer.py    # 封面 1:1 + 目录原版图标 XML 克隆 + 封底原样搬运 + 空间回收
│   │   ├── free_canvas_renderer.py
│   │   ├── photo_renderer.py    # 5 套图文实拍布局 + 65% 保底 + 去框扩宽 + EXIF
│   │   └── pipeline.py          # 全内存流式组装管道
│   └── storage/                 # template_store.py（零数据库 JSON+文件存储）
├── frontend/                    # 零打包原生 ES Modules（36 模块）+ 纯 CSS
│   ├── css/                     # tokens / base / ribbon / stage / data-studio / photo-studio
│   └── js/
│       ├── core/                # store(50步撤销) / rich-text / excel-parser / theme / typography
│       ├── storage/             # api-client / image-db(IndexedDB) / draft-manager(.deck.json)
│       ├── canvas/              # stage / ribbon / drag-resize / avoidance / photo-linkage
│       ├── slides/              # outline / shell / free-canvas / data-*(含layout-math/profile/col-view/attachments) /
│       │                        # photo-* / multi-block
│       ├── connectors/          # registry / sample / rest / live-sync-ui
│       └── tools/               # fullscreen-preview / photo-annotator(Canvas圈画)
├── desktop/                     # Form 3 桌面应用（pywebview 启动器 + PyInstaller 构建脚本）
├── scripts/                     # MIT 中性商务母版生成脚本（内置 2 套 16:9 母版）
├── tests/                       # 60 项自动化 pytest（含真实 .pptx 全 22 款几何与越界审计）
├── Dockerfile & docker-compose.yml
└── .github/workflows/           # ci.yml + release-desktop.yml (macOS & Windows 自动发布)
```

---

## 自动化测试

```bash
pytest -v
```

覆盖 **60 项**自动化用例：
- 内置 MIT 模板生成、VBA 宏拦截与损坏 ZIP 校验；
- 封面/目录 1~8 项原版图标克隆（OVAL / ROUNDED_RECTANGLE）与封底搬运；
- **全 22 套商务数据风格**（含新增 `T5 / K5 / P5 / P6 / C5 / C6` 与多母版主题跟随）+ 4 种同页多表布局、`allocMinWant` 弹性行高与分栏比例（`split_ratio`）+ 原生图表 XML（`<c:dispBlanksAs val="gap"/>`、`<c:dTable>`、`<a:gradFill>`）与三档数据标签（`auto / on / off`）；
- **纯函数排版数学与真实 `.pptx` 几何审计（`test_pptx_geometry_audit.py`）**：覆盖中英混排宽表 `fitTablePt`、手动字号保留与后端 `tighten_tables` 防撑破、三大通用数据画像去重、全维度同行齐平、空解读框零泄露，以及全 22 款在亮/暗双主题下的逐形状越界与表高审计；
- **无损列视图**（排序锁定汇总行、隐藏列、1:1 列宽对齐）、**5 向自适应挂件**与**模块化显隐空间回收与居中段落零缩进**；
- 全 5 套图文实拍布局、EXIF 旋转纠偏、`<500px` 2× 锐化放大、65% 高度保底与全形状数学零溢出断言；
- Data Connectors API 与 Form 3 嵌入式桌面服务空闲端口健康自检。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源；内置的 2 套默认商务母版（`corporate_slate_16x9.pptx` 与 `modern_terracotta_16x9.pptx`）由 `scripts/generate_default_templates.py` 自动生成，100% 通用中性且完全遵循 MIT 协议，可放心用于商业与企业内部演示汇报。
