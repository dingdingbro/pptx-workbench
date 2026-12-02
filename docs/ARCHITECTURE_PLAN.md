# PPTX Workbench — 开源架构设计、模块拆分与实施里程碑（V1.1 · 已同步参考实现 V1.0 封版全量能力）

> **定位**：企业母版优先的原生可编辑 `.pptx` 制作工作台（Template-First Native PPTX Studio）  
> **协议**：MIT License · 零前端构建负担 · 全内存流式渲染 · 100% 严格中性脱敏  
> **基准同步**：已完整对齐参考工作区 V1.0 封版及全部实测迭代成果（含 WPS 固定格式条、三态解耦、16 套重构与 5 大渲染缺陷根治、三合一多表合并、`free_canvas` 总结/过渡页、纯前端照片红框箭头圈画、全局排版、多草稿箱与全屏快览模式）。

![PPTX Workbench 全功能工作台布局与分层架构预览](previews/pptx_workbench_overview.png)

---

## 1. 相对初版方案补齐的 14 项 V1.0 封版核心能力清单

通过全面同步参考工作区 V1.0 封版代码与实测文档，共识别并补齐以下 **14 项核心缺失能力**（全部以 100% 中性开源形态纳入架构）：

| 分组 | 编号 | V1.0 新增/升级能力 | 解决的实际痛点与工程价值 |
| :--- | :---: | :--- | :--- |
| **全局交互与工作流** | **1** | **WPS 式三层顶栏 + 画布正上方固定格式条** | 撤除画布内遮挡标题和照片的黑色大浮条，将格式条固定在 16:9 展示区正上方（38px），根治 `overflow:hidden` 按钮裁切与焦点丢失；画布内仅留细选框 + 8 手柄 + 左上角 `⠿ 拖动` 迷你把手 |
| | **2** | **本地多份草稿箱 + 一键复制自动顺延月份 + 50 步撤销/重做** | 本地最多保存 30 份工程草稿，支持静默暂存切换、一键复制历史汇报（如 `2026年11月…` → `2026年12月…`）、重命名、新建空白与 `Ctrl/Cmd+Z / Shift+Z` 撤销重做 |
| | **3** | **纯前端「全屏顺一遍」演示快览模式** | 零服务端开销大屏预演，自动隐藏虚线框/手柄/空占位提示；支持键盘翻页、底部 `P1..PN` 跳页、发现错字按 `E` 直达编辑态、`ESC` 退出及原生全屏 |
| | **4** | **左侧「全片页序总览」（跨类型混排 + 拖拽/页码跳页）** | 允许数据页、图文实拍页、总结/过渡页自由穿插排序；导出引擎严格按用户页序渲染，并**自动跳过空白占位页与空解读框**（空解读框时图表自动全高铺满） |
| **自由版式能力** | **5** | **纯图文 / 总结 / 章节过渡页（`kind: "free_canvas"`）** | 归入宽画布无右侧抽屉模式，内置 3 套一键预设（**总结/计划双栏**、**章节过渡页**含 `hide_header` + 52pt 主题序号与锚点条、**自由白板**）；自由文本框字号上限扩至 **64pt**，支持自由配图与 `Ctrl+V` 贴图 |
| **WPS 文本排版** | **6** | **全局文本排版 + 完整 WPS 富文本工具（含荧光高亮与列表）** | 顶栏「全局文本排版」控制行距（1~2倍/自定义）、首行缩进（0~6字符，OOXML `<a:pPr indent>`，**大标题/二级标题/目录/表格数字自动豁免**）、段后距且支持单框覆写；格式条补齐 `I` 斜体、`U` 下划线、`萤` 荧光高亮（原生 `<a:highlight>`）、全文本框水平对齐（左/中/右）、多行框垂直对齐（`MSO_ANCHOR`）、`• 列表 / 1. 编号` 与 `Ctrl/Cmd+B/I/U`；标题/副标题保留真实 `\n` 换行并实时下推正文，修复复用母版页多行标题 `xfrm cx="0"` 竖排折叠缺陷 |
| **数据工作台进化** | **7** | **选定即成品（砍掉全屏填表向导）+ 数据区三态彻底解耦** | 选定数据源/拉表/贴 Excel 即直接以推荐成品样式上画布，永不退回白底表单；**状态 1**：表格类样式单击单元格原地直改（支持 `Alt/Shift+Enter` 换行、`Enter/Tab` 跳格、失焦实时重算）；**状态 2**：仅按 4 拖边/`⠿ 拖动`/8 手柄才拖框缩放；**状态 3**：非表格类样式仅在手动点「展开改数浮层」时于画布下方滑出迷你表（上方图表实时联动），彻底杜绝双击误弹；改来源改为轻量「重拉数据」浮窗并保护手改单元格 |
| | **8** | **表格字号调节（`8~20pt`）+ 表内对齐 + 自动拉伸均分行高** | 选中表格支持 `A- / 自动(11pt) / A+`（多子表各自独立）及全表左/中/右对齐；导出引擎按目标矩形 `rect_cm` 精确均分每行 `row.height`，消除底部大面积留白 |
| | **9** | **单页多表/多图组合（`sub_blocks`：1~4 块自由合并与拆回）** | 支持 `stack_v`（上下双表）、`split_h`（左右双表）、**`row_3`（左中右 1/3 等宽水平三并排）**、`grid_4`（四宫格）；支持勾选 2~3 页已做好的独立数据页一键合并（各块保留独立数据、样式、小标题与字号），并可随时无损拆回独立页；彻底支持一键「去解读框」全高铺满 |
| | **10** | **RFC-4180 状态机精准解析 Excel 剪贴板 + 全局 `Ctrl+V` 贴表** | 严禁 `.trim()` 吞掉空 A1 前导 `\t`，精准解析双引号内跨行表头与全空数值行；在数据页任意态支持全局 `Ctrl+V` 原地更新表格/激活子表并保留美化样式与讲解文字；支持一键复制 TSV |
| | **11** | **16 套商务风格 V1.0 重构 + 5 大实测 Bug 根治 + 智能「推荐/不适用」标注** | 4 套弱槽位升级为高实用样式（`T3 表内迷你条`、`T4 真·热力矩阵`、`K3 全量表+主色锚卡`、`P2 环形占比+份额拆解`、`P4 智能三档诊断板`）；根治 P1 错抓列、C2/C3 重复堆叠合计列与异量纲混画、K1 汇总口径割裂、K4 小占比条被压扁、P4 计数误判为已完成 5 大缺陷，并为 C1 注入 `<c:dispBlanksAs val="gap"/>` 缺期断线；右侧抽屉基于 `analyzeDataProfile + evaluateStyleFit` 自动标 `推荐` / `不适用(附原因)`；视觉收敛为**克制层次美学**（65% 留白 + 25% 浅层次底板 + 10% 主题主色锚点） |
| **图文实拍进化** | **12** | **纯前端 Canvas 现场照片红框 / 箭头圈画标注器** | 双击照片或点固定格式条「圈画」进入弹窗，支持红框、双层白底对比红箭头、细/中/粗线宽、撤销（`⌘Z/Ctrl+Z`）、清空与一键还原原图；浏览器端合成入 `IndexedDB`，原始图片引用无损保留，零占服务端算力 |
| | **13** | **图片高清透传 / 低清 2× 无损升采 + 三模式适配 + `-60.5%` 压缩调优** | 客户端上传压缩调优为 **`1600px / 0.84`**（体积直降 `-60.5%`）；后端高清标准图零二次压缩字节直通，`<500px` 低清小图自动 `2x Lanczos + UnsharpMask` 并无损 PNG 嵌入；支持 **`stretch`（无损铺满零灰边，默认）** / `contain` / `cover` 整页及单图切换 |
| | **14** | **卡片隐藏标题（纯大图）+ 同行详解框与照片 60fps 双向联动** | 支持隐藏单卡标题全幅展图；新增 **`[✓] 同行详解与照片统一联动`** 总开关（默认开），拉动详解框/照片底边、详解框打字回车自动增高、或左右拉宽照片卡时，同排照片与锚定详解框 60fps 齐平伸缩避让；单页深度说明支持中线左右滑动；自由文本框永不推图；外部图文 Connector 同样支持克制型变动检测 |

