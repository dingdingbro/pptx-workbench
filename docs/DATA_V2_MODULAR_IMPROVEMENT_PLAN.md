# 跨工作区现状盘点与 PPTX Workbench 架构升级改进方案

> **阶段定位**：仅做调研评估、可视化方案设计与归档讨论，**尚未修改 `backend/`、`frontend/`、`desktop/`、`tests/` 任何业务源码，未执行任何 `git push`**。待您确认取舍决策后，再在当前独立工作树 `prompt_tool_improvements` 内分阶段实施验证。

---

## 一、现状盘点：原工作区两轮增量改动全貌

对比当前 `PPTX Workbench` 基线（`22a6984`）与「自动化统计工具」工作区在 `12-03 ~ 12-04` 期间的真实改动及 `_backup/pre_data_v2_20261204` 备份差异，原工作区共有 **两轮独立演进** 尚未同步至本仓库：

| 批次 | 原工作区改动主题 | 核心涉及文件 | 当前 `PPTX Workbench` 状态 |
|---|---|---|---|
| **第一轮（12-03）** | **模块化元素显隐、一键去框与对齐豁免**：封面隐藏汇报人/日期；内容页隐藏主/副标题自动上提回收空间；数据表/图表去外框、去内置小框；实拍页隐藏顶部摘要框、单图深度页隐藏照片后卡片自动扩宽、卡片去框；居中段落自动剥离首行缩进 XML | `ppt_engine.py`、`ppt.js`、`style.css` | **尚未合入**（目前仅自由白板有整块 `hide_header`，实拍与数据页无细粒度去框及空间回收） |
| **第二轮（12-04）** | **数据工作台 V2（另一模型修改版）**：1:1 坐标导出修复、新增 6 套样式（扩充至 21 套）、4 种通用附带挂件、无损列视图（隐藏/排序/列宽/列对齐）、图表系列改色与数字格式、多子表分栏拖拽与独立变动提醒、L0/L1/L2 三层渐进式界面 | `ppt_engine.py`、`ppt_data.js`、`ppt.js`、`ppt_style_tokens.json`、`style.css`、`dev_ppt_resolved_check.py` | **尚未合入**（但原实现含大量针对单一企业模板的硬编码补丁，需架构重构后吸收） |

---

## 二、可视化界面与新增样式预览

### 1. 三层渐进式界面（L0 / L1 / L2）与画布精细交互预览

![数据工作台 V2 三层渐进式界面与画布交互预览](previews/data_v2_progressive_ui_preview.png)

### 2. 新增 6 套高阶商务样式与多母版动态主题自适应预览

![新增 6 套高阶商务样式与动态主题架构预览](previews/data_v2_new_styles_and_theme_preview.png)

---

## 三、深度甄别：哪些直接吸收、哪些必须重构优化？

### （一）高价值可直接吸收迁移的 4 大能力簇

1. **全舱室模块化显隐与空间自动回收（第一轮精华）**
   - **封面与内容页页眉**：支持 `hide_presenter`、`hide_date`；所有内容页统一支持独立 `hide_title` / `hide_subtitle`，隐藏副标题时正文顶线自动从 `3.45cm` 上提至 `~2.65cm`，双隐时上提至 `1.50cm`，释放纵向有效面积。
   - **图文实拍舱（Photo Report Studio）**：支持 `hide_theme_box`（前后对比胶囊条自动上提不撞标题）、`theme_style: "transparent"`、`hide_deep_photo`（单图深度说明隐藏照片后文字卡自动横向铺满全宽 `>28cm`）、单卡 `frameless` 去外框。
   - **居中/右对齐自动豁免首行缩进**：当全局排版开启 `2 字符` 首行缩进时，凡段落对齐设为 `center` 或 `right`，自动清除 `<a:pPr indent="...">`，根除居中标题或卡片文字在 WPS 中视觉偏右的问题。

