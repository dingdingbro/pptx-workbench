/** 22 Business Styles Metadata, Shared Deterministic Column Rules & 7-Shape Smart Recommender. */

export const DATA_STYLES = [
  // T1 ~ T5: Tables
  { id: "tbl_three_line", code: "T1", cat: "table", name: "极简三线表", desc: "纯白咨询风通用汇报，自动汇总与紧凑多表并排" },
  { id: "tbl_focus_col", code: "T2", cat: "table", name: "高亮核心列", desc: "白底主题粗线头 + 浅底聚焦核心指标列" },
  { id: "tbl_inline_bars", code: "T3", cat: "table", name: "内嵌数据条表", desc: "保留全列明细并内嵌横向比例对比条" },
  { id: "mat_heat_table", code: "T4", cat: "table", name: "多期热力矩阵", desc: "按数值分位或得分区间自动铺设条件色阶" },
  { id: "tbl_two_tier", code: "T5", cat: "table", name: "双层表头表", desc: "按「分组-指标」自动拆解并横向合并表头", isNew: true },
  // K1 ~ K5: KPI & Ranking
  { id: "kpi_cards", code: "K1", cat: "kpi", name: "KPI 汇总大卡", desc: "顶部均值汇总带 + 多实体指标全景卡片" },
  { id: "kpi_hero_rank", code: "K2", cat: "kpi", name: "主卡 + 榜单", desc: "左大结论锚点卡 + 右侧比例条排行榜" },
  { id: "kpi_rank_table", code: "K3", cat: "kpi", name: "精简榜单表", desc: "左全量明细表 + 右核心结论锚点卡" },
  { id: "kpi_capsule_rank", code: "K4", cat: "kpi", name: "胶囊横向排行", desc: "圆角胶囊条排行，自适应小占比视觉阶梯" },
  { id: "kpi_delta_rank", code: "K5", cat: "kpi", name: "环比变化榜", desc: "取上期→本期自动算差值，按 ▲▼ 改善幅度排序", isNew: true },
  // P1 ~ P6: Progress & Target
  { id: "prog_bars_card", code: "P1", cat: "progress", name: "进度条卡组", desc: "行内进度条明细 + 右侧达标统计卡" },
  { id: "prog_donut_split", code: "P2", cat: "progress", name: "环形图 + 拆解", desc: "原生 Donut 圆环（>6项自动归并其他）+ 份额拆解" },
  { id: "prog_target_bar", code: "P3", cat: "progress", name: "目标基准线图", desc: "横向达标渐变条 + 红色虚线目标基准线" },
  { id: "prog_kanban", code: "P4", cat: "progress", name: "红黄绿看板", desc: "自动按状态或阈值分三栏诊断看板" },
  { id: "prog_task_table", code: "P5", cat: "progress", name: "任务进度表", desc: "识别完成/推进/滞后状态圆点染色 + 完成度高亮", isNew: true },
  { id: "prog_status_light", code: "P6", cat: "progress", name: "达标灯号表", desc: "逐行对比目标值输出 ●达标 / ●临界(5%) / ●未达标", isNew: true },
  // C1 ~ C6: Native Charts
  { id: "mat_full_line", code: "C1", cat: "chart", name: "多期折线图", desc: "原生折线图 + 缺月自然断线(gap) + 可选底表" },
  { id: "mat_bar_combo", code: "C2", cat: "chart", name: "分组对比柱图", desc: "同量纲簇状对比柱图 + 渐变填充与数据标签" },
  { id: "ins_stacked_alert", code: "C3", cat: "chart", name: "堆叠构成柱图", desc: "自动剔除合计列防重堆 + 汇总带构成对比" },
  { id: "ins_chart_points", code: "C4", cat: "chart", name: "主图 + 要点卡", desc: "左原生柱图 + 右编号洞察结论卡片" },
  { id: "chart_pct_stack", code: "C5", cat: "chart", name: "百分比堆叠条", desc: "原生 100% 横向堆叠条，直观对比分项占比结构", isNew: true },
  { id: "chart_small_multiples", code: "C6", cat: "chart", name: "小倍数折线矩阵", desc: "每单位一张原生小折线，全组锁定统一纵轴刻度", isNew: true },
];

export const DATA_CATEGORIES = [
  { key: "table", label: "高级表格 (T1~T5)" },
  { key: "kpi", label: "指标排名 (K1~K5)" },
  { key: "progress", label: "进度与达标 (P1~P6)" },
  { key: "chart", label: "趋势与构成 (C1~C6)" },
];

