/** Universal Detachable Attachments for Data Studio (Top KPI Strip, Side Conclusion Card, Numbered Points, Alert Banner).
 *  100% identical centimeter partitioning math with backend/engine/data_renderers/attachments.py.
 */
import { escapeHtml } from "../core/events.js";
import { SLIDE_H_CM, SLIDE_W_CM } from "../core/geometry.js";
import { fitRestrainedSidePt, fitTablePt, pickHorizontalPointsGrid } from "./data-layout-math.js";
import { detectKeyCol, isLowerBetterHeader, isPctColumn, toMetricNum } from "./data-profile.js";

export const ATT_KPI_H = 1.88;
export const ATT_ALERT_H = 1.1;
export const ATT_GAP_V = 0.26;
export const ATT_GAP_H = 0.38;
export const ATT_SIDE_RATIO = 0.3;
export const ATT_NARROW_W = 19.5;
export const ATT_SIDE_POSITIONS = [
  ["auto", "自动"],
  ["left", "左"],
  ["right", "右"],
  ["bottom", "底"],
  ["top", "顶"],
];

export function effDataScale(wCm, hCm) {
  const w = Math.max(3.0, Number(wCm) || 31.3);
  const h = Math.max(2.0, Number(hCm) || 12.6);
  return Math.max(0.65, Math.min(1.0, Math.pow(Math.min(w / 31.3, h / 12.6), 0.42)));
}

const TABLE_CONTENT_HEIGHT_VARIANTS = new Set([
  "tbl_three_line",
  "tbl_focus_col",
  "tbl_inline_bars",
  "mat_heat_table",
  "tbl_two_tier",
  "prog_task_table",
  "prog_status_light",
  "kpi_delta_rank",
  "kpi_rank_table",
]);

/** Deterministic CJK/ASCII text height estimator (cm) — shared 1:1 with backend attachments.py. */
export function estimateTextHeightCm(text, boxWcm, fontPt, lineSpacing = 1.38) {
  const s = String(text || "").trim();
  if (!s) return fontPt * 0.0352778 * lineSpacing;
  const chWcm = fontPt * 0.0352778 * 1.12;
  const usableW = Math.max(1.8, boxWcm);
  const maxUnits = Math.max(4, usableW / Math.max(0.18, chWcm));
  let totalLines = 0;
  for (const para of s.split(/\r?\n/)) {
    if (!para) {
      totalLines += 1;
      continue;
    }
    let units = 0;
    for (let i = 0; i < para.length; i++) {
      units += para.charCodeAt(i) > 127 ? 1.0 : 0.58;
    }
    totalLines += Math.max(1, Math.ceil(units / maxUnits));
  }
  return totalLines * fontPt * 0.0352778 * lineSpacing;
}

/** Target comfortable table height (cm): expands row spacing generously to fill available space without cartoonish stretching! */
export function estimateTableNaturalHeightCm(variant, nRows, hasSummary, Wcm, availHcm, scaleF = 1.0) {
  if (!TABLE_CONTENT_HEIGHT_VARIANTS.has(String(variant || "tbl_three_line"))) return null;
  const bodyRows = Math.max(1, Math.min(12, Number(nRows) || 1)) + (hasSummary ? 1 : 0);
  const hdrH = (variant === "tbl_two_tier" ? 1.55 : 1.18) * Math.max(0.88, scaleF);
  // Generous comfortable row-height ceiling: 5+ rows expand nicely to fill; 2~3 rows cap at ~1.58cm so they never look cartoonishly sparse
  const maxPerRow = bodyRows <= 3 ? 1.58 : bodyRows <= 6 ? 1.72 : 1.45;
  const target = hdrH + bodyRows * maxPerRow;
  return Math.min(availHcm, target);
}

/** Pick the largest clean font (pt) that fits comfortably inside (txtWcm, availHcm) so text & badge scale with the box! */
export function fitBandFontPt(text, txtWcm, cardHcm, isSpaciousV = true) {
  const availH = Math.max(0.55, cardHcm - (isSpaciousV ? 0.62 : 0.42));
  const candidates = isSpaciousV ? [14.5, 13.5, 12.8, 12.0, 11.2, 10.4, 9.6] : [11.5, 10.8, 10.2, 9.6, 9.0];
  for (const pt of candidates) {
    if (estimateTextHeightCm(text, txtWcm, pt, 1.32) <= availH) {
      return pt;
    }
  }
  return candidates[candidates.length - 1];
}
/** Content-aware minimum comfortable width (cm) for the main chart/table before side card auto-docks to bottom. */
export function estimateMinMainWCm(variant, ncols = 4) {
  const v = String(variant || "tbl_three_line");
  if (["mat_full_line", "mat_bar_combo", "ins_stacked_alert", "ins_chart_points", "chart_pct_stack"].includes(v)) {
    return 12.4;
  }
  if (["kpi_capsule_rank", "prog_bars_card", "prog_target_bar"].includes(v)) {
    return 9.8;
  }
  if (["kpi_cards", "kpi_hero_rank", "prog_donut_split", "prog_kanban", "chart_small_multiples"].includes(v)) {
    return 13.0;
  }
  if (v === "prog_status_light" || v === "kpi_delta_rank") {
    return 12.6;
  }
  const c = Math.max(2, Math.min(8, Number(ncols) || 4));
  return Math.min(14.5, 3.2 + c * 1.95);
}

export const ATT_LABELS = {
  kpi: "顶部 KPI 带",
  side: "结论卡",
  points: "编号要点",
  alert: "警示横幅",
};

const VALID_SIDE_POS = new Set(["auto", "left", "right", "bottom", "top"]);

export function extractAttFlags(blk) {
  const raw = blk?.attachments || blk?.att;
  if (!raw || typeof raw !== "object") return null;
  const rawPos = String(raw.side_pos || "auto");
  const f = {
    kpi: Boolean(raw.kpi),
    side: Boolean(raw.side),
    points: Boolean(raw.points),
    alert: Boolean(raw.alert),
    side_pos: VALID_SIDE_POS.has(rawPos) ? rawPos : "auto",
    alert_pos: raw.alert_pos === "top" ? "top" : "bottom",
  };
  return f.kpi || f.side || f.points || f.alert ? f : null;
}

export function ensureAttachmentsObj(blk) {
  if (!blk.attachments || typeof blk.attachments !== "object") {
    blk.attachments = Object.assign(
      { kpi: false, side: false, points: false, alert: false, side_pos: "auto", alert_pos: "bottom" },
      blk.att || {}
    );
    delete blk.att;
  }
  return blk.attachments;
}

export function toggleAttachment(blk, type, forceVal = null) {
  if (!blk || !ATT_LABELS[type]) return false;
  const att = ensureAttachmentsObj(blk);
  att[type] = forceVal !== null ? Boolean(forceVal) : !att[type];
  return att[type];
}

export function setAttachmentSidePos(blk, pos) {
  if (!blk || !VALID_SIDE_POS.has(pos)) return;
  const att = ensureAttachmentsObj(blk);
  att.side_pos = pos;
}

