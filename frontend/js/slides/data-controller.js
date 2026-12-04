/** Data Studio V2 Interactive Controller:
 *  - L0 / L1 / L2 Progressive Ribbon & Right Drawer Actions
 *  - Non-Destructive Column Select, Sort, Hide, Align & 60fps Drag-Resize
 *  - Universal 4-Attachment Toggle, Position Flip & Delete
 *  - Multi-Block Split-Ratio 60fps Drag Handle & Per-Block Live Diff
 *  - Edit-Safe Frozen Row Map during Sorted Inline Cell Typing
 */
import { $, showToast } from "../core/events.js";
import { parseExcelClipboard, tableToTsv } from "../core/excel-parser.js";
import { activeSlide, commitHistoryNow, createBlankDataSlide, markDirty, state } from "../core/store.js";
import { renderWpsRibbon } from "../canvas/ribbon.js";
import { renderStagePreview } from "../canvas/stage.js";
import { checkSlideLiveUpdates, openLiveDiffModal } from "../connectors/live-sync-ui.js";
import { RestJsonConnector } from "../connectors/rest-connector.js";
import { SampleConnector } from "../connectors/sample-connector.js";
import { ensureAttachmentsObj, flipAttachmentPos, setAttachmentSidePos, toggleAttachment } from "./data-attachments.js";
import { buildColView, commitDraggedColWidths, resetColView } from "./data-col-view.js";
import { detectKeyCol } from "./data-profile.js";
import {
  addSubBlockToSlide,
  getActiveDataBlock,
  getSlideBlocks,
  getSplitRatios,
  isMultiBlockSlide,
  moveSubBlockOrder,
  openMergeDataSlidesModal,
  removeSubBlockAt,
  resolveSplitLayout,
  setDataAnnotDock,
  splitMultiBlockSlideBack,
  syncPrimaryFromSubBlock0,
  syncSingleExplanationBar,
} from "./multi-block.js";
import {
  applyTableToSlideOrBlock,
  openRepullDataModal,
  renderMiniDataDrawer,
} from "./data-view.js";

function _mutateGrid(slide, action) {
  const blk = getActiveDataBlock(slide);
  if (!blk) return;
  blk.headers = Array.isArray(blk.headers) ? blk.headers : ["项目", "指标1", "指标2"];
  blk.rows = Array.isArray(blk.rows) ? blk.rows : [];
  const cols = Math.max(2, blk.headers.length);

  if (action === "add_row") {
    const r = new Array(cols).fill("");
    r[0] = `行 ${blk.rows.length + 1}`;
    blk.rows.push(r);
  } else if (action === "del_row" && blk.rows.length > 1) {
    blk.rows.pop();
  } else if (action === "add_col" && cols < 12) {
    blk.headers.push(`列${cols + 1}`);
    blk.rows.forEach((r) => r.push(""));
  } else if (action === "del_col" && cols > 2) {
    blk.headers.pop();
    blk.rows.forEach((r) => r.pop());
    if (Array.isArray(blk.hidden_cols)) {
      blk.hidden_cols = blk.hidden_cols.filter((ci) => Number(ci) < blk.headers.length);
    }
  }
  state.selDataCol = null;
  syncPrimaryFromSubBlock0(slide);
  markDirty({ immediate: true });
}

function _applyColAction(slide, act, val, renderAll) {
  const sel = state.selDataCol;
  if (!sel) return false;
  const blk = getSlideBlocks(slide)[sel.blockIdx ?? 0];
  if (!blk || !Array.isArray(blk.headers)) return false;
  const ci = Number(sel.rawCol);
  if (ci < 0 || ci >= blk.headers.length) return false;

  if (act === "col_focus" && ci >= 1) {
    const curKey = detectKeyCol(blk.headers, blk.rows || [], blk);
    blk.highlight_col = curKey === ci && blk.highlight_col !== undefined ? "" : String(ci);
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "col_sort") {
    if (val === "none") {
      delete blk.sort;
    } else {
      blk.sort = { col: ci, dir: val === "asc" ? "asc" : "desc" };
    }
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "col_hide" && ci >= 1) {
    const hid = new Set((blk.hidden_cols || []).map(Number));
    if (blk.headers.length - hid.size <= 2) {
      showToast("至少需保留 2 列可见");
      return true;
    }
    hid.add(ci);
    blk.hidden_cols = Array.from(hid).sort((a, b) => a - b);
    state.selDataCol = null;
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    showToast("已隐藏该列（底层数据完整保留，可在右侧栏一键恢复）");
    return true;
  }
  if (act === "col_align") {
    blk.col_align = blk.col_align || {};
    if (!val) delete blk.col_align[String(ci)];
    else blk.col_align[String(ci)] = val;
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "col_numfmt") {
    blk.num_format = val || "auto";
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "col_reset") {
    resetColView(blk);
    state.selDataCol = null;
    syncPrimaryFromSubBlock0(slide);
    markDirty({ immediate: true });
    renderAll();
    showToast("已重置列视图并恢复全部隐藏列");
    return true;
  }
  if (act === "col_clear_sel") {
    state.selDataCol = null;
    renderAll();
    return true;
  }
  return false;
}