---

## 2. 架构总览与核心工程原则

PPTX Workbench 专注于解决「**企业强制要求固定 `.pptx` 母版，但手工排数据图表与现场实拍图文极度耗时**」的痛点，坚持五条核心工程原则：

1. **母版 100% 零破坏（Template-First）**：所有导出基于用户上传的 `.pptx` 二进制母版原地构建；封面、目录、封底的未编辑节点字节级/样式级保留，正文页直接复用母版内容版式（`SlideLayout`）。
2. **全内存流式无状态导出**：导出 `.pptx` 全程在内存 `io.BytesIO` 中组装并通过 FastAPI 流式下发，服务器磁盘不残留任何临时图片或生成文件。
3. **零构建负担的模块化原生前端**：纯 HTML + 浏览器原生 ES Modules（`<script type="module">`）+ CSS Variables，零 Webpack/Vite/Node 依赖，彻底告别上万行单文件前端，极易二次开发。
4. **前后端 1:1 同源几何数学与排版引擎**：百分比坐标 ↔ 物理厘米双向精确换算；目录 1~8 项黄金网格、多行富文本 WPS 高度估算（含行距与缩进）、表格行高均分、多表组合矩形（`stack_v / split_h / row_3 / grid_4`）前后端 100% 同源，保证所见即所得、零溢出。
5. **零登录开箱即用 + 插件化接入**：本地多草稿箱 + `IndexedDB` 本地照片库 + `.deck.json` 便携工程包；后端无外部数据库依赖；外部业务数据/图文记录通过标准 `DataConnector` 插件接入。

