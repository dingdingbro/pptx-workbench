/** Pure-function Data Layout Math Layer (zero DOM / zero theme coupling).
 *  1:1 mirrored with backend/engine/data_renderers/layout_math.py.
 *
 *  Provides:
 *  - Accurate CJK / ASCII / digit / % width & wrapped line estimation
 *  - Content-aware table font fitting (`fitTablePt`) with restrained executive ceiling
 *  - Two-stage elastic row height allocation (`allocMinWant`) for stack_v & grid_4
 *  - Chart data-label density solver (`resolveChartLabelsOn`)
 */

export const PT_CM = 0.0352778;

export const TABLE_SPEC = {
  tbl_three_line: { cap: 14, maxCols: 12, maxPt: 13.5, sum: true, hdrRows: 1, firstW: 1.55 },
  tbl_focus_col: { cap: 14, maxCols: 12, maxPt: 13.5, sum: true, hdrRows: 1, firstW: 1.5 },
  tbl_inline_bars: { cap: 12, maxCols: 9, maxPt: 13.0, sum: true, hdrRows: 1, firstW: 1.4, extraBarCol: true },
  mat_heat_table: { cap: 14, maxCols: 12, maxPt: 13.5, sum: true, hdrRows: 1, firstW: 1.5 },
  tbl_two_tier: { cap: 13, maxCols: 12, maxPt: 13.0, sum: true, hdrRows: 2, firstW: 1.45 },
  prog_task_table: { cap: 12, maxCols: 8, maxPt: 13.5, sum: false, hdrRows: 1, firstW: 1.55 },
  kpi_rank_table: { cap: 10, maxCols: 8, maxPt: 12.8, sum: true, hdrRows: 1, firstW: 1.5, builtinWFactor: 0.67 },
  kpi_delta_rank: { cap: 10, maxCols: 5, maxPt: 13.2, sum: false, hdrRows: 1, fixedRatios: [0.10, 0.28, 0.19, 0.19, 0.24] },
  prog_status_light: { cap: 12, maxCols: 5, maxPt: 13.2, sum: false, hdrRows: 1, fixedRatios: [0.22, 0.19, 0.17, 0.17, 0.25] },
};

export const CHART_LIKE_VARIANTS = new Set([
  "mat_full_line",
  "mat_bar_combo",
  "ins_stacked_alert",
  "ins_chart_points",
  "chart_pct_stack",
  "chart_small_multiples",
]);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Character em-width calibrated for Chinese + English/numeric mixed business decks. */
export function emOf(ch) {
  if (!ch) return 0;
  const c = ch.codePointAt(0);
  if (c <= 0x7f) {
    if (ch === "%") return 0.90;
    if (c >= 65 && c <= 90) return 0.68; // A-Z
    if (c >= 48 && c <= 57) return 0.60; // 0-9
    if (c >= 97 && c <= 122) return 0.56; // a-z
    if (ch === " ") return 0.33;
    return 0.50;
  }
  if (c >= 0xff61 && c <= 0xff9f) return 0.50;
  return 1.0;
}

export function emWidth(text) {
  let w = 0;
  for (const ch of String(text || "")) {
    w += emOf(ch);
  }
  return w;
}

/** Deterministic wrapped line counter — identical to Python layout_math.count_lines. */
export function countLines(text, wCm, pt) {
  const usableW = Math.max(0.35, Number(wCm) || 0.35);
  const fpt = Math.max(6.0, Number(pt) || 10.0);
  const maxEm = Math.max(1.0, (usableW / (fpt * PT_CM)) * 0.94);
  const paras = String(text || "").split(/\r?\n/);
  let lines = 0;
  for (const para of paras) {
    let cur = 0;
    let l = 1;
    for (const ch of para) {
      const e = emOf(ch);
      if (cur + e > maxEm && cur > 0) {
        l += 1;
        cur = e;
      } else {
        cur += e;
      }
    }
    lines += l;
  }
  return Math.max(1, lines);
}

export function textHeightCm(text, wCm, pt, lineSpacing = 1.32) {
  return countLines(text, wCm, pt) * Math.max(6.0, Number(pt) || 10.0) * PT_CM * lineSpacing;
}

