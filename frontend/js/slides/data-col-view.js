/** Non-destructive Column View engine for Frontend Canvas (hide cols, sort w/ pinned summary rows, widths, aligns & edit-safe mapping). */

export const SUMMARY_ROW_PIN_RE = /^(合计|总计|小计|平均|均值|汇总|total|sum|avg)/i;

export function parseColNum(v) {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/[,，%人分元个项\s]/g, "");
  if (!t || /^[-—–/]+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function formatCellByNumFmt(val, numFormat) {
  if (val === null || val === undefined || val === "") return "";
  const s = String(val);
  if (!numFormat || numFormat === "auto") return s;
  const hasPct = s.includes("%");
  const clean = s.replace(/[,，%]/g, "").trim();
  const n = Number(clean);
  if (!Number.isFinite(n)) return s;
  if (numFormat === "int") return `${Math.round(n)}${hasPct ? "%" : ""}`;
  if (numFormat === "1dp") return `${n.toFixed(1)}${hasPct ? "%" : ""}`;
  if (numFormat === "pct") return `${n.toFixed(1)}%`;
  return s;
}

export function hasColView(blk) {
  return Boolean(
    blk &&
      ((Array.isArray(blk.hidden_cols) && blk.hidden_cols.length > 0) ||
        (blk.sort && (blk.sort.dir === "asc" || blk.sort.dir === "desc")) ||
        (Array.isArray(blk.col_widths) && blk.col_widths.length > 0) ||
        (blk.col_align && Object.keys(blk.col_align).length > 0) ||
        (blk.num_format && blk.num_format !== "auto"))
  );
}

export function normalizeColWidths(widths, ncols) {
  if (!Array.isArray(widths) || !widths.length || ncols <= 0) return null;
  const out = [];
  for (let i = 0; i < ncols; i++) {
    const v = Number(widths[i]);
    out.push(Number.isFinite(v) && v > 0 ? Math.max(0.03, v) : 1.0);
  }
  return out;
}

/**
 * Build a derived view of blk without mutating blk.headers or blk.rows.
 * Returns { viewBlk, colMap, rowMap, widths, aligns, hiddenCount } so inline editing always writes back to raw indices!
 */
export function buildColView(blk, { frozenRowMap = null } = {}) {
  const headers = Array.isArray(blk?.headers) ? blk.headers : [];
  const rows = Array.isArray(blk?.rows) ? blk.rows.filter(Array.isArray) : [];
  const ncols = headers.length;

  const identity = {
    viewBlk: blk,
    colMap: headers.map((_, i) => i),
    rowMap: rows.map((_, i) => i),
    widths: null,
    aligns: null,
    hiddenCount: 0,
  };
  if (!ncols || !hasColView(blk)) return identity;

  const hidSet = new Set(
    (blk.hidden_cols || [])
      .map(Number)
      .filter((ci) => Number.isInteger(ci) && ci >= 1 && ci < ncols)
  );
  const visCols = headers.map((_, i) => i).filter((ci) => !hidSet.has(ci));
  if (!visCols.length) visCols.push(0);

  let rowOrder = rows.map((_, i) => i);
  if (Array.isArray(frozenRowMap) && frozenRowMap.length === rows.length) {
    rowOrder = frozenRowMap.slice();
  } else if (blk.sort && (blk.sort.dir === "asc" || blk.sort.dir === "desc")) {
    const sc = Number(blk.sort.col);
    if (Number.isInteger(sc) && sc >= 0 && sc < ncols) {
      const isPin = (ri) => SUMMARY_ROW_PIN_RE.test(String(rows[ri]?.[0] || "").trim());
      const bodyIdx = rowOrder.filter((ri) => !isPin(ri));
      const pinIdx = rowOrder.filter(isPin);
      const desc = blk.sort.dir === "desc";
      if (sc === 0) {
        bodyIdx.sort((a, b) => {
          const sa = String(rows[a]?.[0] || "");
          const sb = String(rows[b]?.[0] || "");
          return desc ? sb.localeCompare(sa, "zh-CN") : sa.localeCompare(sb, "zh-CN");
        });
        rowOrder = bodyIdx.concat(pinIdx);
      } else {
        const numIdx = bodyIdx.filter((ri) => parseColNum(rows[ri]?.[sc]) !== null);
        const restIdx = bodyIdx.filter((ri) => parseColNum(rows[ri]?.[sc]) === null);
        numIdx.sort((a, b) => {
          const na = parseColNum(rows[a]?.[sc]) ?? 0;
          const nb = parseColNum(rows[b]?.[sc]) ?? 0;
          return desc ? nb - na : na - nb;
        });
        rowOrder = numIdx.concat(restIdx, pinIdx);
      }
    }
  }

  const numFmt = blk.num_format || "auto";
  const viewHeaders = visCols.map((ci) => headers[ci]);
  const viewRows = rowOrder.map((ri) =>
    visCols.map((ci, visPos) => {
      const rawVal = rows[ri]?.[ci] ?? "";
      return visPos > 0 && numFmt !== "auto" ? formatCellByNumFmt(rawVal, numFmt) : rawVal;
    })
  );

  let mappedHighlight = blk.highlight_col;
  if (mappedHighlight !== null && mappedHighlight !== undefined && mappedHighlight !== "") {
    const hi = visCols.indexOf(Number(mappedHighlight));
    mappedHighlight = hi >= 0 ? String(hi) : "";
  }

  const allWidths = normalizeColWidths(blk.col_widths, ncols);
  const visWidths = allWidths ? visCols.map((ci) => allWidths[ci]) : null;

  const colAlignObj = blk.col_align || {};
  const visAligns = visCols.map((ci) => {
    const a = colAlignObj[String(ci)];
    return a === "left" || a === "center" || a === "right" ? a : null;
  });

  const viewBlk = Object.assign({}, blk, {
    headers: viewHeaders,
    rows: viewRows,
    highlight_col: mappedHighlight,
  });

  return {
    viewBlk,
    colMap: visCols,
    rowMap: rowOrder,
    widths: visWidths,
    aligns: visAligns.some(Boolean) ? visAligns : null,
    hiddenCount: hidSet.size,
  };
}

export function resetColView(blk) {
  if (!blk) return;
  delete blk.hidden_cols;
  delete blk.sort;
  delete blk.col_widths;
  delete blk.col_align;
}

export function commitDraggedColWidths(blk, visPxList, colMap) {
  if (!blk || !Array.isArray(visPxList) || !visPxList.length) return;
  const ncols = (blk.headers || []).length;
  if (!ncols) return;
  const totPx = visPxList.reduce((a, b) => a + Math.max(12, b), 0) || 1;
  const visRatios = visPxList.map((px) => Math.max(0.04, (px / totPx) * visPxList.length));
  const cur = normalizeColWidths(blk.col_widths, ncols) || Array.from({ length: ncols }, (_, i) => (i === 0 ? 1.45 : 1.0));
  colMap.forEach((rawCi, visPos) => {
    if (rawCi >= 0 && rawCi < ncols && visRatios[visPos] !== undefined) {
      cur[rawCi] = Math.round(visRatios[visPos] * 1000) / 1000;
    }
  });
  blk.col_widths = cur;
}
