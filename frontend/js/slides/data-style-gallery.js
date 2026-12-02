/** 16 Business Styles Metadata, Smart Data-Fit Recommender & Right-Side Hover-Preview Gallery. */
import { escapeHtml } from "../core/events.js";
import { state } from "../core/store.js";
import { getActiveDataBlock } from "./multi-block.js";

export const DATA_STYLES = [
  // T1 ~ T4: Tables
  { id: "tbl_three_line", code: "T1", cat: "table", name: "极简三线表", desc: "咨询风通用汇报，自动汇总行与对齐" },
  { id: "tbl_focus_col", code: "T2", cat: "table", name: "高亮核心列", desc: "主题色聚焦关键达成/得分列" },
  { id: "tbl_inline_bars", code: "T3", cat: "table", name: "内嵌数据条表", desc: "单元格底部直观叠加数值比例条" },
  { id: "mat_heat_table", code: "T4", cat: "table", name: "多期热力矩阵", desc: "高/中/低分红绿琥珀条件染色" },
  // K1 ~ K4: KPI & Ranking
  { id: "kpi_cards", code: "K1", cat: "kpi", name: "KPI 汇总大卡", desc: "首列总览 + 2~4 张核心指标大数字卡" },
  { id: "kpi_hero_rank", code: "K2", cat: "kpi", name: "主卡 + 榜单", desc: "左 1 领衔主卡 + 右侧进度条排行" },
  { id: "kpi_rank_table", code: "K3", cat: "kpi", name: "精简榜单表", desc: "名次徽章 + 核心指标精简排名表" },
  { id: "kpi_capsule_rank", code: "K4", cat: "kpi", name: "胶囊横向排行", desc: "圆角胶囊条形图，自适应小比例刻度" },
  // P1 ~ P4: Progress & Target
  { id: "prog_bars_card", code: "P1", cat: "progress", name: "进度条卡组", desc: "白底进度卡，自动锁定达成率列" },
  { id: "prog_donut_split", code: "P2", cat: "progress", name: "环形图 + 拆解", desc: "左侧原生 Donut 环 + 右侧分项进度" },
  { id: "prog_target_bar", code: "P3", cat: "progress", name: "目标基准线图", desc: "横向达标条 + 红色虚线目标基准线" },
  { id: "prog_kanban", code: "P4", cat: "progress", name: "红黄绿看板", desc: "自动按高低优劣分三栏预警看板" },
  // C1 ~ C4: Native Charts
  { id: "mat_full_line", code: "C1", cat: "chart", name: "多期折线图", desc: "原生折线图 + 缺月自然断线(gap)" },
  { id: "mat_bar_combo", code: "C2", cat: "chart", name: "分组对比柱图", desc: "原生簇状柱图 + 顶部清晰数据标签" },
  { id: "ins_stacked_alert", code: "C3", cat: "chart", name: "堆叠柱 + 预警", desc: "剔除汇总列防双倍叠加 + 异常榜单" },
  { id: "ins_chart_points", code: "C4", cat: "chart", name: "主图 + 要点卡", desc: "左图右 3 张自动洞察要点总结卡" },
];

export const INLINE_TABLE_VARIANTS = new Set([
  "tbl_three_line",
  "tbl_focus_col",
  "tbl_inline_bars",
  "mat_heat_table",
  "kpi_rank_table",
]);

