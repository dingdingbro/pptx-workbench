/** Data Studio Stage View: 22 Styles Live Preview, Non-Destructive Column View, Universal Attachments, Split Handles & Mini-Drawer. */
import { $, escapeHtml, showToast } from "../core/events.js";
import { SLIDE_H_CM, SLIDE_W_CM } from "../core/geometry.js";
import { cleanRichOrPlain } from "../core/rich-text.js";
import { markDirty, state } from "../core/store.js";
import { getGlobalTypo } from "../core/typography.js";
import { buildInteractiveBoxHtml } from "../canvas/interactive-box.js";
import { computeTableSig } from "../connectors/connector-registry.js";
import { renderLiveDiffBarHtml, renderSubBlockLiveBadgeHtml } from "../connectors/live-sync-ui.js";
import { RestJsonConnector } from "../connectors/rest-connector.js";
import { SampleConnector } from "../connectors/sample-connector.js";
import { ATT_NARROW_W, computeRowBandSync, effDataScale, extractAttFlags, getAttMainSizeCm, wrapWithAttachmentsHtml } from "./data-attachments.js";
import { buildColView, formatCellByNumFmt, hasColView } from "./data-col-view.js";
import { fitTablePt, resolveChartLabelsOn } from "./data-layout-math.js";
import {
  COL_GEOM_VARIANTS,
  DATA_STYLES,
  INLINE_TABLE_VARIANTS,
  autoPickBestStyle,
  detectKeyCol,
  isLowerBetterHeader,
  isPctColumn,
  selectChartCols,
  toMetricNum,
} from "./data-profile.js";
import {
  buildMultiGridStyle,
  getActiveDataBlock,
  getGridRowRatios,
  getSlideBlocks,
  getSplitRatios,
  isDataAnnotEmpty,
  isMultiBlockSlide,
  resolveSplitLayout,
  syncPrimaryFromSubBlock0,
  syncSingleExplanationBar,
} from "./multi-block.js";

const MAX_SHOW_ROWS = 14;
const MAX_SHOW_COLS = 12;
const TASK_STATUS_RE = /(已完成|已闭环|已达成|完成|进行中|推进中|稳步推进|未开始|待启动|待执行|延期|逾期|滞后|暂停|预警|关闭|已关闭)/;

function _isDataAnnotActiveOnStage(slide, isPresent = false) {
  const dock = slide.annot_dock || "bottom";
  if (dock === "none") return { visible: false, tb: null, ghost: false };
  const tb = (slide.extra_textboxes || []).find((t) => t && (t.id === "data_annot" || t.role === "data_annot")) || null;
  if (!tb) return { visible: false, tb: null, ghost: !isPresent };
  const empty = isDataAnnotEmpty(tb);
  if (!empty) return { visible: true, tb, ghost: false };
  const active = !isPresent && (state.selBoxId === `etb:${tb.id}` || Boolean(tb._ghostExpanded));
  return { visible: active, tb, ghost: !isPresent && !active };
}

function _computeMainRectPct(slide, isPresent = false) {
  const ov = slide.box_overrides?.main_block;
  const dock = slide.annot_dock || "bottom";
  const annotInfo = _isDataAnnotActiveOnStage(slide, isPresent);
  const topPct = slide.hide_header || (slide.hide_title && slide.hide_subtitle) ? 7.6 : slide.hide_subtitle || slide.hide_title ? 13.0 : 18.2;
  const botLimit = annotInfo.ghost ? 91.2 : 93.0;
  let def = { x: 3.8, y: topPct, w: 92.4, h: botLimit - topPct };
  if (annotInfo.visible && annotInfo.tb) {
    const tb = annotInfo.tb;
    if (dock === "bottom") {
      const ay = Number(tb.y) || 76.2;
      def = { x: 3.8, y: topPct, w: 92.4, h: Math.max(28, ay - topPct - 1.6) };
    } else if (dock === "right") {
      const ax = Number(tb.x) || 68.0;
      def = { x: 3.8, y: topPct, w: Math.max(40, ax - 3.8 - 1.6), h: 93.0 - topPct };
    } else if (dock === "top") {
      const aBot = (Number(tb.y) || topPct) + (Number(tb.h) || 15.2);
      def = { x: 3.8, y: aBot + 1.6, w: 92.4, h: Math.max(28, 93.0 - aBot - 1.6) };
    }
  }
  if (ov && typeof ov === "object") {
    return Object.assign({}, def, ov);
  }
  return def;
}

function _buildSummaryRow(headers, rows, mode) {
  if (mode !== "sum" && mode !== "avg") return null;
  return headers.map((h, ci) => {
    if (ci === 0) return mode === "avg" ? "均值" : "合计";
    const vals = rows.map((r) => toMetricNum(r?.[ci])).filter((v) => v !== null);
    if (!vals.length) return "—";
    const isRate = isPctColumn(headers, rows, ci) || /分/.test(String(h || ""));
    const res = mode === "avg" || isRate ? vals.reduce((a, b) => a + b, 0) / vals.length : vals.reduce((a, b) => a + b, 0);
    const hasPct = rows.some((r) => String(r?.[ci] || "").includes("%")) || /[率%]/.test(String(h || ""));
    return hasPct ? `${res.toFixed(1)}%` : `${Number(res.toFixed(1))}`;
  });
}

function _heatColor(val, minV, maxV, lowerBetter) {
  if (val === null) return "";
  const ratio = maxV > minV ? (val - minV) / (maxV - minV) : 0.5;
  const good = lowerBetter ? 1 - ratio : ratio;
  if (good >= 0.7) return "background:#dcfce7;color:#166534;font-weight:700;";
  if (good <= 0.3) return "background:#fee2e2;color:#991b1b;font-weight:700;";
  return "background:#fef9c3;color:#854d0e;";
}

function _splitTwoTierHeader(h) {
  const t = String(h || "").trim();
  for (const sep of ["\n", "-", "－", "—", "·", "/", "｜", "|"]) {
    const idx = t.indexOf(sep);
    if (idx > 0 && t.slice(idx + 1).trim()) {
      return [t.slice(0, idx).trim(), t.slice(idx + 1).trim()];
    }
  }
  return [null, t];
}

function _taskStatusBadge(txt) {
  const s = String(txt || "");
  if (/延期|逾期|滞后|暂停|预警|阻塞/.test(s)) return ["●", "#dc2626"];
  if (/未开始|待启动|待执行/.test(s)) return ["○", "#64748b"];
  if (/进行|推进/.test(s)) return ["●", "var(--theme-primary)"];
  if (/已完成|已闭环|已达成|完成|关闭/.test(s)) return ["●", "#0f7a4a"];
  return ["", "var(--text)"];
}