```mermaid
flowchart LR
    subgraph Browser["浏览器端（原生 ES Modules · 零构建）"]
        Ribbon["WPS 固定格式条 + 全局排版 + 全屏快览"]
        Cabins["三大工作舱 + 自由页\nShell & FreeCanvas · Data(16风格+多表) · Photo(5版式+圈画)"]
        Canvas["60fps 画布引擎\n8手柄缩放 · 磁吸 · 表格原地直改 · 数据避让 · 图文双向联动"]
        Conn["Data Connector 插件层\nSample / REST JSON / CSV\n数据与图文克制型 Diff 核对"]
        Store["本地持久化\n多草稿箱(30份) + 50步撤销栈\nIndexedDB图库(1600px/0.84) + .deck.json"]
        Ribbon <--> Cabins
        Cabins <--> Canvas
        Cabins <--> Conn
        Cabins <--> Store
    end

    subgraph Server["FastAPI 后端（Python 3.11+）"]
        API["REST API\n/api/templates · /api/export/pptx · /api/connectors"]
        Inspector["通用母版解析器\nZIP/VBA校验 · 4版式识别\n封面槽位 + 目录图标空间聚类 · theme1.xml"]
        Engine["python-pptx 原生渲染管线\nShell克隆 · FreeCanvas · 16风格/多表 · 5图文/升采\n全局排版/缩进 · 荧光高亮 · a:latin/ea/cs 字体兜底"]
        TplStore["轻量模板文件库\ndata/templates/ + metadata.json"]
        API --> Inspector
        API --> Engine
        Inspector <--> TplStore
        Engine <--> TplStore
    end

    Browser -- "上传母版 / 拉取底图与槽位/主题JSON" --> API
    Browser -- "POST Draft JSON + 引用本地图/圈画图Base64" --> API
    Engine -- "io.BytesIO 全内存流式原生 .pptx" --> Browser
```

---

## 3. 核心技术设计要点（通用化开源抽象）

### 3.1 通用母版识别与目录原版图标自动发现（彻底去硬编码）
- **安全拦截**：校验 `.pptx` ZIP 包完整性、体积 ≤ 30MB、拒绝包含 `vbaProject.bin` 宏的文件。
- **4 版式双语识别 + 手工映射**：按中/英关键词 + 占位符结构自动识别封面、目录、正文、封底版式，支持在母版管理弹窗手工校准。
- **目录原型组空间聚类**：对母版目录页形状按空间邻近度自动聚类出重复的「图标/徽章形状 + 序号框 + 标题框」三元组；1~8 项导出时深拷贝原型 XML（分配唯一 `cNvPr id`、剥离孤立 `custDataLst`）；无重复图标组时平滑降级为基于 `theme1.xml` 主色的矢量序号徽章。
- **封底原样搬运**：在 `_sldIdLst` 中保留原母版封底节点并移至末尾，不修改任何子元素。

### 3.2 动态主题色体系（`theme1.xml` 提取 + 克制层次美学）
- 自动解析上传母版 `ppt/theme/theme1.xml` 的 `a:clrScheme`，按 HSL 亮度派生完整的 **12 阶克制层次语义色板**（遵循 65% 纯白留白 + 25% 浅层次底板 + 10% 主题主色锚点，默认关闭误伤计数列的 `<80` 强制红底）。
- 内置 **5 套中性商务预设色板**（商务深蓝 *Executive Slate*、暖陶现代 *Modern Terracotta*、金融翠绿 *Emerald Finance*、炭黑精工 *Nordic Charcoal*、科技靛蓝 *Royal Indigo*），并支持「温润浅底分层」与「炭黑深表头精工」两档氛围切换；后端通过不可变 `RenderTheme` 对象透传至全部渲染器。

### 3.3 中文字体与全局排版 XML 保障
- 顶栏统一配置中文字体（默认 **黑体 / SimHei**），强制写入 `a:latin / a:ea / a:cs` 三重 `typeface`（含图表坐标轴、图例、数据标签与 `<c:dTable>`），导出收尾扫描正文页并严格跳过 `protected_shell_slides`。
- `typography.py` 统一解析「全局排版 + 单框覆写」：写入 `line_spacing`、`space_after` 及 OOXML `<a:pPr indent>` 首行缩进（大标题、副标题、目录、表格数字自动豁免缩进）；`rich_text.py` 完整支持 `bold / italic / underline / color / size / <a:highlight>` 多 Run 落盘。