export function flipAttachmentPos(blk, type) {
  if (!blk) return;
  const att = ensureAttachmentsObj(blk);
  if (type === "side" || type === "points") {
    const order = ["auto", "right", "bottom", "left", "top"];
    const cur = VALID_SIDE_POS.has(att.side_pos) ? att.side_pos : "auto";
    att.side_pos = order[(order.indexOf(cur) + 1) % order.length];
  } else if (type === "alert") {
    att.alert_pos = att.alert_pos === "top" ? "bottom" : "top";
  }
}

const VARIANT_SHOWN_FACTS = {
  kpi_cards: ["avg", "count"],
  kpi_hero_rank: ["avg", "count"],
  kpi_rank_table: ["avg", "count"],
  prog_bars_card: ["avg", "hit"],
  prog_donut_split: ["count", "total", "share"],
  prog_status_light: ["hit"],
};

const _SUMMARY_ROW_RE = /^(合计|总计|小计|平均|均值|汇总|total|sum|avg)/i;
const _STATUS_DONE_RE = /(已完成|已闭环|已达成|完成|达标|关闭|已关闭|done|completed)/i;
const _STATUS_RISK_RE = /(延期|逾期|滞后|暂停|预警|阻塞|风险|未完成|risk|delayed|blocked)/i;
const _STATUS_ACT_RE = /(进行中|推进中|稳步推进|处理中|in progress|active)/i;

function _fmtMetricVal(n, suf = "") {
  if (Math.abs(n) >= 10000 && !suf) {
    return `${(n / 10000).toFixed(1)}万`;
  }
  const rounded = Math.abs(n - Math.round(n)) < 1e-6 ? String(Math.round(n)) : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return `${rounded}${suf}`;
}

export function computeAutoFacts(headers, rows, cfg) {
  const hdrs = headers || [];
  const rawRows = Array.isArray(rows) ? rows : [];
  const rws = rawRows.filter((r) => Array.isArray(r) && !_SUMMARY_ROW_RE.test(String(r[0] || "").trim()));
  if (hdrs.length < 2 || !rws.length) {
    return {
      profile: "empty",
      kpis: [],
      kpiShownKeys: [],
      pool: {},
      poolOrder: [],
      hero: null,
      heroKey: "",
      alertKey: "",
      best: "",
      worst: "",
      avg: "",
      key: "",
    };
  }
  const keyCol = detectKeyCol(hdrs, rws, cfg);
  const kname = String(hdrs[keyCol] || "核心指标").replace(/\n/g, " ").trim();
  const valid = rws
    .map((r) => [String(r?.[0] || "").replace(/\n/g, " "), toMetricNum(r?.[keyCol])])
    .filter((x) => x[1] !== null);

  // Profile 1: Pure text / status schedule table (no numeric metrics)
  if (!valid.length) {
    const doneItems = [];
    const riskItems = [];
    const actItems = [];
    rws.forEach((r) => {
      const nm = String(r?.[0] || "").replace(/\n/g, " ");
      const txt = r.slice(1).join(" ");
      if (_STATUS_RISK_RE.test(txt)) riskItems.push(nm);
      else if (_STATUS_DONE_RE.test(txt)) doneItems.push(nm);
      else if (_STATUS_ACT_RE.test(txt)) actItems.push(nm);
    });
    const n = rws.length;
    const riskNames = riskItems.slice(0, 3).join("、") + (riskItems.length > 3 ? " 等" : "");
    const pool = {
      done_rate: doneItems.length ? `已完成进度：${doneItems.length}/${n} 项（${Math.round((doneItems.length / n) * 100)}%）。` : "",
      risk: riskItems.length ? `风险/滞后项：${riskItems.length} 项（${riskNames}）需优先跟进。` : "",
      active: actItems.length ? `稳步推进中：${actItems.length} 项按计划执行。` : "",
      count: `共跟踪 ${n} 个核心事项。`,
    };
    return {
      profile: "text_status",
      kpis: [
        { label: "跟踪事项", value: `${n} 项` },
        { label: "已完成", value: `${doneItems.length} 项` },
        { label: "推进中", value: `${actItems.length} 项` },
        { label: "风险关注", value: `${riskItems.length} 项` },
      ],
      kpiShownKeys: ["count", "done_rate", "active", "risk"],
      pool,
      poolOrder: ["done_rate", "risk", "active", "count"],
      hero: doneItems.length ? { value: `${doneItems.length}/${n}`, label: "已完成事项" } : { value: `${n} 项`, label: "统计总项" },
      heroKey: doneItems.length ? "done_rate" : "count",
      alertKey: riskItems.length ? "risk" : "active",
      best: pool.done_rate || pool.count,
      worst: pool.risk || pool.active || pool.count,
      avg: doneItems.length ? `${Math.round((doneItems.length / n) * 100)}%` : `${n} 项`,
      key: kname,
    };
  }

  const isPct = isPctColumn(hdrs, rws, keyCol);
  const lowerBetter = isLowerBetterHeader(hdrs[keyCol]);
  const suf = isPct ? "%" : "";
  const sorted = valid.slice().sort((a, b) => (lowerBetter ? a[1] - b[1] : b[1] - a[1]));
  const totalVal = valid.reduce((s, x) => s + x[1], 0);
  const avgVal = totalVal / valid.length;
  const maxAbs = Math.max(...valid.map((x) => Math.abs(x[1])));
  const better = valid.filter((x) => (lowerBetter ? x[1] < avgVal : x[1] > avgVal));
  const spread = Math.abs(sorted[0][1] - sorted[sorted.length - 1][1]);
  const namesOf = (arr) => arr.slice(0, 3).map((x) => x[0]).join("、") + (arr.length > 3 ? " 等" : "");

  const explicitTarget = Number(cfg?.target_value) > 0 ? Number(cfg.target_value) : null;
  const isScore = /分|score|rating/i.test(kname) && maxAbs <= 120;
  const isRateOrTarget = isPct || isScore || explicitTarget !== null;

  // Profile 2: Percentage / Score / Explicit-Target metric
  if (isRateOrTarget) {
    const tgt = explicitTarget ?? (isPct && maxAbs <= 120 ? 90 : null);
    const hitCnt = tgt !== null ? valid.filter((x) => (lowerBetter ? x[1] <= tgt : x[1] >= tgt)).length : null;
    const pool = {
      best: `标杆表现：${sorted[0][0]}（${_fmtMetricVal(sorted[0][1], suf)}）。`,
      worst: `末位跟进：${sorted[sorted.length - 1][0]}（${_fmtMetricVal(sorted[sorted.length - 1][1], suf)}）。`,
      above: better.length ? `${lowerBetter ? "优于" : "高于"}均值：${better.length} 项（${namesOf(better)}）。` : "",
      hit: hitCnt !== null ? `达到目标 ${_fmtMetricVal(tgt, suf)}：${hitCnt}/${valid.length} 项。` : "",
      spread: valid.length >= 2 ? `首末差距：${_fmtMetricVal(spread, "")}${isPct ? " 个百分点" : ""}。` : "",
      count: `统计项数：共 ${valid.length} 项。`,
    };
    const avgLabel = /^(\d{1,2}\s*月份?|Q[1-4]|第.季度|\d{4}\s*年?.*)$/i.test(kname) ? `${kname}均值` : `平均${kname}`;
    return {
      profile: "rate_or_target",
      kpis: [
        { label: avgLabel, value: _fmtMetricVal(avgVal, suf) },
        { label: "标杆表现", value: `${sorted[0][0]} ${_fmtMetricVal(sorted[0][1], suf)}` },
        { label: "重点关注", value: `${sorted[sorted.length - 1][0]} ${_fmtMetricVal(sorted[sorted.length - 1][1], suf)}` },
        { label: "统计项数", value: `${valid.length} 项` },
      ],
      kpiShownKeys: ["avg", "best", "worst", "count"],
      pool,
      poolOrder: ["best", "worst", "above", "hit", "spread", "count"],
      hero: { value: _fmtMetricVal(avgVal, suf), label: avgLabel },
      heroKey: "avg",
      alertKey: "worst",
      best: pool.best,
      worst: pool.worst,
      avg: _fmtMetricVal(avgVal, suf),
      key: kname,
    };
  }

  // Profile 3: Absolute financial / volume / quantity metric (no fake "90% target" or "percentage points")
  const allNonNeg = valid.every((x) => x[1] >= 0);
  const topShare = allNonNeg && totalVal > 0 ? Math.round((sorted[0][1] / totalVal) * 1000) / 10 : null;
  const pool = {
    best: `领跑项：${sorted[0][0]}（${_fmtMetricVal(sorted[0][1])}）。`,
    share: topShare !== null && valid.length >= 2 ? `头部集中度：${sorted[0][0]} 占总量 ${topShare}%。` : "",
    above: better.length ? `${lowerBetter ? "优于" : "高于"}均值：${better.length} 项（${namesOf(better)}）。` : "",
    worst: `末位项：${sorted[sorted.length - 1][0]}（${_fmtMetricVal(sorted[sorted.length - 1][1])}）。`,
    spread: valid.length >= 2 ? `首末相差：${_fmtMetricVal(spread)}。` : "",
    total: `合计${kname}：${_fmtMetricVal(totalVal)}（均值 ${_fmtMetricVal(avgVal)}）。`,
    count: `统计项数：共 ${valid.length} 项。`,
  };
  return {
    profile: "absolute_metric",
    kpis: [
      { label: `合计${kname}`, value: _fmtMetricVal(totalVal) },
      { label: `平均${kname}`, value: _fmtMetricVal(avgVal) },
      { label: "领跑表现", value: `${sorted[0][0]} ${_fmtMetricVal(sorted[0][1])}` },
      { label: "统计项数", value: `${valid.length} 项` },
    ],
    kpiShownKeys: ["total", "avg", "best", "count"],
    pool,
    poolOrder: ["best", "share", "above", "worst", "spread", "total", "count"],
    hero: { value: _fmtMetricVal(totalVal), label: `合计${kname}` },
    heroKey: "total",
    alertKey: "worst",
    best: pool.best,
    worst: pool.worst,
    avg: _fmtMetricVal(avgVal),
    key: kname,
  };
}