function _renderTableStyle(rawBlk, viewInfo, blkIdx, variant, ctx, mainWcm = 30.0, mainHcm = 12.0, rowSync = null) {
  const { viewBlk, colMap, rowMap, widths, aligns } = viewInfo;
  const headers = (viewBlk.headers || []).slice(0, MAX_SHOW_COLS);
  const ncols = headers.length;
  const capRows = variant === "tbl_two_tier" ? 13 : variant === "prog_task_table" || variant === "tbl_inline_bars" ? 12 : MAX_SHOW_ROWS;
  const rows = (viewBlk.rows || []).slice(0, capRows);
  const keyCol = detectKeyCol(headers, rows, viewBlk);
  const charcoal = state.draft?.theme?.mood === "charcoal_executive";
  const scaleF = effDataScale(mainWcm, mainHcm);
  const hasSummary = rows.length >= 2 && (rawBlk.summary_mode === "sum" || rawBlk.summary_mode === "avg");
  const hasK3Builtin = variant === "kpi_rank_table" && !rawBlk.hide_builtin_box && !(rawBlk.attachments || rawBlk.att);
  const fit = fitTablePt(headers, rows, mainWcm, mainHcm, {
    variant,
    hasSummary,
    colWidths: widths,
    hasBuiltinBox: hasK3Builtin && mainWcm >= ATT_NARROW_W,
    keyCol,
  });
  const syncedAutoPt = !rawBlk.table_font_pt && rowSync?.syncTablePt ? Math.min(fit.pt, rowSync.syncTablePt) : fit.pt;
  const fontPt = Number(rawBlk.table_font_pt) ? Number(rawBlk.table_font_pt) * Math.max(0.76, scaleF) : syncedAutoPt;
  const rowCountTotal = (variant === "tbl_two_tier" ? 2 : 1) + rows.length + (hasSummary ? 1 : 0);
  const perRowHcm = mainHcm / Math.max(1, rowCountTotal);
  const pxRaw = Math.max(7.5, Math.round(fontPt * ctx.scalePx * 1.04));
  const rowPxBudget = (mainHcm * 28.3465 * ctx.scalePx - 4) / Math.max(1, rowCountTotal);
  const px = rowPxBudget < pxRaw * 1.24 + 3 ? Math.max(7, Math.floor((rowPxBudget - 3) / 1.22)) : pxRaw;
  const padVpx = Math.max(0.5, Math.min(6, (rowPxBudget - px * 1.24 - 2.2) / 2));
  // Expand rows generously when comfortable (up to ~1.72cm/row for 4~6 rows, ~1.58cm/row for 2~3 rows) so tables fill cleanly without dead bottom void!
  const maxComfortRowH = rows.length <= 3 ? 1.58 : rows.length <= 6 ? 1.72 : 1.45;
  const fillH = perRowHcm <= maxComfortRowH;
  const denseCls = fit.dense || padVpx <= 1.8 || rows.length > 9 ? " is-dense" : padVpx <= 3.8 ? " is-compact" : "";
  const alignMode = rawBlk.table_align || "auto";
  const isEd = !ctx.isPresent && !ctx.isThumb;
  const canColGeom = COL_GEOM_VARIANTS.has(variant);

  const colNums = headers.map((_, ci) => rows.map((r) => toMetricNum(r?.[ci])).filter((v) => v !== null));
  const colMax = colNums.map((arr) => (arr.length ? Math.max(...arr, 1) : 1));
  const colMin = colNums.map((arr) => (arr.length ? Math.min(...arr) : 0));

  const sumRow = rows.length >= 2 ? _buildSummaryRow(headers, rows, rawBlk.summary_mode || "none") : null;

  const cellAlign = (visCi, v) => {
    if (aligns && aligns[visCi]) return aligns[visCi];
    if (alignMode !== "auto") return alignMode;
    if (visCi === 0) return "left";
    return variant === "tbl_three_line" && toMetricNum(v) !== null ? "right" : "center";
  };

  const isColSel = (visCi) =>
    !ctx.isPresent &&
    !ctx.isThumb &&
    state.selDataCol &&
    state.selDataCol.blockIdx === blkIdx &&
    state.selDataCol.rawCol === colMap[visCi];

  const colGroupHtml =
    canColGeom && widths && widths.length >= ncols
      ? (() => {
          const sliceW = widths.slice(0, ncols);
          const sumW = sliceW.reduce((a, b) => a + b, 0) || 1;
          return `<colgroup>${sliceW.map((w) => `<col style="width:${((w / sumW) * 100).toFixed(2)}%" />`).join("")}</colgroup>`;
        })()
      : "";

  const colHandleHtml = (visCi) => {
    if (!isEd || !canColGeom) return "";
    const rawCi = colMap[visCi];
    const sortDir = rawBlk.sort && Number(rawBlk.sort.col) === rawCi ? rawBlk.sort.dir : "";
    const sortMark = sortDir === "desc" ? " ↓" : sortDir === "asc" ? " ↑" : "";
    const sel = isColSel(visCi);
    return `<span class="ds-col-pill${sel ? " is-on" : ""}${sortDir ? " is-sorted" : ""}" data-col-pick="${blkIdx}:${rawCi}" title="单击选中此列（聚焦 / 排序 / 隐藏 / 对齐）">▾${sortMark}</span>` +
      (visCi < ncols - 1 ? `<span class="ds-col-resizer" data-col-resize="${blkIdx}:${visCi}" title="左右拖动调整列宽"></span>` : "");
  };

  // T5: Two-Tier Grouped Header Table
  if (variant === "tbl_two_tier") {
    const parts = headers.map(_splitTwoTierHeader);
    let groups = [null].concat(parts.slice(1).map((p) => p[0]));
    const subs = parts.map((p) => p[1]);
    if (!groups.slice(1).some(Boolean) && ncols > 1) {
      groups = [null].concat(Array(ncols - 1).fill("核心指标组"));
    }
    let r1 = "";
    let r2 = "";
    for (let ci = 0; ci < ncols; ) {
      const g = groups[ci];
      const rawCi = colMap[ci];
      if (g === null) {
        r1 += `<th rowspan="2" class="${isColSel(ci) ? "is-col-sel" : ""}" style="text-align:${cellAlign(ci, subs[ci])};border-bottom:2px solid var(--theme-primary)">
          <span ${isEd ? `contenteditable="true" data-ds-cell="h:${blkIdx}:${rawCi}"` : ""}>${escapeHtml(subs[ci])}</span>${colHandleHtml(ci)}
        </th>`;
        ci += 1;
        continue;
      }
      let cj = ci;
      while (cj + 1 < ncols && groups[cj + 1] === g) cj += 1;
      r1 += `<th colspan="${cj - ci + 1}" style="text-align:center;background:var(--theme-tint);color:var(--pri-deep);border-bottom:1px solid var(--line)">${escapeHtml(g)}</th>`;
      for (let k = ci; k <= cj; k++) {
        const rk = colMap[k];
        r2 += `<th class="${isColSel(k) ? "is-col-sel" : ""}" style="text-align:${cellAlign(k, subs[k])};border-bottom:2px solid var(--theme-primary)">
          <span ${isEd ? `contenteditable="true" data-ds-cell="h:${blkIdx}:${rk}"` : ""}>${escapeHtml(subs[k])}</span>${colHandleHtml(k)}
        </th>`;
      }
      ci = cj + 1;
    }
    const bodyHtml = rows
      .map((r, visRi) => {
        const rawRi = rowMap[visRi] ?? visRi;
        const tds = headers
          .map((_, ci) => {
            const rawCi = colMap[ci];
            const val = r?.[ci] ?? "";
            const isK = ci === keyCol;
            const numCls = ci > 0 && toMetricNum(val) !== null && String(val).length <= 12 ? " is-num-cell" : "";
            return `<td class="${isK ? "is-focus-col" : ""}${isColSel(ci) ? " is-col-sel" : ""}${numCls}" style="text-align:${cellAlign(ci, val)};font-weight:${ci === 0 || isK ? 700 : 400}" ${
              isEd ? `contenteditable="true" data-ds-cell="r:${blkIdx}:${rawRi}:${rawCi}"` : ""
            }>${escapeHtml(val)}</td>`;
          })
          .join("");
        return `<tr>${tds}</tr>`;
      })
      .join("");
    const sumHtml = sumRow
      ? `<tr class="is-sum">${sumRow.map((v, ci) => `<td class="${ci > 0 ? "is-num-cell" : ""}" style="text-align:${cellAlign(ci, v)}">${escapeHtml(v)}</td>`).join("")}</tr>`
      : "";
    return `<div class="ds-tbl-wrap"><table class="ds-tbl is-two-tier${widths ? " is-fixed-cols" : ""}${denseCls}${fillH ? " is-fill-h" : ""}" data-tbl-blk="${blkIdx}" style="font-size:${px}px;--tbl-pad-v:${padVpx.toFixed(1)}px">${colGroupHtml}<thead><tr>${r1}</tr><tr>${r2}</tr></thead><tbody>${bodyHtml}${sumHtml}</tbody></table></div>`;
  }

  // P5: Task Progress Table
  let statusCol = -1;
  let pctCol = -1;
  if (variant === "prog_task_table") {
    for (let c = 1; c < ncols; c++) {
      if (statusCol < 0 && rows.filter((r) => TASK_STATUS_RE.test(String(r?.[c] || ""))).length >= Math.max(1, Math.floor(rows.length / 2))) {
        statusCol = c;
      }
      if (pctCol < 0 && (/进度|完成度|完成率|达成率|%/.test(String(headers[c] || "")) || rows.some((r) => String(r?.[c] || "").includes("%")))) {
        pctCol = c;
      }
    }
  }

  let showRows = rows.map((r, visRi) => ({ r, rawRi: rowMap[visRi] ?? visRi }));
  if (variant === "kpi_rank_table" && !(rawBlk.sort && rawBlk.sort.dir)) {
    const lb = isLowerBetterHeader(headers[keyCol]);
    showRows.sort((a, b) => {
      const av = toMetricNum(a.r?.[keyCol]) ?? -1e9;
      const bv = toMetricNum(b.r?.[keyCol]) ?? -1e9;
      return lb ? av - bv : bv - av;
    });
  }

  const ths = headers
    .map((h, ci) => {
      const rawCi = colMap[ci];
      const focus = variant === "tbl_focus_col" && ci === keyCol;
      const nowrapCls = String(h || "").trim().length <= 5 ? " is-nowrap-th" : "";
      return `<th class="${focus ? "is-focus-col" : ""}${isColSel(ci) ? " is-col-sel" : ""}${nowrapCls}" style="text-align:${cellAlign(ci, h)}">
        <span ${isEd ? `contenteditable="true" data-ds-cell="h:${blkIdx}:${rawCi}"` : ""}>${escapeHtml(h)}${focus ? " ★" : ""}</span>${colHandleHtml(ci)}
      </th>`;
    })
    .join("");

  const trs = showRows
    .map(({ r, rawRi }, dispIdx) => {
      const tds = headers
        .map((h, ci) => {
          const rawCi = colMap[ci];
          const val = r?.[ci] ?? "";
          const focus = variant === "tbl_focus_col" && ci === keyCol;
          let extraStyle = `text-align:${cellAlign(ci, val)};`;
          let barHtml = "";
          let prefixHtml = "";

          if (variant === "mat_heat_table" && ci >= 1) {
            extraStyle += _heatColor(toMetricNum(val), colMin[ci], colMax[ci], isLowerBetterHeader(h));
          } else if (variant === "prog_task_table") {
            if (ci === statusCol && val) {
              const [dot, sc] = _taskStatusBadge(val);
              extraStyle += `color:${sc};font-weight:700;`;
              if (dot && !String(val).startsWith("●") && !String(val).startsWith("○")) {
                prefixHtml = `<span style="margin-right:3px">${dot}</span>`;
              }
            } else if (ci === pctCol && val) {
              extraStyle += "color:var(--pri-deep);font-weight:700;";
            }
          }
          if (variant === "tbl_inline_bars" && ci === keyCol) {
            const nv = toMetricNum(val);
            const pct = nv !== null ? Math.max(4, Math.min(96, (nv / (colMax[ci] || 1)) * 92)) : 0;
            barHtml = `<span class="ds-inline-bar-bg" style="width:${pct.toFixed(1)}%"></span>`;
          }
          if (variant === "kpi_rank_table" && ci === 0) {
            prefixHtml = `<span class="ds-rank-badge${dispIdx < 3 ? " is-top" : ""}" style="margin-right:4px">${dispIdx + 1}</span>`;
          }

          const numCls =
            (ci > 0 && toMetricNum(val) !== null && String(val).length <= 12) ||
            (variant === "prog_task_table" && (ci === statusCol || ci === pctCol))
              ? " is-num-cell"
              : "";
          return `<td class="${focus ? "is-focus-col" : ""}${barHtml ? " ds-inline-bar-cell" : ""}${isColSel(ci) ? " is-col-sel" : ""}${numCls}" style="${extraStyle}" ${
            isEd ? `contenteditable="true" data-ds-cell="r:${blkIdx}:${rawRi}:${rawCi}"` : ""
          }>${prefixHtml}${escapeHtml(val)}${barHtml}</td>`;
        })
        .join("");
      return `<tr class="${dispIdx % 2 === 1 && variant !== "tbl_three_line" ? "is-alt" : ""}">${tds}</tr>`;
    })
    .join("");

  const sumHtml = sumRow
    ? `<tr class="is-sum">${sumRow.map((v, ci) => `<td class="${isColSel(ci) ? "is-col-sel" : ""}" style="text-align:${cellAlign(ci, v)}">${escapeHtml(v)}</td>`).join("")}</tr>`
    : "";

  const rightAnchorForK3 =
    variant === "kpi_rank_table" && !rawBlk.hide_builtin_box && !(rawBlk.attachments || rawBlk.att)
      ? (() => {
          const vals = rows.map((r) => toMetricNum(r?.[keyCol])).filter((v) => v !== null);
          const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
          const isP = isPctColumn(headers, rows, keyCol);
          return `<div class="ds-k3-side">
            <div class="ds-kpi-card is-hero" style="padding:10px">
              <div class="ds-kpi-lbl">${escapeHtml(headers[keyCol] || "核心指标")}${isP ? "均值" : "汇总"}</div>
              <div class="ds-kpi-val" style="font-size:22px">${isP ? `${avg.toFixed(1)}%` : avg.toFixed(1)}</div>
              <div class="ds-kpi-sub">涵盖 ${rows.length} 个统计维度</div>
            </div>
            <div class="ds-kb-col" style="flex:1;justify-content:center">
              <strong style="font-size:11.5px;color:var(--pri-deep)">${escapeHtml(rawBlk.side_title || "核心解读与跟进")}</strong>
              <span style="font-size:10.5px;color:var(--muted);line-height:1.35">${escapeHtml((rawBlk.points && rawBlk.points[0]) || "聚焦标杆经验复制，落后单元建立月度追踪闭环。")}</span>
            </div>
          </div>`;
        })()
      : "";

  const tblWrap = `<div class="ds-tbl-wrap"><table class="ds-tbl${charcoal ? " is-charcoal" : ""}${widths ? " is-fixed-cols" : ""}${denseCls}${fillH ? " is-fill-h" : ""}" data-tbl-blk="${blkIdx}" style="font-size:${px}px;--tbl-pad-v:${padVpx.toFixed(1)}px">${colGroupHtml}<thead><tr>${ths}</tr></thead><tbody>${trs}${sumHtml}</tbody></table></div>`;
  if (rightAnchorForK3) {
    if (mainWcm < ATT_NARROW_W) {
      const vals = rows.map((r) => toMetricNum(r?.[keyCol])).filter((v) => v !== null);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const isP = isPctColumn(headers, rows, keyCol);
      const avgTxt = isP ? `${avg.toFixed(1)}%` : avg.toFixed(1);
      const noteTxt = (rawBlk.points && rawBlk.points[0]) || "聚焦标杆经验复制，落后单元建立月度追踪闭环。";
      return `<div style="display:grid;grid-template-rows:1fr auto;gap:6px;width:100%;height:100%;min-height:0">
        ${tblWrap}
        <div class="ds-att-card is-side is-dock-bottom" style="cursor:default">
          <span class="ds-att-side-badge" style="font-size:${Math.max(8.5, Math.round(9.5 * ctx.scalePx * scaleF))}px">${escapeHtml(headers[keyCol] || "均值")} ${escapeHtml(avgTxt)}</span>
          <span style="font-size:${Math.max(8.5, Math.round(10.5 * ctx.scalePx * scaleF))}px;color:var(--text);line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(noteTxt)}</span>
        </div>
      </div>`;
    }
    return `<div style="display:grid;grid-template-columns:67% 1fr;gap:10px;width:100%;height:100%;min-height:0">${tblWrap}${rightAnchorForK3}</div>`;
  }
  return tblWrap;
}