/**
 * Content-aware automatic table font size (pt) fitting BOTH column widths (no broken short headers,
 * <=2 wrapped lines per data cell) AND available box height.
 *
 * Designed for general-purpose business decks:
 * - Sparse tables (<=3 rows) scale up gently up to 15.0pt (executive & clean, never cartoonishly oversized).
 * - Dense / wide CJK+EN tables shrink cleanly down to 8.0pt, then tighten vertical padding down to 7.5pt.
 */
export function fitTablePt(
  headers,
  rows,
  wCm,
  hCm,
  {
    variant = "tbl_three_line",
    hasSummary = false,
    colWidths = null,
    hasBuiltinBox = false,
    keyCol = 1,
  } = {}
) {
  const spec = TABLE_SPEC[String(variant || "tbl_three_line")] || TABLE_SPEC.tbl_three_line;
  const hdrs = Array.isArray(headers) ? headers.map((h) => String(h ?? "")) : [];
  const rws = Array.isArray(rows) ? rows.filter((r) => Array.isArray(r)) : [];
  if (!hdrs.length) return { pt: 11.0, dense: false, needH: 2.0 };

  const shown = rws.slice(0, spec.cap);
  const nBody = shown.length + (spec.sum && hasSummary && shown.length >= 2 ? 1 : 0);
  const nHdr = spec.hdrRows || 1;
  const wFactor = spec.builtinWFactor && hasBuiltinBox ? spec.builtinWFactor : 1.0;
  const W = Math.max(2.5, (Number(wCm) || 12.0) * wFactor);
  const H = Math.max(1.8, Number(hCm) || 6.0);

  let nCols = spec.fixedRatios ? spec.fixedRatios.length : Math.min(hdrs.length, spec.maxCols);
  let colW;
  let probeHdr;
  let probeRow;

  if (spec.fixedRatios) {
    colW = spec.fixedRatios.map((r) => r * W);
    if (variant === "kpi_delta_rank") {
      const pc = Math.max(1, hdrs.length - 2);
      const cc = Math.max(1, hdrs.length - 1);
      probeHdr = ["名次", hdrs[0] || "单位", hdrs[pc] || "前期", hdrs[cc] || "本期", "环比变化"];
      probeRow = (ri) => [
        "08",
        String(shown[ri]?.[0] ?? ""),
        String(shown[ri]?.[pc] ?? ""),
        String(shown[ri]?.[cc] ?? ""),
        "▲ 12.5",
      ];
    } else {
      const kc = clamp(Number(keyCol) || 1, 0, Math.max(0, hdrs.length - 1));
      probeHdr = [hdrs[0] || "单位", hdrs[kc] || "实际", "目标", "差距", "达标状态"];
      probeRow = (ri) => [
        String(shown[ri]?.[0] ?? ""),
        String(shown[ri]?.[kc] ?? ""),
        "90.0%",
        "−12.5",
        "● 未达标",
      ];
    }
  } else {
    const effN = spec.extraBarCol ? nCols + 1 : nCols;
    if (Array.isArray(colWidths) && colWidths.length >= nCols && !spec.extraBarCol) {
      const ws = colWidths.slice(0, nCols).map((x) => Math.max(0.02, Number(x) || 0));
      const tot = ws.reduce((a, b) => a + b, 0) || 1;
      colW = ws.map((x) => (x / tot) * W);
    } else {
      const weights = Array.from({ length: effN }, (_, ci) => {
        if (ci === 0) return spec.firstW || 1.5;
        if (spec.extraBarCol && ci === effN - 1) return 1.55;
        return 1.0;
      });
      const tot = weights.reduce((a, b) => a + b, 0) || 1;
      colW = weights.slice(0, nCols).map((wt) => (wt / tot) * W);
    }
    probeHdr = hdrs.slice(0, nCols);
    probeRow = (ri) => Array.from({ length: nCols }, (_, ci) => String(shown[ri]?.[ci] ?? ""));
  }

  const padH = 0.28;
  const evalFit = (pt, padV) => {
    let totalH = 0;
    // Header row(s)
    let maxHdrL = 1;
    for (let ci = 0; ci < nCols; ci++) {
      const cellTxt = probeHdr[ci] || "";
      const cw = Math.max(0.55, colW[ci] - padH);
      const l = countLines(cellTxt, cw, pt);
      // Short headers (<= 4.2em, no explicit newline) must stay on 1 line
      if (l > 2 || (l > 1 && emWidth(cellTxt) <= 4.2 && !cellTxt.includes("\n"))) {
        return { ok: false, needH: 999 };
      }
      maxHdrL = Math.max(maxHdrL, l);
    }
    totalH += maxHdrL * pt * PT_CM * 1.24 + padV + 0.08;
    if (nHdr === 2) {
      totalH += pt * PT_CM * 1.22 + padV;
    }
    // Data rows
    for (let ri = 0; ri < shown.length; ri++) {
      const cs = probeRow(ri);
      let maxL = 1;
      for (let ci = 0; ci < nCols; ci++) {
        const cw = Math.max(0.55, colW[ci] - padH);
        const l = countLines(cs[ci] || "", cw, pt);
        if (l > 2) return { ok: false, needH: 999 };
        maxL = Math.max(maxL, l);
      }
      totalH += maxL * pt * PT_CM * 1.22 + padV;
    }
    if (spec.sum && hasSummary && shown.length >= 2) {
      totalH += pt * PT_CM * 1.22 + padV;
    }
    return { ok: totalH <= H * 0.97, needH: totalH };
  };

  // Restrained executive font-size ceiling by density (never oversized 19pt cartoonish tables)
  const baseMax = spec.maxPt || 13.5;
  let maxPt;
  if (nBody <= 3) maxPt = Math.min(15.0, baseMax + 1.5);
  else if (nBody <= 5) maxPt = Math.min(14.0, baseMax + 0.5);
  else if (nBody <= 7) maxPt = Math.min(13.0, baseMax);
  else if (nBody <= 10) maxPt = 12.0;
  else maxPt = 11.0;

  let pt = maxPt;
  let lastNeed = H;
  while (pt >= 8.5) {
    const res = evalFit(pt, 0.30);
    if (res.ok) return { pt: Math.round(pt * 2) / 2, dense: false, needH: res.needH };
    lastNeed = res.needH;
    pt -= 0.5;
  }

  // Tight vertical padding fallback (dense mode) down to 7.5pt
  pt = Math.min(maxPt, 10.5);
  while (pt >= 7.5) {
    const res = evalFit(pt, 0.14);
    if (res.ok) return { pt: Math.round(pt * 2) / 2, dense: true, needH: res.needH };
    lastNeed = res.needH;
    pt -= 0.5;
  }
  return { pt: 7.5, dense: true, needH: lastNeed };
}