2. **画布与导出 1:1 严格对齐链路**
   - **解读框自由拖拽保真（`user_moved`）**：修复当前 `backend/engine/pipeline.py` 与 `data_renderers/__init__.py` 在导出时无条件按 `annot_dock` 覆盖用户手拖 `data_annot` 坐标的缺陷。
   - **多子表拖拽分栏线（`split_ratio`）与无损拆分**：支持在画布直接拖动双栏（`split_h` / `stack_v`）、三并排（`row_3`）、四宫格（`grid_4`）分栏比例线并 1:1 导出；修复 `frontend/js/slides/multi-block.js` 中“拆回独立页 / 合并多页”仅按旧白名单浅拷字段导致新属性丢失的问题，改为完整结构化深拷贝。
   - **WPS 原生图表系列级数据标签字号**：针对 WPS 忽略图表级 `plot.data_labels.font.size` 回落大字重叠的特性，在 `apply_chart_style` 中逐 `series.data_labels` 显式写入字号并按数据点密度（`8.0~9.5pt`）自适应缩放。

3. **无损列视图（Column View）+ 图表系列控制 + 子表级独立连接器**
   - **列级非破坏性视图（`hidden_cols` / `sort` / `col_widths` / `col_align`）**：单击表头列把手选中整列，即可设为聚焦列、隐藏列（底层 `rows` 数据完好保留，可一键恢复）、升/降序排列（自动锁定末尾 `合计/均值/汇总` 行不参与重排）、单列独立左/中/右对齐、拖拽列边线调列宽。
   - **图表系列级自定义（`series_colors` + `num_format`）**：右侧属性栏支持按系列点选配色及切换数值格式（自动 / 整数 `0` / 一位小数 `0.0` / 百分比 `0.0%`），同步驱动前端 SVG 与后端 OOXML `number_format`。
   - **子表独立数据源与 Diff（Sub-block Live Sync）**：将 `data_source` 与快照签名从页面级下沉至每个 `sub_block`，同页合并 2~4 个外部 REST/Sample 数据源后仍可独立检测变动、逐块核对更新。

4. **新增 6 套商务样式 + 4 种通用挂件 + 7 类数据形状推荐 + 三层界面**
   - **新增 6 套样式**：`T5 双层表头表 (tbl_two_tier)`、`K5 环比变化榜 (kpi_delta_rank)`、`P5 任务进度表 (prog_task_table)`、`P6 达标灯号表 (prog_status_light)`、`C5 百分比堆叠条 (chart_pct_stack)`、`C6 小倍数折线矩阵 (chart_small_multiples，统一纵轴刻度)`。
   - **4 种通用可拆卸挂件（Universal Attachments）**：顶部 KPI 汇总带、左/右侧结论卡、编号要点卡、顶/底重点关注横幅，任意表格或图表均可按需叠加、左右/上下换位或 `Delete` 隐藏。
   - **7 类数据形状推荐（`S1~S7`）与三层渐进界面（`L0/L1/L2`）**：消除万能表无条件占满“推荐”标签的噪音，首次落表自动匹配最佳默认样式，右侧顶部提供 Top 3 真数据微缩预演，底部折叠不适用样式并解释原因；框贴近顶部时拖拽把手移至左外侧紧凑 6 点耳朵，绝不遮挡相邻框。

---

### （二）原工作区另一模型实现的 7 项缺陷与本方案架构优化