function _renderDerivedTableStyle(rawBlk, viewBlk, variant, ctx, mainWcm = 30.0, mainHcm = 12.0, rowSync = null) {
  const headers = viewBlk.headers || [];
  const rows = viewBlk.rows || [];
  const scaleF = effDataScale(mainWcm, mainHcm);
  const keyColForFit = detectKeyCol(headers, rows, viewBlk);
  const fit = fitTablePt(headers, rows, mainWcm, mainHcm, { variant, keyCol: keyColForFit });
  const syncedAutoPt = !rawBlk.table_font_pt && rowSync?.syncTablePt ? Math.min(fit.pt, rowSync.syncTablePt) : fit.pt;
  const rowCountTotal = 1 + Math.min(rows.length, 12);
  const perRowHcm = mainHcm / Math.max(1, rowCountTotal);
  const basePt = Number(rawBlk.table_font_pt) ? Number(rawBlk.table_font_pt) * Math.max(0.76, scaleF) : syncedAutoPt;
  const pxRaw = Math.max(7.5, Math.round(basePt * ctx.scalePx * 1.04));
  const rowPxBudget = (mainHcm * 28.3465 * ctx.scalePx - 4) / Math.max(1, rowCountTotal);
  const px = rowPxBudget < pxRaw * 1.24 + 3 ? Math.max(7, Math.floor((rowPxBudget - 3) / 1.22)) : pxRaw;
  const padVpx = Math.max(0.5, Math.min(6, (rowPxBudget - px * 1.24 - 2.2) / 2));
  const maxComfortRowH = rows.length <= 3 ? 1.58 : rows.length <= 6 ? 1.72 : 1.45;
  const fillH = perRowHcm <= maxComfortRowH;
  const denseCls = fit.dense || padVpx <= 1.8 ? " is-dense" : padVpx <= 3.8 ? " is-compact" : "";
  const alignMode = rawBlk.table_align || "auto";
  const cellAl = (def) => (alignMode !== "auto" ? alignMode : def);

  // K5: Period-over-Period Delta Leaderboard
  if (variant === "kpi_delta_rank") {
    const nums = selectChartCols(headers, rows, { allowMixedPct: true, maxCols: 20 });
    if (nums.length < 2) {
      return _renderTableStyle(rawBlk, { viewBlk, colMap: headers.map((_, i) => i), rowMap: rows.map((_, i) => i) }, 0, "tbl_three_line", ctx, mainWcm, mainHcm);
    }
    const cc = nums[nums.length - 1];
    const currPct = isPctColumn(headers, rows, cc);
    const same = nums.slice(0, -1).filter((c) => isPctColumn(headers, rows, c) === currPct);
    const pc = same.length ? same[same.length - 1] : nums[nums.length - 2];
    const lowerBetter = isLowerBetterHeader(headers[cc]);

    const items = rows
      .map((r) => {
        const pv = toMetricNum(r?.[pc]);
        const cv = toMetricNum(r?.[cc]);
        return {
          name: r?.[0] || "—",
          prev: r?.[pc] ?? "—",
          curr: r?.[cc] ?? "—",
          delta: pv !== null && cv !== null ? cv - pv : null,
        };
      })
      .sort((a, b) => (a.delta === null) - (b.delta === null) || (lowerBetter ? (a.delta || 0) - (b.delta || 0) : (b.delta || 0) - (a.delta || 0)))
      .slice(0, 10);

    const trs = items
      .map((it, i) => {
        let dTxt = "—";
        let dCol = "var(--muted)";
        if (it.delta !== null) {
          if (Math.abs(it.delta) < 1e-9) {
            dTxt = "持平";
          } else {
            const good = lowerBetter ? it.delta < 0 : it.delta > 0;
            dTxt = `${it.delta > 0 ? "▲" : "▼"} ${Math.abs(it.delta).toFixed(1)}`;
            dCol = good ? "#0f7a4a" : "#dc2626";
          }
        }
        return `<tr>
          <td class="is-num-cell" style="text-align:${cellAl("left")};font-weight:700;color:${i === 0 ? "var(--pri-deep)" : "var(--text)"}">${String(i + 1).padStart(2, "0")}</td>
          <td style="text-align:${cellAl("left")};font-weight:700">${escapeHtml(it.name)}</td>
          <td class="is-num-cell" style="text-align:${cellAl("center")}">${escapeHtml(it.prev)}</td>
          <td class="is-num-cell" style="text-align:${cellAl("center")};font-weight:700">${escapeHtml(it.curr)}</td>
          <td class="is-num-cell" style="text-align:${cellAl("center")};font-weight:700;color:${dCol}">${escapeHtml(dTxt)}</td>
        </tr>`;
      })
      .join("");

    return `<div class="ds-tbl-wrap"><table class="ds-tbl is-fixed-cols${denseCls}${fillH ? " is-fill-h" : ""}" style="font-size:${px}px;--tbl-pad-v:${padVpx.toFixed(1)}px">
      <colgroup><col style="width:10%"/><col style="width:28%"/><col style="width:19%"/><col style="width:19%"/><col style="width:24%"/></colgroup>
      <thead><tr>
        <th class="is-nowrap-th" style="text-align:${cellAl("left")}">名次</th>
        <th class="is-nowrap-th" style="text-align:${cellAl("left")}">${escapeHtml(headers[0] || "单位")}</th>
        <th class="is-nowrap-th" style="text-align:${cellAl("center")}">${escapeHtml(headers[pc])}</th>
        <th class="is-nowrap-th" style="text-align:${cellAl("center")}">${escapeHtml(headers[cc])}</th>
        <th class="is-nowrap-th" style="text-align:${cellAl("center")}">环比变化</th>
      </tr></thead>
      <tbody>${trs}</tbody>
    </table></div>`;
  }

  // P6: Target Traffic-Light Judgment Table
  const keyCol = detectKeyCol(headers, rows, viewBlk);
  const targetVal = Number(rawBlk.target_value) || 90;
  const lowerBetter = isLowerBetterHeader(headers[keyCol]);
  const isPct = isPctColumn(headers, rows, keyCol);
  const suf = isPct ? "%" : "";
  const labMap = {
    ok: ["● 达标", "#0f7a4a"],
    warn: ["● 临界", "var(--theme-primary)"],
    bad: ["● 未达标", "#dc2626"],
    na: ["—", "var(--muted)"],
  };

  const trs = rows
    .slice(0, 12)
    .map((r) => {
      const v = toMetricNum(r?.[keyCol]);
      const gap = v === null ? null : lowerBetter ? targetVal - v : v - targetVal;
      const st = gap === null ? "na" : gap >= 0 ? "ok" : Math.abs(gap) <= Math.max(1, Math.abs(targetVal) * 0.05) ? "warn" : "bad";
      const [stLbl, stCol] = labMap[st];
      const gapTxt = gap === null ? "—" : `${gap >= 0 ? "+" : "−"}${Math.abs(gap).toFixed(1)}`;
      return `<tr>
        <td style="text-align:${cellAl("left")};font-weight:700">${escapeHtml(r?.[0] || "—")}</td>
        <td class="is-num-cell" style="text-align:${cellAl("center")};font-weight:700;color:var(--pri-deep)">${escapeHtml(r?.[keyCol] ?? "—")}</td>
        <td class="is-num-cell" style="text-align:${cellAl("center")}">${targetVal.toFixed(1)}${suf}</td>
        <td class="is-num-cell" style="text-align:${cellAl("center")};font-weight:600;color:${st === "na" ? "var(--muted)" : stCol}">${gapTxt}</td>
        <td class="is-num-cell" style="text-align:${cellAl("center")};font-weight:700;color:${stCol}">${stLbl}</td>
      </tr>`;
    })
    .join("");

  return `<div class="ds-tbl-wrap"><table class="ds-tbl is-fixed-cols${denseCls}${fillH ? " is-fill-h" : ""}" style="font-size:${px}px;--tbl-pad-v:${padVpx.toFixed(1)}px">
    <colgroup><col style="width:22%"/><col style="width:19%"/><col style="width:17%"/><col style="width:17%"/><col style="width:25%"/></colgroup>
    <thead><tr>
      <th class="is-nowrap-th" style="text-align:${cellAl("left")}">${escapeHtml(headers[0] || "单位")}</th>
      <th class="is-nowrap-th" style="text-align:${cellAl("center")}">${escapeHtml(headers[keyCol] || "实际")}</th>
      <th class="is-nowrap-th" style="text-align:${cellAl("center")}">目标</th>
      <th class="is-nowrap-th" style="text-align:${cellAl("center")}">差距</th>
      <th class="is-nowrap-th" style="text-align:${cellAl("center")}">达标状态</th>
    </tr></thead>
    <tbody>${trs}</tbody>
  </table></div>`;
}