function _toNum(v) {
  const s = String(v ?? "").trim().replace(/,/g, "").replace(/%$/, "");
  if (!s || /^[-—–/]+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function analyzeDataProfile(headers, rows) {
  const cols = (headers || []).length;
  const rowCount = (rows || []).length;
  let numCols = 0;
  let pctCols = 0;
  let timeCols = 0;
  let hasStatusCol = false;

  for (let ci = 1; ci < cols; ci++) {
    const h = String(headers[ci] || "");
    const nums = (rows || []).filter((r) => _toNum(r?.[ci]) !== null).length;
    if (nums > 0) numCols++;
    if (/[率比%]|占比|进度|达成|完成/.test(h) || (rows || []).some((r) => String(r?.[ci] || "").includes("%"))) {
      pctCols++;
    }
    if (/^\d{1,2}月$|^Q[1-4]|^W\d+|周|季|202\d/.test(h.trim())) {
      timeCols++;
    }
    if (/状态|阶段|结论|级别|预警/.test(h)) {
      hasStatusCol = true;
    }
  }
  return { cols, rowCount, numCols, pctCols, timeCols, hasStatusCol };
}

export function evaluateStyleFit(styleId, profile) {
  if (!profile || profile.rowCount === 0) return { level: "ok", tag: "" };
  const { cols, rowCount, numCols, pctCols, timeCols, hasStatusCol } = profile;

  if (numCols === 0 && !["tbl_three_line", "prog_kanban"].includes(styleId)) {
    return { level: "unfit", tag: "需数值列" };
  }
  if (styleId === "mat_full_line") {
    if (timeCols >= 3 || numCols >= 4) return { level: "rec", tag: "推荐" };
    if (numCols < 2) return { level: "unfit", tag: "需≥2期" };
  }
  if (styleId === "mat_heat_table") {
    if (timeCols >= 3 || numCols >= 4) return { level: "rec", tag: "推荐" };
    if (numCols < 2) return { level: "unfit", tag: "列数少" };
  }
  if (styleId === "ins_stacked_alert") {
    if (numCols >= 2 && rowCount >= 3) return { level: "rec", tag: "推荐" };
    if (numCols < 2) return { level: "unfit", tag: "需≥2列" };
  }
  if (styleId === "prog_bars_card" || styleId === "prog_target_bar" || styleId === "prog_donut_split") {
    if (pctCols >= 1 && rowCount <= 8) return { level: "rec", tag: "推荐" };
    if (rowCount > 10) return { level: "unfit", tag: "行过多" };
  }
  if (styleId === "prog_kanban") {
    if (hasStatusCol || pctCols >= 1) return { level: "rec", tag: "推荐" };
  }
  if (styleId === "kpi_cards" || styleId === "kpi_hero_rank") {
    if (rowCount >= 2 && rowCount <= 6) return { level: "rec", tag: "推荐" };
    if (rowCount > 9) return { level: "unfit", tag: "宜≤8行" };
  }
  if (styleId === "tbl_three_line" || styleId === "tbl_focus_col" || styleId === "tbl_inline_bars") {
    if (cols >= 3) return { level: "rec", tag: "通用" };
  }
  if (styleId === "mat_bar_combo" && numCols >= 1 && rowCount <= 8) {
    return { level: "rec", tag: "推荐" };
  }
  return { level: "ok", tag: "" };
}

function _miniThumbSvg(code) {
  const c = "var(--pri)";
  if (code.startsWith("T")) {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="4" y="4" width="72" height="5" rx="1" fill="${c}" opacity="0.85"/>
      <rect x="4" y="12" width="72" height="3" rx="1" fill="#cbd5e1"/>
      <rect x="4" y="18" width="72" height="3" rx="1" fill="#e2e8f0"/>
      <rect x="4" y="23" width="48" height="3" rx="1" fill="${c}" opacity="0.45"/>
    </svg>`;
  }
  if (code.startsWith("K")) {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="4" y="4" width="22" height="20" rx="3" fill="${c}" opacity="0.88"/>
      <rect x="30" y="4" width="22" height="20" rx="3" fill="#e2e8f0"/>
      <rect x="56" y="4" width="20" height="20" rx="3" fill="#e2e8f0"/>
      <rect x="8" y="14" width="12" height="4" rx="1" fill="#fff"/>
    </svg>`;
  }
  if (code.startsWith("P")) {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="6" y="6" width="68" height="4" rx="2" fill="#e2e8f0"/>
      <rect x="6" y="6" width="52" height="4" rx="2" fill="${c}"/>
      <rect x="6" y="13" width="68" height="4" rx="2" fill="#e2e8f0"/>
      <rect x="6" y="13" width="38" height="4" rx="2" fill="${c}" opacity="0.72"/>
      <rect x="6" y="20" width="68" height="4" rx="2" fill="#e2e8f0"/>
      <rect x="6" y="20" width="60" height="4" rx="2" fill="#16a34a"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 80 28" width="100%" height="100%">
    <rect x="10" y="14" width="10" height="10" rx="1" fill="${c}" opacity="0.6"/>
    <rect x="26" y="8" width="10" height="16" rx="1" fill="${c}"/>
    <rect x="42" y="11" width="10" height="13" rx="1" fill="${c}" opacity="0.78"/>
    <rect x="58" y="5" width="10" height="19" rx="1" fill="${c}"/>
  </svg>`;
}

export function renderDataGalleryHtml(slide) {
  const blk = getActiveDataBlock(slide);
  const hasData = blk && Array.isArray(blk.headers) && blk.headers.length > 0;
  const activeVar = state.previewStyle || blk?.variant || "tbl_three_line";
  const cat = state.galleryCat || "all";
  const profile = hasData ? analyzeDataProfile(blk.headers, blk.rows || []) : null;

  const cats = [
    ["all", "全部 16"],
    ["table", "表格 T"],
    ["kpi", "KPI K"],
    ["progress", "进度 P"],
    ["chart", "图表 C"],
  ];

  const cards = DATA_STYLES.filter((st) => cat === "all" || st.cat === cat)
    .map((st) => {
      const fit = evaluateStyleFit(st.id, profile);
      const isAct = (blk?.variant || "tbl_three_line") === st.id;
      const badge = fit.tag
        ? `<span class="gal-fit ${fit.level === "rec" ? "is-rec" : "is-unfit"}">${escapeHtml(fit.tag)}</span>`
        : "";
      return `<button type="button" class="gal-card${isAct ? " active" : ""}${fit.level === "unfit" ? " is-unfit" : ""}" data-style-id="${st.id}" title="悬停 120ms 实时预演，点击确认切换">
        <div class="gal-card-top">
          <span class="gal-code">${st.code}</span>
          ${badge}
        </div>
        <div class="gal-thumb">${_miniThumbSvg(st.code)}</div>
        <div class="gal-name">${escapeHtml(st.name)}</div>
        <div class="gal-desc">${escapeHtml(st.desc)}</div>
      </button>`;
    })
    .join("");

  const isChart = ["mat_full_line", "mat_bar_combo", "ins_stacked_alert", "ins_chart_points"].includes(activeVar);
  const sumMode = blk?.summary_mode || "none";
  const dock = slide?.annot_dock || "bottom";

  return `
    <div class="gal-head">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <strong style="font-size:12.5px">16 套商务风格画廊</strong>
        <span class="muted-xs">悬停预演 · 点击生效</span>
      </div>
      <div class="gal-cats">
        ${cats
          .map(
            ([k, lbl]) =>
              `<button type="button" class="gal-cat${cat === k ? " active" : ""}" data-gal-cat="${k}">${lbl}</button>`
          )
          .join("")}
      </div>
    </div>
    <div class="gal-grid" id="galGrid">${cards}</div>
    <div class="gal-opts">
      <div class="gal-opt-row">
        <span class="muted-xs">解读框：</span>
        ${[
          ["bottom", "底"],
          ["right", "右"],
          ["top", "顶"],
          ["none", "无"],
        ]
          .map(
            ([d, l]) =>
              `<button type="button" class="pill-btn${dock === d ? " active" : ""}" data-annot-dock="${d}">${l}</button>`
          )
          .join("")}
        <label class="chk-mini" style="margin-left:auto" title="拖拽缩放时自动避让防止重叠">
          <input type="checkbox" id="chkAutoAvoid" ${slide?.auto_avoid !== false ? "checked" : ""} />
          <span>防重叠</span>
        </label>
      </div>
      <div class="gal-opt-row">
        <span class="muted-xs">汇总行：</span>
        ${[
          ["none", "无"],
          ["sum", "合计"],
          ["avg", "均分"],
        ]
          .map(
            ([m, l]) =>
              `<button type="button" class="pill-btn${sumMode === m ? " active" : ""}" data-sum-mode="${m}">${l}</button>`
          )
          .join("")}
        <label class="chk-mini" style="margin-left:auto" title="目标基准线数值（P3/K4/T4）">
          <span>目标</span>
          <input type="number" id="inpTargetVal" class="mini-num" value="${blk?.target_value ?? 90}" style="width:48px" />
        </label>
      </div>
      ${
        isChart
          ? `<div class="gal-opt-row">
               <label class="chk-mini"><input type="checkbox" id="chkChartLbl" ${blk?.chart_show_labels !== false ? "checked" : ""} /><span>数据标签</span></label>
               <label class="chk-mini"><input type="checkbox" id="chkChartTbl" ${blk?.chart_show_table ? "checked" : ""} /><span>底表</span></label>
               <label class="chk-mini"><input type="checkbox" id="chkChartGrad" ${blk?.chart_gradient !== false ? "checked" : ""} /><span>渐变柱</span></label>
             </div>`
          : ""
      }
    </div>`;
}