| # | 另一模型在原工作区的做法 | 潜在问题与架构冲突 | 本仓库（`PPTX Workbench`）升级优化方案 |
|---|---|---|---|
| **O-1** | 写死单一橙色 `#EF7627` / `#C55A11`（`ppt_style_tokens.json`），前端用正则替换 HTML 字符串（`v2RemapHtml`），后端渲染完再二次遍历篡改 XML 颜色（`_v2_remap_shapes`），并引入 `style_rev=1/2` 双轨分支 | **严重破坏本仓库核心架构**：`PPTX Workbench` 面向任意企业母版，依托 `RenderTheme` 自动提取 `theme1.xml` 并派生色阶。写死橙色与事后篡改 XML 会让深蓝/祖母绿/炭黑等所有母版主题失效 | **零硬编码、零 XML 二次替换、零 `style_rev` 历史包袱**：将“克制用色规则”（白底表头+`primary_main` 粗底线、每页实心主色块 ≤1、文字用高对比度 `primary_deep`、表体字号下限 `≥10.5pt` / 表头 `≥12pt`）直接融入 `backend/engine/theme.py` 与前端 CSS 变量，一套纯净代码通吃所有母版 |
| **O-2** | 前端拆出 ES5 IIFE 全局对象 `window.EHS_PPT_DATA`，并在 `applyColGeomToHtml` 中每次重绘往 DOM 注入 `<style>...!important</style>`；后端用全局 `ContextVar`（`_CUR_COL_VIEW`）隐式传列宽 | 违背本仓库原生 ES Modules 模块化规范；动态 `<style>` 注入污染画布；后端隐式 `ContextVar` 不利于纯函数测试且仅支持部分表格白名单 | 前端拆分为标准 ES Modules（`data-profile.js`、`data-col-view.js`、`data-attachments.js`），列宽 `<colgroup>` 与对齐直接内联输出；后端通过显式 `ColViewResult` 参数传入 `distribute_table_geometry`，全表格样式统一生效 |
| **O-3** | 开启列隐藏或按列排序后，画布表格原地编辑仍按渲染顺序处理或实时触发重排 | **高危交互 Bug**：隐藏第 2 列或开启排序后，用户在单元格打字极易改错底层行列，或每敲一个数字整行立刻跳位导致光标丢失 | `buildColView` 显式维护 `colMap[visCi] -> rawCi` 与 `rowMap[visRi] -> rawRi` 写入 `data-ds-cell`；单元格处于 `focus` 输入态时冻结当前行序，待 `blur` 或 `Enter` 提交后再重算排序与汇总 |
| **O-4** | 依赖浏览器渲染后测量 DOM 像素反推厘米写入 `blk.resolved`，后端优先读 `resolved` | **未打开过的页面会失真**：若用户合并多页、导入 `.deck.json` 或重拉外部数据后未逐页点开浏览就直接点导出，`resolved` 缺失或停留在过期尺寸 | 建立**前后端 100% 同构的确定性几何与截断纯函数**（统一最大 `14 行 × 12 列`、统一 `detectKeyCol`、统一 `split_ratio` 与 `attLayout` 厘米切分公式），不依赖浏览器 DOM 测量，并用 `pytest` 双端对拍测试锁死误差 `≤ 0.05cm` |
| **O-5** | 同时存在 P1-4 旧内置框（`hide_builtin_box` + `att_pos`）与 P2+ 新通用框（`blk.att`）两套重叠状态与两套交互栏 | 代码重复（`attInfo` vs `att2State`）、用户概念混淆（不清楚何时是内置框、何时是通用挂件） | **合并为唯一一套 `blk.attachments` 通用挂件体系**：`C3 / C4 / K3` 等带副卡样式统一表达为对应主图/主表 + 默认开启的挂件预设，单击任意挂件统一调出换位、编辑、隐藏工具 |
| **O-6** | 直接用「任务进度表」覆盖了原有的 `P4 红黄绿三档看板 (prog_kanban)`，再写 `LEGACY_STYLE_MAP` 兜底 | 原仓库 `P4 红黄绿看板` 已有完整实现与单测，直接覆盖会损失三栏分档看板能力 | **原 16 套全部无损保留，新增 6 套顺延编号为 `T5 / K5 / P5(任务进度表) / P6(达标灯号表) / C5 / C6`，形成 22 套完整矩阵**（详见第四节待确认点 1） |
| **O-7** | 对拍脚本 `tools/dev_ppt_resolved_check.py` 强耦合 SQLite `ehs.db` 与 `_exp_data` 目录名断言 | 无法在无数据库、纯内存流式导出的 `PPTX Workbench` 中运行 | 编写原生 `tests/test_data_v2_and_modular.py` 纳入 `pytest` 标准测试集，覆盖 22 套样式、列视图、4 种挂件、分栏比例、去框上提与 1:1 几何误差断言 |

---

## 四、模块落点映射（严格贴合当前仓库目录结构）