function _renderKpiOrProgressStyle(rawBlk, viewBlk, variant, mainWcm = 30.0, mainHcm = 12.0, ctx = { scalePx: 1 }) {
  const headers = viewBlk.headers || [];
  const rows = viewBlk.rows || [];
  const keyCol = detectKeyCol(headers, rows, viewBlk);
  const keyName = headers[keyCol] || "核心指标";
  const lowerBetter = isLowerBetterHeader(keyName);
  const targetVal = Number(rawBlk.target_value) || 90;
  const scaleF = effDataScale(mainWcm, mainHcm);
  const sPx = ctx?.scalePx || 1;
  const fs = (pt) => `${Math.max(8, Math.round(pt * sPx * scaleF * 1.06))}px`;

  const items = rows.map((r, i) => ({
    name: String(r?.[0] || `项目 ${i + 1}`),
    raw: String(r?.[keyCol] ?? "—"),
    num: toMetricNum(r?.[keyCol]) ?? 0,
    sub: headers.length > 2 ? `${headers[1]}: ${r?.[1] ?? "—"}` : keyName,
    row: r,
  }));
  const maxV = Math.max(1, ...items.map((x) => Math.abs(x.num)));
  const isPct = isPctColumn(headers, rows, keyCol);
  const avg = items.length ? items.reduce((a, b) => a + b.num, 0) / items.length : 0;

  if (variant === "kpi_cards") {
    const shown = items.slice(0, 6);
    const cols =
      shown.length >= 4 && mainWcm / shown.length < 4.5
        ? Math.ceil(shown.length / 2)
        : Math.min(6, Math.max(2, shown.length));
    const isComp = mainWcm < 18.5 || cols < shown.length;
    return `<div class="ds-kpi-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${isComp ? 6 : 10}px">
      ${shown
        .map(
          (it, idx) => `<div class="ds-kpi-card${idx === 0 ? " is-hero" : ""}${isComp ? " is-compact" : ""}"${rawBlk.hide_frame ? ' style="border:none;box-shadow:none"' : ""}>
            <div class="ds-kpi-lbl" style="font-size:${fs(10.5)}">${escapeHtml(it.name)}</div>
            <div class="ds-kpi-val" style="font-size:${fs(idx === 0 ? (isComp ? 20 : 26) : (isComp ? 17 : 22))}">${escapeHtml(it.raw)}</div>
            <div class="ds-kpi-sub" style="font-size:${fs(9.5)}">${escapeHtml(keyName)} · ${escapeHtml(it.sub)}</div>
          </div>`
        )
        .join("")}
    </div>`;
  }

  if (variant === "kpi_hero_rank") {
    const sorted = items.slice().sort((a, b) => (lowerBetter ? a.num - b.num : b.num - a.num));
    const hero = sorted[0] || { name: "综合均值", raw: isPct ? `${avg.toFixed(1)}%` : avg.toFixed(1), sub: keyName };
    const stacked = mainWcm < 16.5;
    const isComp = stacked || mainHcm < 9.0 || sorted.length > 6;
    const heroHtml = stacked
      ? `<div class="ds-kpi-card is-hero-clean is-compact" style="flex-direction:row;align-items:center;justify-content:space-between;gap:8px${rawBlk.hide_frame ? ";border:none" : ""}">
          <div style="min-width:0">
            <div class="ds-kpi-lbl" style="font-size:${fs(10)}">TOP 1 · ${escapeHtml(keyName)}</div>
            <div class="ds-kpi-sub" style="font-size:${fs(9.5)}">${escapeHtml(hero.name)} · 均值 ${isPct ? avg.toFixed(1) + "%" : avg.toFixed(1)}</div>
          </div>
          <div class="ds-kpi-val" style="font-size:${fs(22)};margin:0">${escapeHtml(hero.raw)}</div>
        </div>`
      : `<div class="ds-kpi-card is-hero-clean"${rawBlk.hide_frame ? ' style="border:none"' : ""}>
          <div class="ds-kpi-lbl" style="font-size:${fs(11)}">TOP 1 · ${escapeHtml(keyName)}</div>
          <div class="ds-kpi-val" style="font-size:${fs(26)}">${escapeHtml(hero.raw)}</div>
          <div class="ds-kpi-sub" style="font-size:${fs(10)}">${escapeHtml(hero.name)} · 均值 ${isPct ? avg.toFixed(1) + "%" : avg.toFixed(1)}</div>
        </div>`;
    return `<div class="ds-split-2${stacked ? " is-stacked" : ""}">
      ${heroHtml}
      <div class="ds-rank-list${isComp ? " is-compact" : ""}">
        ${sorted
          .slice(0, 8)
          .map(
            (it, i) => `<div class="ds-rank-row" style="font-size:${fs(10.5)}">
              <span class="ds-rank-badge${i === 0 ? " is-top" : ""}">${String(i + 1).padStart(2, "0")}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
              <div class="ds-bar-track" style="height:${isComp ? 8 : 10}px"><div class="ds-bar-fill" style="width:${Math.max(5, Math.min(100, (Math.abs(it.num) / maxV) * 100)).toFixed(1)}%;background:${i === 0 ? "var(--theme-primary)" : "#94a3b8"}"></div></div>
              <strong style="text-align:right;white-space:nowrap;color:${i === 0 ? "var(--pri-deep)" : "var(--text)"}">${escapeHtml(it.raw)}</strong>
            </div>`
          )
          .join("")}
      </div>
    </div>`;
  }

  if (variant === "kpi_capsule_rank" || variant === "prog_bars_card" || variant === "prog_target_bar") {
    const sorted = items.slice().sort((a, b) => (lowerBetter ? a.num - b.num : b.num - a.num));
    const scaleMax = isPct && maxV <= 25 ? Math.max(maxV * 1.25, 1) : isPct ? Math.max(100, maxV) : maxV;
    const tPos = variant === "prog_target_bar" ? Math.min(96, Math.max(4, (targetVal / scaleMax) * 100)) : null;
    const isComp = mainWcm < 18.0 || mainHcm < 8.5 || sorted.length > 6;
    const barH = isComp ? (variant === "kpi_capsule_rank" ? 10 : 8) : variant === "kpi_capsule_rank" ? 13 : 10;
    return `<div class="ds-rank-list${isComp ? " is-compact" : ""}" style="height:100%">
      <div style="display:flex;justify-content:space-between;gap:6px;font-size:${fs(10.5)};font-weight:800;color:var(--muted);margin-bottom:1px">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(keyName)}${variant === "prog_target_bar" ? `（目标 ${targetVal}${isPct ? "%" : ""}）` : ""}</span>
        <span style="white-space:nowrap">均值：${isPct ? avg.toFixed(1) + "%" : avg.toFixed(1)}</span>
      </div>
      ${sorted
        .slice(0, 8)
        .map(
          (it, i) => `<div class="ds-rank-row" style="font-size:${fs(10.5)}">
            <span class="ds-rank-badge${i < 3 ? " is-top" : ""}">${i + 1}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
            <div class="ds-bar-track" style="height:${barH}px">
              <div class="ds-bar-fill" style="width:${Math.max(4, Math.min(100, (Math.abs(it.num) / scaleMax) * 100)).toFixed(1)}%"></div>
              ${tPos !== null ? `<span class="ds-target-line" style="left:${tPos.toFixed(1)}%"></span>` : ""}
            </div>
            <strong style="text-align:right;white-space:nowrap;color:var(--pri-deep)">${escapeHtml(it.raw)}</strong>
          </div>`
        )
        .join("")}
    </div>`;
  }

  if (variant === "prog_donut_split") {
    let donutItems = items.filter((x) => x.num > 0).sort((a, b) => b.num - a.num);
    if (donutItems.length > 6) {
      const rest = donutItems.slice(5).reduce((s, x) => s + x.num, 0);
      donutItems = donutItems.slice(0, 5).concat([{ name: "其他", num: rest, raw: rest.toFixed(1) }]);
    }
    const tot = donutItems.reduce((s, x) => s + x.num, 0) || 1;
    const pct = Math.max(0, Math.min(100, isPct ? avg : ((donutItems[0]?.num || 0) / tot) * 100));
    const r = 44;
    const c = 2 * Math.PI * r;
    const dash = ((pct / 100) * c).toFixed(1);
    const stacked = mainWcm < 15.5;
    const svgMax = stacked ? 72 : Math.round(Math.min(118, Math.max(76, mainWcm * 4.5)));
    return `<div class="ds-split-2${stacked ? " is-stacked" : ""}">
      <div class="ds-chart-card" style="align-items:center;justify-content:center;flex-direction:${stacked ? "row;gap:12px;padding:4px 10px" : "column"}${rawBlk.hide_frame ? ";border:none;background:transparent" : ""}">
        <svg viewBox="0 0 120 120" style="width:100%;height:auto;max-width:${svgMax}px;max-height:${svgMax}px;flex:none">
          <circle cx="60" cy="60" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="14"/>
          <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--theme-primary)" stroke-width="14" stroke-dasharray="${dash} ${c.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 60 60)"/>
          <text x="60" y="58" text-anchor="middle" font-size="17" font-weight="800" fill="var(--pri-deep)">${tot.toFixed(0)}</text>
          <text x="60" y="74" text-anchor="middle" font-size="9" fill="#64748b">合计份额</text>
        </svg>
        ${stacked ? `<div style="min-width:0"><div style="font-size:${fs(11)};font-weight:800;color:var(--pri-deep)">${escapeHtml(keyName)}构成</div><div style="font-size:${fs(9.5)};color:var(--muted)">共 ${donutItems.length} 项 · 合计 ${tot.toFixed(0)}</div></div>` : ""}
      </div>
      <div class="ds-rank-list${stacked ? " is-compact" : ""}">
        ${donutItems
          .slice(0, 6)
          .map(
            (it, i) => `<div class="ds-rank-row" style="font-size:${fs(10.5)}">
              <span class="ds-rank-badge${i < 2 ? " is-top" : ""}">${i + 1}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
              <div class="ds-bar-track" style="height:${stacked ? 8 : 10}px"><div class="ds-bar-fill" style="width:${Math.max(5, Math.min(100, (it.num / tot) * 100)).toFixed(1)}%"></div></div>
              <strong style="text-align:right;white-space:nowrap">${((it.num / tot) * 100).toFixed(1)}%</strong>
            </div>`
          )
          .join("")}
      </div>
    </div>`;
  }

  // P4: Smart 3-tier red/amber/green Kanban
  const good = [];
  const warn = [];
  const risk = [];
  items.forEach((it) => {
    const stTxt = it.row.join(" ");
    if (/已完成|已闭环|达标|优秀/.test(stTxt)) { good.push(it); return; }
    if (/滞后|预警|逾期|延期|阻塞/.test(stTxt)) { risk.push(it); return; }
    if (isPct && !lowerBetter) {
      if (it.num >= targetVal) good.push(it);
      else if (it.num < targetVal * 0.94) risk.push(it);
      else warn.push(it);
      return;
    }
    const ratio = isPct ? it.num / Math.max(1, targetVal) : it.num / maxV;
    const score = lowerBetter ? 1 - ratio : ratio;
    if (score >= 0.85) good.push(it);
    else if (score >= 0.55) warn.push(it);
    else risk.push(it);
  });
  const isVert = mainWcm < 15.8;
  const isComp = mainWcm < 18.5;
  const maxShow = isVert ? 6 : isComp ? 4 : 5;
  const colHtml = (title, bg, fg, list) =>
    isVert
      ? `<div class="ds-kb-col"${rawBlk.hide_frame ? ' style="border:none"' : ""}>
          <div class="ds-kb-head" style="background:${bg};color:${fg};font-size:${fs(10)}"><span>${title}</span><span>${list.length}</span></div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;align-content:flex-start;overflow:hidden">
            ${list.slice(0, maxShow).map((x) => `<span class="ds-kb-item" style="font-size:${fs(9.8)};padding:2px 6px"><span>${escapeHtml(x.name)}</span><strong style="color:var(--pri-deep)">${escapeHtml(x.raw)}</strong></span>`).join("") || `<span class="muted-xs" style="padding:2px;font-size:${fs(9.5)}">暂无</span>`}
          </div>
        </div>`
      : `<div class="ds-kb-col"${rawBlk.hide_frame ? ' style="border:none"' : ""}>
          <div class="ds-kb-head" style="background:${bg};color:${fg};font-size:${fs(10.5)}"><span>${title}</span><span>${list.length}</span></div>
          ${list.slice(0, maxShow).map((x) => `<div class="ds-kb-item" style="font-size:${fs(10)}"><span>${escapeHtml(x.name)}</span><strong>${escapeHtml(x.raw)}</strong></div>`).join("") || `<div class="muted-xs" style="padding:4px;font-size:${fs(9.5)}">暂无</div>`}
        </div>`;
  return `<div class="ds-kanban${isVert ? " is-vertical" : isComp ? " is-compact" : ""}">
    ${colHtml(isComp ? "达标" : "达标 / 领跑", "#dcfce7", "#166534", good)}
    ${colHtml(isComp ? "关注" : "推进 / 关注", "#fef9c3", "#854d0e", warn)}
    ${colHtml(isComp ? "预警" : "滞后 / 预警", "#fee2e2", "#991b1b", risk)}
  </div>`;
}