/**
 * Deduplicated content resolver across KPI band, Alert banner, Conclusion card & Numbered points.
 * Tracks `shown` facts (starting from variant's built-in summary cards) so attachments complement each other
 * rather than repeating the same metrics. Custom user text always takes 100% priority.
 */
export function resolveAttachmentContent(rawBlk, flags, facts, variant = "") {
  const shown = new Set(VARIANT_SHOWN_FACTS[String(variant || "")] || []);
  const userKpis = (rawBlk?.kpis || []).filter((k) => k && (k.label || k.value)).slice(0, 4);
  const kpis = flags?.kpi ? (userKpis.length ? userKpis : facts.kpis || []) : [];
  if (flags?.kpi && !userKpis.length) {
    (facts.kpiShownKeys || []).forEach((k) => shown.add(k));
  }

  const customAlert = String(rawBlk?.alert_text || "").trim();
  const autoAlertKey = facts.alertKey && facts.pool?.[facts.alertKey] ? facts.alertKey : "worst";
  const alertTxt = flags?.alert ? customAlert || facts.pool?.[autoAlertKey] || facts.worst || "" : "";
  if (flags?.alert && !customAlert && autoAlertKey) {
    shown.add(autoAlertKey);
  }

  const pool = facts.pool || {};
  const order = (facts.poolOrder || []).filter((k) => pool[k]);
  const take = (n) => {
    const out = [];
    for (const k of order) {
      if (out.length >= n) break;
      if (shown.has(k)) continue;
      out.push(pool[k]);
      shown.add(k);
    }
    if (!out.length && order.length) {
      // Fallback to least-redundant remaining fact if every slot was already consumed
      const fb = order.find((k) => k === "spread" || k === "above" || k === "share" || k === "hit") || order[0];
      if (pool[fb]) out.push(pool[fb]);
    }
    return out;
  };

  const customSide = String(rawBlk?.side_text || "").trim();
  const userPts = (rawBlk?.points || []).map((p) => String(p || "").trim()).filter(Boolean).slice(0, 4);
  let heroObj = null;
  let sideLines = [];
  if (flags?.side) {
    if (customSide) {
      sideLines = customSide.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    } else {
      if (facts.hero && facts.heroKey && !shown.has(facts.heroKey)) {
        heroObj = facts.hero;
        shown.add(facts.heroKey);
      }
      // When numbered points are also enabled, share the complementary fact pool so side card & points never duplicate each other
      const unusedCount = order.filter((k) => !shown.has(k)).length;
      const sideTakeN = flags?.points && !userPts.length ? (unusedCount >= 3 ? 1 : 1) : heroObj ? 2 : 3;
      sideLines = take(sideTakeN);
    }
  }
  const hasHeroAvg = Boolean(heroObj);
  const sideInlineText = customSide
    ? customSide
    : [heroObj ? `${heroObj.label} ${heroObj.value}` : "", ...sideLines].filter(Boolean).join(" ");
  const sideBodyText = customSide || sideLines.join("\n");

  let pts = [];
  if (flags?.points) {
    pts = userPts.length ? userPts : take(3);
  }

  return { kpis, alertTxt, pts, customSide, sideInlineText, sideBodyText, hasHeroAvg, heroObj };
}