| 层级 | 目标文件 | 拟实施改造内容 |
|---|---|---|
| **后端主题与排版** | `backend/engine/theme.py`、`typography.py`、`rich_text.py` | 增补克制表头/字号下限 Token；修复居中/右对齐段落自动豁免 `indent_em` 首行缩进 |
| **后端壳层与实拍** | `backend/engine/shell_renderer.py`、`photo_renderer.py`、`free_canvas_renderer.py` | 落地 `hide_presenter`、`hide_date`、`hide_title`、`hide_subtitle` 空间上提回收；实拍舱 `hide_theme_box`、`hide_deep_photo` 全宽扩展、卡片 `frameless`；过渡页 `hide_section_accent` |
| **后端数据引擎** | `backend/engine/data_renderers/__init__.py`、`tables.py`、`kpi.py`、`progress.py`、`charts.py` + 新增 `attachments.py`、`col_view.py` | 落地 `user_moved` 解读框 1:1 坐标、多表 `split_ratio`、无损列视图 `apply_col_view`、4 种通用挂件 `render_attachments`、新增 6 套渲染器（`T5/K5/P5/P6/C5/C6`）、图表系列配色/数字格式与 WPS 系列级标签字号 |
| **前端数据模块** | `frontend/js/slides/` 下新增 `data-profile.js`、`data-col-view.js`、`data-attachments.js`，升级 `data-view.js`、`data-controller.js`、`data-style-gallery.js`、`multi-block.js` | 落地 7 类数据形状推荐与 Top 3 真数据缩略图、列把手选中/隐藏/排序/拖列宽（含输入态防跳位映射）、分栏线拖拽、多表全字段深拷贝与子表级独立连接器 Diff |
| **前端格式条与画布** | `frontend/js/canvas/ribbon.js`、`interactive-box.js`、`frontend/css/data-studio.css`、`ribbon.css`、`stage.css` | 落地 L0/L1/L2 三层渐进式格式条与右侧属性+画廊抽屉（窄屏自动转浮层抽屉，取消数据页底部冗余按钮）、顶部邻近框左外侧 6 点紧凑把手 |
| **自动化验证** | `tests/test_data_v2_and_modular.py` | 全量回归原 4 套测试文件 + 新增 22 样式、列视图、通用挂件、模块化去框与 1:1 导出几何精度自动化测试 |

---

## 五、分阶段实施路线图（均在当前工作树本地完成，不触发 `git push`）

1. **阶段一（基础保真与全舱室模块化去框）**
   - 完成第一轮全部模块化显隐/去框/空间回收能力 + 居中段落零缩进修复 + 数据解读框 `user_moved` 1:1 导出 + 多表无损深拷贝 + WPS 图表系列级标签字号 + 顶部框左外侧防遮挡把手。
2. **阶段二（数据工作台核心能力：无损列视图 + 通用挂件 + 新增 6 套样式）**
   - 基于 `RenderTheme` 动态主题落地 `T5 / K5 / P5 / P6 / C5 / C6` 前后端双端渲染、无损列视图（聚焦/隐藏/排序/对齐/拖列宽 + 原地编辑防错位映射）、统一 `blk.attachments` 4 种可拆卸挂件、多表 `split_ratio` 拖拽分栏、子表独立数据源连接器与图表系列配色/数字格式。
3. **阶段三（L0/L1/L2 三层渐进式界面重组与全量回归验收）**
   - 升级顶置 `wpsRibbon`（L0 整页速控 / L1 选框·选列·选挂件工具）与右侧 `rightDrawer`（L2 上部上下文属性 + 下部 Top 3 真数据推荐 & 折叠画廊 & 窄屏浮层抽屉），精简底部重复栏，跑通全套 `pytest` 与真实导出样片核验。

---

## 六、已确认决策记录（2026-12-04）

1. **商务样式总套数**：采用 **方案 A（22 套无损扩充）** —— 完整保留现有 16 套（含 `P4 红黄绿三栏看板`），新增 6 套顺延为 `T5 双层表头`、`K5 环比变化榜`、`P5 任务进度表`、`P6 达标灯号表`、`C5 百分比堆叠条`、`C6 小倍数折线`。
2. **每页实心主色块策略**：采用 **方案 A（智能单锚点）** —— 单页最多保留 1 块实心主题主色大卡，同页多子表第 2 块起自动降级为「白底/浅底 + 顶部主题色粗线」。
3. **两轮改动合并范围**：**全量纳入** —— 将原工作区 12-03 第一轮（封面/标题/实拍页模块化隐藏、去外框、单图扩宽、居中零缩进）与 12-04 第二轮（数据工作台 V2）按三阶段在当前工作树分步落地。
4. **工作树外接盘永久重定向**：已完成物理迁移并将全局 `worktrees` 根目录通过系统级软链接指向外接工作盘，当前工作树与后续所有新建工作树均物理落盘于外接硬盘，内置硬盘零占用。