### 3.4 数据工作台（16 套定型样式 + 多表组合 + 三态解耦）
- **16 套高区分度定型风格（4 大类 × 4 变体）**：
  - **高级表格（T1~T4）**：`T1 极简三线表`、`T2 主题聚焦表`、`T3 表内迷你条`（保留全列 + 嵌横向条）、`T4 真·热力矩阵`（按数值/四分位铺色阶）；
  - **指标排名（K1~K4）**：`K1 总览+卡片网格`（同口径核心列聚合）、`K2 左大结论+榜单`、`K3 全量表+主色锚卡`、`K4 阶梯胶囊排行`（小占比自动动态缩放）；
  - **进度与占比（P1~P4）**：`P1 表内进度条`（核心列精准锁定）、`P2 环形占比+份额拆解`（原生 OOXML 圆环 + 排行）、`P3 目标线对比条`、`P4 智能三档诊断板`（状态词 / 高优率值 / 低优计数全适配）；
  - **趋势图表（C1~C4）**：`C1 多期折线走势`（`<c:dispBlanksAs val="gap"/>` 缺期断线）、`C2 智能分组柱图`（同量纲防压扁）、`C3 KPI+堆叠构成`（自动剔除合计/均分列防重堆）、`C4 图表+要点复盘`。
- **单页多表组合（`sub_blocks`）**：支持 `1~4` 个子块（`stack_v` / `split_h` / `row_3` / `grid_4`），每个子块独立数据、样式、小标题、字号与对齐；支持一键合并已有数据页与无损拆回。
- **插件化 Data Connector**：内置 `SampleConnector`（4 组 100% 中性示例：区域季度营收、服务团队 SLA 履约、产线质检月度趋势、项目交付里程碑）与 `RestJsonConnector`（通用 HTTP JSON / CSV 接入），配合克制型 Diff 核对栏与手改单元格保护。

### 3.5 图文实拍工作台（5 套版式 + Canvas 圈画 + 高清管线 + 双向联动）
- **5 套自动排版**：`photo_single_deep`（单页深度说明）、`photo_before_after`（前后对比双大图）、`photo_theme_2`（主题+2图）、`photo_theme_3`（主题+3图）、`photo_grid_4`（四宫格），统一使用中性数据模型（`tag / subtitle / summary / action`）。
- **高质量图片管线**：客户端 `1600px / 0.84` 压缩 + `Ctrl+V` 直接粘贴截图入 `IndexedDB`；纯前端 Canvas 红框/双层白底箭头圈画标注器（支持撤销与还原原图）；后端 EXIF 自动纠偏、`stretch`（默认无损铺满）/ `contain` / `cover` 适配、高清原图字节直通与 `<500px` 低清图 `2× Lanczos + UnsharpMask` 无损 PNG 升采。
- **60fps 图文双向联动**：65% 照片保底高度 + 顶部多行总结下推 + `[✓] 同行详解与照片统一联动` 总开关（联动拉边、联动详解框打字自动增高、联动拉宽照片卡对齐正下方详解框与相邻让位）+ 隐藏卡片标题开关 + 自由文本框不推图。

---

## 4. 工程目录树与模块化拆分