export function handleDataRibbonAction(act, val, { renderAll }) {
  const s = activeSlide();
  if (!s || s.kind !== "data_sheet") return false;
  const blk = getActiveDataBlock(s);

  // L0 Page-Level Actions
  if (act === "ds_toggle_style_menu") {
    state.l0StyleMenuOpen = !state.l0StyleMenuOpen;
    renderWpsRibbon();
    return true;
  }
  if (act === "ds_pick_style") {
    state.l0StyleMenuOpen = false;
    if (blk && val) {
      blk.variant = val;
      syncPrimaryFromSubBlock0(s);
      syncSingleExplanationBar(s);
      markDirty({ immediate: true });
      renderAll();
    }
    return true;
  }
  if (act === "ds_open_gallery") {
    state.l0StyleMenuOpen = false;
    state.propsDrawerOpen = true;
    renderAll();
    return true;
  }
  if (act === "ds_set_layout") {
    state.l0StyleMenuOpen = false;
    if (val === "single") {
      if (isMultiBlockSlide(s)) {
        const cnt = splitMultiBlockSlideBack(s);
        renderAll();
        showToast(`已将多表无损拆回为 ${cnt} 页独立数据页`);
      }
      return true;
    }
    const targetCount = val === "row_3" ? 3 : val === "grid_4" ? 4 : 2;
    while (getSlideBlocks(s).length < targetCount) {
      if (!addSubBlockToSlide(s)) break;
    }
    s.multi_layout = val;
    delete s.split_ratio;
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ds_add_sub") {
    if (addSubBlockToSlide(s)) {
      renderAll();
      showToast("已新增同页数据块（可拖动中间分割条自由调节比例）");
    }
    return true;
  }
  if (act === "ds_split_back") {
    const cnt = splitMultiBlockSlideBack(s);
    if (cnt) {
      renderAll();
      showToast(`已无损拆回为 ${cnt} 页独立数据页`);
    }
    return true;
  }
  if (act === "ds_annot_dock") {
    setDataAnnotDock(s, val);
    renderAll();
    return true;
  }
  if (act === "ds_paste_excel") {
    if (navigator.clipboard?.readText) {
      navigator.clipboard
        .readText()
        .then((raw) => {
          const parsed = parseExcelClipboard(raw || "");
          if (parsed.headers.length && parsed.rows.length) {
            applyTableToSlideOrBlock(s, parsed.headers, parsed.rows);
            renderAll();
            showToast(`已粘贴 ${parsed.rows.length} 行 × ${parsed.headers.length} 列数据`);
          } else {
            showToast("剪贴板中未检测到多列 Excel/TSV 数据，可直接复制表格后按 Ctrl+V");
          }
        })
        .catch(() => {
          showToast("请直接在画布中按 Ctrl/Cmd + V 粘贴 Excel 选区");
        });
    } else {
      showToast("请直接在画布中按 Ctrl/Cmd + V 粘贴 Excel 选区");
    }
    return true;
  }

  // L1 Column & Attachment Contextual Actions
  if (act.startsWith("col_")) {
    return _applyColAction(s, act, val, renderAll);
  }
  if (act === "att_flip" && state.selAtt) {
    const targetBlk = getSlideBlocks(s)[state.selAtt.blockIdx ?? 0];
    if (targetBlk) {
      flipAttachmentPos(targetBlk, state.selAtt.type);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
    }
    return true;
  }
  if (act === "att_set_side_pos" && state.selAtt) {
    const targetBlk = getSlideBlocks(s)[state.selAtt.blockIdx ?? 0];
    if (targetBlk && val) {
      setAttachmentSidePos(targetBlk, val);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
    }
    return true;
  }
  if (act === "att_hide" && state.selAtt) {
    const targetBlk = getSlideBlocks(s)[state.selAtt.blockIdx ?? 0];
    if (targetBlk) {
      toggleAttachment(targetBlk, state.selAtt.type, false);
      state.selAtt = null;
      syncPrimaryFromSubBlock0(s);
      syncSingleExplanationBar(s, { silent: true });
      markDirty({ immediate: true });
      renderAll();
      showToast("已隐藏挂件（可在右侧栏随时重新开启）");
    }
    return true;
  }
  if (act === "att_clear_sel") {
    state.selAtt = null;
    renderAll();
    return true;
  }

  // L1 Main Block & Multi-Block Actions
  if (act === "ds_font_dec" || act === "ds_font_inc") {
    const cur = Number(blk.table_font_pt) || 12;
    blk.table_font_pt = Math.max(8, Math.min(20, cur + (act === "ds_font_dec" ? -1 : 1)));
    syncPrimaryFromSubBlock0(s);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ds_align") {
    blk.table_align = val;
    syncPrimaryFromSubBlock0(s);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ds_toggle_frame" && blk) {
    blk.hide_frame = !blk.hide_frame;
    syncPrimaryFromSubBlock0(s);
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ds_sel_sub") {
    state.activeSubBlockIdx = Number(val) || 0;
    state.selDataCol = null;
    state.selAtt = null;
    renderAll();
    return true;
  }
  if (act === "ds_sub_prev" || act === "ds_sub_next") {
    const idx = Math.max(0, Number(state.activeSubBlockIdx) || 0);
    if (moveSubBlockOrder(s, idx, act === "ds_sub_prev" ? -1 : 1)) renderAll();
    return true;
  }
  if (act === "ds_sub_del") {
    const idx = Math.max(0, Number(state.activeSubBlockIdx) || 0);
    removeSubBlockAt(s, idx);
    syncSingleExplanationBar(s, { silent: true });
    renderAll();
    showToast("已移除该子数据块");
    return true;
  }
  if (["ds_add_row", "ds_del_row", "ds_add_col", "ds_del_col"].includes(act)) {
    _mutateGrid(s, act.slice(3));
    renderAll();
    return true;
  }
  if (act === "ds_drawer") {
    state.dataDrawerOpen = !state.dataDrawerOpen;
    renderMiniDataDrawer(s);
    renderAll();
    return true;
  }
  if (act === "ds_repull") {
    openRepullDataModal(s, { onDone: renderAll });
    return true;
  }
  if (act === "ds_toggle_annot") {
    const hasAnnot = (s.annot_dock || "bottom") !== "none";
    setDataAnnotDock(s, hasAnnot ? "none" : "bottom");
    renderAll();
    showToast(hasAnnot ? "已移除解读框，主数据区自动扩展至全页" : "已恢复底部核心解读框");
    return true;
  }
  return false;
}