export function computeAttLayoutCm(
  flags,
  W,
  H,
  {
    hasKpi,
    hasAlert,
    nPoints,
    pointsList = [],
    minMainW = 12.0,
    sideInlineText = "",
    sideBodyText = "",
    hasHeroAvg = false,
    variant = "tbl_three_line",
    nRows = 5,
    hasSummary = false,
    rowSync = null,
  }
) {
  let x = 0;
  let y = 0;
  let w = W;
  let h = H;
  const scaleF = effDataScale(W, H);
  const r = { sideDockedBand: false, effectiveSidePos: "right", mainIsNaturalTable: false, tableFillToBand: false };

  if (flags.kpi) {
    const rawKh = H < 6.8 ? Math.min(ATT_KPI_H, H * 0.24) : Math.min(ATT_KPI_H, Math.max(1.42, H * 0.19));
    const kh = rowSync?.syncKpiHcm ? Math.min(H * 0.28, Math.max(rawKh, rowSync.syncKpiHcm)) : rawKh;
    if (hasKpi) r.kpi = { x, y, w, h: kh };
    y += kh + ATT_GAP_V;
    h -= kh + ATT_GAP_V;
  }
  if (flags.alert && hasAlert) {
    const rawAh = Math.min(ATT_ALERT_H, Math.max(0.88, H * 0.14));
    const syncAh = flags.alert_pos === "top" ? rowSync?.syncAlertTopHcm : rowSync?.syncAlertBotHcm;
    const ah = syncAh ? Math.min(H * 0.18, Math.max(rawAh, syncAh)) : rawAh;
    const ay = flags.alert_pos === "top" ? y : y + h - ah;
    r.alert = { x, y: ay, w, h: ah };
    if (flags.alert_pos === "top") y += ah + ATT_GAP_V;
    h -= ah + ATT_GAP_V;
  }

  let mainHOverride = null;

  if (flags.side || flags.points) {
    const reqPos = flags.side_pos || "auto";
    let effPos = reqPos;
    if (reqPos === "auto") {
      if (rowSync?.forceAutoBottom) {
        effPos = "bottom";
      } else {
        const canFitSide = w - Math.max(4.0, w * 0.26) - ATT_GAP_H >= minMainW;
        effPos = canFitSide ? "right" : "bottom";
      }
    } else if ((reqPos === "left" || reqPos === "right") && w < 8.6) {
      effPos = "bottom";
    }
    r.effectiveSidePos = effPos;

    if (effPos === "bottom" || effPos === "top") {
      r.sideDockedBand = true;
      const isSpaciousV = H >= 9.0;
      const bandFontPt = isSpaciousV ? 12.2 * Math.max(0.86, scaleF) : 10.6 * scaleF;
      let bh = isSpaciousV ? 2.15 : 1.38;
      if (flags.side) {
        const bandW = flags.points ? (w - 0.26) * 0.44 : w;
        const txtW = Math.max(2.6, bandW - 2.85);
        const txtH = estimateTextHeightCm(sideInlineText, txtW, bandFontPt, isSpaciousV ? 1.44 : 1.34);
        const minBandH = isSpaciousV ? 2.10 : 1.30;
        const padV = isSpaciousV ? 0.92 : 0.62;
        bh = Math.max(minBandH, txtH + padV);
      }
      const ptsAreaW = flags.side ? w - (w - 0.26) * 0.44 - 0.26 : w;
      const ptsGrid = flags.points
        ? pickHorizontalPointsGrid(pointsList.length ? pointsList : Array(Math.max(1, nPoints || 1)).fill("核心洞察要点"), ptsAreaW, 10.4 * Math.max(0.86, scaleF), 0.20)
        : null;
      if (ptsGrid) {
        r.pointsGrid = ptsGrid;
        const ptsNeed = Math.max(isSpaciousV ? 1.55 : 1.25, ptsGrid.totalH + 0.12);
        bh = Math.max(bh, ptsNeed);
      }
      if (effPos === "bottom" && rowSync && rowSync.syncBandHcm > 0) {
        bh = Math.max(bh, rowSync.syncBandHcm);
      }
      bh = Math.min(bh, Math.max(2.25, h * 0.44));

      // Reserve a slight tasteful bottom breathing margin when content is light (not glued to frame edge, not huge void!)
      const hasSyncBottom = effPos === "bottom" && Boolean(rowSync && rowSync.alignBottom);
      const bottomBreath = hasSyncBottom
        ? Number(rowSync.syncBottomBreathCm ?? 0)
        : nRows <= 5 && h > 7.5
          ? Math.min(0.65, h * 0.055)
          : 0.0;
      const usableH = Math.max(2.5, h - bottomBreath);
      const natTblH =
        effPos === "bottom" ? estimateTableNaturalHeightCm(variant, nRows, hasSummary, w, usableH - bh - 0.42, scaleF) : null;

      let by = effPos === "top" ? y : y + usableH - bh;
      let gapUsed = ATT_GAP_V + 0.18; // ~0.44cm clean separation
      if (hasSyncBottom) {
        // Horizontal row-sibling automatic alignment: pin bottom band to shared baseline!
        const availMainH = Math.max(2.2, usableH - bh - gapUsed);
        by = y + usableH - bh;
        if (natTblH !== null) {
          r.mainIsNaturalTable = true;
          if (natTblH >= availMainH * 0.72) {
            mainHOverride = availMainH;
            r.tableFillToBand = true;
          } else {
            mainHOverride = natTblH;
            r.tableFillToBand = false;
          }
        }
      } else if (effPos === "bottom" && natTblH !== null && natTblH + bh + 0.48 < usableH) {
        const extra = usableH - natTblH - bh;
        gapUsed = Math.min(0.82, Math.max(0.48, extra * 0.28));
        by = y + natTblH + gapUsed;
        mainHOverride = natTblH;
        r.mainIsNaturalTable = true;
      } else if (effPos === "bottom" && natTblH !== null) {
        mainHOverride = Math.max(2.2, usableH - bh - gapUsed);
        by = y + mainHOverride + gapUsed;
        r.mainIsNaturalTable = true;
      }

      if (flags.side && flags.points) {
        const lw = (w - 0.26) * 0.44;
        r.side = { x, y: by, w: lw, h: bh };
        const n = Math.max(1, Math.min(4, nPoints || 1));
        const g = r.pointsGrid || { cols: 1, rows: n };
        const px0 = x + lw + 0.26;
        const pwArea = w - lw - 0.26;
        const cw = (pwArea - (g.cols - 1) * 0.20) / g.cols;
        const rhP = (bh - (g.rows - 1) * 0.16) / g.rows;
        r.points = Array.from({ length: n }, (_, i) => ({
          x: px0 + (i % g.cols) * (cw + 0.20),
          y: by + Math.floor(i / g.cols) * (rhP + 0.16),
          w: cw,
          h: Math.max(0.56, rhP),
        }));
      } else if (flags.side) {
        r.side = { x, y: by, w, h: bh };
      } else {
        const n = Math.max(1, Math.min(4, nPoints || 1));
        const g = r.pointsGrid || { cols: Math.min(3, n), rows: Math.ceil(n / Math.min(3, n)) };
        const cw = (w - (g.cols - 1) * 0.22) / g.cols;
        const rhP = (bh - (g.rows - 1) * 0.18) / g.rows;
        r.points = Array.from({ length: n }, (_, i) => ({
          x: x + (i % g.cols) * (cw + 0.22),
          y: by + Math.floor(i / g.cols) * (rhP + 0.18),
          w: cw,
          h: Math.max(0.60, rhP),
        }));
      }
      if (effPos === "top") {
        y += bh + gapUsed;
        h -= bh + gapUsed;
      } else if (mainHOverride !== null) {
        h = mainHOverride;
      } else {
        h -= bh + gapUsed;
      }
    } else {
      // Horizontal Left / Right with content-aware elastic width & auto-fitted height!
      const txtLen = String(sideBodyText || "").length;
      const desiredRatio = txtLen > 75 ? 0.31 : txtLen < 36 ? 0.25 : 0.28;
      const maxSw = w * desiredRatio;
      const roomAfterMin = w - minMainW - ATT_GAP_H;
      const sw = roomAfterMin >= maxSw ? maxSw : Math.max(3.5, Math.min(maxSw, Math.max(w * 0.24, roomAfterMin)));
      const sx = effPos === "left" ? x : x + w - sw;
      const mainWAfter = Math.max(3.0, w - sw - ATT_GAP_H);
      const natTblH = estimateTableNaturalHeightCm(variant, nRows, hasSummary, mainWAfter, h, scaleF);
      let cy = y;
      let ch = h;

      if (flags.side) {
        const sideTight = sw < 5.8 ? 0.9 : 1.0;
        const padX = sw < 5.8 ? 0.56 : 0.80;
        const txtH = estimateTextHeightCm(sideBodyText, Math.max(2.0, sw - padX), 11.0 * scaleF * sideTight, 1.38);
        const heroH = hasHeroAvg && sw >= 5.0 ? 1.48 : 0.0;
        // Title (~0.70cm) + optional hero + text + comfortable bottom breathing space (~0.75cm)
        const needSideH = 0.70 + heroH + txtH + 0.75;
        let hh;
        if (flags.points) {
          hh = Math.min(ch * 0.54, Math.max(needSideH, ch * 0.38));
        } else if (natTblH !== null) {
          // Align gracefully with adjacent expanded table height (expanding if text needs more)
          hh = Math.min(ch, Math.max(needSideH, Math.min(ch, natTblH + 0.12)));
        } else {
          // Next to full-height charts/KPI: balanced executive proportion (at least ~46% height, never a tiny cramped stamp!)
          hh = Math.min(ch, Math.max(needSideH, Math.min(ch * 0.72, Math.max(ch * 0.46, needSideH * 1.15))));
        }
        r.side = { x: sx, y: cy, w: sw, h: hh };
        cy += hh + ATT_GAP_V;
        ch -= hh + ATT_GAP_V;
      }
      if (flags.points) {
        const n = Math.max(1, nPoints || 1);
        const maxPerPt = flags.side ? ch / n : Math.min(2.2, ch / n);
        const step = Math.max(0.85, Math.min(maxPerPt, ch / n));
        r.points = Array.from({ length: n }, (_, i) => ({
          x: sx,
          y: cy + i * step,
          w: sw,
          h: Math.max(0.65, step - 0.18),
        }));
      }
      if (effPos === "left") x += sw + ATT_GAP_H;
      w -= sw + ATT_GAP_H;
    }
  }

  r.main = { x, y, w: Math.max(3.0, w), h: Math.max(2.0, h) };
  return r;
}