```text
pptx-workbench/
├── README.md                              # 中文开源文档（含效果图、快速启动、架构与二次开发指南）
├── README.en.md                           # 英文完整版 README
├── LICENSE                                # MIT License
├── pyproject.toml                         # Python 3.11+ 依赖、pytest 与 ruff 配置
├── Dockerfile                             # Python 3.11-slim 轻量化镜像
├── docker-compose.yml                     # 单容器一键部署（挂载 data/templates 持久化）
├── .gitignore
│
├── docs/
│   ├── ARCHITECTURE_PLAN.md               # 本文档：V1.0 同步后的完整架构与里程碑
│   ├── CONNECTOR_GUIDE.md                 # Data Connector 插件开发文档（数据 + 图文扩展）
│   ├── TEMPLATE_SPEC.md                   # 企业母版适配规范与排障指南
│   └── previews/                          # 文档视觉预览图（相对路径引用）
│       ├── pptx_workbench_overview.png
│       └── pptx_workbench_cabins_showcase.png
│
├── scripts/
│   └── generate_default_templates.py      # 独立脚本：python-pptx 自动生成 2 套 MIT 中性空白母版
│
├── data/
│   └── templates/                         # 运行时模板库目录（2 套默认母版 + metadata.json）
│
├── backend/
│   ├── __init__.py
│   ├── config.py                          # 路径、体积上限、默认字体、缓存参数配置
│   ├── main.py                            # FastAPI 入口、静态资源托管、启动自动生成默认母版
│   ├── schemas.py                         # Pydantic v2 契约（Draft / Typography / Slide / SubBlock / Template）
│   ├── api/
│   │   ├── __init__.py
│   │   ├── templates.py                   # 母版上传校验、4槽位/目录聚类/theme1提取、底图预览(LRU)、映射覆写
│   │   ├── export.py                      # POST /api/export/pptx 全内存流式导出
│   │   └── connectors.py                  # 可选服务端代理/示例数据端点
│   ├── storage/
│   │   ├── __init__.py
│   │   └── template_store.py              # 零数据库 JSON + 文件模板仓库
│   └── engine/
│       ├── __init__.py
│       ├── theme.py                       # RenderTheme、theme1.xml 解析、HSL 克制色阶派生、5 套预设 + 氛围
│       ├── typography.py                  # 全局排版解析（行距/首行缩进/段后距）+ 标题/表格豁免 + OOXML 写入
│       ├── primitives.py                  # OOXML 原语（三重字体XML、荧光高亮、表格行高均分、图表渐变、高清/升采图片）
│       ├── rich_text.py                   # 白名单富文本解析器（B/I/U/萤/色/号/列表）+ WPS 高度估算器
│       ├── template_inspector.py          # ZIP/VBA 校验、4版式识别、底图提取、封面槽位与目录图标空间聚类
│       ├── shell_renderer.py              # 封面 1:1 更新、目录 1~8 项原版图标克隆、封底原样搬运
│       ├── free_canvas_renderer.py        # 纯图文/总结/章节过渡页渲染器（锚点条、自由配图、64pt 自由文本框）
│       ├── photo_renderer.py              # 5 套图文实拍排版 + 65% 护图 + 隐藏卡标题 + 锚定详解框与自由文本框
│       ├── pipeline.py                    # render_pptx_bytes() 总编排、空页/空解读框过滤、保护白名单字体扫描
│       └── data_renderers/
│           ├── __init__.py                # 16 套分发器 + 智能选列/口径对齐 + sub_blocks 多表组合(row_3/split_h/stack_v/grid_4)
│           ├── tables.py                  # T1 极简三线表 / T2 主题聚焦表 / T3 表内迷你条 / T4 真·热力矩阵
│           ├── kpi.py                     # K1 总览+卡片 / K2 左大结论+榜单 / K3 全量表+锚卡 / K4 阶梯胶囊榜
│           ├── progress.py                # P1 表内进度条 / P2 环形占比+拆解 / P3 目标线对比条 / P4 智能三档诊断板
│           └── charts.py                  # C1 多期折线(缺期断线) / C2 智能分组柱 / C3 KPI+堆叠(去合计) / C4 图表+要点
│
├── frontend/
│   ├── index.html                         # 三层 WPS 顶栏 + 全片大纲 + 固定格式条 + 画布 + 抽屉 + 圈画/全屏弹窗
│   ├── css/
│   │   ├── tokens.css                     # 动态主题色与氛围 CSS Variables
│   │   ├── base.css                       # 顶栏、工作舱切换条、草稿箱、全局排版面板、全屏演示样式
│   │   ├── ribbon.css                     # WPS 画布正上方固定格式条与上下文控件样式
│   │   ├── stage.css                      # 16:9 画布、8手柄精简框、磁吸线、FLIP 280ms 动效、自由页样式
│   │   ├── data-studio.css                # 2选1、8×8拉表、原地直改表、改数浮层、多表组合、16风格画廊
│   │   └── photo-studio.css               # 5套图文预览、幽灵卡、本地图库、Canvas 红框箭头圈画弹窗
│   └── js/
│       ├── main.js                        # 应用启动、全局快捷键（Undo/Redo/B/I/U/Esc/Ctrl+V）与路由
│       ├── core/
│       │   ├── store.js                   # 全局状态树、50 步撤销/重做栈、脏标保护
│       │   ├── events.js                  # 轻量级事件总线
│       │   ├── theme.js                   # 预设色板 + theme1.xml 实时同步 CSS Variables
│       │   ├── typography.js              # 全局行距/首行缩进/段后距状态与豁免规则（与后端 1:1 同源）
│       │   ├── geometry.js                # cm↔% 换算、WPS 富文本高度估算、目录 1~8 网格、标题下推计算
│       │   ├── rich-text.js               # 白名单 HTML 净化、划词格式化（B/I/U/萤/色/号/列表）、段落对齐
│       │   └── excel-parser.js            # RFC-4180 剪贴板状态机（保空A1、跨行引号表头、tableToTsv）
│       ├── storage/
│       │   ├── api-client.js              # 模板管理与流式导出 API 封装
│       │   ├── draft-manager.js           # 多份本地草稿箱（30份）、自动顺延月份复制、.deck.json 便携导入导出
│       │   └── image-db.js                # IndexedDB 本地照片库 + 1600px/0.84 压缩 + 剪贴板贴图
│       ├── canvas/
│       │   ├── stage.js                   # 16:9 画布宿主、母版底图叠加、HUD 坐标条
│       │   ├── ribbon.js                  # WPS 固定格式条动态上下文渲染与事件分发
│       │   ├── interactive-box.js         # 零遮挡选框（细边框 + 8手柄 + 4拖边 + 迷你⠿拖动）
│       │   ├── drag-resize.js             # 60fps pointermove 拖拽/8向缩放 + 磁吸辅助线 + 方向键微调
│       │   ├── avoidance.js               # Data Studio 60fps 图表/说明框碰撞避让
│       │   └── photo-linkage.js           # Photo Studio 60fps 同行照片与详解框双向联动 + 打字自动增高
│       ├── tools/
│       │   ├── photo-annotator.js         # 纯前端 Canvas 红框 / 双层白底箭头圈画标注器（撤销/还原原图）
│       │   └── fullscreen-preview.js      # 纯前端「全屏顺一遍」演示快览器（E 键直达编辑 / ESC 退出）
│       ├── slides/
│       │   ├── outline.js                 # 全片页序总览（跨类型混排、拖拽排序、页码直达、空白页标灰）
│       │   ├── shell-view.js              # 封面 / 目录（FLIP 280ms、Enter增项、多行粘贴拆项）/ 封底视图
│       │   ├── free-canvas-view.js        # 总结计划 / 章节过渡 / 自由白板（3 预设 + 自由配图 + 64pt 文本框）
│       │   ├── data-view.js               # 选定即成品、表格原地直改、三态解耦改数浮层、16 套 SVG/HTML 渲染
│       │   ├── multi-block.js             # 单页 1~4 子表合并面板（stack_v/split_h/row_3/grid_4）与拆回独立页
│       │   ├── data-style-gallery.js      # 16 套商务风格画廊 + analyzeDataProfile 推荐/不适用标注 + 120ms 悬停预演
│       │   └── photo-view.js              # 5 套图文版式、隐藏卡标题、65% 护图、顶部总结下推、Ctrl+V 贴图
│       └── connectors/
│           ├── connector-registry.js      # DataConnector 插件注册中心（支持数据表 + 图文记录两类 Diff）
│           ├── sample-connector.js        # 4 组 100% 中性商务样例数据集
│           ├── rest-connector.js          # 通用 REST JSON / CSV URL 接入器
│           └── live-sync-ui.js            # 克制型变动提示条与差异对比弹窗（手改保护绝不静默覆盖）
│
└── tests/
    ├── conftest.py                        # 共享 fixtures：默认母版、TestClient、构造测试图片（含 EXIF 旋转/低清小图）
    ├── test_default_templates.py          # 2 套 MIT 默认模板完整性与解析校验
    ├── test_template_inspector.py         # ZIP/VBA 拦截、4版式识别、theme1.xml 提取、目录图标聚类
    ├── test_shell_and_free_canvas.py      # 封面/封底零破坏、目录 1~8 克隆、free_canvas 章节过渡与 64pt 自由文本
    ├── test_data_16_and_multiblock.py     # 16 套重构风格 + 5 大回归用例 + 缺期断线 + 多表 row_3/split_h + 表字号对齐
    ├── test_typography_and_rich_text.py   # 全局行距/缩进/豁免 + B/I/U/荧光高亮 XML + a:latin/ea/cs 零回落
    ├── test_photo_pipeline_overflow.py    # 5 套图文 + EXIF 纠偏 + 2x 升采 + 65% 护图 + 圈画合成图 + 零越界自检
    └── test_api_endpoints.py              # FastAPI 上传/解析/底图/空页过滤/全内存流式导出集成测试
```

