/** Universal Detachable Attachments for Data Studio (Top KPI Strip, Side Conclusion Card, Numbered Points, Alert Banner).
 *  100% identical centimeter partitioning math with backend/engine/data_renderers/attachments.py.
 */
import { escapeHtml } from "../core/events.js";
import { SLIDE_H_CM, SLIDE_W_CM } from "../core/geometry.js";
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

export function computeAutoFacts(headers, rows, cfg) {
  const hdrs = headers || [];
  const rws = rows || [];
  if (hdrs.length < 2 || !rws.length) {
    return { kpis: [], best: "", worst: "", avg: "", key: "" };
  }
  const keyCol = detectKeyCol(hdrs, rws, cfg);
  const isPct = isPctColumn(hdrs, rws, keyCol);
  const lowerBetter = isLowerBetterHeader(hdrs[keyCol]);
  const suf = isPct ? "%" : "";
  const kname = String(hdrs[keyCol] || "核心指标").replace(/\n/g, " ");

  const valid = rws
    .map((r) => [String(r?.[0] || ""), toMetricNum(r?.[keyCol])])
    .filter((x) => x[1] !== null);

  if (!valid.length) {
    return { kpis: [], best: "", worst: "", avg: "", key: kname };
  }

  valid.sort((a, b) => (lowerBetter ? a[1] - b[1] : b[1] - a[1]));
  const avgVal = valid.reduce((s, x) => s + x[1], 0) / valid.length;
  const fmt = (n) => `${Math.round(n * 10) / 10}${suf}`;

  return {
    kpis: [
      { label: `平均${kname}`, value: fmt(avgVal) },
      { label: "标杆表现", value: `${valid[0][0]} ${fmt(valid[0][1])}` },
      { label: "重点关注", value: `${valid[valid.length - 1][0]} ${fmt(valid[valid.length - 1][1])}` },
      { label: "统计项数", value: `${valid.length} 项` },
    ],
    best: `标杆表现：${valid[0][0]}（${fmt(valid[0][1])}）。`,
    worst: `末位跟进：${valid[valid.length - 1][0]}（${fmt(valid[valid.length - 1][1])}）。`,
    avg: fmt(avgVal),
    key: kname,
  };
}

