/** L2 Right Drawer: Contextual Property Inspector + Top-3 Real-Data Live Recommender + 22-Style Gallery. */
import { escapeHtml } from "../core/events.js";
import { state } from "../core/store.js";
import { ATT_LABELS, ATT_SIDE_POSITIONS, ensureAttachmentsObj, extractAttFlags } from "./data-attachments.js";
import { hasColView } from "./data-col-view.js";
import { getChartLabelMode } from "./data-layout-math.js";
import {
  CHART_VARIANTS,
  COL_GEOM_VARIANTS,
  DATA_STYLES,
  INLINE_TABLE_VARIANTS,
  analyzeDataProfile,
  detectKeyCol,
  evaluateStyleFit,
  rankStylesForProfile,
  selectChartCols,
} from "./data-profile.js";
import { renderSingleBlockThumbHtml } from "./data-view.js";
import { getActiveDataBlock, getSlideBlocks, isMultiBlockSlide } from "./multi-block.js";

// Backward-compatible re-exports
export { DATA_STYLES, INLINE_TABLE_VARIANTS, analyzeDataProfile, evaluateStyleFit };

const SERIES_SWATCH_CHOICES = [
  "#2563eb",
  "#0f766e",
  "#ea580c",
  "#4f46e5",
  "#16a34a",
  "#dc2626",
  "#64748b",
  "#9333ea",
];