---

## 5. 更新后的 `.deck.json` 工程契约（Schema `1.1`）

```json
{
  "schema_version": "1.1",
  "id": "draft_2026_q3_ops",
  "title": "2026年10月季度运营复盘汇报",
  "template_id": "builtin_corporate_slate",
  "theme": {
    "mode": "template",
    "preset_id": "executive_slate",
    "mood": "warm_layered",
    "font_family": "黑体"
  },
  "typography": {
    "line_spacing": 1.3,
    "first_line_indent_em": 0.0,
    "space_after_pt": 3.0
  },
  "slides": [
    { "id": "sl_cover", "kind": "cover", "title": "2026 Q3 运营与交付复盘", "presenter": "运营分析团队", "date": "2026-10-15" },
    { "id": "sl_toc", "kind": "toc", "toc_layout": "auto", "toc_order": "row", "items": ["核心指标", "趋势对比", "现场复盘", "下阶段计划"] },
    {
      "id": "sl_sec_1",
      "kind": "free_canvas",
      "free_preset": "section",
      "hide_header": true,
      "extra_textboxes": [
        { "id": "etb_num", "x": 10.0, "y": 24.0, "w": 20.0, "h": 14.0, "text": "01", "font_pt": 52, "bold": true, "style": "transparent" },
        { "id": "etb_ttl", "x": 10.0, "y": 46.0, "w": 70.0, "h": 16.0, "text": "核心运营指标与趋势复盘", "font_pt": 36, "bold": true, "style": "transparent" }
      ],
      "free_images": []
    },
    {
      "id": "sl_data_3in1",
      "kind": "data_table",
      "data_phase": "styled",
      "title": "Q3 区域交付三维度全景对比",
      "multi_layout": "row_3",
      "annot_dock": "bottom",
      "auto_avoid": true,
      "sub_blocks": [
        { "id": "blk_1", "subtitle": "按期交付率", "variant": "tbl_inline_bars", "headers": ["区域", "订单", "按期率"], "rows": [["华东区", "418", "97%"]], "table_font_pt": 11, "table_align": "center" },
        { "id": "blk_2", "subtitle": "月度履约走势", "variant": "mat_bar_combo", "headers": ["月份", "标准", "加急"], "rows": [["9月", "168", "136"]], "show_data_labels": true, "use_gradient": true },
        { "id": "blk_3", "subtitle": "业务类型占比", "variant": "prog_donut_split", "headers": ["类型", "单量"], "rows": [["标准交付", "682"], ["加急履约", "460"]] }
      ],
      "extra_textboxes": []
    },
    {
      "id": "sl_photo_1",
      "kind": "photo_report",
      "layout": "photo_theme_2",
      "photo_fit": "stretch",
      "insp_linkage": true,
      "title": "交付现场目视化对比",
      "theme_text": "本月重点抽检 2 处作业现场，目视化标准执行率显著提升。",
      "items": [
        {
          "tag": "A 产线",
          "subtitle": "总装工位 03",
          "summary": "周转区划线清晰，工具定置率 100%",
          "before_photo": "local:img_a1_annotated",
          "orig_before_photo": "local:img_a1",
          "hide_card_header": false,
          "photo_slot": "before"
        }
      ],
      "extra_textboxes": []
    },
    { "id": "sl_end", "kind": "ending" }
  ],
  "embedded_images": {}
}
```