export function computeAttLayoutCm(
  flags,
  W,
  H,
  {
    hasKpi,
    hasAlert,
    nPoints,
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
    const kh = H < 6.8 ? Math.min(ATT_KPI_H, H * 0.24) : Math.min(ATT_KPI_H, Math.max(1.42, H * 0.19));
    if (hasKpi) r.kpi = { x, y, w, h: kh };
    y += kh + ATT_GAP_V;
    h -= kh + ATT_GAP_V;
  }
  if (flags.alert && hasAlert) {
    const ah = Math.min(ATT_ALERT_H, Math.max(0.88, H * 0.14));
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
      const canFitSide = w - Math.max(4.0, w * 0.26) - ATT_GAP_H >= minMainW;
      effPos = canFitSide ? "right" : "bottom";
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
        const bandW = flags.points ? (w - 0.26) * 0.5 : w;
        const txtW = Math.max(2.6, bandW - 2.85);
        const txtH = estimateTextHeightCm(sideInlineText, txtW, bandFontPt, isSpaciousV ? 1.44 : 1.34);
        const minBandH = isSpaciousV ? 2.10 : 1.30;
        const padV = isSpaciousV ? 0.92 : 0.62;
        bh = Math.max(minBandH, txtH + padV);
      }
      if (flags.points) {
        const ptsNeed = flags.side ? Math.max(bh, Math.min(2.8, h * 0.34)) : Math.min(2.1, Math.max(1.35, h * 0.22));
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
        const lw = (w - 0.26) * 0.5;
        r.side = { x, y: by, w: lw, h: bh };
        const n = Math.max(1, Math.min(2, nPoints || 1));
        const step = bh / n;
        r.points = Array.from({ length: n }, (_, i) => ({
          x: x + lw + 0.26,
          y: by + i * step,
          w: w - lw - 0.26,
          h: Math.max(0.56, step - 0.12),
        }));
      } else if (flags.side) {
        r.side = { x, y: by, w, h: bh };
      } else {
        const n = Math.max(1, Math.min(2, nPoints || 1));
        const cw = (w - (n - 1) * 0.22) / n;
        r.points = Array.from({ length: n }, (_, i) => ({
          x: x + i * (cw + 0.22),
          y: by,
          w: cw,
          h: bh,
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

function _buildSideTexts(rawBlk, flags, facts) {
  const customSide = String(rawBlk.side_text || "").trim();
  const skipHeroAvg = Boolean(flags?.kpi);
  const inlineParts = customSide
    ? [customSide]
    : [!skipHeroAvg && facts.avg ? `平均${facts.key} ${facts.avg}` : "", facts.best, facts.worst].filter(Boolean);
  const sideInlineText = inlineParts.join(" ");
  const sideBodyText = customSide || [facts.best, facts.worst].filter(Boolean).join("\n");
  const hasHeroAvg = Boolean(!customSide && !skipHeroAvg && facts.avg);
  return { customSide, sideInlineText, sideBodyText, hasHeroAvg };
}

/**
 * Automatic zero-config horizontal row-sibling alignment (split_h / row_3 / grid_4 rows).
 * Aligns bottom conclusion bands across horizontally adjacent blocks so they share the exact same
 * baseline, card height, and harmonious font size—without touching single-block or stack_v slides.
 */
export function computeRowBandSync(rowItems) {
  if (!Array.isArray(rowItems) || rowItems.length < 2) return null;

  const inspected = rowItems.map((it) => {
    const rawBlk = it.rawBlk;
    const viewBlk = it.viewBlk;
    const W = Math.max(4.0, it.boxWcm || SLIDE_W_CM * 0.45);
    const H = Math.max(3.0, it.boxHcm || SLIDE_H_CM * 0.55);
    const effVar = it.variant || rawBlk?.variant || "tbl_three_line";
    const isNatTbl = TABLE_CONTENT_HEIGHT_VARIANTS.has(effVar);
    const flags = extractAttFlags(rawBlk);
    if (!flags) {
      return { hasBottomBand: false, isFullHeight: !isNatTbl, H };
    }
    const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);
    const userKpis = (rawBlk.kpis || []).filter((k) => k && (k.label || k.value)).slice(0, 4);
    const kpis = userKpis.length ? userKpis : facts.kpis;
    const alertTxt = String(rawBlk.alert_text || "").trim() || facts.worst || "";
    const userPts = (rawBlk.points || []).map((p) => String(p || "").trim()).filter(Boolean).slice(0, 4);
    const pts = userPts.length ? userPts : [facts.best, facts.worst].filter(Boolean);
    const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
    const { sideInlineText, sideBodyText, hasHeroAvg } = _buildSideTexts(rawBlk, flags, facts);
    const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");
    const L = computeAttLayoutCm(flags, W, H, {
      hasKpi: kpis.length > 0,
      hasAlert: Boolean(alertTxt),
      nPoints: pts.length,
      minMainW,
      sideInlineText,
      sideBodyText,
      hasHeroAvg,
      variant: effVar,
      nRows: (viewBlk.rows || []).length,
      hasSummary,
    });
    const hasBottomAlert = Boolean(L.alert && flags.alert_pos !== "top");
    const hasBottomBand = Boolean(L.sideDockedBand && L.effectiveSidePos === "bottom" && !hasBottomAlert);
    const isSpaciousV = H >= 9.0;
    const bh = L.side
      ? L.side.h
      : L.points && L.points.length
        ? Math.max(...L.points.map((p) => p.y + p.h)) - Math.min(...L.points.map((p) => p.y))
        : 0;
    const sideBandW = L.side ? L.side.w : W;
    const txtWcm = Math.max(2.6, sideBandW - (isSpaciousV ? 3.2 : 2.65));
    const bodyPt = L.side ? fitBandFontPt(sideInlineText, txtWcm, bh, isSpaciousV) : null;
    const availH = H - (L.kpi ? L.kpi.h + ATT_GAP_V : 0) - (L.alert ? L.alert.h + ATT_GAP_V : 0);
    return {
      hasBottomBand,
      isFullHeight: !isNatTbl || hasBottomBand,
      bh,
      bodyPt,
      hasSide: Boolean(L.side),
      sideInlineText,
      txtWcm,
      isSpaciousV,
      availH,
      H,
    };
  });

  const bottomItems = inspected.filter((x) => x.hasBottomBand);
  if (!bottomItems.length) return null;

  const minH = Math.min(...inspected.map((x) => x.H));
  const isSpaciousRow = minH >= 9.0;
  const syncBottomBreathCm = isSpaciousRow ? Math.min(0.42, minH * 0.032) : 0.0;

  if (bottomItems.length >= 2) {
    const sideItems = bottomItems.filter((x) => x.hasSide && x.bodyPt);
    const syncBodyPt = sideItems.length >= 2 ? Math.max(9.5, Math.min(...sideItems.map((x) => x.bodyPt))) : null;
    const minAvailH = Math.min(...bottomItems.map((x) => x.availH));
    // Re-check band height using the synced font so browser rendering matches min-height cleanly
    const neededBhs = bottomItems.map((x) => {
      let need = x.bh;
      if (x.hasSide) {
        const pt = syncBodyPt || x.bodyPt || 12.0;
        const padV = x.isSpaciousV ? 0.92 : 0.62;
        const txtH = estimateTextHeightCm(x.sideInlineText, x.txtWcm, pt * 1.08, 1.38);
        need = Math.max(need, txtH + padV);
      }
      return need;
    });
    const syncBandHcm = Math.min(Math.max(...neededBhs), Math.max(2.25, minAvailH * 0.42));
    return { alignBottom: true, syncBandHcm, syncBodyPt, syncBottomBreathCm };
  }

  // Only 1 block has a bottom band: align to bottom if a horizontal sibling fills full height (chart / KPI / card)
  const hasFullHeightSibling = inspected.some((x) => !x.hasBottomBand && x.isFullHeight);
  if (hasFullHeightSibling) {
    return { alignBottom: true, syncBandHcm: null, syncBodyPt: null, syncBottomBreathCm };
  }
  return null;
}

export function getAttMainSizeCm(rawBlk, viewBlk, boxWcm, boxHcm, variant = "", rowSync = null) {
  const W = Math.max(4.0, boxWcm || SLIDE_W_CM * 0.9);
  const H = Math.max(3.0, boxHcm || SLIDE_H_CM * 0.55);
  const flags = extractAttFlags(rawBlk);
  if (!flags) return { w: W, h: H };
  const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);
  const userKpis = (rawBlk.kpis || []).filter((k) => k && (k.label || k.value)).slice(0, 4);
  const kpis = userKpis.length ? userKpis : facts.kpis;
  const alertTxt = String(rawBlk.alert_text || "").trim() || facts.worst || "";
  const userPts = (rawBlk.points || []).map((p) => String(p || "").trim()).filter(Boolean).slice(0, 4);
  const pts = userPts.length ? userPts : [facts.best, facts.worst].filter(Boolean);
  const effVar = variant || rawBlk.variant || "tbl_three_line";
  const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
  const { sideInlineText, sideBodyText, hasHeroAvg } = _buildSideTexts(rawBlk, flags, facts);
  const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");
  const L = computeAttLayoutCm(flags, W, H, {
    hasKpi: kpis.length > 0,
    hasAlert: Boolean(alertTxt),
    nPoints: pts.length,
    minMainW,
    sideInlineText,
    sideBodyText,
    hasHeroAvg,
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
  const facts = computeAutoFacts(viewBlk.headers, viewBlk.rows, viewBlk);

  const userKpis = (rawBlk.kpis || []).filter((k) => k && (k.label || k.value)).slice(0, 4);
  let kpis = userKpis.length ? userKpis : facts.kpis;
  if (!userKpis.length && kpis.length > 2) {
    if (W < 13.5) kpis = kpis.slice(0, 2);
    else if (W < ATT_NARROW_W) kpis = kpis.slice(0, 3);
  }
  const alertTxt = String(rawBlk.alert_text || "").trim() || facts.worst || "";
  const userPts = (rawBlk.points || []).map((p) => String(p || "").trim()).filter(Boolean).slice(0, 4);
  const pts = userPts.length ? userPts : [facts.best, facts.worst].filter(Boolean);
  const effVar = variant || rawBlk.variant || "tbl_three_line";
  const minMainW = estimateMinMainWCm(effVar, (viewBlk.headers || []).length);
  const { sideInlineText, sideBodyText, hasHeroAvg } = _buildSideTexts(rawBlk, flags, facts);
  const hasSummary = (viewBlk.rows || []).length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");

  const L = computeAttLayoutCm(flags, W, H, {
    hasKpi: kpis.length > 0,
    hasAlert: Boolean(alertTxt),
    nPoints: pts.length,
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

  const kpiHtml = L.kpi
    ? `<div class="ds-att-card is-kpi" ${attAttr("kpi")} style="flex:none;margin-bottom:${gapPx}px">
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
      const ptsInner = L.points
        ? `<div style="flex:1;min-width:0;display:flex;flex-direction:${L.side ? "column" : "row"};gap:5px">
            ${L.points
              .map((_, idx) => {
                const cleanTxt = String(pts[idx] || "").replace(/^\d+[、.\s]+/, "");
                const ptPx = Math.max(9, Math.round(Math.min(13, bodyPt * 0.92) * scalePx * 1.04));
                return `<div class="ds-att-card is-point${idx === 0 ? " is-lead" : ""}" ${attAttr("points")} style="flex:1;min-width:0">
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
          ? `margin-top:auto;padding-top:${gapPx}px`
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

  // Left / Right Sidebar Flow (true flex-row: height:auto on side card prevents ANY text clipping!)
  const sideWcm = L.side ? L.side.w : L.points?.[0]?.w || W * 0.26;
  const sideWPct = ((sideWcm / W) * 100).toFixed(2);
  const sideGapPx = Math.max(7, Math.round(10 * scalePx));
  const sideTight = sideWcm < 5.8 ? 0.92 : 1.0;
  const sideMinHPct = L.side ? Math.min(96, Math.max(36, (L.side.h / Math.max(2.0, H - (L.kpi ? L.kpi.h : 0))) * 100)).toFixed(1) : "45";

  const sideCardHtml = L.side
    ? `<div class="ds-att-card is-side" ${attAttr("side")} style="flex:0 0 auto;min-height:${L.points ? "auto" : `${sideMinHPct}%`};max-height:100%;padding:${sideWcm < 5.8 ? "7px 8px 10px" : "9px 11px 12px"}">
        <div style="font-size:${fs(11.4, sideTight)};font-weight:800;color:var(--pri-deep);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(sTitle)}</div>
        ${hasHeroAvg && sideWcm >= 5.0 ? `<div style="font-size:${fs(19, sideTight)};font-weight:900;color:var(--pri-deep);line-height:1.15;margin-top:3px">${escapeHtml(facts.avg)}</div><div style="font-size:${fs(9.6, sideTight)};color:var(--muted)">平均${escapeHtml(facts.key)}</div>` : ""}
        <div style="font-size:${fs(10.4, sideTight)};color:var(--text);line-height:1.36;margin-top:4px;white-space:pre-line;word-break:break-word">${escapeHtml(sideBodyText)}</div>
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