function _miniThumbSvg(code) {
  const c = "var(--theme-primary)";
  if (code === "T5") {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="4" y="3" width="20" height="9" rx="1" fill="${c}" opacity="0.9"/>
      <rect x="26" y="3" width="24" height="4" rx="1" fill="${c}" opacity="0.55"/>
      <rect x="52" y="3" width="24" height="4" rx="1" fill="${c}" opacity="0.55"/>
      <rect x="26" y="8" width="11" height="4" rx="1" fill="${c}" opacity="0.85"/>
      <rect x="39" y="8" width="11" height="4" rx="1" fill="${c}" opacity="0.85"/>
      <rect x="52" y="8" width="11" height="4" rx="1" fill="${c}" opacity="0.85"/>
      <rect x="65" y="8" width="11" height="4" rx="1" fill="${c}" opacity="0.85"/>
      <rect x="4" y="15" width="72" height="3" rx="1" fill="#cbd5e1"/>
      <rect x="4" y="21" width="72" height="3" rx="1" fill="#e2e8f0"/>
    </svg>`;
  }
  if (code === "K5") {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="4" y="5" width="44" height="4" rx="2" fill="#e2e8f0"/>
      <text x="52" y="9" font-size="7" font-weight="800" fill="#16a34a">▲+12</text>
      <rect x="4" y="13" width="36" height="4" rx="2" fill="#e2e8f0"/>
      <text x="52" y="17" font-size="7" font-weight="800" fill="#16a34a">▲+6</text>
      <rect x="4" y="21" width="28" height="4" rx="2" fill="#e2e8f0"/>
      <text x="52" y="25" font-size="7" font-weight="800" fill="#dc2626">▼-4</text>
    </svg>`;
  }
  if (code === "P5" || code === "P6") {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <circle cx="9" cy="8" r="3" fill="#16a34a"/><rect x="16" y="6" width="58" height="4" rx="1.5" fill="#cbd5e1"/>
      <circle cx="9" cy="15" r="3" fill="#d97706"/><rect x="16" y="13" width="48" height="4" rx="1.5" fill="#cbd5e1"/>
      <circle cx="9" cy="22" r="3" fill="#dc2626"/><rect x="16" y="20" width="54" height="4" rx="1.5" fill="#e2e8f0"/>
    </svg>`;
  }
  if (code === "C5") {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="6" y="5" width="32" height="5" rx="1" fill="${c}"/>
      <rect x="39" y="5" width="22" height="5" rx="1" fill="#0f766e"/>
      <rect x="62" y="5" width="12" height="5" rx="1" fill="#94a3b8"/>
      <rect x="6" y="13" width="20" height="5" rx="1" fill="${c}"/>
      <rect x="27" y="13" width="30" height="5" rx="1" fill="#0f766e"/>
      <rect x="58" y="13" width="16" height="5" rx="1" fill="#94a3b8"/>
      <rect x="6" y="21" width="42" height="5" rx="1" fill="${c}"/>
      <rect x="49" y="21" width="14" height="5" rx="1" fill="#0f766e"/>
      <rect x="64" y="21" width="10" height="5" rx="1" fill="#94a3b8"/>
    </svg>`;
  }
  if (code === "C6") {
    return `<svg viewBox="0 0 80 28" width="100%" height="100%">
      <rect x="4" y="3" width="34" height="10" rx="1.5" fill="#fff" stroke="#cbd5e1"/>
      <polyline points="7,10 15,7 24,8 34,5" fill="none" stroke="${c}" stroke-width="1.5"/>
      <rect x="42" y="3" width="34" height="10" rx="1.5" fill="#fff" stroke="#cbd5e1"/>
      <polyline points="45,9 53,10 62,7 72,6" fill="none" stroke="#64748b" stroke-width="1.5"/>
      <rect x="4" y="15" width="34" height="10" rx="1.5" fill="#fff" stroke="#cbd5e1"/>
      <polyline points="7,22 15,20 24,21 34,18" fill="none" stroke="#64748b" stroke-width="1.5"/>
      <rect x="42" y="15" width="34" height="10" rx="1.5" fill="#fff" stroke="#cbd5e1"/>
      <polyline points="45,21 53,19 62,22 72,19" fill="none" stroke="#64748b" stroke-width="1.5"/>
    </svg>`;
  }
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

function _renderContextualL2PropsHtml(slide, blk, activeVar) {
  if (!blk || !Array.isArray(blk.headers) || !blk.headers.length) return "";
  const isMulti = isMultiBlockSlide(slide);
  const subIdx = isMulti ? Math.max(0, Number(state.activeSubBlockIdx) || 0) : 0;
  const selCol = state.selDataCol && state.selDataCol.blockIdx === subIdx ? state.selDataCol : null;
  const selAtt = state.selAtt && state.selAtt.blockIdx === subIdx ? state.selAtt : null;

  const attObj = blk.attachments || blk.att || {};
  const attFlags = extractAttFlags(blk) || { kpi: false, side: false, points: false, alert: false, side_pos: "auto", alert_pos: "bottom" };
  const hiddenCols = Array.isArray(blk.hidden_cols) ? blk.hidden_cols.map(Number).filter((ci) => ci >= 1 && ci < blk.headers.length) : [];
  const isChart = CHART_VARIANTS.has(activeVar);
  const isTableGeom = COL_GEOM_VARIANTS.has(activeVar);
  const needsTarget = ["prog_target_bar", "prog_status_light", "kpi_hero_rank", "mat_heat_table", "prog_kanban"].includes(activeVar);
  const sumMode = blk.summary_mode || "none";
  const numFmt = blk.num_format || "auto";
  const keyCol = detectKeyCol(blk.headers, blk.rows || [], blk);

  let colInspector = "";
  if (selCol && blk.headers[selCol.rawCol] !== undefined) {
    const ci = selCol.rawCol;
    const hName = blk.headers[ci] || `列 ${ci + 1}`;
    const curSort = blk.sort && Number(blk.sort.col) === ci ? blk.sort.dir : "none";
    const curAlign = (blk.col_align && blk.col_align[String(ci)]) || "";
    const isFocus = ci === keyCol && ci >= 1;
    colInspector = `
      <div class="l2-card is-accent">
        <div class="l2-card-hd">
          <strong>列属性：${escapeHtml(hName)}</strong>
          <button type="button" class="pill-btn" data-l2-act="col_clear">完成</button>
        </div>
        <div class="gal-opt-row">
          ${ci >= 1 ? `<button type="button" class="pill-btn${isFocus ? " active" : ""}" data-l2-act="col_focus">★ 核心列</button>` : ""}
          <button type="button" class="pill-btn${curSort === "desc" ? " active" : ""}" data-l2-act="col_sort" data-val="desc">降序 ↓</button>
          <button type="button" class="pill-btn${curSort === "asc" ? " active" : ""}" data-l2-act="col_sort" data-val="asc">升序 ↑</button>
          ${curSort !== "none" ? `<button type="button" class="pill-btn" data-l2-act="col_sort" data-val="none">原序</button>` : ""}
          ${ci >= 1 && blk.headers.length - hiddenCols.length > 2 ? `<button type="button" class="pill-btn" data-l2-act="col_hide" title="非破坏性隐藏：底层数据100%保留">隐藏此列</button>` : ""}
        </div>
        <div class="gal-opt-row">
          <span class="muted-xs">对齐：</span>
          ${[["", "自动"], ["left", "左"], ["center", "中"], ["right", "右"]]
            .map(([a, l]) => `<button type="button" class="pill-btn${curAlign === a ? " active" : ""}" data-l2-act="col_align" data-val="${a}">${l}</button>`)
            .join("")}
        </div>
      </div>`;
  }

  let hiddenRestoreHtml = "";
  if (hiddenCols.length > 0 || hasColView(blk)) {
    hiddenRestoreHtml = `
      <div class="gal-opt-row">
        <span class="muted-xs">列视图：</span>
        ${hiddenCols
          .map((ci) => `<button type="button" class="pill-btn" data-restore-col="${ci}" title="点击恢复显示该列">+显「${escapeHtml(blk.headers[ci] || `列${ci + 1}`)}」</button>`)
          .join("")}
        <button type="button" class="pill-btn" data-l2-act="col_reset_all" style="margin-left:auto">重置列视图</button>
      </div>`;
  }

  // Series color overrides for charts
  let chartExtraHtml = "";
  if (isChart) {
    const valCols = selectChartCols(blk.headers, blk.rows || [], {
      allowMixedPct: activeVar === "mat_full_line" || activeVar === "chart_small_multiples",
      maxCols: 6,
    });
    const seriesNames =
      activeVar === "mat_full_line" || activeVar === "chart_small_multiples"
        ? (blk.rows || []).slice(0, 4).map((r, i) => String(r?.[0] || `系列${i + 1}`))
        : valCols.slice(0, 4).map((ci) => String(blk.headers[ci] || `指标${ci}`));
    const scMap = blk.series_colors || {};

    const lblMode = getChartLabelMode(blk);
    chartExtraHtml = `
      <div class="gal-opt-row">
        <span class="muted-xs">标签：</span>
        ${[["auto", "自动"], ["on", "开"], ["off", "关"]]
          .map(
            ([m, l]) =>
              `<button type="button" class="pill-btn${lblMode === m ? " active" : ""}" data-chart-lbl-mode="${m}" title="${m === "auto" ? "自动按宽度与系列数防重叠" : m === "on" ? "强制显示数据标签" : "隐藏数据标签"}">${l}</button>`
          )
          .join("")}
        ${activeVar !== "chart_small_multiples" ? `<label class="chk-mini" style="margin-left:auto"><input type="checkbox" id="chkChartTbl" ${blk.chart_show_table ? "checked" : ""} /><span>底表</span></label>` : ""}
        <label class="chk-mini"><input type="checkbox" id="chkChartGrad" ${blk.chart_gradient !== false ? "checked" : ""} /><span>渐变柱</span></label>
      </div>
      ${
        seriesNames.length
          ? `<div class="gal-opt-row">
              <span class="muted-xs">系列色：</span>
              ${seriesNames
                .map((nm, idx) => {
                  const curHex = scMap[nm] || scMap[String(idx)] || SERIES_SWATCH_CHOICES[idx % SERIES_SWATCH_CHOICES.length];
                  return `<label class="l2-series-pick" title="修改「${escapeHtml(nm)}」配色">
                    <input type="color" data-series-color-key="${escapeHtml(nm)}" value="${escapeHtml(curHex)}" />
                    <span class="l2-series-dot" style="background:${escapeHtml(curHex)}"></span>
                    <span>${escapeHtml(nm.slice(0, 4))}</span>
                  </label>`;
                })
                .join("")}
              ${Object.keys(scMap).length ? `<button type="button" class="pill-btn" data-l2-act="clear_series_colors">还原主题色</button>` : ""}
            </div>`
          : ""
      }`;
  }

  // Attachment custom text editor when side or alert or points is enabled
  let attTextInputs = "";
  if (attFlags.side || selAtt?.type === "side") {
    attTextInputs += `<div class="l2-att-edit">
      <input type="text" class="inp l2-inp-xs" id="inpAttSideTitle" placeholder="结论卡标题（默认：核心结论）" value="${escapeHtml(blk.side_title || "")}" />
      <textarea class="inp" id="inpAttSideText" rows="2" style="font-size:11px;padding:4px 7px;line-height:1.32;resize:vertical;min-height:44px" placeholder="自定义结论正文（支持回车换行，留空自动提炼标杆与末位）">${escapeHtml(blk.side_text || "")}</textarea>
    </div>`;
  }
  if (attFlags.alert || selAtt?.type === "alert") {
    attTextInputs += `<div class="l2-att-edit">
      <input type="text" class="inp l2-inp-xs" id="inpAttAlertText" placeholder="警示条文案（留空自动抓取薄弱项）" value="${escapeHtml(blk.alert_text || "")}" />
    </div>`;
  }

  const blocks = getSlideBlocks(slide);
  const subSwitcherHtml = isMulti
    ? `<div class="gal-opt-row" style="padding-bottom:4px;border-bottom:1px dashed var(--line-soft)">
        <span class="muted-xs">当前编辑块：</span>
        ${blocks
          .map((b, i) => {
            const rawLbl =
              b.subtitle && slide.subtitle && b.subtitle === slide.subtitle && b.subtitle.length > 16
                ? `数据块 ${i + 1}`
                : b.subtitle || `数据块 ${i + 1}`;
            return `<button type="button" class="pill-btn${i === subIdx ? " active" : ""}" data-drawer-sub-idx="${i}">#${i + 1} ${escapeHtml(rawLbl.slice(0, 7))}</button>`;
          })
          .join("")}
      </div>`
    : "";

  return `
    <div class="l2-props">
      ${subSwitcherHtml}
      ${colInspector}
      <div class="l2-sec-title">
        <span>通用可拆卸挂件${isMulti ? `（子表 #${subIdx + 1}）` : ""}</span>
        <span style="display:inline-flex;gap:4px;margin-left:auto">
          ${
            isMulti
              ? (() => {
                  const allSideOn = blocks.every((b) => Boolean(extractAttFlags(b)?.side));
                  return `<button type="button" class="pill-btn${allSideOn ? " active" : ""}" data-l2-act="att_all_side" title="一键为本页全部子表同时开启或关闭结论卡（同行自动对齐）">${allSideOn ? "✓ 全表已开说明" : "+ 全表加结论"}</button>`;
                })()
              : ""
          }
          ${
            attFlags.alert
              ? `<button type="button" class="pill-btn" data-l2-act="att_flip_alert" title="切换警示条在顶部或底部">警示:${attObj.alert_pos === "top" ? "顶" : "底"}⇅</button>`
              : ""
          }
        </span>
      </div>
      <div class="gal-opt-row">
        ${Object.entries(ATT_LABELS)
          .map(
            ([k, lbl]) =>
              `<button type="button" class="pill-btn${attFlags[k] ? " active" : ""}${selAtt?.type === k ? " is-sel-ring" : ""}" data-toggle-att="${k}">${attFlags[k] ? "✓ " : "+ "}${lbl}</button>`
          )
          .join("")}
      </div>
      ${
        attFlags.side || attFlags.points
          ? `<div class="gal-opt-row">
              <span class="muted-xs">说明位置：</span>
              ${ATT_SIDE_POSITIONS.map(
                ([k, l]) =>
                  `<button type="button" class="pill-btn${attFlags.side_pos === k ? " active" : ""}" data-l2-act="att_set_side_pos" data-val="${k}">${l}</button>`
              ).join("")}
            </div>`
          : ""
      }
      ${attTextInputs}
      ${hiddenRestoreHtml}
      <div class="gal-opt-row">
        ${
          isTableGeom
            ? `<span class="muted-xs">汇总：</span>
               ${[["none", "无"], ["sum", "合计"], ["avg", "均值"]]
                 .map(([m, l]) => `<button type="button" class="pill-btn${sumMode === m ? " active" : ""}" data-sum-mode="${m}">${l}</button>`)
                 .join("")}`
            : ""
        }
        <span class="muted-xs">格式：</span>
        ${[["auto", "原样"], ["int", "整数"], ["1dp", "1位"], ["pct", "%"]]
          .map(([f, l]) => `<button type="button" class="pill-btn${numFmt === f ? " active" : ""}" data-num-fmt="${f}">${l}</button>`)
          .join("")}
        ${
          needsTarget
            ? `<label class="chk-mini" style="margin-left:auto" title="目标达标线/灯号阈值">
                 <span>目标</span>
                 <input type="number" id="inpTargetVal" class="mini-num" value="${blk.target_value ?? 90}" style="width:46px" />
               </label>`
            : ""
        }
      </div>
      ${chartExtraHtml}
      <div class="gal-opt-row">
        <label class="chk-mini"><input type="checkbox" id="chkDsHideTitle" ${slide.hide_title ? "checked" : ""} /><span>隐标题</span></label>
        <label class="chk-mini"><input type="checkbox" id="chkDsHideSub" ${slide.hide_subtitle ? "checked" : ""} /><span>隐副标</span></label>
        <label class="chk-mini"><input type="checkbox" id="chkDsFrameless" ${blk.hide_frame ? "checked" : ""} /><span>去外框</span></label>
        <label class="chk-mini" style="margin-left:auto"><input type="checkbox" id="chkAutoAvoid" ${slide.auto_avoid !== false ? "checked" : ""} /><span>防重叠</span></label>
      </div>
    </div>`;
}

export function renderDataGalleryHtml(slide) {
  const blk = getActiveDataBlock(slide);
  const hasData = blk && Array.isArray(blk.headers) && blk.headers.length > 0;
  const activeVar = state.previewStyle || blk?.variant || "tbl_three_line";
  const curCommittedVar = blk?.variant || "tbl_three_line";
  const cat = state.galleryCat || "all";
  const profile = hasData ? analyzeDataProfile(blk.headers, blk.rows || [], blk) : null;
  const rankInfo = profile ? rankStylesForProfile(profile) : { shape: "", shapeLabel: "", ranked: [] };

  // Top 3 Real-Data Live Mini Thumbnails
  let top3Html = "";
  if (hasData && rankInfo.ranked.length) {
    const recCards = rankInfo.ranked
      .map((sid, idx) => {
        const st = DATA_STYLES.find((x) => x.id === sid);
        if (!st) return "";
        const isAct = curCommittedVar === st.id;
        return `<button type="button" class="gal-rec-card${isAct ? " active" : ""}" data-style-id="${st.id}" title="基于当前真实数据的迷你预演，悬停大画布同步预览，单击立即套用">
          <div class="gal-rec-top">
            <span class="gal-code">${st.code}</span>
            <strong class="gal-rec-name">${escapeHtml(st.name)}</strong>
            ${idx === 0 ? '<span class="gal-best-pill">★ 最佳</span>' : ""}
          </div>
          <div class="gal-live-thumb">
            <div class="gal-live-scale">${renderSingleBlockThumbHtml(blk, st.id)}</div>
          </div>
        </button>`;
      })
      .join("");

    top3Html = `
      <div class="gal-rec-sec">
        <div class="gal-rec-hdr">
          <span>智能推荐 Top 3</span>
          ${rankInfo.shape ? `<span class="gal-shape-tag">${escapeHtml(rankInfo.shape)} · ${escapeHtml(rankInfo.shapeLabel)}</span>` : ""}
        </div>
        <div class="gal-rec-grid">${recCards}</div>
      </div>`;
  }

  const cats = [
    ["all", "全部 22"],
    ["table", "表格 T"],
    ["kpi", "排名 K"],
    ["progress", "达标 P"],
    ["chart", "图表 C"],
  ];

  const catFiltered = DATA_STYLES.filter((st) => cat === "all" || st.cat === cat);
  const fitList = [];
  const unfitList = [];
  catFiltered.forEach((st) => {
    const fit = evaluateStyleFit(st.id, profile);
    if (fit.level === "unfit" && curCommittedVar !== st.id) {
      unfitList.push({ st, fit });
    } else {
      fitList.push({ st, fit });
    }
  });

  const renderCard = ({ st, fit }) => {
    const isAct = curCommittedVar === st.id;
    const newBadge = st.isNew ? '<span class="gal-new-pill">NEW</span>' : "";
    const badge = fit.tag
      ? `<span class="gal-fit ${fit.level === "rec" ? "is-rec" : "is-unfit"}">${escapeHtml(fit.tag)}</span>`
      : "";
    return `<button type="button" class="gal-card${isAct ? " active" : ""}${fit.level === "unfit" ? " is-unfit" : ""}" data-style-id="${st.id}" title="${escapeHtml(fit.reason || st.desc)}">
      <div class="gal-card-top">
        <span class="gal-code">${st.code}</span>
        ${newBadge}
        ${badge}
      </div>
      <div class="gal-thumb">${_miniThumbSvg(st.code)}</div>
      <div class="gal-name">${escapeHtml(st.name)}</div>
      <div class="gal-desc">${escapeHtml(fit.level === "unfit" && fit.reason ? fit.reason : st.desc)}</div>
    </button>`;
  };

  const unfitFoldHtml =
    unfitList.length > 0
      ? `<div class="gal-unfit-wrap">
          <button type="button" class="gal-unfit-toggle" id="btnToggleUnfitStyles">
            <span>当前数据不太适合 (${unfitList.length} 套)</span>
            <span>${state.unfitFoldOpen ? "▴ 收起" : "▾ 展开原因"}</span>
          </button>
          ${state.unfitFoldOpen ? `<div class="gal-unfit-grid">${unfitList.map(renderCard).join("")}</div>` : ""}
        </div>`
      : "";

  return `
    <div class="gal-head">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
        <strong style="font-size:12.5px">数据属性与 22 套商务风格</strong>
        <button type="button" class="gal-drawer-close" id="btnCloseRightProps" title="收起侧栏">✕</button>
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
    <div class="gal-scroll-body">
      ${hasData ? _renderContextualL2PropsHtml(slide, blk, activeVar) : ""}
      ${top3Html}
      <div class="gal-grid" id="galGrid">${fitList.map(renderCard).join("")}</div>
      ${unfitFoldHtml}
    </div>`;
}