export const INLINE_TABLE_VARIANTS = new Set([
  "tbl_three_line",
  "tbl_focus_col",
  "tbl_inline_bars",
  "mat_heat_table",
  "tbl_two_tier",
  "kpi_rank_table",
  "prog_task_table",
]);

export const COL_GEOM_VARIANTS = new Set([
  "tbl_three_line",
  "tbl_focus_col",
  "tbl_inline_bars",
  "mat_heat_table",
  "tbl_two_tier",
  "kpi_rank_table",
  "prog_task_table",
]);

export const CHART_VARIANTS = new Set([
  "mat_full_line",
  "mat_bar_combo",
  "ins_stacked_alert",
  "ins_chart_points",
  "chart_pct_stack",
  "chart_small_multiples",
]);

export const DATA_SHAPE_LABELS = {
  S1: "单指标排行",
  S2: "多列明细表",
  S3: "多期趋势矩阵",
  S4: "分项构成表",
  S5: "Top 排行 + 占比",
  S6: "任务 / 状态进度",
  S7: "极小摘要表",
};

export function toMetricNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[,，%人分元个项\s]/g, "");
  if (!s || /^[-—–/]+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function isSummaryHeader(h) {
  return /合计|总计|总数|均分|平均|总分|汇总|total|sum|avg/i.test(String(h || "").replace(/\s+/g, ""));
}

export function isLowerBetterHeader(h) {
  const s = String(h || "");
  if (/率|得分|总分|均分|合格|完成|达成|闭环/.test(s)) return false;
  return /逾期|缺陷|故障|投诉|异常|返工|报废|延期|积压|未完成|超时|错误|隐患|重复|扣分|不合格/.test(s);
}

export function isPctColumn(headers, rows, ci) {
  const h = String(headers?.[ci] || "");
  if (/[率比%]|占比|进度|rate|pct/i.test(h)) return true;
  return (rows || []).some((r) => String(r?.[ci] || "").includes("%"));
}

/** Shared identical key-column detection rule with backend/engine/data_renderers/__init__.py */
export function detectKeyCol(headers, rows, cfg) {
  if (cfg?.highlight_col !== null && cfg?.highlight_col !== undefined && cfg.highlight_col !== "") {
    const idx = Number(cfg.highlight_col);
    if (idx >= 1 && idx < (headers || []).length) return idx;
  }
  for (let ci = (headers || []).length - 1; ci >= 1; ci--) {
    if (/率|比|得分|总分|均分|达成|完成|分|合计/.test(String(headers[ci] || ""))) return ci;
  }
  for (let ci = (headers || []).length - 1; ci >= 1; ci--) {
    if ((rows || []).some((r) => toMetricNum(r?.[ci]) !== null)) return ci;
  }
  return Math.min(1, Math.max(0, (headers || []).length - 1));
}

export function selectChartCols(headers, rows, { allowMixedPct = false, maxCols = 6 } = {}) {
  const nums = [];
  for (let ci = 1; ci < (headers || []).length; ci++) {
    if (isSummaryHeader(headers[ci])) continue;
    if ((rows || []).some((r) => toMetricNum(r?.[ci]) !== null)) nums.push(ci);
  }
  if (!nums.length) {
    for (let ci = 1; ci < (headers || []).length; ci++) {
      if ((rows || []).some((r) => toMetricNum(r?.[ci]) !== null)) nums.push(ci);
    }
  }
  if (!nums.length) return (headers || []).length > 1 ? [1] : [];
  if (allowMixedPct) return nums.slice(0, maxCols);
  const pct = nums.filter((ci) => isPctColumn(headers, rows, ci));
  const nonPct = nums.filter((ci) => !pct.includes(ci));
  if (nonPct.length >= 2 && pct.length) return nonPct.slice(0, maxCols);
  if (pct.length && !nonPct.length) return pct.slice(0, maxCols);
  return nums.slice(0, maxCols);
}

export function analyzeDataProfile(headers, rows, cfg = null) {
  const hdrs = headers || [];
  const rws = rows || [];
  const timeColCount = hdrs
    .slice(1)
    .filter((h) => /^(\d{1,2}\s*月份?|Q[1-4]|W\d+|第[一二三四1-4]季度|\d{4}\s*年?|\d{4}\s*[-/.年]\s*\d{1,2}\s*(月份?)?)$/i.test(String(h || "").trim()))
    .length;
  const isTimeSeries = timeColCount >= 3;
  const hasTwoTierHeader = hdrs.slice(1).filter((h) => /[\n\-－—·/｜|]/.test(String(h || "").trim())).length >= 2;

  const colMeta = [];
  for (let ci = 1; ci < hdrs.length; ci++) {
    const h = String(hdrs[ci] || "");
    const nums = rws.map((r) => toMetricNum(r?.[ci])).filter((x) => x !== null);
    if (!nums.length) continue;
    const hasPct = isPctColumn(hdrs, rws, ci);
    const maxV = Math.max(...nums);
    const minV = Math.min(...nums);
    const isRate = hasPct && (/率|达成|完成|合格|闭环|覆盖|准时/.test(h) || maxV >= 40);
    const isShare = hasPct && (/占比|比例|份额/.test(h) || (!isRate && maxV < 45));
    const isScore = !hasPct && (/分|得分|均分|总分/.test(h) || (minV >= 55 && maxV <= 105 && isTimeSeries));
    const isLowerBad = isLowerBetterHeader(h);
    colMeta.push({ ci, h, nums, maxV, minV, hasPct, isRate, isShare, isScore, isLowerBad, isSum: isSummaryHeader(h) });
  }

  const nonSumCols = colMeta.filter((c) => !c.isSum);
  const hasRatePct = colMeta.some((c) => c.isRate);
  const hasSharePct = colMeta.some((c) => c.isShare);
  const isScoreMatrix = colMeta.some((c) => c.isScore) && nonSumCols.length >= 3;
  const nonPctPartCols = nonSumCols.filter((c) => !c.hasPct && !c.isScore);
  const hasMixedTotalAndSub = colMeta.some((c) => /总数|总量/.test(c.h)) && colMeta.some((x) => /按期|逾期|已完成|未完成/.test(x.h));
  const hasAdditiveParts = !isTimeSeries && nonPctPartCols.length >= 2 && !hasMixedTotalAndSub;
  const hasStatusText =
    hdrs.slice(1).some((h) => /状态|阶段|节点|进展/.test(String(h || ""))) ||
    rws.some((r) => /已完成|已达成|已闭环|滞后|逾期|延期|未完成|推进中|进行中|待启动|待执行/.test((r || []).slice(1).join(" ")));
  const hasCountCol = colMeta.some((c) => !c.hasPct && !c.isScore);
  const keyCol = detectKeyCol(hdrs, rws, cfg);
  const keyMeta = colMeta.find((c) => c.ci === keyCol) || colMeta[0] || null;
  const hasData = rws.length > 0 && (colMeta.length > 0 || hasStatusText);

  return {
    hasData,
    rowCount: rws.length,
    colCount: hdrs.length,
    numColCount: colMeta.length,
    nonSumNumCount: nonSumCols.length,
    timeColCount,
    isTimeSeries,
    hasTwoTierHeader,
    hasRatePct,
    hasSharePct,
    isScoreMatrix,
    hasAdditiveParts,
    hasMixedTotalAndSub,
    hasStatusText,
    hasCountCol,
    keyCol,
    keyMeta,
  };
}

export function evaluateStyleFit(styleId, p) {
  if (!p || !p.hasData) return { level: "ok", tag: "", reason: "" };

  if (p.numColCount === 0 && !["tbl_three_line", "prog_task_table", "prog_kanban"].includes(styleId)) {
    return { level: "unfit", tag: "需数值列", reason: "当前表不含可计算的数值列，建议改用三线表或任务进度表" };
  }

  if (styleId === "tbl_two_tier") {
    if (p.colCount < 3) return { level: "unfit", tag: "列数少", reason: "少于 3 列无需拆分双层表头" };
    if (p.hasTwoTierHeader) return { level: "rec", tag: "推荐", reason: "检测到「分组-指标」复合表头，自动合并顶部分组" };
    return { level: "ok", tag: "", reason: "支持用连字符「-」或「/」命名表头自动合并分组" };
  }
  if (styleId === "kpi_delta_rank") {
    if (p.nonSumNumCount < 2) return { level: "unfit", tag: "需≥2期", reason: "至少需要 2 个数值列（上期、本期）才能计算环比变化" };
    if (p.isTimeSeries || p.nonSumNumCount >= 2) return { level: "rec", tag: "推荐", reason: "自动取最后两列计算上期→本期 ▲▼ 改善幅度" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "prog_task_table") {
    if (p.hasStatusText) return { level: "rec", tag: "推荐", reason: "识别到任务状态词，自动圆点语义染色并高亮完成度" };
    return { level: "ok", tag: "", reason: "适合专项推进、里程碑与整改清单" };
  }
  if (styleId === "prog_status_light") {
    if (p.nonSumNumCount < 1) return { level: "unfit", tag: "需数值列", reason: "需要数值列对比目标值判定红黄绿灯号" };
    if (p.hasRatePct || (p.keyMeta && p.keyMeta.isScore)) return { level: "rec", tag: "推荐", reason: "逐行对比目标值自动生成 ●达标 / ●临界 / ●未达标" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "chart_pct_stack") {
    if (!p.hasAdditiveParts) return { level: "unfit", tag: "需分项列", reason: "需要 2 个以上可相加的分项构成列才能计算 100% 占比结构" };
    return { level: "rec", tag: "推荐", reason: "每行一根 100% 堆叠横条，直观对比内部结构占比" };
  }
  if (styleId === "chart_small_multiples") {
    if (!p.isTimeSeries || p.rowCount < 2) return { level: "unfit", tag: "需≥3期", reason: "需要 3 期以上时间序列且至少 2 个对象才适合小倍数走势" };
    return { level: "rec", tag: "推荐", reason: "每个单位独立小折线 + 统一纵轴，彻底避免多线缠绕" };
  }
  if (styleId === "mat_full_line") {
    if (!p.isTimeSeries && p.nonSumNumCount < 3) return { level: "unfit", tag: "无时间序列", reason: "缺乏连续时间维度（如多月/多季度），连成折线无趋势含义" };
    if (p.rowCount <= 2 && p.nonSumNumCount < 2) return { level: "unfit", tag: "样本过少", reason: "期数不足 2 期，无法构成趋势折线" };
    return { level: "rec", tag: "推荐", reason: "多期时间序列最佳趋势图（缺月自动断线不跌零）" };
  }
  if (styleId === "mat_heat_table") {
    if (p.rowCount < 3) return { level: "unfit", tag: "行数过少", reason: `仅有 ${p.rowCount} 行数据，热力色阶缺乏高低对比意义` };
    if (p.numColCount < 2) return { level: "unfit", tag: "单数值列", reason: "仅 1 个数值列时热力矩阵无优势，建议改用胶囊排行或三线表" };
    if (p.isTimeSeries || p.isScoreMatrix || p.hasAdditiveParts) return { level: "rec", tag: "推荐", reason: "多维矩阵自动条件染色，一眼锁定高分与薄弱点" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "prog_target_bar") {
    if (!p.hasRatePct && !p.isScoreMatrix && !(p.keyMeta && p.keyMeta.isScore)) {
      return { level: "unfit", tag: "非达标率", reason: "当前为纯计数明细，缺乏固定达标基准线（如 90% / 90分）含义" };
    }
    return { level: "rec", tag: "推荐", reason: "直观展示各单元实际值与目标虚线的差距" };
  }
  if (styleId === "prog_donut_split") {
    if (p.isScoreMatrix || (p.keyMeta && p.keyMeta.isScore)) return { level: "unfit", tag: "均分不可加", reason: "得分/均分相加不具备总体份额含义，不宜用环形占比" };
    if (p.hasRatePct && !p.hasSharePct) return { level: "unfit", tag: "达成率非份额", reason: "各单位达成率非互斥可相加的构成份额" };
    if (p.rowCount < 2) return { level: "unfit", tag: "少于2项", reason: "少于 2 个分项无需拆分圆环占比" };
    if (p.hasSharePct || p.hasCountCol) return { level: "rec", tag: "推荐", reason: "原生圆环直观展示总体构成与头部份额" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "ins_stacked_alert") {
    if (p.isScoreMatrix) return { level: "unfit", tag: "得分不可堆叠", reason: "各期考核得分不能累加堆叠，建议用折线图或热力矩阵" };
    if (p.hasMixedTotalAndSub) return { level: "unfit", tag: "含总分项混列", reason: "同时包含总数与子项，直接堆叠易造成口径重复" };
    if (p.nonSumNumCount < 2) return { level: "unfit", tag: "分项<2列", reason: "可堆叠分项不足 2 列" };
    if (p.hasAdditiveParts) return { level: "rec", tag: "推荐", reason: "清晰呈现多分类构成规模（自动剔除合计列防重堆）" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "kpi_cards") {
    if (p.rowCount > 6) return { level: "unfit", tag: "超6行截断", reason: `当前有 ${p.rowCount} 行，并排大卡最多展示前 6 项` };
    if (p.colCount > 8) return { level: "unfit", tag: "宽表列过多", reason: "列数超过 8 列时单张卡片难以容纳全部指标" };
    if (p.rowCount >= 2 && p.rowCount <= 6 && p.hasRatePct) return { level: "rec", tag: "推荐", reason: "顶部均值条 + 一单位一卡片全景呈现" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "kpi_capsule_rank") {
    if (p.isTimeSeries) return { level: "unfit", tag: "多期矩阵", reason: "多期时间序列建议优先使用折线图或热力矩阵" };
    if (p.rowCount <= 2) return { level: "unfit", tag: "行数过少", reason: "少于 3 行无需胶囊阶梯排行" };
    if (p.hasSharePct || p.rowCount >= 4) return { level: "rec", tag: "推荐", reason: "按核心指标胶囊阶梯排序，小比例自动放大对比" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "prog_bars_card" || styleId === "kpi_rank_table" || styleId === "ins_chart_points") {
    if (p.colCount > 8) return { level: "unfit", tag: "宽表偏挤", reason: "列数超过 8 列时留出右侧副卡后主区偏窄" };
    return { level: "ok", tag: "", reason: "" };
  }
  if (styleId === "tbl_inline_bars") {
    if (p.colCount > 8) return { level: "unfit", tag: "超8列偏窄", reason: "超过 8 列时内嵌对比条空间偏紧，建议用三线表" };
    return { level: "ok", tag: "", reason: "完整保留原始列并内嵌直观比例条" };
  }
  if (styleId === "prog_kanban") {
    if (p.isTimeSeries) return { level: "unfit", tag: "多期矩阵", reason: "多月趋势矩阵不适合三档静态分栏看板" };
    return { level: "ok", tag: "", reason: "" };
  }
  // T1 & T2 act as clean universal fallbacks without crowding the "推荐" badge
  return { level: "ok", tag: "", reason: "" };
}

export function classifyDataShape(p) {
  if (!p || !p.hasData) return "";
  if (p.rowCount <= 2) return "S7";
  if (p.isTimeSeries) return "S3";
  if (p.hasStatusText) return "S6";
  if (p.nonSumNumCount <= 1 && p.rowCount <= 12) return "S1";
  if (p.hasSharePct && p.rowCount >= 5) return "S5";
  if (p.hasAdditiveParts && !p.hasRatePct) return "S4";
  return "S2";
}

export function rankStylesForProfile(p) {
  const shape = classifyDataShape(p);
  if (!shape) return { shape: "", shapeLabel: "", ranked: ["tbl_three_line", "tbl_focus_col", "mat_bar_combo"] };
  const isRateKey = Boolean(p.keyMeta && p.keyMeta.isRate);

  const prefsMap = {
    S1: isRateKey ? ["prog_target_bar", "kpi_hero_rank", "prog_status_light"] : ["kpi_capsule_rank", "kpi_hero_rank", "tbl_three_line"],
    S2: p.hasTwoTierHeader
      ? ["tbl_two_tier", "tbl_focus_col", "tbl_three_line"]
      : p.hasRatePct
        ? ["tbl_focus_col", "prog_status_light", "kpi_delta_rank"]
        : ["tbl_focus_col", "tbl_three_line", "tbl_inline_bars"],
    S3: p.isScoreMatrix
      ? ["mat_heat_table", "mat_full_line", "chart_small_multiples"]
      : p.rowCount > 6
        ? ["mat_heat_table", "kpi_delta_rank", "tbl_three_line"]
        : ["mat_full_line", "chart_small_multiples", "mat_heat_table"],
    S4: ["ins_stacked_alert", "chart_pct_stack", "mat_bar_combo"],
    S5: ["tbl_inline_bars", "kpi_capsule_rank", "prog_donut_split"],
    S6: ["prog_task_table", "prog_kanban", "tbl_focus_col"],
    S7: ["kpi_hero_rank", "tbl_three_line", "kpi_cards"],
  };

  const prefs = prefsMap[shape] || ["tbl_focus_col", "tbl_three_line", "mat_bar_combo"];
  const picked = prefs.filter((id) => evaluateStyleFit(id, p).level !== "unfit");
  ["tbl_focus_col", "tbl_three_line"].forEach((fb) => {
    if (picked.length < 3 && !picked.includes(fb)) picked.push(fb);
  });
  return {
    shape,
    shapeLabel: DATA_SHAPE_LABELS[shape] || "通用数据表",
    ranked: picked.slice(0, 3),
  };
}

export function autoPickBestStyle(headers, rows, cfg = null) {
  const p = analyzeDataProfile(headers, rows, cfg);
  if (!p.hasData) return "tbl_three_line";
  const { ranked } = rankStylesForProfile(p);
  return ranked[0] || "tbl_three_line";
}
