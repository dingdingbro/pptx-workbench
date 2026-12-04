/** Single-slide Multi-Table Composer (stack_v / split_h / row_3 / grid_4), Split-Ratio Math, Lossless Merge/Split & Dockable Annot. */
import { $, escapeHtml, showToast, uid } from "../core/events.js";
import { markDirty, state } from "../core/store.js";
import { extractAttFlags } from "./data-attachments.js";
import { computeAutoRowRatios } from "./data-layout-math.js";

export const BUILTIN_EXPLANATION_VARIANTS = new Set([
  "kpi_rank_table",
  "ins_chart_points",
  "ins_stacked_alert",
]);

const _ANNOT_DEFAULT_TITLES = new Set([
  "核心数据解读：",
  "核心数据解读:",
  "核心数据解读",
  "核心对比结论：",
  "核心对比结论:",
  "数据解读与注释：",
  "数据解读与注释:",
]);

/** True when a slide-level data_annot box has no user-authored body text (empty or placeholder only). */
export function isDataAnnotEmpty(tb) {
  if (!tb || typeof tb !== "object") return true;
  const bodyPlain = String(tb.text_html || tb.text || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
  if (bodyPlain && !/^(点击|请输入|在此输入)/.test(bodyPlain)) return false;
  const ttlPlain = String(tb.title_html || tb.title || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
  return !ttlPlain || _ANNOT_DEFAULT_TITLES.has(ttlPlain);
}

export function blockHasInternalExplanation(blk) {
  if (!blk) return false;
  const att = extractAttFlags(blk);
  if (att && (att.side || att.points)) return true;
  if (!blk.hide_builtin_box && BUILTIN_EXPLANATION_VARIANTS.has(blk.variant)) return true;
  return false;
}

export function slideHasInternalExplanation(slide) {
  return getSlideBlocks(slide).some((b) => blockHasInternalExplanation(b));
}

const BLOCK_DATA_KEYS = [
  "variant",
  "headers",
  "rows",
  "highlight_col",
  "summary_mode",
  "show_summary_row",
  "target_value",
  "table_font_pt",
  "table_align",
  "chart_show_labels",
  "chart_show_table",
  "chart_gradient",
  "show_data_labels",
  "show_data_table",
  "use_gradient",
  "x_axis_label",
  "y_axis_label",
  "col_widths",
  "hidden_cols",
  "sort",
  "col_align",
  "attachments",
  "att",
  "hide_frame",
  "hide_builtin_box",
  "series_colors",
  "num_format",
  "kpis",
  "points",
  "side_title",
  "side_text",
  "alert_text",
  "extra_title",
  "extra_desc",
  "data_source",
  "source_sig",
  "source_edited",
];

function _deepCopy(val) {
  return val === undefined ? undefined : JSON.parse(JSON.stringify(val));
}

export function cloneBlockDataFrom(src, subtitleFallback = "数据块") {
  // Never copy a slide-level instruction subtitle (e.g. "右侧栏支持...") into a sub-block header!
  const isSlideSrc = Boolean(src && src.kind === "data_sheet");
  const cleanSub = isSlideSrc
    ? src?.data_source?.label || src?.title || subtitleFallback
    : src?.subtitle || src?.data_source?.label || src?.title || subtitleFallback;
  const out = {
    id: src?.id || uid("blk"),
    subtitle: cleanSub,
    variant: src?.variant || "tbl_three_line",
    headers: _deepCopy(src?.headers || []),
    rows: _deepCopy(src?.rows || []),
    summary_mode: src?.summary_mode || "none",
    table_align: src?.table_align || "auto",
  };
  BLOCK_DATA_KEYS.forEach((k) => {
    if (src && src[k] !== undefined) {
      out[k] = _deepCopy(src[k]);
    }
  });
  return out;
}

export function applyBlockDataToSlideRoot(slide, blk) {
  BLOCK_DATA_KEYS.forEach((k) => {
    if (blk[k] !== undefined) {
      slide[k] = _deepCopy(blk[k]);
    } else {
      delete slide[k];
    }
  });
}

export function isMultiBlockSlide(slide) {
  return Array.isArray(slide?.sub_blocks) && slide.sub_blocks.length >= 2;
}

export function getSlideBlocks(slide) {
  if (!slide) return [];
  if (isMultiBlockSlide(slide)) return slide.sub_blocks;
  return [slide];
}

export function getActiveDataBlock(slide) {
  const blocks = getSlideBlocks(slide);
  if (!blocks.length) return slide;
  const idx = Math.max(0, Math.min(blocks.length - 1, Number(state.activeSubBlockIdx) || 0));
  return blocks[idx];
}

export function ensureSubBlocksArray(slide) {
  if (!slide) return [];
  if (Array.isArray(slide.sub_blocks) && slide.sub_blocks.length) return slide.sub_blocks;
  const first = cloneBlockDataFrom(slide, "数据块 1");
  first.id = uid("blk");
  first.subtitle = slide?.data_source?.label || "数据块 1";
  slide.sub_blocks = [first];
  return slide.sub_blocks;
}

export function syncPrimaryFromSubBlock0(slide) {
  if (!isMultiBlockSlide(slide)) return;
  const b0 = slide.sub_blocks[0];
  if (!b0) return;
  slide.headers = b0.headers;
  slide.rows = b0.rows;
  slide.variant = b0.variant;
}

export function resolveSplitLayout(slide, n = null) {
  const cnt = n ?? getSlideBlocks(slide).length;
  if (cnt <= 1) return "single";
  const raw = slide?.multi_layout || (cnt === 2 ? "split_h" : cnt === 3 ? "row_3" : "grid_4");
  if (cnt === 2) return raw === "stack_v" ? "stack_v" : "split_h";
  if (cnt === 3) return raw === "grid_4" ? "grid_4" : "row_3";
  return "grid_4";
}

function _autoStackVRatios(slide, areaWcm = 31.3, areaHcm = 12.6) {
  const blocks = getSlideBlocks(slide);
  if (blocks.length < 2) return [0.5, 0.5];
  return computeAutoRowRatios(blocks, "stack_v", areaWcm, areaHcm);
}

export function getGridRowRatios(slide, n = null, areaWcm = 31.3, areaHcm = 12.6, colRatios = null) {
  const cnt = n ?? getSlideBlocks(slide).length;
  const lay = resolveSplitLayout(slide, cnt);
  if (lay !== "grid_4" || cnt <= 2) return [1.0];
  const cr = colRatios || getSplitRatios(slide, cnt, areaWcm, areaHcm);
  return computeAutoRowRatios(getSlideBlocks(slide).slice(0, cnt), "grid_4", areaWcm, areaHcm, cr);
}

export function getSplitRatios(slide, n = null, areaWcm = 31.3, areaHcm = 12.6) {
  const cnt = n ?? getSlideBlocks(slide).length;
  const lay = resolveSplitLayout(slide, cnt);
  const need = lay === "row_3" ? 3 : 2;
  const def = lay === "row_3" ? [1 / 3, 1 / 3, 1 / 3] : lay === "stack_v" ? _autoStackVRatios(slide, areaWcm, areaHcm) : [0.5, 0.5];
  const sr = slide?.split_ratio;
  if (!sr || sr.lay !== lay || !Array.isArray(sr.r) || sr.r.length !== need) return def;
  const vals = sr.r.map((x) => Math.max(0.15, Number(x) || 0));
  const sum = vals.reduce((a, b) => a + b, 0);
  return sum > 0 ? vals.map((v) => v / sum) : def;
}

export function buildMultiGridStyle(slide, n = null, areaWcm = 31.3, areaHcm = 12.6) {
  const cnt = n ?? getSlideBlocks(slide).length;
  const lay = resolveSplitLayout(slide, cnt);
  const r = getSplitRatios(slide, cnt, areaWcm, areaHcm);
  if (lay === "split_h") {
    return `grid-template-columns:${(r[0] * 100).toFixed(2)}fr ${(r[1] * 100).toFixed(2)}fr;grid-template-rows:1fr`;
  }
  if (lay === "stack_v") {
    return `grid-template-columns:1fr;grid-template-rows:${(r[0] * 100).toFixed(2)}fr ${(r[1] * 100).toFixed(2)}fr`;
  }
  if (lay === "row_3") {
    return `grid-template-columns:${r.map((v) => `${(v * 100).toFixed(2)}fr`).join(" ")};grid-template-rows:1fr`;
  }
  const rr = getGridRowRatios(slide, cnt, areaWcm, areaHcm, r);
  const rowCss = rr.length >= 2 ? `${(rr[0] * 100).toFixed(2)}fr ${(rr[1] * 100).toFixed(2)}fr` : "1fr";
  return `grid-template-columns:${(r[0] * 100).toFixed(2)}fr ${(r[1] * 100).toFixed(2)}fr;grid-template-rows:${rowCss}`;
}

export function addSubBlockToSlide(slide, preset = null) {
  const blocks = ensureSubBlocksArray(slide);
  if (blocks.length >= 4) {
    showToast("单页最多支持 4 个并行数据块");
    return false;
  }
  const nb = preset
    ? Object.assign(cloneBlockDataFrom(preset, `数据块 ${blocks.length + 1}`), { id: uid("blk") })
    : {
        id: uid("blk"),
        subtitle: `数据块 ${blocks.length + 1}`,
        variant: "tbl_three_line",
        headers: ["维度", "目标", "实际", "达成率"],
        rows: [
          ["华东区", "120", "132", "110%"],
          ["华南区", "100", "98", "98%"],
          ["华北区", "90", "84", "93%"],
        ],
        summary_mode: "none",
        table_align: "auto",
      };
  blocks.push(nb);
  if (!slide.multi_layout) {
    slide.multi_layout = blocks.length === 2 ? "split_h" : blocks.length === 3 ? "row_3" : "grid_4";
  } else if (blocks.length === 3 && (slide.multi_layout === "stack_v" || slide.multi_layout === "split_h")) {
    slide.multi_layout = "row_3";
  } else if (blocks.length === 4) {
    slide.multi_layout = "grid_4";
  }
  delete slide.split_ratio;
  state.activeSubBlockIdx = blocks.length - 1;
  state.selDataCol = null;
  state.selAtt = null;
  syncSingleExplanationBar(slide, { silent: true });
  markDirty({ immediate: true });
  return true;
}

export function removeSubBlockAt(slide, idx) {
  if (!isMultiBlockSlide(slide)) return;
  slide.sub_blocks.splice(idx, 1);
  delete slide.split_ratio;
  if (slide.sub_blocks.length === 1) {
    const only = slide.sub_blocks[0];
    applyBlockDataToSlideRoot(slide, only);
    delete slide.sub_blocks;
    delete slide.multi_layout;
    state.activeSubBlockIdx = 0;
  } else {
    state.activeSubBlockIdx = Math.max(0, Math.min(slide.sub_blocks.length - 1, idx - 1));
    syncPrimaryFromSubBlock0(slide);
  }
  state.selDataCol = null;
  state.selAtt = null;
  markDirty({ immediate: true });
}

export function moveSubBlockOrder(slide, idx, dir) {
  if (!isMultiBlockSlide(slide)) return false;
  const tgt = idx + dir;
  if (tgt < 0 || tgt >= slide.sub_blocks.length) return false;
  [slide.sub_blocks[idx], slide.sub_blocks[tgt]] = [slide.sub_blocks[tgt], slide.sub_blocks[idx]];
  state.activeSubBlockIdx = tgt;
  syncPrimaryFromSubBlock0(slide);
  markDirty({ immediate: true });
  return true;
}

export function splitMultiBlockSlideBack(slide) {
  if (!isMultiBlockSlide(slide) || !state.draft) return 0;
  const slides = state.draft.slides;
  const curIdx = slides.findIndex((x) => x.id === slide.id);
  if (curIdx < 0) return 0;

  const blocks = slide.sub_blocks.map((b, i) => cloneBlockDataFrom(b, `拆分数据页 ${i + 1}`));
  const b0 = blocks[0];
  slide.title = b0.subtitle || slide.title;
  applyBlockDataToSlideRoot(slide, b0);
  delete slide.sub_blocks;
  delete slide.multi_layout;
  delete slide.split_ratio;

  const extras = blocks.slice(1).map((b) => {
    const sl = {
      id: uid("sl"),
      kind: "data_sheet",
      title: b.subtitle || "拆分数据页",
      subtitle: "",
      annot_dock: "bottom",
      auto_avoid: true,
      box_overrides: {},
      extra_textboxes: [],
    };
    applyBlockDataToSlideRoot(sl, b);
    return sl;
  });

  slides.splice(curIdx + 1, 0, ...extras);
  state.activeSubBlockIdx = 0;
  state.selDataCol = null;
  state.selAtt = null;
  markDirty({ immediate: true });
  return extras.length + 1;
}

export function openMergeDataSlidesModal({ onDone }) {
  const modal = $("mergeDataModal");
  const body = $("mergeDataBody");
  if (!modal || !body || !state.draft) return;

  const candidates = (state.draft.slides || []).filter(
    (s) => s.kind === "data_sheet" && ((s.headers && s.headers.length) || isMultiBlockSlide(s))
  );
  if (candidates.length < 2) {
    showToast("至少需要 2 页已有数据的数据页才能合并同页对比");
    return;
  }

  body.innerHTML = `
    <div class="muted-xs" style="margin-bottom:8px">勾选 2~4 页数据页合并至一页多表对比（完整保留列宽/隐藏列/挂件/独立数据源，支持随时无损拆回独立页）：</div>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto;margin-bottom:10px">
      ${candidates
        .map(
          (s, i) => `<label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--border);border-radius:8px;cursor:pointer">
            <input type="checkbox" class="chk-merge-sl" value="${escapeHtml(s.id)}" ${i < 2 ? "checked" : ""} />
            <b>${escapeHtml(s.title || "数据页")}</b>
            <span class="muted-xs">(${(s.rows || []).length} 行 · ${escapeHtml(s.variant || "tbl_three_line")})</span>
          </label>`
        )
        .join("")}
    </div>
    <div class="ed-row" style="justify-content:space-between">
      <label class="chk-mini">
        <span>排布：</span>
        <select id="selMergeLayout" class="sel">
          <option value="split_h">左右双栏对比 (split_h)</option>
          <option value="stack_v">上下叠放 (stack_v)</option>
          <option value="row_3">三列并排 (row_3)</option>
          <option value="grid_4">四宫格 (grid_4)</option>
        </select>
      </label>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-sm" id="btnCancelMerge">取消</button>
        <button type="button" class="btn btn-sm btn-pri" id="btnConfirmMerge">合并为同页多表</button>
      </div>
    </div>`;

  modal.hidden = false;

  $("btnCancelMerge")?.addEventListener("click", () => { modal.hidden = true; }, { once: true });
  $("btnConfirmMerge")?.addEventListener(
    "click",
    () => {
      const ids = Array.from(body.querySelectorAll(".chk-merge-sl:checked")).map((c) => c.value);
      if (ids.length < 2 || ids.length > 4) {
        showToast("请勾选 2 ~ 4 个数据页");
        return;
      }
      const picked = ids.map((id) => state.draft.slides.find((x) => x.id === id)).filter(Boolean);
      const subBlocks = [];
      picked.forEach((s) => {
        if (isMultiBlockSlide(s)) {
          s.sub_blocks.forEach((b) => {
            const cp = cloneBlockDataFrom(b, b.subtitle || s.title || "数据块");
            cp.id = uid("blk");
            subBlocks.push(cp);
          });
        } else {
          const cp = cloneBlockDataFrom(s, s.title || "数据块");
          cp.id = uid("blk");
          subBlocks.push(cp);
        }
      });
      const finalBlocks = subBlocks.slice(0, 4);
      let lay = $("selMergeLayout")?.value || "split_h";
      if (finalBlocks.length === 3 && (lay === "split_h" || lay === "stack_v")) lay = "row_3";
      if (finalBlocks.length === 4) lay = "grid_4";

      const hasInternalExpl = finalBlocks.some((b) => blockHasInternalExplanation(b));
      const merged = {
        id: uid("sl"),
        kind: "data_sheet",
        title: picked.map((x) => x.title).filter(Boolean).slice(0, 2).join(" & ") + " 对比",
        subtitle: `同页多表组合（共 ${finalBlocks.length} 个数据块）`,
        variant: finalBlocks[0].variant,
        headers: _deepCopy(finalBlocks[0].headers),
        rows: _deepCopy(finalBlocks[0].rows),
        sub_blocks: finalBlocks,
        multi_layout: lay,
        annot_dock: hasInternalExpl ? "none" : "bottom",
        _auto_hid_annot: hasInternalExpl,
        auto_avoid: true,
        box_overrides: {},
        extra_textboxes: hasInternalExpl
          ? []
          : [
            {
              id: "data_annot",
              role: "data_annot",
              x: 3.8,
              y: 76.2,
              w: 92.4,
              h: 16.5,
              title: "核心对比结论：",
              text: "",
              font_pt: 12.5,
              align: "left",
              valign: "top",
              style: "accent_bar",
              user_moved: false,
            },
            ],
      };

      const slides = state.draft.slides;
      const endIdx = slides.findIndex((x) => x.kind === "ending");
      if (endIdx >= 0) slides.splice(endIdx, 0, merged);
      else slides.push(merged);

      state.activeSlideId = merged.id;
      state.activeSubBlockIdx = 0;
      state.selDataCol = null;
      state.selAtt = null;
      state.mode = "data";
      markDirty({ immediate: true });
      modal.hidden = true;
      showToast(`已生成 ${finalBlocks.length} 表同页对比页`);
      if (onDone) onDone();
    },
    { once: true }
  );
}

export function setDataAnnotDock(slide, dock, { isAuto = false } = {}) {
  if (!slide) return;
  slide.annot_dock = dock;
  slide.extra_textboxes = Array.isArray(slide.extra_textboxes) ? slide.extra_textboxes : [];
  const idx = slide.extra_textboxes.findIndex((tb) => tb && (tb.id === "data_annot" || tb.role === "data_annot"));

  if (!isAuto) {
    slide._auto_hid_annot = false;
    slide._annot_user_override = dock !== "none" && slideHasInternalExplanation(slide);
  }

  if (dock === "none") {
    if (idx >= 0) {
      slide._stashed_annot = _deepCopy(slide.extra_textboxes[idx]);
      slide.extra_textboxes.splice(idx, 1);
    }
    if (slide.box_overrides?.main_block) delete slide.box_overrides.main_block;
    if (state.selBoxId === "etb:data_annot") state.selBoxId = null;
  } else {
    const defCoords =
      dock === "right"
        ? { x: 68.0, y: 18.2, w: 28.2, h: 74.8 }
        : dock === "top"
          ? { x: 3.8, y: 18.2, w: 92.4, h: 15.2 }
          : { x: 3.8, y: 76.2, w: 92.4, h: 16.5 };
    if (idx >= 0) {
      Object.assign(slide.extra_textboxes[idx], defCoords, { role: "data_annot", user_moved: false, _ghostExpanded: !isAuto });
    } else {
      const base = slide._stashed_annot
        ? _deepCopy(slide._stashed_annot)
        : {
            id: "data_annot",
            role: "data_annot",
            title: "核心数据解读：",
            text: "",
            font_pt: 12.5,
            align: "left",
            valign: "top",
            style: "accent_bar",
          };
      slide.extra_textboxes.push(Object.assign(base, defCoords, { id: "data_annot", role: "data_annot", user_moved: false, _ghostExpanded: !isAuto }));
    }
    if (slide.box_overrides?.main_block) delete slide.box_overrides.main_block;
  }
  markDirty({ immediate: true });
}

/** Single Explanation Bar Policy:
 *  Keep at most ONE explanation/conclusion panel per slide by default.
 *  When a style (K3/C3/C4) or attachment (side/points) already provides an in-block explanation panel,
 *  automatically hide the redundant bottom data_annot (stashing its text losslessly) and reclaim space;
 *  restore it automatically if the user later removes all in-block explanation panels.
 */
export function syncSingleExplanationBar(slide, { silent = false } = {}) {
  if (!slide || slide.kind !== "data_sheet") return "noop";
  const hasInternal = slideHasInternalExplanation(slide);
  const curDock = slide.annot_dock || "bottom";

  if (hasInternal) {
    if (curDock !== "none" && !slide._annot_user_override) {
      const annotTb = (slide.extra_textboxes || []).find((tb) => tb && (tb.id === "data_annot" || tb.role === "data_annot"));
      const wasEmpty = isDataAnnotEmpty(annotTb);
      slide._auto_hid_annot = true;
      slide._prev_annot_dock = curDock;
      setDataAnnotDock(slide, "none", { isAuto: true });
      if (!silent && !wasEmpty) {
        showToast("当前款式/挂件已自带数据说明栏，已自动收起底部解读框释放空间（顶栏可随时恢复）");
      }
      return "auto_hid";
    }
  } else {
    slide._annot_user_override = false;
    if (slide._auto_hid_annot && curDock === "none") {
      const restoreDock = slide._prev_annot_dock && slide._prev_annot_dock !== "none" ? slide._prev_annot_dock : "bottom";
      slide._auto_hid_annot = false;
      setDataAnnotDock(slide, restoreDock, { isAuto: true });
      return "auto_restored";
    }
  }
  return "noop";
}
