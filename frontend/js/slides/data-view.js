/** Data Studio Stage View: 2-Choice Onboarding, 8x8 Grid Picker, 16-Style Live Preview, 3-State Decoupling & Mini-Data Drawer. */
import { $, escapeHtml, showToast } from "../core/events.js";
import { cleanRichOrPlain, sanitizeRichHtml } from "../core/rich-text.js";
import { markDirty, state } from "../core/store.js";
import { getGlobalTypo } from "../core/typography.js";
import { buildInteractiveBoxHtml } from "../canvas/interactive-box.js";
import { computeTableSig } from "../connectors/connector-registry.js";
import { renderLiveDiffBarHtml } from "../connectors/live-sync-ui.js";
import { SampleConnector } from "../connectors/sample-connector.js";
import { RestJsonConnector } from "../connectors/rest-connector.js";
import { DATA_STYLES, INLINE_TABLE_VARIANTS } from "./data-style-gallery.js";
import { getActiveDataBlock, getSlideBlocks, isMultiBlockSlide } from "./multi-block.js";

function _toNum(v) {
  const s = String(v ?? "").trim().replace(/,/g, "").replace(/%$/, "");
  if (!s || /^[-—–/]+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function _isSummaryCol(h) {
  return /合计|总计|均分|平均|总分|汇总|total|sum|avg/i.test(String(h || ""));
}

function _isLowerBetter(h) {
  return /逾期|缺陷|故障|投诉|异常|返工|报废|延期|积压|未完成|超时|错误/.test(String(h || ""));
}

function _detectKeyCol(headers, rows, cfg) {
  if (cfg?.highlight_col !== null && cfg?.highlight_col !== undefined && cfg.highlight_col !== "") {
    const idx = Number(cfg.highlight_col);
    if (idx >= 1 && idx < headers.length) return idx;
  }
  for (let ci = headers.length - 1; ci >= 1; ci--) {
    if (/[率比]|得分|总分|均分|达成|完成/.test(String(headers[ci] || ""))) return ci;
  }
  for (let ci = headers.length - 1; ci >= 1; ci--) {
    if (rows.some((r) => _toNum(r?.[ci]) !== null)) return ci;
  }
  return Math.min(1, Math.max(0, headers.length - 1));
}

function _selectChartCols(headers, rows) {
  const nums = [];
  for (let ci = 1; ci < headers.length; ci++) {
    if (_isSummaryCol(headers[ci])) continue;
    if (rows.some((r) => _toNum(r?.[ci]) !== null)) nums.push(ci);
  }
  if (!nums.length) {
    for (let ci = 1; ci < headers.length; ci++) {
      if (rows.some((r) => _toNum(r?.[ci]) !== null)) nums.push(ci);
    }
  }
  const pct = nums.filter((ci) => /[率比%]/.test(headers[ci]) || rows.some((r) => String(r?.[ci] || "").includes("%")));
  const nonPct = nums.filter((ci) => !pct.includes(ci));
  if (nonPct.length >= 2 && pct.length) return nonPct.slice(0, 6);
  return (nums.length ? nums : [1]).slice(0, 6);
}

function _computeMainRectPct(slide) {
  const ov = slide.box_overrides?.main_block;
  const dock = slide.annot_dock || "bottom";
  const hasAnnot = dock !== "none" && (slide.extra_textboxes || []).some((t) => t && t.id === "data_annot");
  let def = { x: 3.8, y: 18.2, w: 92.4, h: 74.8 };
  if (hasAnnot) {
    const tb = slide.extra_textboxes.find((t) => t.id === "data_annot");
    if (dock === "bottom") {
      const ay = Number(tb.y) || 76.2;
      def = { x: 3.8, y: 18.2, w: 92.4, h: Math.max(30, ay - 18.2 - 1.6) };
    } else if (dock === "right") {
      const ax = Number(tb.x) || 68.0;
      def = { x: 3.8, y: 18.2, w: Math.max(40, ax - 3.8 - 1.6), h: 74.8 };
    } else if (dock === "top") {
      const aBot = (Number(tb.y) || 18.2) + (Number(tb.h) || 15.2);
      def = { x: 3.8, y: aBot + 1.6, w: 92.4, h: Math.max(30, 93.0 - aBot - 1.6) };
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
    if (ci === 0) return mode === "avg" ? "平均" : "合计";
    const vals = rows.map((r) => _toNum(r?.[ci])).filter((v) => v !== null);
    if (!vals.length) return "—";
    const isPct = /[率比%]/.test(h) || rows.some((r) => String(r?.[ci] || "").includes("%"));
    const res = mode === "avg" || isPct ? vals.reduce((a, b) => a + b, 0) / vals.length : vals.reduce((a, b) => a + b, 0);
    return isPct ? `${res.toFixed(1)}%` : `${Number(res.toFixed(1))}`;
  });
}

function _heatColor(val, minV, maxV, lowerBetter) {
  if (val === null) return "";
  const ratio = maxV > minV ? (val - minV) / (maxV - minV) : 0.5;
  const good = lowerBetter ? 1 - ratio : ratio;
  if (good >= 0.7) return "background:#dcfce7;color:#166534;font-weight:700";
  if (good <= 0.3) return "background:#fee2e2;color:#991b1b;font-weight:700";
  return "background:#fef9c3;color:#854d0e";
}

function _renderTableStyle(blk, blkIdx, variant, ctx) {
  const headers = blk.headers || [];
  const rows = blk.rows || [];
  const keyCol = _detectKeyCol(headers, rows, blk);
  const charcoal = state.draft?.theme?.mood === "charcoal_executive";
  const fontPt = Number(blk.table_font_pt) || (rows.length > 7 ? 10.5 : 12);
  const px = Math.max(9, Math.round(fontPt * ctx.scalePx * 1.15));
  const alignMode = blk.table_align || "auto";
  const isEd = !ctx.isPresent;

  const colNums = headers.map((_, ci) => rows.map((r) => _toNum(r?.[ci])).filter((v) => v !== null));
  const colMax = colNums.map((arr) => (arr.length ? Math.max(...arr, 1) : 1));
  const colMin = colNums.map((arr) => (arr.length ? Math.min(...arr) : 0));

  const sumRow = _buildSummaryRow(headers, rows, blk.summary_mode || "none");

  const cellAlign = (ci, v) => {
    if (alignMode !== "auto") return alignMode;
    if (ci === 0) return "left";
    return _toNum(v) !== null ? "right" : "center";
  };

  let showRows = rows.map((r, ri) => ({ r, ri }));
  if (variant === "kpi_rank_table") {
    const lb = _isLowerBetter(headers[keyCol]);
    showRows.sort((a, b) => {
      const av = _toNum(a.r?.[keyCol]) ?? -1e9;
      const bv = _toNum(b.r?.[keyCol]) ?? -1e9;
      return lb ? av - bv : bv - av;
    });
  }

  const ths = headers
    .map((h, ci) => {
      const focus = variant === "tbl_focus_col" && ci === keyCol;
      return `<th class="${focus ? "is-focus-col" : ""}" style="text-align:${cellAlign(ci, h)}" ${
        isEd ? `contenteditable="true" data-ds-cell="h:${blkIdx}:${ci}"` : ""
      }>${escapeHtml(h)}</th>`;
    })
    .join("");

  const trs = showRows
    .map(({ r, ri }, dispIdx) => {
      const tds = headers
        .map((h, ci) => {
          const val = r?.[ci] ?? "";
          const focus = variant === "tbl_focus_col" && ci === keyCol;
          let extraStyle = `text-align:${cellAlign(ci, val)};`;
          let barHtml = "";
          if (variant === "mat_heat_table" && ci >= 1) {
            extraStyle += _heatColor(_toNum(val), colMin[ci], colMax[ci], _isLowerBetter(h));
          }
          if (variant === "tbl_inline_bars" && ci === keyCol) {
            const nv = _toNum(val);
            const pct = nv !== null ? Math.max(4, Math.min(96, (nv / (colMax[ci] || 1)) * 92)) : 0;
            barHtml = `<span class="ds-inline-bar-bg" style="width:${pct.toFixed(1)}%"></span>`;
          }
          const rankPref = variant === "kpi_rank_table" && ci === 0 ? `<span class="ds-rank-badge${dispIdx < 3 ? " is-top" : ""}" style="margin-right:4px">${dispIdx + 1}</span>` : "";
          return `<td class="${focus ? "is-focus-col" : ""}${barHtml ? " ds-inline-bar-cell" : ""}" style="${extraStyle}" ${
            isEd ? `contenteditable="true" data-ds-cell="r:${blkIdx}:${ri}:${ci}"` : ""
          }>${rankPref}${escapeHtml(val)}${barHtml}</td>`;
        })
        .join("");
      return `<tr class="${dispIdx % 2 === 1 ? "is-alt" : ""}">${tds}</tr>`;
    })
    .join("");

  const sumHtml = sumRow
    ? `<tr class="is-sum">${sumRow.map((v, ci) => `<td style="text-align:${cellAlign(ci, v)}">${escapeHtml(v)}</td>`).join("")}</tr>`
    : "";

  return `<div class="ds-tbl-wrap"><table class="ds-tbl${charcoal ? " is-charcoal" : ""}" style="font-size:${px}px"><thead><tr>${ths}</tr></thead><tbody>${trs}${sumHtml}</tbody></table></div>`;
}

function _renderKpiOrProgressStyle(blk, variant) {
  const headers = blk.headers || [];
  const rows = blk.rows || [];
  const keyCol = _detectKeyCol(headers, rows, blk);
  const keyName = headers[keyCol] || "核心指标";
  const lowerBetter = _isLowerBetter(keyName);
  const targetVal = Number(blk.target_value) || 90;

  const items = rows.map((r, i) => ({
    name: String(r?.[0] || `项目 ${i + 1}`),
    raw: String(r?.[keyCol] ?? "—"),
    num: _toNum(r?.[keyCol]) ?? 0,
    sub: headers.length > 2 ? `${headers[1]}: ${r?.[1] ?? "—"}` : keyName,
    row: r,
  }));
  const maxV = Math.max(1, ...items.map((x) => Math.abs(x.num)));
  const isPct = /[率比%]/.test(keyName) || items.some((x) => x.raw.includes("%"));
  const avg = items.length ? items.reduce((a, b) => a + b.num, 0) / items.length : 0;

  if (variant === "kpi_cards") {
    const shown = items.slice(0, 4);
    return `<div class="ds-kpi-grid" style="grid-template-columns:repeat(${Math.min(4, Math.max(2, shown.length))},1fr)">
      ${shown
        .map(
          (it, idx) => `<div class="ds-kpi-card${idx === 0 ? " is-hero" : ""}">
            <div class="ds-kpi-lbl">${escapeHtml(it.name)}</div>
            <div class="ds-kpi-val">${escapeHtml(it.raw)}</div>
            <div class="ds-kpi-sub">${escapeHtml(keyName)} · ${escapeHtml(it.sub)}</div>
          </div>`
        )
        .join("")}
    </div>`;
  }

  if (variant === "kpi_hero_rank") {
    const sorted = items.slice().sort((a, b) => (lowerBetter ? a.num - b.num : b.num - a.num));
    const hero = sorted[0] || { name: "综合均值", raw: isPct ? `${avg.toFixed(1)}%` : avg.toFixed(1), sub: keyName };
    return `<div class="ds-split-2">
      <div class="ds-kpi-card is-hero">
        <div class="ds-kpi-lbl">TOP 1 · ${escapeHtml(keyName)}</div>
        <div class="ds-kpi-val">${escapeHtml(hero.raw)}</div>
        <div class="ds-kpi-sub">${escapeHtml(hero.name)} · 均值 ${isPct ? avg.toFixed(1) + "%" : avg.toFixed(1)}</div>
      </div>
      <div class="ds-rank-list">
        ${sorted
          .slice(0, 6)
          .map(
            (it, i) => `<div class="ds-rank-row">
              <span class="ds-rank-badge${i < 3 ? " is-top" : ""}">${i + 1}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
              <div class="ds-bar-track"><div class="ds-bar-fill" style="width:${Math.max(5, Math.min(100, (it.num / maxV) * 100)).toFixed(1)}%"></div></div>
              <strong style="text-align:right">${escapeHtml(it.raw)}</strong>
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
    return `<div class="ds-rank-list" style="height:100%">
      <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;color:var(--muted);margin-bottom:2px">
        <span>${escapeHtml(keyName)}${variant === "prog_target_bar" ? `（红线目标：${targetVal}${isPct ? "%" : ""}）` : ""}</span>
        <span>均值：${isPct ? avg.toFixed(1) + "%" : avg.toFixed(1)}</span>
      </div>
      ${sorted
        .slice(0, 8)
        .map(
          (it, i) => `<div class="ds-rank-row">
            <span class="ds-rank-badge${i < 3 ? " is-top" : ""}">${i + 1}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
            <div class="ds-bar-track" style="height:${variant === "kpi_capsule_rank" ? 13 : 10}px">
              <div class="ds-bar-fill" style="width:${Math.max(4, Math.min(100, (it.num / scaleMax) * 100)).toFixed(1)}%"></div>
              ${tPos !== null ? `<span class="ds-target-line" style="left:${tPos.toFixed(1)}%"></span>` : ""}
            </div>
            <strong style="text-align:right;color:var(--pri-deep)">${escapeHtml(it.raw)}</strong>
          </div>`
        )
        .join("")}
    </div>`;
  }

  if (variant === "prog_donut_split") {
    const pct = Math.max(0, Math.min(100, isPct ? avg : (avg / Math.max(1, targetVal)) * 100));
    const r = 44;
    const c = 2 * Math.PI * r;
    const dash = ((pct / 100) * c).toFixed(1);
    return `<div class="ds-split-2">
      <div class="ds-chart-card" style="align-items:center;justify-content:center">
        <svg viewBox="0 0 120 120" width="120" height="120">
          <circle cx="60" cy="60" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="14"/>
          <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--pri)" stroke-width="14" stroke-dasharray="${dash} ${c.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 60 60)"/>
          <text x="60" y="58" text-anchor="middle" font-size="18" font-weight="800" fill="var(--pri-deep)">${pct.toFixed(0)}%</text>
          <text x="60" y="74" text-anchor="middle" font-size="9" fill="#64748b">整体均值</text>
        </svg>
      </div>
      <div class="ds-rank-list">
        ${items
          .slice(0, 6)
          .map(
            (it, i) => `<div class="ds-rank-row">
              <span class="ds-rank-badge${i < 2 ? " is-top" : ""}">${i + 1}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700">${escapeHtml(it.name)}</span>
              <div class="ds-bar-track"><div class="ds-bar-fill" style="width:${Math.max(5, Math.min(100, (it.num / maxV) * 100)).toFixed(1)}%"></div></div>
              <strong style="text-align:right">${escapeHtml(it.raw)}</strong>
            </div>`
          )
          .join("")}
      </div>
    </div>`;
  }

  // prog_kanban: 3-tier red/amber/green board (supports lower-better!)
  const good = [];
  const warn = [];
  const risk = [];
  items.forEach((it) => {
    const stTxt = it.row.join(" ");
    if (/已完成|达标|优秀/.test(stTxt)) { good.push(it); return; }
    if (/滞后|预警|逾期|阻塞/.test(stTxt)) { risk.push(it); return; }
    const ratio = isPct ? it.num / Math.max(1, targetVal) : it.num / maxV;
    const score = lowerBetter ? 1 - ratio : ratio;
    if (score >= 0.85) good.push(it);
    else if (score >= 0.55) warn.push(it);
    else risk.push(it);
  });
  const colHtml = (title, bg, fg, list) => `<div class="ds-kb-col">
    <div class="ds-kb-head" style="background:${bg};color:${fg}"><span>${title}</span><span>${list.length}</span></div>
    ${list.slice(0, 5).map((x) => `<div class="ds-kb-item"><span>${escapeHtml(x.name)}</span><strong>${escapeHtml(x.raw)}</strong></div>`).join("") || '<div class="muted-xs" style="padding:6px">暂无</div>'}
  </div>`;
  return `<div class="ds-kanban">
    ${colHtml("达标 / 领跑", "#dcfce7", "#166534", good)}
    ${colHtml("推进 / 关注", "#fef9c3", "#854d0e", warn)}
    ${colHtml("滞后 / 预警", "#fee2e2", "#991b1b", risk)}
  </div>`;
}

function _renderChartStyle(blk, variant) {
  const headers = blk.headers || [];
  const rows = blk.rows || [];
  const valCols = _selectChartCols(headers, rows);
  const palette = ["var(--pri)", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444"];
  const W = 520;
  const H = 220;
  const padL = 42;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  if (variant === "mat_full_line") {
    const cats = valCols.map((ci) => headers[ci]);
    const allNums = [];
    rows.forEach((r) => valCols.forEach((ci) => { const n = _toNum(r?.[ci]); if (n !== null) allNums.push(n); }));
    const minV = allNums.length ? Math.min(0, Math.min(...allNums) * 0.9) : 0;
    const maxV = allNums.length ? Math.max(...allNums) * 1.08 : 100;
    const span = Math.max(1, maxV - minV);

    const seriesSvg = rows.slice(0, 6).map((r, ri) => {
      const col = palette[ri % palette.length];
      let d = "";
      let pts = "";
      let started = false;
      valCols.forEach((ci, xi) => {
        const n = _toNum(r?.[ci]);
        if (n === null) { started = false; return; } // gap on missing point!
        const x = padL + (cats.length > 1 ? (xi / (cats.length - 1)) * pw : pw / 2);
        const y = padT + ph - ((n - minV) / span) * ph;
        d += `${started ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)} `;
        started = true;
        pts += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="${col}" stroke="#fff" stroke-width="1.2"/>`;
        if (blk.chart_show_labels !== false && ri < 2) {
          pts += `<text x="${x.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="9" fill="#334155">${n}</text>`;
        }
      });
      return `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>${pts}`;
    }).join("");

    const xLbls = cats.map((c, xi) => {
      const x = padL + (cats.length > 1 ? (xi / (cats.length - 1)) * pw : pw / 2);
      return `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${escapeHtml(c)}</text>`;
    }).join("");

    return `<div class="ds-chart-card">
      <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:10px;margin-bottom:2px">
        ${rows.slice(0, 6).map((r, i) => `<span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${palette[i % palette.length]};margin-right:3px"></i>${escapeHtml(r?.[0] || "")}</span>`).join("")}
      </div>
      <svg class="ds-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="#cbd5e1"/>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#f1f5f9"/>
        <line x1="${padL}" y1="${padT + ph / 2}" x2="${W - padR}" y2="${padT + ph / 2}" stroke="#f1f5f9"/>
        ${seriesSvg}${xLbls}
      </svg>
    </div>`;
  }

  // Bar / Stacked / Chart+Points
  const shownRows = rows.slice(0, 8);
  const colsUsed = valCols.slice(0, 3);
  const isStacked = variant === "ins_stacked_alert";
  let maxVal = 1;
  shownRows.forEach((r) => {
    if (isStacked) {
      const s = colsUsed.reduce((acc, ci) => acc + Math.max(0, _toNum(r?.[ci]) || 0), 0);
      maxVal = Math.max(maxVal, s);
    } else {
      colsUsed.forEach((ci) => { maxVal = Math.max(maxVal, Math.abs(_toNum(r?.[ci]) || 0)); });
    }
  });

  const grpW = pw / Math.max(1, shownRows.length);
  const barsSvg = shownRows
    .map((r, ri) => {
      const gx = padL + ri * grpW;
      let inner = "";
      if (isStacked) {
        const bw = Math.min(34, grpW * 0.56);
        let curY = padT + ph;
        colsUsed.forEach((ci, si) => {
          const v = Math.max(0, _toNum(r?.[ci]) || 0);
          const bh = (v / maxVal) * ph;
          curY -= bh;
          inner += `<rect x="${(gx + (grpW - bw) / 2).toFixed(1)}" y="${curY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${palette[si % palette.length]}"/>`;
        });
      } else {
        const bw = Math.min(26, (grpW * 0.72) / Math.max(1, colsUsed.length));
        const startX = gx + (grpW - bw * colsUsed.length) / 2;
        colsUsed.forEach((ci, si) => {
          const v = Math.max(0, _toNum(r?.[ci]) || 0);
          const bh = (v / maxVal) * ph;
          const x = startX + si * bw;
          const y = padT + ph - bh;
          inner += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(4, bw - 2).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${palette[si % palette.length]}"/>`;
          if (blk.chart_show_labels !== false && colsUsed.length <= 2) {
            inner += `<text x="${(x + bw / 2).toFixed(1)}" y="${Math.max(12, y - 4).toFixed(1)}" text-anchor="middle" font-size="9" fill="#334155">${escapeHtml(r?.[ci] ?? "")}</text>`;
          }
        });
      }
      const lbl = String(r?.[0] || "").slice(0, 6);
      inner += `<text x="${(gx + grpW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${escapeHtml(lbl)}</text>`;
      return inner;
    })
    .join("");

  const chartSvgHtml = `<div class="ds-chart-card">
    <div style="display:flex;gap:10px;font-size:10px;margin-bottom:2px">
      ${colsUsed.map((ci, si) => `<span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${palette[si % palette.length]};margin-right:3px"></i>${escapeHtml(headers[ci])}</span>`).join("")}
    </div>
    <svg class="ds-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="#cbd5e1"/>
      ${barsSvg}
    </svg>
  </div>`;

  if (variant === "ins_chart_points" || variant === "ins_stacked_alert") {
    const keyCol = _detectKeyCol(headers, rows, blk);
    const sorted = rows.map((r) => ({ n: r?.[0] || "", v: _toNum(r?.[keyCol]) ?? 0, raw: r?.[keyCol] ?? "" })).sort((a, b) => b.v - a.v);
    const top = sorted[0];
    const bot = sorted[sorted.length - 1];
    return `<div style="display:grid;grid-template-columns:1fr 34%;gap:10px;width:100%;height:100%">
      ${chartSvgHtml}
      <div class="ds-rank-list" style="justify-content:flex-start;gap:8px">
        <div style="font-size:11px;font-weight:800;color:var(--pri-deep)">${variant === "ins_stacked_alert" ? "异常波动预警" : "核心自动洞察"}</div>
        <div class="ds-kb-item"><span>领跑项</span><strong>${escapeHtml(top?.n || "—")} (${escapeHtml(top?.raw || "")})</strong></div>
        <div class="ds-kb-item"><span>末位关注</span><strong style="color:#dc2626">${escapeHtml(bot?.n || "—")} (${escapeHtml(bot?.raw || "")})</strong></div>
        <div class="ds-kb-item"><span>覆盖样本</span><strong>${rows.length} 组 · ${valCols.length} 指标</strong></div>
      </div>
    </div>`;
  }
  return chartSvgHtml;
}

function _renderSingleBlockHtml(blk, blkIdx, variant, ctx) {
  if (INLINE_TABLE_VARIANTS.has(variant)) {
    return _renderTableStyle(blk, blkIdx, variant, ctx);
  }
  if (["kpi_cards", "kpi_hero_rank", "kpi_capsule_rank", "prog_bars_card", "prog_donut_split", "prog_target_bar", "prog_kanban"].includes(variant)) {
    return _renderKpiOrProgressStyle(blk, variant);
  }
  return _renderChartStyle(blk, variant);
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
      <div class="ds-onb-desc">拖动或点击下方 8×8 网格即时生成商务三线表，或直接按 <b>Ctrl/Cmd + V</b> 粘贴 Excel / WPS 选区（完整保留表头换行与空 A1）。</div>
      <div class="grid-picker-wrap">
        <div class="grid-picker" id="gridPicker">${cells.join("")}</div>
        <div class="gp-lbl" id="gpLbl">移动鼠标选择行列（默认 4×4）</div>
      </div>
    </div>
    <div class="ds-onb-card">
      <div class="ds-onb-title">② 接入 Data Connector 插件</div>
      <div class="ds-onb-desc">一键载入内置通用商务数据集，或输入任意企业内部 HTTP JSON / CSV 接口实时拉取（支持变动差异核对，绝不覆盖文字）。</div>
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

  // Title & Subtitle boxes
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

  if (slide.subtitle || slide.subtitle_html || !isPresent) {
    const sRect = Object.assign({ x: 3.8, y: 11.4, w: 92.4, h: 4.8, font_pt: 13.5, align: "left" }, ovs.subtitle || {});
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
    const mainRect = _computeMainRectPct(slide);
    const previewStyle = !isPresent ? state.previewStyle : null;
    let mainInner = "";

    if (isMultiBlockSlide(slide)) {
      const lay = slide.multi_layout || (blocks.length === 2 ? "split_h" : blocks.length === 3 ? "row_3" : "grid_4");
      const activeIdx = Math.max(0, Math.min(blocks.length - 1, Number(state.activeSubBlockIdx) || 0));
      mainInner = `<div class="ds-multi-grid lay-${escapeHtml(lay)}">${blocks
        .slice(0, 4)
        .map((blk, bi) => {
          const v = bi === activeIdx && previewStyle ? previewStyle : blk.variant || "tbl_three_line";
          return `<div class="ds-sub-card${!isPresent && bi === activeIdx ? " is-active-sub" : ""}" data-sub-idx="${bi}">
            ${blk.subtitle ? `<div class="ds-sub-hdr">${escapeHtml(blk.subtitle)}</div>` : ""}
            <div class="ds-sub-body">${_renderSingleBlockHtml(blk, bi, v, ctx)}</div>
          </div>`;
        })
        .join("")}</div>`;
    } else {
      const v = previewStyle || slide.variant || "tbl_three_line";
      mainInner = `<div class="ds-main-inner">${_renderSingleBlockHtml(slide, 0, v, ctx)}</div>`;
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

  // Extra textboxes (including dockable data_annot)
  const typo = getGlobalTypo(state.draft);
  (slide.extra_textboxes || []).forEach((tb) => {
    const px = Math.max(10, Math.round((Number(tb.font_pt) || 12.5) * scalePx * 1.15));
    const stCls = tb.style === "tint" ? "etb-tint" : tb.style === "accent_bar" ? "etb-accent" : tb.style === "transparent" ? "etb-trans" : "etb-card";
    const tHtml = cleanRichOrPlain(tb.title_html, tb.title || "");
    const bHtml = cleanRichOrPlain(tb.text_html, tb.text || "");
    const indStyle = typo.first_line_indent_em ? `text-indent:${typo.first_line_indent_em}em;` : "";
    parts.push(
      buildInteractiveBoxHtml({
        id: `etb:${tb.id}`,
        label: tb.id === "data_annot" ? "核心解读框" : "自由文本框",
        rect: tb,
        isPresent,
        extraClass: `ibox-etb ${stCls}`,
        innerHtml: `<div class="etb-inner" style="text-align:${tb.align || "left"}">
          ${tHtml || !isPresent ? `<div class="etb-ttl" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:title_html" data-base-pt="${tb.font_pt || 12.5}" data-placeholder="小标题…" style="font-size:${px}px">${tHtml}</div>` : ""}
          <div class="etb-body" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:text_html" data-base-pt="${tb.font_pt || 12.5}" data-placeholder="点击直接输入解读内容…" style="font-size:${px}px;line-height:${typo.line_spacing};${indStyle}">${bHtml}</div>
        </div>`,
      })
    );
  });

  return parts.join("");
}

export function renderDataControlsHtml(slide) {
  const blocks = getSlideBlocks(slide);
  const hasData = blocks.some((b) => Array.isArray(b.headers) && b.headers.length > 0);
  const blk = getActiveDataBlock(slide);
  const isMulti = isMultiBlockSlide(slide);
  const activeIdx = Math.max(0, Math.min(blocks.length - 1, Number(state.activeSubBlockIdx) || 0));

  const diffBanner = renderLiveDiffBarHtml(slide);
  if (!hasData) {
    return `${diffBanner}<div class="ed-row"><span class="ed-hint">在上方画布拉取 8×8 表格、直接 <b>Ctrl+V</b> 粘贴 Excel 数据，或点击右侧示例 / HTTP 接口快速接入。</span></div>`;
  }

  const subTabs = isMulti
    ? `<span class="ed-lbl">数据块：</span>
       ${blocks
         .map(
           (b, i) => `<button type="button" class="pill-btn${i === activeIdx ? " active" : ""}" data-select-sub="${i}">#${i + 1} ${escapeHtml((b.subtitle || "块").slice(0, 8))}</button>`
         )
         .join("")}
       <select id="selMultiLay" class="sel" style="height:24px;font-size:11px">
         <option value="split_h"${slide.multi_layout === "split_h" ? " selected" : ""}>左右双栏</option>
         <option value="stack_v"${slide.multi_layout === "stack_v" ? " selected" : ""}>上下叠放</option>
         <option value="row_3"${slide.multi_layout === "row_3" ? " selected" : ""}>三列并排</option>
         <option value="grid_4"${slide.multi_layout === "grid_4" ? " selected" : ""}>四宫格</option>
       </select>
       <button type="button" class="btn btn-xs" id="btnSplitSubBlocks">拆回独立页</button>`
    : "";

  return `${diffBanner}<div class="ed-row">
    ${subTabs}
    <button type="button" class="btn btn-xs${state.dataDrawerOpen ? " btn-pri" : ""}" id="btnToggleDataDrawer">✎ 展开改数浮层</button>
    <button type="button" class="btn btn-xs" id="btnAddSubBlock">+ 同页加表 (${blocks.length}/4)</button>
    <button type="button" class="btn btn-xs" id="btnRepullData">↻ 重拉数据</button>
    <button type="button" class="btn btn-xs" id="btnCopyTsv">复制 TSV</button>
    <span class="sp"></span>
    <span class="muted-xs">${(blk?.rows || []).length} 行 × ${(blk?.headers || []).length} 列 · 表格单击改字，Alt+Enter 换行</span>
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
      <span>底层数据编辑抽屉${isMultiBlockSlide(slide) ? `（数据块 #${(Number(state.activeSubBlockIdx) || 0) + 1}）` : ""}</span>
      <button type="button" class="btn btn-xs" data-mdd-act="add_row">+ 行</button>
      <button type="button" class="btn btn-xs" data-mdd-act="del_row">- 行</button>
      <button type="button" class="btn btn-xs" data-mdd-act="add_col">+ 列</button>
      <button type="button" class="btn btn-xs" data-mdd-act="del_col">- 列</button>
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
  if (!blk) return;
  blk.headers = headers;
  blk.rows = rows;
  if (blk === slide) {
    if (meta.title && (!slide.title || slide.title === "数据专题分析页" || slide.title === "新建数据页")) {
      slide.title = meta.title;
    }
    if (meta.data_source) {
      slide.data_source = meta.data_source;
      slide.source_sig = computeTableSig(headers, rows);
      slide.source_edited = false;
      slide._liveDiff = null;
    }
  } else {
    if (meta.title) blk.subtitle = meta.title;
  }
  markDirty({ immediate: true });
}

export async function openRepullDataModal(slide, { onDone }) {
  const modal = $("repullDataModal");
  const body = $("repullDataBody");
  if (!modal || !body || !slide) return;
  const samples = await SampleConnector.listDatasets();
  state.sampleDatasets = samples;

  body.innerHTML = `
    <div class="muted-xs" style="margin-bottom:8px">重新拉取示例数据或外部 HTTP JSON/CSV 数据源（你的标题与核心解读框文字将完整保留）：</div>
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
      <input type="url" id="inpRepullUrl" value="${escapeHtml(slide.data_source?.connector_id === "rest_json" ? slide.data_source.target : "")}" placeholder="输入外部 HTTP JSON / CSV 接口 URL" />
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