/**
 * Automatic zero-config horizontal row-sibling alignment (split_h / row_3 / grid_4 rows).
 * Synchronizes across horizontally adjacent blocks:
 * - Auto-mode bottom docking linkage (when >=1 auto sibling docks bottom, other auto siblings follow; manual left/right is preserved)
 * - KPI band & top/bottom alert banner heights
 * - Bottom conclusion band baseline, height & font size
 * - Side conclusion card restrained font size
 * - Harmonized table font size when sibling tables have similar density (diff <= 1.5pt)
 */
export function computeRowBandSync(rowItems) {
  if (!Array.isArray(rowItems) || rowItems.length < 2) return null;

  const inspectOne = (it, forceAutoBottom = false) => {
    const rawBlk = it.rawBlk;
    const viewBlk = it.viewBlk;
    const W = Math.max(4.0, it.boxWcm || SLIDE_W_CM * 0.45);
    const H = Math.max(3.0, it.boxHcm || SLIDE_H_CM * 0.55);
    const effVar = it.variant || rawBlk?.variant || "tbl_three_line";
    const isNatTbl = TABLE_CONTENT_HEIGHT_VARIANTS.has(effVar);
    const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");
    const flags = extractAttFlags(rawBlk);
    if (!flags) {
      const tblFit = isNatTbl && !rawBlk?.table_font_pt
        ? fitTablePt(viewBlk.headers, viewBlk.rows, W, H, { variant: effVar, hasSummary })
        : null;
      return {
        hasBottomBand: false,
        isFullHeight: !isNatTbl,
        H,
        kpiH: 0,
        alertTopH: 0,
        alertBotH: 0,
        autoDockedBottom: false,
        autoSideRight: false,
        sideBodyPt: null,
        fitTblPt: tblFit ? tblFit.pt : null,
      };
    }
    const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);
    const resolved = resolveAttachmentContent(rawBlk, flags, facts, effVar);
    const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
    const L = computeAttLayoutCm(flags, W, H, {
      hasKpi: resolved.kpis.length > 0,
      hasAlert: Boolean(resolved.alertTxt),
      nPoints: resolved.pts.length,
      pointsList: resolved.pts,
      minMainW,
      sideInlineText: resolved.sideInlineText,
      sideBodyText: resolved.sideBodyText,
      hasHeroAvg: resolved.hasHeroAvg,
      variant: effVar,
      nRows: (viewBlk.rows || []).length,
      hasSummary,
      rowSync: forceAutoBottom ? { forceAutoBottom: true } : null,
    });
    const isAuto = (flags.side_pos || "auto") === "auto" && (flags.side || flags.points);
    const hasBottomAlert = Boolean(L.alert && flags.alert_pos !== "top");
    const hasBottomBand = Boolean(L.sideDockedBand && L.effectiveSidePos === "bottom" && !hasBottomAlert);
    const isSpaciousV = H >= 9.0;
    const bh = L.side
      ? L.side.h
      : L.points && L.points.length
        ? Math.max(...L.points.map((p) => p.y + p.h)) - Math.min(...L.points.map((p) => p.y))
        : 0;
    const sideBandW = L.side ? L.side.w : W;
    const txtWcm = Math.max(2.6, sideBandW - (isSpaciousV ? 3.55 : 2.95));
    const bodyPt = L.side && L.sideDockedBand ? fitBandFontPt(resolved.sideInlineText, txtWcm, bh, isSpaciousV) : null;
    const sideBodyPt =
      L.side && !L.sideDockedBand
        ? fitRestrainedSidePt(
            resolved.sideBodyText,
            Math.max(2.0, L.side.w - 0.72),
            Math.max(1.2, L.side.h - 1.1 - (resolved.hasHeroAvg ? 1.48 : 0)),
            10.8 * effDataScale(W, H)
          )
        : null;
    const tblFit =
      isNatTbl && !rawBlk?.table_font_pt
        ? fitTablePt(viewBlk.headers, viewBlk.rows, L.main.w, L.main.h, { variant: effVar, hasSummary })
        : null;
    const availH = H - (L.kpi ? L.kpi.h + ATT_GAP_V : 0) - (L.alert ? L.alert.h + ATT_GAP_V : 0);
    return {
      hasBottomBand,
      isFullHeight: !isNatTbl || hasBottomBand,
      bh,
      bodyPt,
      hasSide: Boolean(L.side),
      sideInlineText: resolved.sideInlineText,
      txtWcm,
      isSpaciousV,
      availH,
      H,
      kpiH: L.kpi ? L.kpi.h : 0,
      alertTopH: L.alert && flags.alert_pos === "top" ? L.alert.h : 0,
      alertBotH: L.alert && flags.alert_pos !== "top" ? L.alert.h : 0,
      autoDockedBottom: isAuto && L.effectiveSidePos === "bottom",
      autoSideRight: isAuto && L.effectiveSidePos === "right",
      sideBodyPt,
      fitTblPt: tblFit ? tblFit.pt : null,
    };
  };

  let inspected = rowItems.map((it) => inspectOne(it, false));
  const forceAutoBottom = inspected.some((x) => x.autoDockedBottom) && inspected.some((x) => x.autoSideRight);
  if (forceAutoBottom) {
    inspected = rowItems.map((it) => inspectOne(it, true));
  }

  const kpiHs = inspected.map((x) => x.kpiH).filter((v) => v > 0);
  const syncKpiHcm = kpiHs.length >= 2 ? Math.max(...kpiHs) : null;
  const aTopHs = inspected.map((x) => x.alertTopH).filter((v) => v > 0);
  const syncAlertTopHcm = aTopHs.length >= 2 ? Math.max(...aTopHs) : null;
  const aBotHs = inspected.map((x) => x.alertBotH).filter((v) => v > 0);
  const syncAlertBotHcm = aBotHs.length >= 2 ? Math.max(...aBotHs) : null;
  const sidePts = inspected.map((x) => x.sideBodyPt).filter((v) => v !== null);
  const syncSidePt = sidePts.length >= 2 ? Math.min(...sidePts) : null;

  const tblPts = inspected.map((x) => x.fitTblPt).filter((v) => v !== null);
  const syncTablePt = tblPts.length >= 2 && Math.max(...tblPts) - Math.min(...tblPts) <= 1.5 ? Math.min(...tblPts) : null;

  const bottomItems = inspected.filter((x) => x.hasBottomBand);
  const minH = Math.min(...inspected.map((x) => x.H));
  const isSpaciousRow = minH >= 9.0;
  const syncBottomBreathCm = isSpaciousRow ? Math.min(0.42, minH * 0.032) : 0.0;

  let alignBottom = false;
  let syncBandHcm = null;
  let syncBodyPt = null;

  if (bottomItems.length >= 2) {
    alignBottom = true;
    const sideItems = bottomItems.filter((x) => x.hasSide && x.bodyPt);
    syncBodyPt = sideItems.length >= 2 ? Math.max(9.5, Math.min(...sideItems.map((x) => x.bodyPt))) : null;
    const minAvailH = Math.min(...bottomItems.map((x) => x.availH));
    const neededBhs = bottomItems.map((x) => {
      let need = x.bh;
      if (x.hasSide) {
        const pt = syncBodyPt || x.bodyPt || 12.0;
        const padV = x.isSpaciousV ? 1.06 : 0.72;
        const txtH = estimateTextHeightCm(x.sideInlineText, x.txtWcm, pt * 1.12, 1.42);
        need = Math.max(need, txtH + padV);
      }
      return need;
    });
    syncBandHcm = Math.min(Math.max(...neededBhs), Math.max(2.25, minAvailH * 0.42));
  } else if (bottomItems.length === 1) {
    const hasFullHeightSibling = inspected.some((x) => !x.hasBottomBand && x.isFullHeight);
    if (hasFullHeightSibling) {
      alignBottom = true;
    }
  }

  if (!alignBottom && !syncKpiHcm && !syncAlertTopHcm && !syncAlertBotHcm && !syncSidePt && !syncTablePt && !forceAutoBottom) {
    return null;
  }
  return {
    alignBottom,
    syncBandHcm,
    syncBodyPt,
    syncBottomBreathCm,
    syncKpiHcm,
    syncAlertTopHcm,
    syncAlertBotHcm,
    syncSidePt,
    syncTablePt,
    forceAutoBottom,
  };
}