/**
 * Two-stage elastic height allocator:
 * 1) Guarantee each item's `min` height (or scale proportionally if total min > avail)
 * 2) Distribute remaining height toward `want - min`
 * 3) If extra room remains after all wants are met, expand proportionally so the slide stays balanced.
 */
export function allocMinWant(avail, mins, wants) {
  const n = mins.length;
  if (!n) return [];
  const totalAvail = Math.max(1.0, Number(avail) || 1.0);
  const safeMins = mins.map((m) => Math.max(0.5, Number(m) || 0.5));
  const safeWants = wants.map((w, i) => Math.max(safeMins[i], Number(w) || safeMins[i]));

  const sumMin = safeMins.reduce((a, b) => a + b, 0);
  if (sumMin >= totalAvail) {
    return safeMins.map((m) => (m / sumMin) * totalAvail);
  }
  const out = safeMins.slice();
  let rest = totalAvail - sumMin;
  const gaps = safeWants.map((w, i) => Math.max(0, w - safeMins[i]));
  const sumGap = gaps.reduce((a, b) => a + b, 0);
  if (sumGap > 0) {
    const k = Math.min(1.0, rest / sumGap);
    for (let i = 0; i < n; i++) out[i] += gaps[i] * k;
    rest -= sumGap * k;
  }
  if (rest > 0.01) {
    const sumOut = out.reduce((a, b) => a + b, 0) || 1.0;
    for (let i = 0; i < n; i++) out[i] += rest * (out[i] / sumOut);
  }
  return out;
}