---

## 6. 调整后的分阶段实施里程碑（MVP → 全功能 → 测试与文档）

### Phase 1：基础骨架、WPS 顶栏交互与 Shell + FreeCanvas MVP
- **1.1 脚手架与默认母版生成器**：搭建目录、`pyproject.toml`、MIT `LICENSE`；编写 `scripts/generate_default_templates.py` 生成 2 套 MIT 中性商务空白母版（`corporate_slate_16x9.pptx` 与 `modern_terracotta_16x9.pptx`，均含 4 版式与可聚类克隆的 4 组目录原版图标）。
- **1.2 后端基础引擎与 API**：实现 `theme.py`、`typography.py`（行距/缩进/豁免）、`primitives.py`（三重字体 XML、荧光高亮）、`rich_text.py`、`template_inspector.py`（ZIP/VBA 拦截、4 版式识别、底图提取、目录图标空间聚类）、`shell_renderer.py`、`free_canvas_renderer.py`、`pipeline.py`（空页/空框自动过滤与白名单字体扫描）及 FastAPI `/api/templates`、`/api/export/pptx`。
- **1.3 前端核心框架与第一工作舱**：
  - `core/`（`store.js` 含 50 步 Undo/Redo、`theme.js`、`typography.js`、`geometry.js`、`rich-text.js` 含 B/I/U/萤/列表/对齐）；
  - `storage/`（多草稿箱 `draft-manager.js` 含月份自动顺延与 `.deck.json` 导入导出、`image-db.js` `1600px/0.84` 压缩、`api-client.js`）；
  - `canvas/`（**WPS 正上方固定格式条 `ribbon.js`**、零遮挡 8 手柄选框、60fps 拖拽磁吸）；
  - `slides/outline.js`（全片自定义页序总览 + 拖拽排序 + 页码跳页）、`shell-view.js`（封面/目录 FLIP 280ms 1~8 项/封底）、`free-canvas-view.js`（总结/过渡/自由白板 3 预设 + 自由配图）；
  - `tools/fullscreen-preview.js`（全屏顺一遍快览模式）。
- **Phase 1 验收**：开箱上传任意母版，完成封面/1~8 项目录/章节过渡/总结页编排、全屏预览与流式导出原生 `.pptx`，多草稿箱与撤销重做零异常。

### Phase 2：数据工作台（Data Studio V1.0 全功能）
- **2.1 后端 16 套重构风格与多表组合**：实现 `tables.py`（含 `T3 表内迷你条`、`T4 真·热力矩阵`）、`kpi.py`（含 `K3 全量表+锚卡`）、`progress.py`（含 `P2 环形占比+拆解`、`P4 智能三档诊断板`）、`charts.py`（含缺期断线、去合计防重堆、`<c:dTable>`、渐变）；完整打通 `sub_blocks`（`stack_v / split_h / row_3 / grid_4`）、表格字号（`8~20pt`）、全表对齐与自动行高均分。
- **2.2 前端三态解耦数据工作台与插件层**：
  - `core/excel-parser.js`（RFC-4180 状态机 + 全局 `Ctrl+V` 贴表 + 复制 TSV）；
  - `slides/data-view.js`（选定即成品、表格单击原地直改、非表格手动展开底部迷你改数浮层、重拉数据防误覆盖）；
  - `slides/multi-block.js`（一键合并 2~3 页为 `row_3 / split_h / stack_v / grid_4` 及拆回独立页 + 彻底去解读框）；
  - `slides/data-style-gallery.js`（16 套风格、`analyzeDataProfile + evaluateStyleFit` 智能 `推荐 / 不适用` 标注、`120ms` 防抖零副作用悬停预演）；
  - `canvas/avoidance.js`（60fps 自动避让）+ `connectors/`（`SampleConnector`、`RestJsonConnector`、克制型 Diff 核对弹窗）。