export function getAttMainSizeCm(rawBlk, viewBlk, boxWcm, boxHcm, variant = "", rowSync = null) {
  const W = Math.max(4.0, boxWcm || SLIDE_W_CM * 0.9);
  const H = Math.max(3.0, boxHcm || SLIDE_H_CM * 0.55);
  const flags = extractAttFlags(rawBlk);
  if (!flags) return { w: W, h: H };
  const effVar = variant || rawBlk.variant || "tbl_three_line";
  const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);
  const resolved = resolveAttachmentContent(rawBlk, flags, facts, effVar);
  const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
  const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");
  const L = computeAttLayoutCm(flags, W, H, {
    hasKpi: resolved.kpis.length > 0,
    hasAlert: Boolean(resolved.alertTxt),
    nPoints: resolved.pts.length,
    pointsList: resolved.pts,
    minMainW,
    sideInlineText: resolved.sideInlineText,
    sideBodyText: resolved.sideBodyText,
    hasHeroAvg: resolved.hasHeroAvg,
    variant: effVar,
    nRows: (viewBlk.rows || []).length,
    hasSummary,
    rowSync,
  });
  return { w: L.main.w, h: L.main.h };
}

export function wrapWithAttachmentsHtml(mainHtml, rawBlk, viewBlk, subIdx, boxWcm, boxHcm, { scalePx, isPresent, selAtt, variant, rowSync = null }) {
  const flags = extractAttFlags(rawBlk);
  if (!flags) return mainHtml;

  const W = Math.max(4.0, boxWcm || SLIDE_W_CM * 0.9);
  const H = Math.max(3.0, boxHcm || SLIDE_H_CM * 0.55);
  const scaleF = effDataScale(W, H);
  const effVar = variant || rawBlk.variant || "tbl_three_line";
  const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);
  const resolved = resolveAttachmentContent(rawBlk, flags, facts, effVar);

  const userKpis = (rawBlk.kpis || []).filter((k) => k && (k.label || k.value)).slice(0, 4);
  let kpis = resolved.kpis;
  if (!userKpis.length && kpis.length > 2) {
    if (W < 13.5) kpis = kpis.slice(0, 2);
    else if (W < ATT_NARROW_W) kpis = kpis.slice(0, 3);
  }
  const alertTxt = resolved.alertTxt;
  const pts = resolved.pts;
  const { sideInlineText, sideBodyText, hasHeroAvg, heroObj } = resolved;
  const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
  const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");

  const L = computeAttLayoutCm(flags, W, H, {
    hasKpi: kpis.length > 0,
    hasAlert: Boolean(alertTxt),
    nPoints: pts.length,
    pointsList: pts,
    minMainW,
    sideInlineText,
    sideBodyText,
    hasHeroAvg,
    variant: effVar,
    nRows: (viewBlk.rows || []).length,
    hasSummary,
    rowSync,
  });

  const posCss = (rect) =>
    `position:absolute;left:${((rect.x / W) * 100).toFixed(3)}%;top:${((rect.y / H) * 100).toFixed(3)}%;width:${((rect.w / W) * 100).toFixed(3)}%;height:${((rect.h / H) * 100).toFixed(3)}%;box-sizing:border-box`;
  const fs = (pt, extraScale = 1.0) => `${Math.max(8, Math.round(pt * scalePx * scaleF * extraScale * 1.06))}px`;
  const isSel = (t) => !isPresent && selAtt && selAtt.blockIdx === subIdx && selAtt.type === t;
  const attAttr = (t) =>
    isPresent
      ? ""
      : `data-att-type="${t}" data-att-sub="${subIdx}"${isSel(t) ? ' data-att-sel="1"' : ""} title="${ATT_LABELS[t]}：单击选中，支持五向换位或 Delete 隐藏"`;

  // True CSS Flexbox layout for BOTH vertical-band AND left/right sidebars:
  // - Guarantees ZERO text clipping on multiline conclusion cards and slim sidebars at any zoom
  // - Tables expand generously up to their comfortable target height (L.main.h / H) with balanced bottom breath!
  const isNatTbl = TABLE_CONTENT_HEIGHT_VARIANTS.has(effVar);
  const hasRowBottomSync = Boolean(rowSync && rowSync.alignBottom && L.effectiveSidePos === "bottom");
  const kpiCompact = W < ATT_NARROW_W || H < 8.0;
  const gapPx = Math.max(6, Math.round(9 * scalePx));
  const breathGapPx = isNatTbl && !hasRowBottomSync ? Math.max(8, Math.round(13 * scalePx)) : gapPx;
  const sTitle = rawBlk.side_title || "核心结论";

  const kpiMinHCss = rowSync?.syncKpiHcm ? `min-height:${Math.round(rowSync.syncKpiHcm * 28.3465 * scalePx)}px;` : "";
  const kpiHtml = L.kpi
    ? `<div class="ds-att-card is-kpi" ${attAttr("kpi")} style="flex:none;${kpiMinHCss}margin-bottom:${gapPx}px">
        ${kpis
          .map(
            (k, i) => `<div class="ds-att-kpi-cell" style="padding:${kpiCompact ? "3px 6px" : "4px 10px"}${i > 0 ? ";border-left:1px solid var(--line-soft)" : ""}">
              <div style="font-size:${fs(kpiCompact ? 9.5 : 10.5)};line-height:1.15;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(k.label || "")}</div>
              <div style="font-size:${fs(kpiCompact ? 13.5 : 16.0)};line-height:1.18;font-weight:800;color:${i === 0 ? "var(--pri-deep)" : "var(--text)"};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(k.value || "")}</div>
            </div>`
          )
          .join("")}
      </div>`
    : "";

  const alertHtml = L.alert
    ? `<div class="ds-att-card is-alert" ${attAttr("alert")} style="flex:none;padding:4px 10px;${flags.alert_pos === "top" ? `margin-bottom:${gapPx}px` : `margin-top:${gapPx}px`}">
        <span class="ds-att-pill">重点关注</span>
        <strong style="font-size:${fs(11.0)};color:var(--text);overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${escapeHtml(alertTxt)}</strong>
      </div>`
    : "";

  const isPureVertical = !((L.side || L.points) && !L.sideDockedBand);
  if (isPureVertical) {
    const isSpaciousV = H >= 9.0;
    let bandHtml = "";
    if (L.side || L.points) {
      const sideBandW = L.side ? L.side.w : W;
      const sideBandH = L.side ? L.side.h : 1.5;
      const txtWcm = Math.max(2.6, sideBandW - (isSpaciousV ? 3.2 : 2.65));
      const rawBodyPt = fitBandFontPt(sideInlineText, txtWcm, sideBandH, isSpaciousV);
      const bodyPt = hasRowBottomSync && rowSync.syncBodyPt ? Math.min(rowSync.syncBodyPt, rawBodyPt) : rawBodyPt;
      const badgePt = Math.max(9.0, bodyPt * 0.88);
      // True 1:1 slide-pt -> stage-px conversion (16:9 slide is 960pt wide, scalePx = stageW/960)
      const bodyPx = Math.max(9, Math.round(bodyPt * scalePx * 1.04));
      const badgePx = Math.max(8.5, Math.round(badgePt * scalePx * 1.04));
      const badgePadV = Math.max(2, Math.round(badgePx * 0.34));
      const badgePadH = Math.max(6, Math.round(badgePx * 0.78));
      const cardPadV = Math.max(4, Math.round(bodyPx * 0.55));
      const cardPadH = Math.max(8, Math.round(bodyPx * 0.88));
      const cardGap = Math.max(7, Math.round(bodyPx * 0.75));
      const isMultiLine = sideInlineText.includes("\n") || estimateTextHeightCm(sideInlineText, txtWcm, bodyPt, 1.32) > bodyPt * 0.0352778 * 1.8;
      const sideMinHPx =
        hasRowBottomSync && rowSync.syncBandHcm
          ? Math.round(rowSync.syncBandHcm * 28.3465 * scalePx)
          : isSpaciousV && L.side
            ? Math.min(76, Math.max(48, Math.round(sideBandH * 23 * scalePx)))
            : 0;
      const sideMinHCss = sideMinHPx > 0 ? `min-height:${sideMinHPx}px;` : "";

      const sideInner = L.side
        ? `<div class="ds-att-card is-side is-dock-bottom${isMultiLine && !isSpaciousV ? " is-multiline" : ""}" ${attAttr("side")} style="flex:1;min-width:0;padding:${cardPadV}px ${cardPadH}px;gap:${cardGap}px;${sideMinHCss}">
            <span class="ds-att-side-badge" style="font-size:${badgePx}px;padding:${badgePadV}px ${badgePadH}px;border-radius:${Math.max(4, Math.round(badgePx * 0.38))}px">${escapeHtml(sTitle)}</span>
            <div class="ds-att-side-txt" style="font-size:${bodyPx}px;color:var(--text);line-height:1.38;white-space:pre-line">${escapeHtml(sideInlineText)}</div>
          </div>`
        : "";
      const ptsCols = L.pointsGrid?.cols || (L.side ? 1 : Math.min(3, pts.length || 1));
      const ptsInner = L.points
        ? `<div style="flex:${L.side ? "1.25" : "1"};min-width:0;display:grid;grid-template-columns:repeat(${ptsCols},minmax(0,1fr));gap:5px;align-content:stretch">
            ${L.points
              .map((_, idx) => {
                const cleanTxt = String(pts[idx] || "").replace(/^\d+[、.\s]+/, "");
                const ptPx = Math.max(9, Math.round(Math.min(13, bodyPt * 0.92) * scalePx * 1.04));
                return `<div class="ds-att-card is-point${idx === 0 ? " is-lead" : ""}" ${attAttr("points")} style="min-width:0">
                  <span class="ds-att-num" style="font-size:${Math.max(8.5, Math.round(ptPx * 0.85))}px">${`0${idx + 1}`}</span>
                  <span style="font-size:${ptPx}px;line-height:1.32;color:var(--text)">${escapeHtml(cleanTxt)}</span>
                </div>`;
              })
              .join("")}
          </div>`
        : "";
      const isTopBand = L.effectiveSidePos === "top";
      const bottomMarginPx = !isTopBand && isSpaciousV
        ? hasRowBottomSync
          ? Math.max(4, Math.round((rowSync.syncBottomBreathCm ?? 0.25) * 28.3465 * scalePx))
          : Math.max(6, Math.round(10 * scalePx))
        : 0;
      const bandTopMarginCss =
        !isTopBand && hasRowBottomSync && isNatTbl && !L.tableFillToBand
          ? `margin-top:auto`
          : `margin-top:${breathGapPx}px`;
      bandHtml = `<div${hasRowBottomSync ? ' data-row-sync-band="1"' : ""} style="flex:none;display:flex;gap:6px;align-items:stretch;${isTopBand ? `margin-bottom:${gapPx}px` : `${bandTopMarginCss};margin-bottom:${bottomMarginPx}px`}">${sideInner}${ptsInner}</div>`;
    }

    // For tables: expand smoothly up to target height (L.main.h / H); in synced horizontal rows, fill cleanly to band when near-full!
    const tblTargetPct = Math.min(98, Math.max(30, (L.main.h / H) * 100));
    const mainFlexStyle =
      isNatTbl && !(hasRowBottomSync && L.tableFillToBand)
        ? `flex:0 1 ${tblTargetPct.toFixed(1)}%;min-height:0;display:flex;flex-direction:column`
        : "flex:1 1 0;min-height:0;display:flex;flex-direction:column";

    return `<div class="ds-att-host is-flex-v" style="display:flex;flex-direction:column;width:100%;height:100%;min-height:0">
      ${kpiHtml}
      ${flags.alert_pos === "top" ? alertHtml : ""}
      ${L.effectiveSidePos === "top" ? bandHtml : ""}
      <div style="${mainFlexStyle}">${mainHtml}</div>
      ${L.effectiveSidePos !== "top" ? bandHtml : ""}
      ${flags.alert_pos !== "top" ? alertHtml : ""}
    </div>`;
  }

  // Left / Right Sidebar Flow (true flex-row: restrained font scaling + optical vertical centering on short copy)
  const sideWcm = L.side ? L.side.w : L.points?.[0]?.w || W * 0.26;
  const sideWPct = ((sideWcm / W) * 100).toFixed(2);
  const sideGapPx = Math.max(7, Math.round(10 * scalePx));
  const sideTight = sideWcm < 5.8 ? 0.92 : 1.0;
  const sideMinHPct = L.side ? Math.min(96, Math.max(36, (L.side.h / Math.max(2.0, H - (L.kpi ? L.kpi.h : 0))) * 100)).toFixed(1) : "45";
  const rawSideBodyPt = L.side
    ? fitRestrainedSidePt(
        sideBodyText,
        Math.max(2.0, sideWcm - 0.72),
        Math.max(1.2, L.side.h - 1.1 - (hasHeroAvg ? 1.48 : 0)),
        10.8 * scaleF * sideTight
      )
    : 10.6 * scaleF * sideTight;
  const effSideBodyPt = rowSync?.syncSidePt ? Math.min(rowSync.syncSidePt, rawSideBodyPt) : rawSideBodyPt;
  const sideBodyPx = `${Math.max(8.5, Math.round(effSideBodyPt * scalePx * 1.05))}px`;
  const sideCenterStyle = !L.points && !isNatTbl ? ";justify-content:center;padding-bottom:14%" : "";

  const sideCardHtml = L.side
    ? `<div class="ds-att-card is-side" ${attAttr("side")} style="flex:0 0 auto;min-height:${L.points ? "auto" : `${sideMinHPct}%`};max-height:100%;padding:${sideWcm < 5.8 ? "7px 8px 10px" : "9px 11px 12px"}${sideCenterStyle}">
        <div style="font-size:${fs(11.4, sideTight)};font-weight:800;color:var(--pri-deep);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(sTitle)}</div>
        ${hasHeroAvg && heroObj && sideWcm >= 5.0 ? `<div style="font-size:${fs(19, sideTight)};font-weight:900;color:var(--pri-deep);line-height:1.15;margin-top:3px">${escapeHtml(heroObj.value)}</div><div style="font-size:${fs(9.6, sideTight)};color:var(--muted)">${escapeHtml(heroObj.label)}</div>` : ""}
        <div style="font-size:${sideBodyPx};color:var(--text);line-height:1.38;margin-top:4px;white-space:pre-line;word-break:break-word">${escapeHtml(sideBodyText)}</div>
      </div>`
    : "";

  const sidePtsHtml = L.points
    ? `<div style="flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:5px">
        ${L.points
          .map((_, idx) => {
            const cleanTxt = String(pts[idx] || "").replace(/^\d+[、.\s]+/, "");
            return `<div class="ds-att-card is-point${idx === 0 ? " is-lead" : ""}" ${attAttr("points")} style="flex:1;min-height:0">
              <span class="ds-att-num">${`0${idx + 1}`}</span>
              <span style="font-size:${fs(10.4, sideTight)};line-height:1.3;color:var(--text)">${escapeHtml(cleanTxt)}</span>
            </div>`;
          })
          .join("")}
      </div>`
    : "";

  const sideColHtml = `<div style="flex:0 0 ${sideWPct}%;min-width:0;max-height:100%;display:flex;flex-direction:column;gap:6px">${sideCardHtml}${sidePtsHtml}</div>`;
  const mainColHtml = `<div style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column">${mainHtml}</div>`;

  return `<div class="ds-att-host is-flex-v" style="display:flex;flex-direction:column;width:100%;height:100%;min-height:0">
    ${kpiHtml}
    ${flags.alert_pos === "top" ? alertHtml : ""}
    <div style="flex:1 1 0;min-height:0;display:flex;flex-direction:row;gap:${sideGapPx}px;align-items:stretch">
      ${L.effectiveSidePos === "left" ? `${sideColHtml}${mainColHtml}` : `${mainColHtml}${sideColHtml}`}
    </div>
    ${flags.alert_pos !== "top" ? alertHtml : ""}
  </div>`;
}