function _seriesColorFor(rawBlk, seriesName, idx, defaultPalette) {
  const custom = rawBlk?.series_colors?.[seriesName];
  if (custom && /^#?[0-9a-fA-F]{6}$/.test(String(custom).trim())) {
    const s = String(custom).trim();
    return s.startsWith("#") ? s : `#${s}`;
  }
  return defaultPalette[idx % defaultPalette.length];
}

function _renderChartStyle(rawBlk, viewBlk, variant, mainWcm = 30.0, mainHcm = 12.0) {
  const headers = viewBlk.headers || [];
  const rows = viewBlk.rows || [];
  const valCols = selectChartCols(headers, rows, { maxCols: variant === "mat_full_line" || variant === "chart_small_multiples" ? 12 : 6 });
  const basePalette = ["var(--theme-primary)", "#64748b", "#0f766e", "#94a3b8", "#d97706", "#dc2626"];
  const numFmt = rawBlk?.num_format || "auto";
  const frameStyle = rawBlk?.hide_frame ? ' style="border:none;background:transparent"' : "";

  // C5: 100% Horizontal Stacked Bar Chart (wrapping HTML legend + aspect-safe SVG)
  if (variant === "chart_pct_stack") {
    const shown = rows.slice(0, 10);
    const W = 520;
    const rowH = 26;
    const padL = mainWcm < 15 ? 64 : 76;
    const H = Math.max(110, shown.length * rowH + 14);
    let svg = "";
    shown.forEach((r, ri) => {
      const vals = valCols.map((ci) => Math.max(0, toMetricNum(r?.[ci]) || 0));
      const tot = vals.reduce((a, b) => a + b, 0) || 1;
      const y = 6 + ri * rowH;
      svg += `<text x="${padL - 6}" y="${y + rowH / 2 + 2.5}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1e293b">${escapeHtml(String(r?.[0] || "").slice(0, 6))}</text>`;
      let x = padL;
      vals.forEach((v, si) => {
        const w = (v / tot) * (W - padL - 10);
        const col = _seriesColorFor(rawBlk, headers[valCols[si]], si, basePalette);
        if (w > 0) svg += `<rect x="${x.toFixed(1)}" y="${y + 3}" width="${w.toFixed(1)}" height="${rowH - 7}" rx="1.5" fill="${col}"/>`;
        if (resolveChartLabelsOn(rawBlk, "chart_pct_stack", mainWcm, valCols.length, shown.length) && w > 28) {
          svg += `<text x="${(x + w / 2).toFixed(1)}" y="${y + rowH / 2 + 2.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${si < 3 ? "#ffffff" : "#1e293b"}">${Math.round((v / tot) * 100)}%</text>`;
        }
        x += w;
      });
    });
    const legendHtml = `<div style="display:flex;gap:8px;flex-wrap:wrap;font-size:10px;margin-bottom:3px;color:var(--text)">
      ${valCols.map((ci, si) => `<span style="white-space:nowrap"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${_seriesColorFor(rawBlk, headers[ci], si, basePalette)};margin-right:3px"></i>${escapeHtml(String(headers[ci]).slice(0, 8))}</span>`).join("")}
    </div>`;
    return `<div class="ds-chart-card"${frameStyle}>${legendHtml}<svg class="ds-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${svg}</svg></div>`;
  }

  // C6: Small Multiples Line Grid (unified Y-axis, responsive 2-col cap on narrow blocks)
  if (variant === "chart_small_multiples") {
    const shown = rows.slice(0, 6);
    const gc = mainWcm < 17.0 ? Math.min(2, shown.length) : shown.length > 4 ? 3 : shown.length > 1 ? 2 : 1;
    const gr = Math.ceil(shown.length / Math.max(1, gc));
    const cellAspect = Math.max(1.2, Math.min(3.2, (mainWcm / gc) / Math.max(1.8, (mainHcm / Math.max(1, gr)) - 0.8)));
    const allNums = shown.flatMap((r) => valCols.map((ci) => toMetricNum(r?.[ci]))).filter((v) => v !== null);
    const lo = allNums.length ? Math.min(...allNums) : 0;
    const hi = allNums.length ? Math.max(...allNums) : 100;
    const span = Math.max(1e-6, hi - lo);
    const mn = lo >= 0 ? Math.max(0, lo - span * 0.15) : lo - span * 0.15;
    const mx = hi + span * 0.15;

    const cards = shown
      .map((r, idx) => {
        const vals = valCols.map((ci) => toMetricNum(r?.[ci]));
        const last = [...vals].reverse().find((v) => v !== null);
        const W = 200;
        const H = Math.round(W / cellAspect);
        const pl = 8;
        const pr = 8;
        const pt = 8;
        const pb = 14;
        const col = _seriesColorFor(rawBlk, r?.[0] || "", idx, [basePalette[0], "#64748b", "#64748b", "#64748b", "#64748b", "#64748b"]);
        let path = "";
        let started = false;
        let dots = "";
        vals.forEach((v, k) => {
          if (v === null) { started = false; return; }
          const x = pl + (k / Math.max(1, vals.length - 1)) * (W - pl - pr);
          const y = pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb);
          path += `${started ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)} `;
          started = true;
          dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" fill="${col}"/>`;
        });
        const firstH = escapeHtml(String(headers[valCols[0]] || "").slice(0, 5));
        const lastH = escapeHtml(String(headers[valCols[valCols.length - 1]] || "").slice(0, 5));
        return `<div class="ds-sm-card"${rawBlk.hide_frame ? ' style="border:none"' : ""}>
          <div class="ds-sm-top" style="border-top:3px solid ${idx === 0 ? "var(--theme-primary)" : "#cbd5e1"}">
            <b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(r?.[0] || "")}</b>
            <strong style="color:var(--pri-deep);white-space:nowrap">${last === undefined ? "" : formatCellByNumFmt(Math.round(last * 10) / 10, numFmt)}</strong>
          </div>
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="flex:1;width:100%;min-height:0">
            <line x1="${pl}" y1="${H - pb}" x2="${W - pr}" y2="${H - pb}" stroke="#e2e8f0"/>
            <path d="${path}" fill="none" stroke="${col}" stroke-width="2"/>
            ${dots}
            <text x="${pl}" y="${H - 3}" font-size="9.5" fill="#64748b">${firstH}</text>
            <text x="${W - pr}" y="${H - 3}" text-anchor="end" font-size="9.5" fill="#64748b">${lastH}</text>
          </svg>
        </div>`;
      })
      .join("");

    return `<div class="ds-sm-grid" style="grid-template-columns:repeat(${gc},minmax(0,1fr))">${cards}</div>`;
  }

  // Dynamic aspect-matched viewBox so circles stay round & text never stretches!
  const hasUnivAtt = Boolean(rawBlk.attachments || rawBlk.att);
  const hasSideBuiltin = (variant === "ins_chart_points" || variant === "ins_stacked_alert") && !rawBlk.hide_builtin_box && !hasUnivAtt;
  const effChartW = hasSideBuiltin && mainWcm >= ATT_NARROW_W ? mainWcm * 0.65 : mainWcm;
  const effChartH = hasSideBuiltin && mainWcm < ATT_NARROW_W ? Math.max(3.0, mainHcm - 1.8) : Math.max(3.0, mainHcm - 0.9);
  const aspect = Math.max(0.95, Math.min(3.1, effChartW / effChartH));
  const W = 500;
  const H = Math.round(W / aspect);
  const svgScale = Math.max(1.0, H / 250);
  const lblFs = Math.round(10.5 * Math.min(1.55, svgScale));
  const valFs = Math.round(8.8 * Math.min(1.4, svgScale));
  const dotR = (3.4 * Math.min(1.5, svgScale)).toFixed(1);
  const padL = Math.round(28 * Math.min(1.4, svgScale));
  const padR = 14;
  const padT = Math.round(22 * Math.min(1.5, svgScale));
  const padB = Math.round(28 * Math.min(1.6, svgScale));
  const pw = W - padL - padR;
  const ph = Math.max(60, H - padT - padB);

  if (variant === "mat_full_line") {
    const cats = valCols.map((ci) => headers[ci]);
    const allNums = [];
    rows.forEach((r) => valCols.forEach((ci) => { const n = toMetricNum(r?.[ci]); if (n !== null) allNums.push(n); }));
    const minV = allNums.length ? Math.min(0, Math.min(...allNums) * 0.9) : 0;
    const maxV = allNums.length ? Math.max(...allNums) * 1.08 : 100;
    const span = Math.max(1, maxV - minV);

    const lineShowLbl = resolveChartLabelsOn(rawBlk, "mat_full_line", effChartW, Math.min(6, rows.length), cats.length);
    const seriesSvg = rows
      .slice(0, 6)
      .map((r, ri) => {
        const col = _seriesColorFor(rawBlk, r?.[0] || "", ri, basePalette);
        let d = "";
        let pts = "";
        let started = false;
        valCols.forEach((ci, xi) => {
          const n = toMetricNum(r?.[ci]);
          if (n === null) { started = false; return; }
          const x = padL + (cats.length > 1 ? (xi / (cats.length - 1)) * pw : pw / 2);
          const y = padT + ph - ((n - minV) / span) * ph;
          d += `${started ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)} `;
          started = true;
          pts += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${dotR}" fill="${col}" stroke="#fff" stroke-width="1.2"/>`;
          if (lineShowLbl && ri < 3) {
            pts += `<text x="${x.toFixed(1)}" y="${(y - 6 * svgScale).toFixed(1)}" text-anchor="middle" font-size="${valFs}" fill="#334155">${escapeHtml(formatCellByNumFmt(n, numFmt))}</text>`;
          }
        });
        return `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>${pts}`;
      })
      .join("");

    const xLbls = cats
      .map((c, xi) => {
        const x = padL + (cats.length > 1 ? (xi / (cats.length - 1)) * pw : pw / 2);
        return `<text x="${x.toFixed(1)}" y="${H - Math.round(8 * svgScale)}" text-anchor="middle" font-size="${lblFs}" fill="#475569">${escapeHtml(c)}</text>`;
      })
      .join("");

    return `<div class="ds-chart-card"${frameStyle}>
      <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:10px;margin-bottom:2px">
        ${rows.slice(0, 6).map((r, i) => `<span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${_seriesColorFor(rawBlk, r?.[0] || "", i, basePalette)};margin-right:3px"></i>${escapeHtml(r?.[0] || "")}</span>`).join("")}
      </div>
      <svg class="ds-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="#cbd5e1"/>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#f1f5f9"/>
        <line x1="${padL}" y1="${padT + ph / 2}" x2="${W - padR}" y2="${padT + ph / 2}" stroke="#f1f5f9"/>
        ${seriesSvg}${xLbls}
      </svg>
    </div>`;
  }

  // C2 / C3 / C4: Grouped Bar / Stacked Bar / Chart+Points
  const shownRows = rows.slice(0, 10);
  const colsUsed = valCols.slice(0, 4);
  const isStacked = variant === "ins_stacked_alert";
  let maxVal = 1;
  shownRows.forEach((r) => {
    if (isStacked) {
      const s = colsUsed.reduce((acc, ci) => acc + Math.max(0, toMetricNum(r?.[ci]) || 0), 0);
      maxVal = Math.max(maxVal, s);
    } else {
      colsUsed.forEach((ci) => { maxVal = Math.max(maxVal, Math.abs(toMetricNum(r?.[ci]) || 0)); });
    }
  });

  const barShowLbl = resolveChartLabelsOn(rawBlk, variant, effChartW, colsUsed.length, shownRows.length);
  const grpW = pw / Math.max(1, shownRows.length);
  const barsSvg = shownRows
    .map((r, ri) => {
      const gx = padL + ri * grpW;
      let inner = "";
      if (isStacked) {
        const bw = Math.min(54, grpW * 0.52);
        let curY = padT + ph;
        colsUsed.forEach((ci, si) => {
          const v = Math.max(0, toMetricNum(r?.[ci]) || 0);
          const bh = (v / maxVal) * ph;
          curY -= bh;
          const col = _seriesColorFor(rawBlk, headers[ci], si, basePalette);
          inner += `<rect x="${(gx + (grpW - bw) / 2).toFixed(1)}" y="${curY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${col}"/>`;
          if (barShowLbl && bh >= valFs + 4) {
            inner += `<text x="${(gx + grpW / 2).toFixed(1)}" y="${(curY + bh / 2 + valFs * 0.35).toFixed(1)}" text-anchor="middle" font-size="${valFs}" font-weight="600" fill="#ffffff">${escapeHtml(formatCellByNumFmt(r?.[ci] ?? "", numFmt))}</text>`;
          }
        });
      } else {
        const innerGap = colsUsed.length > 1 ? 4 : 0;
        const bw = Math.min(46, Math.max(8, (grpW * 0.62 - innerGap * (colsUsed.length - 1)) / Math.max(1, colsUsed.length)));
        const grpTotalW = bw * colsUsed.length + innerGap * (colsUsed.length - 1);
        const startX = gx + (grpW - grpTotalW) / 2;
        colsUsed.forEach((ci, si) => {
          const v = Math.max(0, toMetricNum(r?.[ci]) || 0);
          const bh = (v / maxVal) * ph;
          const x = startX + si * (bw + innerGap);
          const y = padT + ph - bh;
          const col = _seriesColorFor(rawBlk, headers[ci], si, basePalette);
          inner += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2.5" fill="${col}"/>`;
          if (barShowLbl) {
            inner += `<text x="${(x + bw / 2).toFixed(1)}" y="${Math.max(valFs + 2, y - 4 * svgScale).toFixed(1)}" text-anchor="middle" font-size="${valFs}" font-weight="600" fill="#334155">${escapeHtml(formatCellByNumFmt(r?.[ci] ?? "", numFmt))}</text>`;
          }
        });
      }
      const lbl = String(r?.[0] || "").slice(0, 6);
      inner += `<text x="${(gx + grpW / 2).toFixed(1)}" y="${H - Math.round(8 * svgScale)}" text-anchor="middle" font-size="${lblFs}" fill="#475569">${escapeHtml(lbl)}</text>`;
      return inner;
    })
    .join("");

  const chartSvgHtml = `<div class="ds-chart-card"${frameStyle}>
    <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:10px;margin-bottom:2px">
      ${colsUsed.map((ci, si) => `<span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${_seriesColorFor(rawBlk, headers[ci], si, basePalette)};margin-right:3px"></i>${escapeHtml(headers[ci])}</span>`).join("")}
    </div>
    <svg class="ds-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="#cbd5e1"/>
      ${barsSvg}
    </svg>
  </div>`;

  if (hasSideBuiltin) {
    const keyCol = detectKeyCol(headers, rows, viewBlk);
    const sorted = rows.map((r) => ({ n: r?.[0] || "", v: toMetricNum(r?.[keyCol]) ?? 0, raw: r?.[keyCol] ?? "" })).sort((a, b) => b.v - a.v);
    const top = sorted[0];
    const bot = sorted[sorted.length - 1];
    if (mainWcm < ATT_NARROW_W) {
      return `<div style="display:grid;grid-template-rows:1fr auto;gap:6px;width:100%;height:100%;min-height:0">
        ${chartSvgHtml}
        <div class="ds-att-card is-side is-dock-bottom" style="cursor:default">
          <span class="ds-att-side-badge" style="font-size:10px">${variant === "ins_stacked_alert" ? "构成洞察" : "核心要点"}</span>
          <span style="font-size:10.5px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">领跑：${escapeHtml(top?.n || "—")}(${escapeHtml(top?.raw || "")}) · 关注：${escapeHtml(bot?.n || "—")}(${escapeHtml(bot?.raw || "")})</span>
        </div>
      </div>`;
    }
    return `<div style="display:grid;grid-template-columns:1fr 34%;gap:10px;width:100%;height:100%">
      ${chartSvgHtml}
      <div class="ds-rank-list" style="justify-content:flex-start;gap:8px">
        <div style="font-size:11px;font-weight:800;color:var(--pri-deep)">${variant === "ins_stacked_alert" ? "构成汇总洞察" : "核心要点总结"}</div>
        <div class="ds-kb-item"><span>领跑项</span><strong>${escapeHtml(top?.n || "—")} (${escapeHtml(top?.raw || "")})</strong></div>
        <div class="ds-kb-item"><span>末位关注</span><strong style="color:#dc2626">${escapeHtml(bot?.n || "—")} (${escapeHtml(bot?.raw || "")})</strong></div>
        <div class="ds-kb-item"><span>覆盖样本</span><strong>${rows.length} 组 · ${valCols.length} 指标</strong></div>
      </div>
    </div>`;
  }
  return chartSvgHtml;
}

function _renderSingleBlockHtml(rawBlk, blkIdx, variant, ctx, boxWcm = 30.0, boxHcm = 12.0, rowSync = null) {
  const frozenMap =
    state.editingCellFrozenMap && state.editingCellFrozenMap.blockIdx === blkIdx ? state.editingCellFrozenMap.rowMap : null;
  const viewInfo = buildColView(rawBlk, { frozenRowMap: frozenMap });
  const { viewBlk } = viewInfo;
  const mainSize = ctx.isThumb ? { w: boxWcm, h: boxHcm } : getAttMainSizeCm(rawBlk, viewBlk, boxWcm, boxHcm, variant, rowSync);

  let coreHtml = "";
  if (INLINE_TABLE_VARIANTS.has(variant)) {
    coreHtml = _renderTableStyle(rawBlk, viewInfo, blkIdx, variant, ctx, mainSize.w, mainSize.h, rowSync);
  } else if (variant === "kpi_delta_rank" || variant === "prog_status_light") {
    coreHtml = _renderDerivedTableStyle(rawBlk, viewBlk, variant, ctx, mainSize.w, mainSize.h, rowSync);
  } else if (["kpi_cards", "kpi_hero_rank", "kpi_capsule_rank", "prog_bars_card", "prog_donut_split", "prog_target_bar", "prog_kanban"].includes(variant)) {
    coreHtml = _renderKpiOrProgressStyle(rawBlk, viewBlk, variant, mainSize.w, mainSize.h, ctx);
  } else {
    coreHtml = _renderChartStyle(rawBlk, viewBlk, variant, mainSize.w, mainSize.h);
  }

  if (ctx.isThumb) return coreHtml;
  return wrapWithAttachmentsHtml(coreHtml, rawBlk, viewBlk, blkIdx, boxWcm, boxHcm, {
    scalePx: ctx.scalePx,
    isPresent: ctx.isPresent,
    selAtt: state.selAtt,
    variant,
    rowSync,
  });
}

/** Used by Right Drawer Top-3 Real-Data Live Mini Thumbnails */
export function renderSingleBlockThumbHtml(blk, variant) {
  return _renderSingleBlockHtml(blk, 0, variant, { scalePx: 0.78, isPresent: true, isThumb: true }, 26, 11);
}

function _renderSplitHandlesHtml(slide, blocksCnt) {
  const lay = resolveSplitLayout(slide, blocksCnt);
  const r = getSplitRatios(slide, blocksCnt);
  if (lay === "split_h" || lay === "grid_4") {
    const leftPct = (r[0] * 100).toFixed(1);
    const lbl = `${Math.round(r[0] * 100)}:${Math.round(r[1] * 100)}`;
    return `<div class="ds-split-handle is-h" data-split-axis="x" data-split-idx="0" style="left:${leftPct}%"><span>${lbl}</span></div>`;
  }
  if (lay === "stack_v") {
    const topPct = (r[0] * 100).toFixed(1);
    const lbl = `${Math.round(r[0] * 100)}:${Math.round(r[1] * 100)}`;
    return `<div class="ds-split-handle is-v" data-split-axis="y" data-split-idx="0" style="top:${topPct}%"><span>${lbl}</span></div>`;
  }
  if (lay === "row_3") {
    const p1 = (r[0] * 100).toFixed(1);
    const p2 = ((r[0] + r[1]) * 100).toFixed(1);
    return (
      `<div class="ds-split-handle is-h" data-split-axis="x" data-split-idx="0" style="left:${p1}%"><span>${Math.round(r[0] * 100)}%</span></div>` +
      `<div class="ds-split-handle is-h" data-split-axis="x" data-split-idx="1" style="left:${p2}%"><span>${Math.round(r[1] * 100)}%</span></div>`
    );
  }
  return "";
}

function _renderOnboardingHtml() {
  const cells = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      cells.push(`<span class="gp-cell${r === 0 ? " is-hdr" : ""}" data-gp-r="${r + 1}" data-gp-c="${c + 1}"></span>`);
    }
  }
  const samples = state.sampleDatasets || [
    { id: "regional_sales", name: "区域季度营收与达成率", hint: "5 大区目标 / 实际 / 达成率 / 同比" },
    { id: "ops_sla", name: "服务团队月度 SLA 履约总览", hint: "工单总数 / 按期 / 逾期 / 按期率" },
    { id: "quality_trend", name: "产线质检月度评分趋势", hint: "5 产线 4~9 月矩阵（含缺月断线）" },
    { id: "project_milestones", name: "重点项目交付里程碑看板", hint: "模块 / 完成率 / 状态 / 节点" },
  ];
  return `<div class="ds-onboard">
    <div class="ds-onb-card">
      <div class="ds-onb-title">① 画布内拉表 / 直接粘贴 Excel</div>
      <div class="ds-onb-desc">拖动或点击下方 8×8 网格生成商务表，或直接按 <b>Ctrl/Cmd + V</b> 粘贴 Excel / WPS 选区（自动按数据形状匹配最佳商务风格）。</div>
      <div class="grid-picker-wrap">
        <div class="grid-picker" id="gridPicker">${cells.join("")}</div>
        <div class="gp-lbl" id="gpLbl">移动鼠标选择行列（默认 4×4）</div>
      </div>
    </div>
    <div class="ds-onb-card">
      <div class="ds-onb-title">② 接入 Data Connector 数据源</div>
      <div class="ds-onb-desc">一键载入内置业务数据集（自动套用最佳推荐风格），或接入 HTTP JSON / CSV 接口实时核对变动。</div>
      <div class="conn-list">
        ${samples
          .map(
            (ds) => `<button type="button" class="conn-item" data-load-sample="${escapeHtml(ds.id)}">
              <strong>${escapeHtml(ds.name)}</strong>
              <span>${escapeHtml(ds.hint)}</span>
            </button>`
          )
          .join("")}
      </div>
      <div class="conn-url-row">
        <input type="url" id="inpConnUrl" placeholder="https://api.example.com/metrics.json 或 .csv" />
        <button type="button" class="btn btn-xs btn-pri" id="btnFetchConnUrl">拉取</button>
      </div>
    </div>
  </div>`;
}

export function renderDataStageHtml(slide, ctx) {
  const { scalePx, isPresent } = ctx;
  const ovs = slide.box_overrides || {};
  const parts = [];

  if (!slide.hide_header && !slide.hide_title) {
    const tRect = Object.assign({ x: 3.8, y: 4.0, w: 92.4, h: 7.4, font_pt: 24, align: "left" }, ovs.title || {});
    const tPx = Math.max(14, Math.round((tRect.font_pt || 24) * scalePx * 1.15));
    parts.push(
      buildInteractiveBoxHtml({
        id: "title",
        label: "页面标题",
        rect: tRect,
        isPresent,
        innerHtml: `<div class="ibox-ed" contenteditable="${!isPresent}" data-rich-field="title_html" data-base-pt="${tRect.font_pt || 24}" style="font-size:${tPx}px;font-weight:700;text-align:${tRect.align || "left"};color:var(--text)">${cleanRichOrPlain(slide.title_html, slide.title || "数据专题分析页")}</div>`,
      })
    );
  }

  if (!slide.hide_header && !slide.hide_subtitle && (slide.subtitle || slide.subtitle_html || !isPresent)) {
    const sRect = Object.assign({ x: 3.8, y: slide.hide_title ? 6.2 : 11.4, w: 92.4, h: 4.8, font_pt: 13.5, align: "left" }, ovs.subtitle || {});
    const sPx = Math.max(10, Math.round((sRect.font_pt || 13.5) * scalePx * 1.15));
    parts.push(
      buildInteractiveBoxHtml({
        id: "subtitle",
        label: "二级说明",
        rect: sRect,
        isPresent,
        innerHtml: `<div class="ibox-ed" contenteditable="${!isPresent}" data-rich-field="subtitle_html" data-base-pt="${sRect.font_pt || 13.5}" data-placeholder="点击补充统计口径或核心结论摘要…" style="font-size:${sPx}px;text-align:${sRect.align || "left"};color:var(--muted)">${cleanRichOrPlain(slide.subtitle_html, slide.subtitle || "")}</div>`,
      })
    );
  }

  const blocks = getSlideBlocks(slide);
  const hasData = blocks.some((b) => Array.isArray(b.headers) && b.headers.length > 0);

  if (!hasData) {
    parts.push(isPresent ? "" : _renderOnboardingHtml());
  } else {
    const mainRect = _computeMainRectPct(slide, isPresent);
    const mainWcm = (mainRect.w / 100) * SLIDE_W_CM;
    const mainHcm = (mainRect.h / 100) * SLIDE_H_CM;
    const previewStyle = !isPresent ? state.previewStyle : null;
    let mainInner = "";

    if (isMultiBlockSlide(slide)) {
      const n = Math.min(4, blocks.length);
      const lay = resolveSplitLayout(slide, n);
      const ratios = getSplitRatios(slide, n, mainWcm, mainHcm);
      const gridRowRatios = lay === "grid_4" ? getGridRowRatios(slide, n, mainWcm, mainHcm, ratios) : [1.0];
      const activeIdx = Math.max(0, Math.min(n - 1, Number(state.activeSubBlockIdx) || 0));
      const gridCss = buildMultiGridStyle(slide, n, mainWcm, mainHcm);
      const subBlocks = blocks.slice(0, n);
      const subMeta = subBlocks.map((blk, bi) => {
        const v = bi === activeIdx && previewStyle ? previewStyle : blk.variant || "tbl_three_line";
        const subWcm = lay === "split_h" || lay === "grid_4" ? (mainWcm - 0.52) * ratios[bi % 2] : lay === "row_3" ? (mainWcm - 0.88) * ratios[bi] : mainWcm;
        const rawSubHcm =
          lay === "stack_v"
            ? (mainHcm - 0.44) * ratios[bi]
            : lay === "grid_4"
              ? (mainHcm - 0.42) * (gridRowRatios[Math.floor(bi / 2)] ?? 0.5)
              : mainHcm;
        // Account for actual fixed CSS sub-block header + card border/padding overhead (~32px) at current stage scalePx
        const hasSubHdr = Boolean(!isPresent || blk.subtitle);
        const overheadCm = hasSubHdr ? 32 / (28.3465 * Math.max(0.45, scalePx)) : 8 / (28.3465 * Math.max(0.45, scalePx));
        const subHcm = Math.max(1.5, rawSubHcm - overheadCm);
        const frozenMap =
          state.editingCellFrozenMap && state.editingCellFrozenMap.blockIdx === bi ? state.editingCellFrozenMap.rowMap : null;
        const { viewBlk } = buildColView(blk, { frozenRowMap: frozenMap });
        return { rawBlk: blk, viewBlk, variant: v, boxWcm: subWcm, boxHcm: subHcm };
      });
      const rowGroups =
        lay === "split_h"
          ? [[0, 1]]
          : lay === "row_3"
            ? [[0, 1, 2].slice(0, n)]
            : lay === "grid_4"
              ? n >= 4
                ? [[0, 1], [2, 3]]
                : [[0, 1]]
              : [];
      const rowSyncByIdx = {};
      rowGroups.forEach((grp) => {
        const sync = computeRowBandSync(grp.map((idx) => subMeta[idx]).filter(Boolean));
        if (sync) {
          grp.forEach((idx) => {
            rowSyncByIdx[idx] = sync;
          });
        }
      });

      const rowHasTitleByIdx = {};
      rowGroups.forEach((grp) => {
        const anyTitle = grp.some((idx) => Boolean(subBlocks[idx]?.subtitle));
        grp.forEach((idx) => {
          rowHasTitleByIdx[idx] = anyTitle;
        });
      });

      mainInner = `<div class="ds-multi-grid lay-${escapeHtml(lay)}" style="${gridCss}">
        ${subBlocks
          .map((blk, bi) => {
            const { variant: v, boxWcm: subWcm, boxHcm: subHcm } = subMeta[bi];
            const liveBadge = !isPresent ? renderSubBlockLiveBadgeHtml(slide, bi) : "";
            const hidCnt = (blk.hidden_cols || []).length;
            const hidTag = !isPresent && hidCnt > 0 ? `<span class="ds-sub-tag">已隐 ${hidCnt} 列</span>` : "";
            const hasBlkSide = Boolean(extractAttFlags(blk)?.side);
            const quickAttBtn = !isPresent
              ? `<button type="button" class="ds-sub-quick-att" data-quick-sub-side="${bi}" title="为该数据块快捷开关独立结论说明（可在右侧栏自由选左/右/底/顶）">${hasBlkSide ? "✓说明" : "+说明"}</button>`
              : "";
            const cleanBlkTitle =
              blk.subtitle && slide.subtitle && blk.subtitle === slide.subtitle && blk.subtitle.length > 16
                ? blk.data_source?.label || `数据块 ${bi + 1}`
                : blk.subtitle;
            const showHdrBar = Boolean(cleanBlkTitle || liveBadge || hidTag || quickAttBtn);
            const spacerHdr = !showHdrBar && rowHasTitleByIdx[bi] ? `<div class="ds-sub-hdr" style="visibility:hidden;border-left-color:transparent"><span>&nbsp;</span></div>` : "";
            return `<div class="ds-sub-card${!isPresent && bi === activeIdx ? " is-active-sub" : ""}${blk.hide_frame ? " is-frameless" : ""}" data-sub-idx="${bi}">
              ${
                showHdrBar
                  ? `<div class="ds-sub-hdr">
                      <span class="ds-sub-ttl" ${!isPresent ? `contenteditable="true" data-sub-ttl="${bi}"` : ""}>${escapeHtml(cleanBlkTitle || `子表 ${bi + 1}`)}</span>
                      <span class="sp"></span>${hidTag}${liveBadge}${quickAttBtn}
                    </div>`
                  : spacerHdr
              }
              <div class="ds-sub-body">${_renderSingleBlockHtml(blk, bi, v, ctx, subWcm, subHcm, rowSyncByIdx[bi] || null)}</div>
            </div>`;
          })
          .join("")}
        ${!isPresent ? _renderSplitHandlesHtml(slide, n) : ""}
      </div>`;
    } else {
      const v = previewStyle || slide.variant || "tbl_three_line";
      mainInner = `<div class="ds-main-inner${slide.hide_frame ? " is-frameless" : ""}">${_renderSingleBlockHtml(slide, 0, v, ctx, mainWcm, mainHcm)}</div>`;
    }

    parts.push(
      buildInteractiveBoxHtml({
        id: "main_block",
        label: isMultiBlockSlide(slide) ? `多表组合 (${blocks.length}块)` : "主数据区",
        rect: mainRect,
        isPresent,
        extraClass: "is-data-main",
        innerHtml: mainInner,
      })
    );

    if (previewStyle) {
      const stObj = DATA_STYLES.find((x) => x.id === previewStyle);
      parts.push(`<div class="stage-preview-pill">预演风格：${escapeHtml(stObj?.code || "")} ${escapeHtml(stObj?.name || previewStyle)}（点击右侧确认切换）</div>`);
    }
  }

  // Extra textboxes (zero-footprint ghost entry when slide-level data_annot is empty)
  const annotStageInfo = _isDataAnnotActiveOnStage(slide, isPresent);
  const typo = getGlobalTypo(state.draft);
  (slide.extra_textboxes || []).forEach((tb) => {
    const isAnnot = tb.id === "data_annot" || tb.role === "data_annot";
    if (isAnnot && !annotStageInfo.visible) return;
    const px = Math.max(10, Math.round((Number(tb.font_pt) || 12.5) * scalePx * 1.15));
    const effStyle = tb.frameless ? "transparent" : tb.style || "card";
    const stCls = effStyle === "tint" ? "etb-tint" : effStyle === "accent_bar" ? "etb-accent" : effStyle === "transparent" ? "etb-trans" : "etb-card";
    const tHtml = cleanRichOrPlain(tb.title_html, tb.title || "");
    const bHtml = cleanRichOrPlain(tb.text_html, tb.text || "");
    const aln = tb.align || "left";
    const exemptInd = effStyle === "transparent" || aln === "center" || aln === "right";
    const indStyle = !exemptInd && typo.first_line_indent_em ? `text-indent:${typo.first_line_indent_em}em;` : "";
    parts.push(
      buildInteractiveBoxHtml({
        id: `etb:${tb.id}`,
        label: isAnnot ? (tb.user_moved ? "核心解读框 (1:1自由位)" : "核心解读框") : "自由文本框",
        rect: tb,
        isPresent,
        extraClass: `ibox-etb ${stCls}`,
        innerHtml: `<div class="etb-inner" style="text-align:${aln}">
          ${tHtml || !isPresent ? `<div class="etb-ttl" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:title_html" data-base-pt="${tb.font_pt || 12.5}" data-placeholder="小标题…" style="font-size:${px}px">${tHtml}</div>` : ""}
          <div class="etb-body" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:text_html" data-base-pt="${tb.font_pt || 12.5}" data-placeholder="点击直接输入整页数据解读与行动建议（留空不占位、不导出）…" style="font-size:${px}px;line-height:${typo.line_spacing};${indStyle}">${bHtml}</div>
        </div>`,
      })
    );
  });

  if (hasData && !isPresent && annotStageInfo.ghost) {
    const anyBlkNote = blocks.some((b) => Boolean(extractAttFlags(b)?.side || extractAttFlags(b)?.points));
    parts.push(
      `<button type="button" class="ds-annot-ghost-btn" data-expand-annot-ghost="1" title="点击展开整页数据解读框；留空时不占主区空间、导出时也不出现">＋ 添加整页数据解读${anyBlkNote ? "（子表已有说明栏，可不填）" : "（留空不占位 · 不导出）"}</button>`
    );
  }

  return parts.join("");
}

/** Stage 3 Progressive UI: Bottom editor bar on Data Slides is streamlined to Live Diff Banner + subtle status hint only! */
export function renderDataControlsHtml(slide) {
  const blocks = getSlideBlocks(slide);
  const hasData = blocks.some((b) => Array.isArray(b.headers) && b.headers.length > 0);
  const blk = getActiveDataBlock(slide);
  const diffBanner = renderLiveDiffBarHtml(slide);

  if (!hasData) {
    return `${diffBanner}<div class="ed-row"><span class="ed-hint">在上方画布拉取 8×8 表格、直接 <b>Ctrl+V</b> 粘贴 Excel 数据，或点击示例 / HTTP 接口快速接入（自动匹配最佳风格）。</span></div>`;
  }

  const hidCnt = (blk?.hidden_cols || []).length;
  const viewSummary = hasColView(blk)
    ? ` · 列视图已启用${hidCnt ? `（已隐藏 ${hidCnt} 列，底层数据完整保留）` : ""}`
    : "";

  return `${diffBanner}<div class="ed-row is-slim-hint">
    <span class="ed-hint">当前表：<b>${(blk?.rows || []).length} 行 × ${(blk?.headers || []).length} 列</b>${viewSummary} · 单击表头「▾」选整列（排序/隐藏/对齐），拖列边线调宽，<b>Ctrl+Z</b> 随时撤销</span>
    <span class="sp"></span>
    <button type="button" class="btn btn-xs" id="btnOpenRightProps" title="展开/收起右侧属性与风格栏">属性 · 风格栏</button>
  </div>`;
}

export function renderMiniDataDrawer(slide) {
  const host = $("miniDataDrawer");
  if (!host) return;
  if (!slide || slide.kind !== "data_sheet" || !state.dataDrawerOpen) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  const blk = getActiveDataBlock(slide);
  const headers = blk?.headers || [];
  const rows = blk?.rows || [];
  if (!headers.length) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  host.innerHTML = `
    <div class="mdd-head">
      <span>底层原始数据抽屉${isMultiBlockSlide(slide) ? `（子表 #${(Number(state.activeSubBlockIdx) || 0) + 1} · 含隐藏列完整数据）` : ""}</span>
      <button type="button" class="btn btn-xs" data-mdd-act="add_row">+ 行</button>
      <button type="button" class="btn btn-xs" data-mdd-act="del_row">- 行</button>
      <button type="button" class="btn btn-xs" data-mdd-act="add_col">+ 列</button>
      <button type="button" class="btn btn-xs" data-mdd-act="del_col">- 列</button>
      <button type="button" class="btn btn-xs" data-mdd-act="copy_tsv">复制 TSV</button>
      <span class="muted-xs">支持直接 Ctrl+V 粘贴 Excel 选区覆盖</span>
      <span class="sp"></span>
      <button type="button" class="btn btn-xs" data-mdd-act="close">收起</button>
    </div>
    <div class="mdd-scroll">
      <table class="mdd-tbl">
        <thead><tr>${headers.map((h, ci) => `<th><input type="text" data-mdd-h="${ci}" value="${escapeHtml(h)}" /></th>`).join("")}</tr></thead>
        <tbody>${rows
          .map(
            (r, ri) => `<tr>${headers.map((_, ci) => `<td><input type="text" data-mdd-r="${ri}" data-mdd-c="${ci}" value="${escapeHtml(r?.[ci] ?? "")}" /></td>`).join("")}</tr>`
          )
          .join("")}</tbody>
      </table>
    </div>`;
}

export function applyTableToSlideOrBlock(slide, headers, rows, meta = {}) {
  const blk = getActiveDataBlock(slide);
  if (!blk) return null;
  const wasEmpty = !Array.isArray(blk.headers) || blk.headers.length === 0;
  blk.headers = headers;
  blk.rows = rows;
  delete blk.col_widths;
  delete blk.hidden_cols;
  delete blk.sort;

  // Shape-driven automatic best style selection on initial load (or explicit autoStyle flag)
  if (wasEmpty || meta.autoStyle) {
    blk.variant = autoPickBestStyle(headers, rows, blk);
  }

  if (meta.data_source) {
    blk.data_source = meta.data_source;
    blk.source_sig = computeTableSig(headers, rows);
    blk.source_edited = false;
    blk._liveDiff = null;
  }

  if (blk === slide) {
    if (meta.title && (!slide.title || slide.title === "数据专题分析页" || slide.title === "新建数据页")) {
      slide.title = meta.title;
    }
  } else {
    if (meta.title) blk.subtitle = meta.title;
    syncPrimaryFromSubBlock0(slide);
  }
  state.selDataCol = null;
  syncSingleExplanationBar(slide, { silent: true });
  markDirty({ immediate: true });
  return blk.variant;
}

export async function openRepullDataModal(slide, { onDone } = {}) {
  const modal = $("repullDataModal");
  const body = $("repullDataBody");
  if (!modal || !body || !slide) return;
  const samples = await SampleConnector.listDatasets();
  state.sampleDatasets = samples;
  const blk = getActiveDataBlock(slide);
  const curDs = blk?.data_source || slide.data_source;
  const subLabel = isMultiBlockSlide(slide) ? `（当前针对子表 #${(Number(state.activeSubBlockIdx) || 0) + 1}）` : "";

  body.innerHTML = `
    <div class="muted-xs" style="margin-bottom:8px">重新拉取示例数据或外部 HTTP JSON/CSV 数据源 ${escapeHtml(subLabel)}（你的标题与核心解读框文字将完整保留）：</div>
    <div class="conn-list" style="margin-bottom:10px">
      ${samples
        .map(
          (ds) => `<button type="button" class="conn-item" data-repull-sample="${escapeHtml(ds.id)}">
            <strong>${escapeHtml(ds.name)}</strong>
            <span>${escapeHtml(ds.hint)}</span>
          </button>`
        )
        .join("")}
    </div>
    <div class="conn-url-row">
      <input type="url" id="inpRepullUrl" value="${escapeHtml(curDs?.connector_id === "rest_json" ? curDs.target : "")}" placeholder="输入外部 HTTP JSON / CSV 接口 URL" />
      <button type="button" class="btn btn-sm btn-pri" id="btnRepullUrl">拉取接口</button>
    </div>`;

  modal.hidden = false;

  const handler = async (e) => {
    const sBtn = e.target.closest("[data-repull-sample]");
    if (sBtn) {
      const ds = await SampleConnector.fetchTable(sBtn.dataset.repullSample);
      applyTableToSlideOrBlock(slide, ds.headers, ds.rows, {
        title: ds.name,
        data_source: { connector_id: "sample", target: ds.id, label: ds.name },
      });
      modal.hidden = true;
      body.removeEventListener("click", handler);
      showToast(`已载入数据集：${ds.name}`);
      if (onDone) onDone();
      return;
    }
    if (e.target.id === "btnRepullUrl") {
      const url = $("inpRepullUrl")?.value?.trim();
      if (!url) return;
      try {
        const ds = await RestJsonConnector.fetchTable(url);
        applyTableToSlideOrBlock(slide, ds.headers, ds.rows, {
          title: ds.name,
          data_source: { connector_id: "rest_json", target: url, label: ds.name },
        });
        modal.hidden = true;
        body.removeEventListener("click", handler);
        showToast("已从外部 HTTP 接口拉取数据");
        if (onDone) onDone();
      } catch (err) {
        showToast(err.message);
      }
    }
  };
  body.addEventListener("click", handler);
}