/** Estimate `{ min, want }` height (cm) for a data block at width `wCm`. */
export function estimateBlockHeightDemand(blk, wCm, { hasHdr = false } = {}) {
  const variant = String(blk?.variant || "tbl_three_line");
  const rows = Array.isArray(blk?.rows) ? blk.rows.filter((r) => Array.isArray(r)) : [];
  const rawAtt = blk?.attachments || blk?.att || {};
  const hasKpi = Boolean(rawAtt.kpi);
  const hasAlert = Boolean(rawAtt.alert);
  const hasSide = Boolean(rawAtt.side);
  const hasPoints = Boolean(rawAtt.points);
  const sidePos = String(rawAtt.side_pos || "auto");

  const hdrH = hasHdr ? 0.82 : 0.0;
  const bandsH = (hasKpi ? 1.85 : 0.0) + (hasAlert ? 1.15 : 0.0);

  let bodyMin;
  let bodyWant;
  const spec = TABLE_SPEC[variant];
  if (spec) {
    const hasSum = spec.sum && rows.length >= 2 && (blk?.summary_mode === "sum" || blk?.summary_mode === "avg");
    const nRows = Math.min(rows.length, spec.cap) + (spec.hdrRows || 1) + (hasSum ? 1 : 0);
    bodyMin = Math.max(2.6, nRows * 0.54);
    bodyWant = clamp(nRows * 0.84 + 0.4, 3.6, 11.5);
  } else if (CHART_LIKE_VARIANTS.has(variant)) {
    bodyMin = 3.2;
    bodyWant = clamp((Number(wCm) || 14.0) * 0.34, 4.8, 8.8);
  } else if (variant === "kpi_cards") {
    bodyMin = 3.6;
    bodyWant = 5.4;
  } else {
    const n = Math.min(rows.length || 4, 8);
    bodyMin = clamp(n * 0.42 + 0.9, 2.6, 4.8);
    bodyWant = clamp(n * 0.68 + 1.4, 3.8, 8.2);
  }

  let noteAddMin = 0;
  let noteAddWant = 0;
  if (hasSide || hasPoints) {
    const likelyBottom =
      sidePos === "bottom" ||
      sidePos === "top" ||
      (sidePos === "auto" && (Number(wCm) || 14.0) < 18.0);
    if (likelyBottom) {
      const txtLen = String(blk?.side_text || "").trim().length;
      const lines = Math.max(1, Math.min(4, Math.ceil(Math.max(28, txtLen) / Math.max(12, ((Number(wCm) || 14.0) - 3.0) * 2.1))));
      const needH = 1.1 + lines * 0.46 + (hasPoints && !hasSide ? 0.3 : 0);
      noteAddMin = clamp(needH, 1.35, 3.2);
      noteAddWant = clamp(needH + 0.35, 1.6, 3.6);
    }
  }

  return {
    min: hdrH + bandsH + bodyMin + noteAddMin,
    want: hdrH + bandsH + bodyWant + noteAddWant,
  };
}

/**
 * Compute automatic row height ratios for `stack_v` (2 rows) and `grid_4` (2 rows)
 * using two-stage `allocMinWant`. Respects balanced visual bounds [0.28, 0.72].
 */
export function computeAutoRowRatios(blocks, lay, areaWcm = 31.3, areaHcm = 12.6, colRatios = [0.5, 0.5]) {
  if (!Array.isArray(blocks) || blocks.length < 2) return [1.0];
  if (lay === "stack_v") {
    const gap = 0.44;
    const avail = Math.max(4.0, areaHcm - gap);
    const dms = blocks.slice(0, 2).map((b) => estimateBlockHeightDemand(b, areaWcm, { hasHdr: Boolean(b?.subtitle) }));
    const hs = allocMinWant(avail, dms.map((d) => d.min), dms.map((d) => d.want));
    const r0 = clamp(hs[0] / avail, 0.34, 0.66);
    return [Math.round(r0 * 1000) / 1000, Math.round((1 - r0) * 1000) / 1000];
  }
  if (lay === "grid_4") {
    const n = Math.min(4, blocks.length);
    if (n <= 2) return [1.0];
    const gx = 0.52;
    const gy = 0.42;
    const availW = Math.max(8.0, areaWcm - gx);
    const availH = Math.max(4.0, areaHcm - gy);
    const cr = Array.isArray(colRatios) && colRatios.length >= 2 ? colRatios : [0.5, 0.5];
    const rowIds = [
      [0, 1].filter((i) => i < n),
      [2, 3].filter((i) => i < n),
    ];
    const mins = [];
    const wants = [];
    for (const ids of rowIds) {
      const hasHdr = ids.some((i) => Boolean(blocks[i]?.subtitle));
      const dms = ids.map((i) => estimateBlockHeightDemand(blocks[i], availW * cr[i % 2], { hasHdr }));
      mins.push(Math.max(...dms.map((d) => d.min)));
      wants.push(Math.max(...dms.map((d) => d.want)));
    }
    const hs = allocMinWant(availH, mins, wants);
    const r0 = clamp(hs[0] / availH, 0.36, 0.64);
    return [Math.round(r0 * 1000) / 1000, Math.round((1 - r0) * 1000) / 1000];
  }
  return [1.0];
}