- **Phase 2 验收**：零全屏填表回退、表格直改与拖框零冲突、三合一并排导出与画布 1:1 对齐、16 套风格在多类中性数据下零错位/零重堆/零溢出。

### Phase 3：图文实拍工作台（Photo Report Studio V1.0 全功能）
- **3.1 后端 5 套排版与高清图片管线**：实现 `photo_renderer.py`（5 套自动排版、EXIF 纠偏、`stretch/contain/cover` 三模式、高清原图字节直通与 `<500px` 2× 无损升采、65% 护图、隐藏卡标题、顶部多行总结下推、锚定详解框与自由文本框）。
- **3.2 前端图文工作台、双向联动与 Canvas 圈画器**：
  - `slides/photo-view.js`（5 套版式、空位幽灵卡、`Ctrl+V` 粘贴截图直入 `IndexedDB`、隐藏标题开关、整页/单图适配模式切换）；
  - `canvas/photo-linkage.js`（`[✓] 同行详解与照片统一联动` 总开关，覆盖拉底边、详解框打字自动增高、拉宽对齐与单页深度说明中线联动）；
  - `tools/photo-annotator.js`（纯前端 Canvas 红框/双层白底红箭头标注器，支持线宽、撤销、还原原图，复用至图文实拍与自由白板配图）。
- **Phase 3 验收**：现场照片双击即可圈画红框箭头并无损导出，5 套图文在长文本和同行联动拉伸下始终守住照片安全高度且零重叠。

### Phase 4：自动化测试、容器化与开源文档交付
- **4.1 7 套 `pytest` 自动化测试**：覆盖 2 套默认母版、VBA/损坏拦截、`theme1.xml` 提取、封面/目录 1~8 克隆、`free_canvas` 过渡页、16 套数据样式 + 5 大 Bug 回归 + 三合一 `row_3`、全局行距/缩进/荧光高亮/三重字体 XML、5 套图文（EXIF 旋转、2× 升采、65% 护图、零越界断言）及 FastAPI 流式接口。
- **4.2 Docker 容器化与双语文档**：`Dockerfile` + `docker-compose.yml`；中英双语 `README.md` / `README.en.md`、`docs/CONNECTOR_GUIDE.md`、`docs/TEMPLATE_SPEC.md`；全仓严格脱敏合规检查。

---

## 7. 待与您重新讨论确认的 5 个关键决策点

1. **视觉美学方向与配色氛围（来自 V1.0 克制分层美学迭代）**：
   - 开源版 PPTX Workbench 默认基于上传母版的 `theme1.xml` 自动生成**「克制层次风」（65% 留白 + 25% 浅色层次底板 + 10% 主题主色锚点）**；
   - 是否在主题面板中顺手提供 **2 档配色氛围切换**（`温润浅底分层` vs `炭黑深头精工`）供用户按汇报对象一键切换？
2. **图文联动细节的默认行为**：
   - 在 `[✓] 同行详解与照片统一联动` 开启（默认）时：
     - 拉宽某一张照片卡，是否同时**同宽跟随正下方详解框 + 自动让位压缩相邻列**（方便做出 65%/35% 主次对比）？
     - 当只给同排其中 1 张照片添加 `+下方详解` 时，您希望「仅收高该张图（保留另一张通高大图）」还是「整排照片自动齐脚」？
3. **2 套 MIT 默认内置空白母版定位**：
   - 模板 A：`Corporate Slate（商务深蓝 16:9）` — 适合咨询、运营、管理层季度复盘；
   - 模板 B：`Modern Terracotta（暖陶现代 16:9）` — 适合工程、制造、品控与项目复盘。
   - 两套模板都会内置标准的 4 版式与可被空间聚类自动识别克隆的 4 组目录矢量图标。这两套风格是否满意？
4. **本地 Python 验收环境与兼容策略**：
   - 开源目标固定 **Python 3.11+**（`Dockerfile` 使用 `python:3.11-slim`），代码全面加 `from __future__ import annotations` 兼顾本地环境。在本地跑 `pytest` 与开发验证时，是否允许我在项目内创建独立 `.venv`（或复用本机可用的 Python 运行时）来执行全量自动化验证？
5. **`.deck.json` 便携导出与前端自绘 SVG 图表取舍**：
   - 导出 `.deck.json` 默认内联草稿实际引用的本地图片（含圈画合成图），同时提供一个「仅导出轻量结构（不含图）」勾选项；
   - Data Studio 16 套前端实时预览继续坚持**零外部图表大包、自绘原生 SVG/HTML**（保证 `120ms` 悬停预演零卡顿且与导出 PPTX 1:1 呼应）。您是否确认这两项取舍？