export function bindDataStudioEvents({ renderAll }) {
  const stage = $("stage");
  const drawer = $("rightDrawer");
  const edBar = $("editorBar");
  const miniDrawer = $("miniDataDrawer");

  SampleConnector.listDatasets().then((list) => {
    state.sampleDatasets = list;
  });

  // 1) 8x8 Interactive Drag Grid Picker
  stage?.addEventListener("pointerover", (e) => {
    const cell = e.target.closest(".gp-cell");
    if (!cell) return;
    const picker = cell.closest(".grid-picker");
    if (!picker) return;
    const tr = Number(cell.dataset.gpR);
    const tc = Number(cell.dataset.gpC);
    picker.querySelectorAll(".gp-cell").forEach((c) => {
      const r = Number(c.dataset.gpR);
      const col = Number(c.dataset.gpC);
      c.classList.toggle("is-hi", r <= tr && col <= tc);
    });
    const lbl = $("gpLbl");
    if (lbl) lbl.textContent = `创建 ${Math.max(2, tr)} 行（含表头）× ${Math.max(2, tc)} 列商务表`;
  });

  // 2) 60fps Column Width Resizer & Multi-Block Split-Ratio Drag Handle
  let _colDrag = null;
  let _splitDrag = null;

  stage?.addEventListener("pointerdown", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

    const colResizer = e.target.closest("[data-col-resize]");
    if (colResizer) {
      e.preventDefault();
      e.stopPropagation();
      const [biStr, visStr] = colResizer.dataset.colResize.split(":");
      const bi = Number(biStr) || 0;
      const visPos = Number(visStr) || 0;
      const tbl = colResizer.closest("table.ds-tbl");
      const blk = getSlideBlocks(s)[bi];
      if (!tbl || !blk) return;

      const viewInfo = buildColView(blk);
      const headerRow = tbl.querySelector("thead tr:last-child") || tbl.querySelector("tr");
      const ths = headerRow ? Array.from(headerRow.children) : [];
      const allRow0Cells = tbl.querySelector("tbody tr") ? Array.from(tbl.querySelector("tbody tr").children) : ths;
      const cellsForMeasure = allRow0Cells.length >= viewInfo.colMap.length ? allRow0Cells : ths;
      if (cellsForMeasure.length <= visPos + 1) return;

      const pxWidths = cellsForMeasure.map((el) => Math.max(28, el.getBoundingClientRect().width));
      let colgroup = tbl.querySelector("colgroup");
      if (!colgroup) {
        colgroup = document.createElement("colgroup");
        const tot = pxWidths.reduce((a, b) => a + b, 0) || 1;
        colgroup.innerHTML = pxWidths.map((w) => `<col style="width:${((w / tot) * 100).toFixed(2)}%" />`).join("");
        tbl.insertBefore(colgroup, tbl.firstChild);
        tbl.classList.add("is-fixed-cols");
      }

      _colDrag = {
        blk,
        colMap: viewInfo.colMap,
        colsDom: Array.from(colgroup.children),
        visPos,
        startX: e.clientX,
        origPx: pxWidths.slice(),
        curPx: pxWidths.slice(),
      };
      return;
    }

    const splitHandle = e.target.closest(".ds-split-handle");
    if (splitHandle && isMultiBlockSlide(s)) {
      e.preventDefault();
      e.stopPropagation();
      const grid = splitHandle.closest(".ds-multi-grid");
      if (!grid) return;
      const rect = grid.getBoundingClientRect();
      const blocksCnt = Math.min(4, getSlideBlocks(s).length);
      const lay = resolveSplitLayout(s, blocksCnt);
      const r0 = getSplitRatios(s, blocksCnt);
      _splitDrag = {
        slide: s,
        grid,
        handle: splitHandle,
        axis: splitHandle.dataset.splitAxis || "x",
        idx: Number(splitHandle.dataset.splitIdx) || 0,
        lay,
        rect,
        startRatios: r0.slice(),
        curRatios: r0.slice(),
      };
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (_colDrag) {
      const dx = e.clientX - _colDrag.startX;
      const i = _colDrag.visPos;
      const minPx = 32;
      const pairSum = _colDrag.origPx[i] + _colDrag.origPx[i + 1];
      const nextLeft = Math.max(minPx, Math.min(pairSum - minPx, _colDrag.origPx[i] + dx));
      const nextRight = pairSum - nextLeft;
      _colDrag.curPx[i] = nextLeft;
      _colDrag.curPx[i + 1] = nextRight;
      const tot = _colDrag.curPx.reduce((a, b) => a + b, 0) || 1;
      _colDrag.colsDom.forEach((colEl, idx) => {
        if (_colDrag.curPx[idx] !== undefined) {
          colEl.style.width = `${((_colDrag.curPx[idx] / tot) * 100).toFixed(2)}%`;
        }
      });
      return;
    }

    if (_splitDrag) {
      const { grid, handle, axis, idx, lay, rect } = _splitDrag;
      const rel = axis === "x"
        ? (e.clientX - rect.left) / Math.max(80, rect.width)
        : (e.clientY - rect.top) / Math.max(60, rect.height);

      if (lay === "row_3") {
        const r = _splitDrag.curRatios.slice();
        if (idx === 0) {
          const p1 = Math.max(0.18, Math.min(r[0] + r[1] - 0.18, rel));
          r[1] = r[0] + r[1] - p1;
          r[0] = p1;
          handle.style.left = `${(r[0] * 100).toFixed(1)}%`;
          handle.querySelector("span").textContent = `${Math.round(r[0] * 100)}%`;
        } else {
          const p2 = Math.max(r[0] + 0.18, Math.min(0.82, rel));
          r[1] = p2 - r[0];
          r[2] = 1 - p2;
          handle.style.left = `${(p2 * 100).toFixed(1)}%`;
          handle.querySelector("span").textContent = `${Math.round(r[1] * 100)}%`;
        }
        _splitDrag.curRatios = r;
        grid.style.gridTemplateColumns = r.map((v) => `${(v * 100).toFixed(2)}fr`).join(" ");
      } else {
        const p = Math.max(0.22, Math.min(0.78, rel));
        const r = [Math.round(p * 1000) / 1000, Math.round((1 - p) * 1000) / 1000];
        _splitDrag.curRatios = r;
        const lbl = `${Math.round(r[0] * 100)}:${Math.round(r[1] * 100)}`;
        handle.querySelector("span").textContent = lbl;
        if (axis === "x") {
          handle.style.left = `${(r[0] * 100).toFixed(1)}%`;
          grid.style.gridTemplateColumns = `${(r[0] * 100).toFixed(2)}fr ${(r[1] * 100).toFixed(2)}fr`;
        } else {
          handle.style.top = `${(r[0] * 100).toFixed(1)}%`;
          grid.style.gridTemplateRows = `${(r[0] * 100).toFixed(2)}fr ${(r[1] * 100).toFixed(2)}fr`;
        }
      }
    }
  });

  window.addEventListener("pointerup", () => {
    if (_colDrag) {
      const d = _colDrag;
      _colDrag = null;
      const s = activeSlide();
      commitDraggedColWidths(d.blk, d.curPx, d.colMap);
      if (s) syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      commitHistoryNow();
      renderWpsRibbon();
      return;
    }
    if (_splitDrag) {
      const d = _splitDrag;
      _splitDrag = null;
      d.slide.split_ratio = { lay: d.lay, r: d.curRatios };
      markDirty({ immediate: true });
      commitHistoryNow();
      renderStagePreview();
    }
  });

  // 3) Stage Clicks: Onboarding, Column Selection, Attachment Selection, Sub-Block & Sub-Block Live Diff
  stage?.addEventListener("click", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

    const expandGhostBtn = e.target.closest("[data-expand-annot-ghost]");
    if (expandGhostBtn) {
      e.stopPropagation();
      setDataAnnotDock(s, s.annot_dock && s.annot_dock !== "none" ? s.annot_dock : "bottom");
      const annotTb = (s.extra_textboxes || []).find((tb) => tb && (tb.id === "data_annot" || tb.role === "data_annot"));
      if (annotTb) {
        annotTb._ghostExpanded = true;
        state.selBoxId = `etb:${annotTb.id}`;
      }
      renderAll();
      requestAnimationFrame(() => {
        const bodyEl = stage.querySelector('[data-box-id="etb:data_annot"] .etb-body');
        if (bodyEl) bodyEl.focus();
      });
      return;
    }

    const colPick = e.target.closest("[data-col-pick]");
    if (colPick) {
      e.stopPropagation();
      const [biStr, ciStr] = colPick.dataset.colPick.split(":");
      const bi = Number(biStr) || 0;
      const rawCol = Number(ciStr) || 0;
      state.activeSubBlockIdx = bi;
      if (state.selDataCol && state.selDataCol.blockIdx === bi && state.selDataCol.rawCol === rawCol) {
        state.selDataCol = null;
      } else {
        state.selDataCol = { blockIdx: bi, rawCol };
      }
      state.selAtt = null;
      renderAll();
      return;
    }

    const attEl = e.target.closest("[data-att-type]");
    if (attEl) {
      e.stopPropagation();
      const type = attEl.dataset.attType;
      const subIdx = Number(attEl.dataset.attSub) || 0;
      state.activeSubBlockIdx = subIdx;
      if (state.selAtt && state.selAtt.blockIdx === subIdx && state.selAtt.type === type) {
        state.selAtt = null;
      } else {
        state.selAtt = { blockIdx: subIdx, type };
      }
      state.selDataCol = null;
      renderAll();
      return;
    }

    const quickSideBtn = e.target.closest("[data-quick-sub-side]");
    if (quickSideBtn) {
      e.stopPropagation();
      const bi = Number(quickSideBtn.dataset.quickSubSide) || 0;
      const targetBlk = getSlideBlocks(s)[bi];
      if (targetBlk) {
        state.activeSubBlockIdx = bi;
        const nextOn = toggleAttachment(targetBlk, "side");
        state.selAtt = nextOn ? { blockIdx: bi, type: "side" } : null;
        state.selDataCol = null;
        state.propsDrawerOpen = true;
        syncPrimaryFromSubBlock0(s);
        syncSingleExplanationBar(s);
        markDirty({ immediate: true });
        renderAll();
      }
      return;
    }

    const subDiffBtn = e.target.closest("[data-open-sub-diff]");
    if (subDiffBtn) {
      e.stopPropagation();
      const bi = Number(subDiffBtn.dataset.openSubDiff) || 0;
      openLiveDiffModal(s, { blockIdx: bi, onApply: renderAll });
      return;
    }

    const subDismissBtn = e.target.closest("[data-dismiss-sub-diff]");
    if (subDismissBtn) {
      e.stopPropagation();
      const bi = Number(subDismissBtn.dataset.dismissSubDiff) || 0;
      const blk = getSlideBlocks(s)[bi];
      if (blk) blk._liveDiff = null;
      renderAll();
      return;
    }

    // 8x8 Grid click
    const gp = e.target.closest(".gp-cell");
    if (gp) {
      const rowsCnt = Math.max(2, Number(gp.dataset.gpR));
      const colsCnt = Math.max(2, Number(gp.dataset.gpC));
      const headers = Array.from({ length: colsCnt }, (_, i) => (i === 0 ? "分类" : `指标${i}`));
      const rows = Array.from({ length: rowsCnt - 1 }, (_, ri) =>
        Array.from({ length: colsCnt }, (_, ci) => (ci === 0 ? `项目 ${ri + 1}` : String((ri + 1) * 10 + ci * 5)))
      );
      applyTableToSlideOrBlock(s, headers, rows);
      renderAll();
      showToast(`已生成 ${rowsCnt - 1} 行 × ${colsCnt} 列商务数据表`);
      return;
    }

    // Onboarding Sample Dataset click
    const sampleBtn = e.target.closest("[data-load-sample]");
    if (sampleBtn) {
      const ds = await SampleConnector.fetchTable(sampleBtn.dataset.loadSample);
      const pickedStyle = applyTableToSlideOrBlock(s, ds.headers, ds.rows, {
        title: ds.name,
        data_source: { connector_id: "sample", target: ds.id, label: ds.name },
      });
      renderAll();
      showToast(`已接入内置数据集：${ds.name}（自动匹配 ${pickedStyle}）`);
      return;
    }

    // Onboarding REST URL Connector fetch
    if (e.target.id === "btnFetchConnUrl") {
      const url = $("inpConnUrl")?.value?.trim();
      if (!url) { showToast("请先输入 HTTP JSON 或 CSV 接口地址"); return; }
      try {
        const ds = await RestJsonConnector.fetchTable(url);
        applyTableToSlideOrBlock(s, ds.headers, ds.rows, {
          title: ds.name,
          data_source: { connector_id: "rest_json", target: url, label: ds.name },
        });
        renderAll();
        showToast("已成功接入外部数据源");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    // Collapse empty ghost-expanded data_annot when clicking elsewhere on stage
    if (!e.target.closest('[data-box-id="etb:data_annot"]')) {
      const annotTb = (s.extra_textboxes || []).find((tb) => tb && (tb.id === "data_annot" || tb.role === "data_annot"));
      if (annotTb && annotTb._ghostExpanded) {
        annotTb._ghostExpanded = false;
        renderStagePreview();
      }
    }

    // Select active sub-block in multi-block slide (and clear any stale attachment/column selection)
    const subCard = e.target.closest("[data-sub-idx]");
    if (subCard) {
      const idx = Number(subCard.dataset.subIdx);
      const changed = idx !== state.activeSubBlockIdx || Boolean(state.selAtt) || Boolean(state.selDataCol);
      if (changed) {
        state.activeSubBlockIdx = idx;
        state.selDataCol = null;
        state.selAtt = null;
        renderAll();
      }
    }
  });

  // 4) Edit-safe Frozen Sort Map & Inline Cell Editing
  stage?.addEventListener("focusin", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const subEl = e.target.closest("[data-sub-idx]");
    if (subEl && isMultiBlockSlide(s)) {
      const idx = Number(subEl.dataset.subIdx);
      if (idx !== state.activeSubBlockIdx || state.selAtt || state.selDataCol) {
        state.activeSubBlockIdx = idx;
        state.selAtt = null;
        state.selDataCol = null;
        stage.querySelectorAll(".ds-sub-card").forEach((el) => {
          el.classList.toggle("is-active-sub", Number(el.dataset.subIdx) === idx);
        });
        renderWpsRibbon();
      }
    }
    const cell = e.target.closest("[data-ds-cell]");
    if (!cell) return;
    const parts = cell.dataset.dsCell.split(":");
    const bi = Number(parts[1]) || 0;
    const blk = getSlideBlocks(s)[bi];
    if (blk && blk.sort && blk.sort.dir) {
      const info = buildColView(blk);
      state.editingCellFrozenMap = { blockIdx: bi, rowMap: info.rowMap.slice() };
    }
  });

  stage?.addEventListener("focusout", (e) => {
    const cell = e.target.closest("[data-ds-cell]");
    if (!cell || !state.editingCellFrozenMap) return;
    setTimeout(() => {
      if (!stage.contains(document.activeElement) || !document.activeElement?.closest("[data-ds-cell]")) {
        state.editingCellFrozenMap = null;
        const s = activeSlide();
        if (s?.kind === "data_sheet") renderStagePreview();
      }
    }, 30);
  });

  stage?.addEventListener("input", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

    const subTtl = e.target.closest("[data-sub-ttl]");
    if (subTtl) {
      const bi = Number(subTtl.dataset.subTtl) || 0;
      const blk = getSlideBlocks(s)[bi];
      if (blk) {
        blk.subtitle = (subTtl.innerText || "").replace(/\r?\n/g, " ").trim();
        markDirty();
      }
      return;
    }

    const cell = e.target.closest("[data-ds-cell]");
    if (!cell) return;
    const parts = cell.dataset.dsCell.split(":");
    const blk = getSlideBlocks(s)[Number(parts[1])];
    if (!blk) return;
    const val = (cell.innerText || "").replace(/\r\n/g, "\n").replace(/\u200B/g, "").trim();
    if (parts[0] === "h") {
      blk.headers[Number(parts[2])] = val;
    } else if (parts[0] === "r") {
      const ri = Number(parts[2]);
      const ci = Number(parts[3]);
      if (blk.rows[ri]) blk.rows[ri][ci] = val;
    }
    if (blk.data_source) blk.source_edited = true;
    if (s.data_source) s.source_edited = true;
    syncPrimaryFromSubBlock0(s);
    markDirty();
  });

  stage?.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const cell = e.target.closest("[data-ds-cell]");
    const s = activeSlide();
    if (!cell || !s || s.kind !== "data_sheet") return;

    if (e.key === "Enter" && (e.altKey || e.shiftKey)) return;

    const parts = cell.dataset.dsCell.split(":");
    const bi = Number(parts[1]);
    const blk = getSlideBlocks(s)[bi];
    if (!blk) return;

    if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (parts[0] === "r") {
        const ri = Number(parts[2]);
        const ci = Number(parts[3]);
        if (ri === blk.rows.length - 1) {
          _mutateGrid(s, "add_row");
          renderAll();
        }
        const next = stage.querySelector(`[data-ds-cell="r:${bi}:${ri + 1}:${ci}"]`);
        if (next) next.focus();
      } else if (parts[0] === "h") {
        const ci = Number(parts[2]);
        const next = stage.querySelector(`[data-ds-cell="r:${bi}:0:${ci}"]`);
        if (next) next.focus();
      }
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (parts[0] === "r") {
        const ri = Number(parts[2]);
        const ci = Number(parts[3]);
        if (ci === blk.headers.length - 1 && !e.shiftKey) {
          if (ri === blk.rows.length - 1) {
            _mutateGrid(s, "add_col");
            renderAll();
            const next = stage.querySelector(`[data-ds-cell="r:${bi}:${ri}:${ci + 1}"]`);
            if (next) next.focus();
          } else {
            const next = stage.querySelector(`[data-ds-cell="r:${bi}:${ri + 1}:0"]`);
            if (next) next.focus();
          }
        } else {
          const nc = e.shiftKey ? Math.max(0, ci - 1) : Math.min(blk.headers.length - 1, ci + 1);
          const next = stage.querySelector(`[data-ds-cell="r:${bi}:${ri}:${nc}"]`);
          if (next) next.focus();
        }
      }
    }
  });

  // 5) Global Excel / WPS TSV Paste into Data Slide
  window.addEventListener("paste", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    if (e.target.closest('[data-rich-field], input[type="url"], input[type="text"]:not([data-mdd-h]):not([data-mdd-r])')) return;

    const raw = (e.clipboardData || window.clipboardData)?.getData("text/plain") || "";
    if (!raw || (!raw.includes("\t") && !raw.includes("\n"))) return;
    const parsed = parseExcelClipboard(raw);
    if (!parsed.headers.length || !parsed.rows.length) return;

    e.preventDefault();
    applyTableToSlideOrBlock(s, parsed.headers, parsed.rows);
    renderAll();
    showToast(`已从 Excel 粘贴 ${parsed.rows.length} 行 × ${parsed.headers.length} 列数据`);
  });

  // 6) Right Drawer (L2 Properties + 22-Style Gallery with 120ms Hover Preview)
  let _hoverTimer = null;
  drawer?.addEventListener("pointerover", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const card = e.target.closest("[data-style-id]");
    if (!card) return;
    const sid = card.dataset.styleId;
    clearTimeout(_hoverTimer);
    _hoverTimer = setTimeout(() => {
      if (state.previewStyle !== sid) {
        state.previewStyle = sid;
        renderStagePreview();
      }
    }, 120);
  });

  drawer?.addEventListener("pointerleave", () => {
    clearTimeout(_hoverTimer);
    if (state.previewStyle) {
      state.previewStyle = null;
      renderStagePreview();
    }
  });

  drawer?.addEventListener("click", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const blk = getActiveDataBlock(s);

    if (e.target.id === "btnCloseRightProps") {
      state.propsDrawerOpen = false;
      renderAll();
      return;
    }

    if (e.target.id === "btnToggleUnfitStyles") {
      state.unfitFoldOpen = !state.unfitFoldOpen;
      renderAll();
      return;
    }

    const subSwitchBtn = e.target.closest("[data-drawer-sub-idx]");
    if (subSwitchBtn) {
      const idx = Number(subSwitchBtn.dataset.drawerSubIdx) || 0;
      state.activeSubBlockIdx = idx;
      state.selDataCol = null;
      state.selAtt = null;
      renderAll();
      return;
    }

    const catBtn = e.target.closest("[data-gal-cat]");
    if (catBtn) {
      state.galleryCat = catBtn.dataset.galCat;
      renderAll();
      return;
    }

    const stCard = e.target.closest("[data-style-id]");
    if (stCard && blk) {
      clearTimeout(_hoverTimer);
      state.previewStyle = null;
      blk.variant = stCard.dataset.styleId;
      syncPrimaryFromSubBlock0(s);
      syncSingleExplanationBar(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const attBtn = e.target.closest("[data-toggle-att]");
    if (attBtn && blk) {
      const type = attBtn.dataset.toggleAtt;
      const nextOn = toggleAttachment(blk, type);
      const subIdx = isMultiBlockSlide(s) ? Math.max(0, Number(state.activeSubBlockIdx) || 0) : 0;
      state.selAtt = nextOn ? { blockIdx: subIdx, type } : null;
      syncPrimaryFromSubBlock0(s);
      syncSingleExplanationBar(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const restoreBtn = e.target.closest("[data-restore-col]");
    if (restoreBtn && blk) {
      const ci = Number(restoreBtn.dataset.restoreCol);
      blk.hidden_cols = (blk.hidden_cols || []).map(Number).filter((x) => x !== ci);
      if (!blk.hidden_cols.length) delete blk.hidden_cols;
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const numFmtBtn = e.target.closest("[data-num-fmt]");
    if (numFmtBtn && blk) {
      blk.num_format = numFmtBtn.dataset.numFmt;
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const chartLblBtn = e.target.closest("[data-chart-lbl-mode]");
    if (chartLblBtn && blk) {
      const mode = chartLblBtn.dataset.chartLblMode || "auto";
      blk.data_labels_mode = mode;
      if (mode === "auto") {
        delete blk.chart_show_labels;
        delete blk.show_data_labels;
      } else {
        blk.chart_show_labels = mode === "on";
        blk.show_data_labels = mode === "on";
      }
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const sumBtn = e.target.closest("[data-sum-mode]");
    if (sumBtn && blk) {
      blk.summary_mode = sumBtn.dataset.sumMode;
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    const l2Act = e.target.closest("[data-l2-act]");
    if (l2Act && blk) {
      const act = l2Act.dataset.l2Act;
      const val = l2Act.dataset.val;
      if (act === "col_clear") {
        state.selDataCol = null;
        renderAll();
      } else if (act === "col_reset_all") {
        resetColView(blk);
        state.selDataCol = null;
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      } else if (act.startsWith("col_")) {
        _applyColAction(s, act, val, renderAll);
      } else if (act === "att_flip_side") {
        flipAttachmentPos(blk, "side");
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      } else if (act === "att_set_side_pos" && val) {
        setAttachmentSidePos(blk, val);
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      } else if (act === "att_flip_alert") {
        flipAttachmentPos(blk, "alert");
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      } else if (act === "att_all_side") {
        const blocks = getSlideBlocks(s);
        const allOn = blocks.every((b) => Boolean((b.attachments || b.att)?.side));
        blocks.forEach((b) => {
          const att = ensureAttachmentsObj(b);
          att.side = !allOn;
          if (!allOn && !att.side_pos) att.side_pos = "auto";
        });
        syncPrimaryFromSubBlock0(s);
        syncSingleExplanationBar(s, { silent: true });
        markDirty({ immediate: true });
        renderAll();
        showToast(!allOn ? "已为全部子表开启结论卡（同行自动对齐）" : "已关闭全部子表结论卡");
      } else if (act === "clear_series_colors") {
        delete blk.series_colors;
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      }
    }
  });

  drawer?.addEventListener("input", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const blk = getActiveDataBlock(s);
    if (!blk) return;

    if (e.target.id === "inpAttSideTitle") {
      blk.side_title = e.target.value;
      ensureAttachmentsObj(blk).side = true;
      syncPrimaryFromSubBlock0(s);
      markDirty();
      renderStagePreview();
    } else if (e.target.id === "inpAttSideText") {
      blk.side_text = e.target.value;
      ensureAttachmentsObj(blk).side = true;
      syncPrimaryFromSubBlock0(s);
      markDirty();
      renderStagePreview();
    } else if (e.target.id === "inpAttAlertText") {
      blk.alert_text = e.target.value;
      ensureAttachmentsObj(blk).alert = true;
      syncPrimaryFromSubBlock0(s);
      markDirty();
      renderStagePreview();
    } else if (e.target.dataset?.seriesColorKey) {
      blk.series_colors = blk.series_colors || {};
      blk.series_colors[e.target.dataset.seriesColorKey] = e.target.value;
      const dot = e.target.parentElement?.querySelector(".l2-series-dot");
      if (dot) dot.style.background = e.target.value;
      syncPrimaryFromSubBlock0(s);
      markDirty();
      renderStagePreview();
    }
  });

  drawer?.addEventListener("change", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const blk = getActiveDataBlock(s);
    if (e.target.id === "chkAutoAvoid") {
      s.auto_avoid = Boolean(e.target.checked);
      markDirty({ immediate: true });
    } else if (e.target.id === "chkDsHideTitle") {
      s.hide_title = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "chkDsHideSub") {
      s.hide_subtitle = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "chkDsFrameless" && blk) {
      blk.hide_frame = Boolean(e.target.checked);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "inpTargetVal" && blk) {
      blk.target_value = Number(e.target.value) || 90;
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartLbl" && blk) {
      blk.chart_show_labels = Boolean(e.target.checked);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartTbl" && blk) {
      blk.chart_show_table = Boolean(e.target.checked);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartGrad" && blk) {
      blk.chart_gradient = Boolean(e.target.checked);
      syncPrimaryFromSubBlock0(s);
      markDirty({ immediate: true });
      renderStagePreview();
    }
  });

  // 7) Bottom Editor Bar & Live Diff Banner
  edBar?.addEventListener("click", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

    if (e.target.id === "btnOpenRightProps") {
      state.propsDrawerOpen = !state.propsDrawerOpen;
      renderAll();
      return;
    }
    if (e.target.id === "btnOpenLiveDiff") {
      openLiveDiffModal(s, { onApply: renderAll });
      return;
    }
    if (e.target.id === "btnDismissLiveDiff") {
      s._liveDiff = null;
      (s.sub_blocks || []).forEach((b) => { if (b) b._liveDiff = null; });
      renderAll();
    }
  });

  // 8) Bottom Mini-Data Drawer Events
  miniDrawer?.addEventListener("click", async (e) => {
    const s = activeSlide();
    const act = e.target.closest("[data-mdd-act]")?.dataset?.mddAct;
    if (!s || !act) return;
    if (act === "close") {
      state.dataDrawerOpen = false;
      renderMiniDataDrawer(s);
      renderAll();
      return;
    }
    if (act === "copy_tsv") {
      const blk = getActiveDataBlock(s);
      const tsv = tableToTsv(blk?.headers, blk?.rows);
      try {
        await navigator.clipboard.writeText(tsv);
        showToast("已复制 TSV，可直接粘贴到 Excel / WPS");
      } catch (_) {
        showToast("当前浏览器未授予剪贴板权限");
      }
      return;
    }
    _mutateGrid(s, act);
    renderMiniDataDrawer(s);
    renderStagePreview();
  });

  miniDrawer?.addEventListener("input", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const blk = getActiveDataBlock(s);
    if (!blk) return;
    if (e.target.dataset.mddH !== undefined) {
      blk.headers[Number(e.target.dataset.mddH)] = e.target.value;
    } else if (e.target.dataset.mddR !== undefined) {
      const r = Number(e.target.dataset.mddR);
      const c = Number(e.target.dataset.mddC);
      if (blk.rows[r]) blk.rows[r][c] = e.target.value;
    }
    syncPrimaryFromSubBlock0(s);
    markDirty();
    renderStagePreview();
  });

  // 9) Merge Data Slides Button in Outline Footer
  $("btnMergeDataSlides")?.addEventListener("click", () => {
    openMergeDataSlidesModal({ onDone: renderAll });
  });

  return {
    createAndInsertDataSlide: () => {
      if (!state.draft) return;
      const sl = createBlankDataSlide();
      const slides = state.draft.slides;
      const endIdx = slides.findIndex((x) => x.kind === "ending");
      if (endIdx >= 0) slides.splice(endIdx, 0, sl);
      else slides.push(sl);
      state.activeSlideId = sl.id;
      state.mode = "data";
      state.activeSubBlockIdx = 0;
      state.selBoxId = null;
      state.selDataCol = null;
      state.selAtt = null;
      markDirty({ immediate: true });
      renderAll();
      showToast("已新建数据工作台页面");
    },
    checkActiveSlideLiveDiff: async () => {
      const s = activeSlide();
      if (s?.kind === "data_sheet") {
        const diff = await checkSlideLiveUpdates(s);
        if (diff && diff.changed) renderAll();
      }
    },
  };
}