/**
 * 3-state Chart Data Labels resolver (`auto` | `on` | `off`).
 * Backward compatible with legacy boolean `chart_show_labels` / `show_data_labels`.
 */
export function getChartLabelMode(blk) {
  const mode = String(blk?.data_labels_mode || "").trim().toLowerCase();
  if (mode === "on" || mode === "off" || mode === "auto") return mode;
  if (blk?.show_data_labels === false || blk?.chart_show_labels === false) return "off";
  if (blk?.show_data_labels === true || blk?.chart_show_labels === true) return "on";
  return "auto";
}

export function resolveChartLabelsOn(blk, variant, wCm, nSeries, nCats) {
  const mode = getChartLabelMode(blk);
  if (mode === "on") return true;
  if (mode === "off") return false;
  const W = Math.max(3.0, Number(wCm) || 14.0);
  const ser = Math.max(1, Number(nSeries) || 1);
  const cats = Math.max(1, Number(nCats) || 1);
  if (variant === "mat_full_line") {
    return ser <= 3 && W / cats >= 1.45;
  }
  if (variant === "mat_bar_combo" || variant === "ins_chart_points") {
    return (W * 0.78) / (cats * ser) >= 0.48;
  }
  if (variant === "ins_stacked_alert") {
    return W / cats >= 1.15 && ser <= 4;
  }
  if (variant === "chart_pct_stack") {
    return W >= 8.5;
  }
  return false;
}

/**
 * Optimal horizontal column count (1..3) for bottom/top numbered points:
 * picks the column count yielding the smallest total height while guaranteeing each card >= 4.2cm wide.
 */
export function pickHorizontalPointsGrid(points, areaWcm, fontPt = 10.4, gapCm = 0.22) {
  const pts = Array.isArray(points) ? points.filter((p) => String(p || "").trim()) : [];
  const n = pts.length;
  if (!n) return { cols: 1, rows: 0, colW: areaWcm, perRowH: 0, totalH: 0 };
  const W = Math.max(3.5, Number(areaWcm) || 10.0);
  const maxCols = Math.min(3, n);
  let best = null;
  for (let pc = maxCols; pc >= 1; pc--) {
    const colW = (W - (pc - 1) * gapCm) / pc;
    if (colW < 4.2 && pc > 1) continue;
    const rows = Math.ceil(n / pc);
    const txtW = Math.max(2.0, colW - 1.32);
    const perRowH = Math.max(
      0.72,
      ...pts.map((p) => textHeightCm(p, txtW, fontPt, 1.28) + 0.34)
    );
    const totalH = perRowH * rows + (rows - 1) * gapCm;
    if (!best || totalH < best.totalH - 0.04) {
      best = { cols: pc, rows, colW, perRowH, totalH };
    }
  }
  return best || { cols: 1, rows: n, colW: W, perRowH: 0.9, totalH: n * 0.9 + (n - 1) * gapCm };
}

/** Restrained executive side-card body font (pt) in [0.90x..1.15x] of base 10.8pt (never giant 18pt poster text). */
export function fitRestrainedSidePt(bodyText, txtWcm, availBodyHcm, basePt = 10.8) {
  const candidates = [12.4, 11.8, 11.2, basePt, 10.2, 9.6];
  const targetH = Math.max(0.8, Number(availBodyHcm) || 3.0) * 0.78;
  for (const pt of candidates) {
    if (pt > basePt * 1.15 + 0.05) continue;
    if (textHeightCm(bodyText, txtWcm, pt, 1.34) <= targetH) {
      return pt;
    }
  }
  return 9.6;
}
