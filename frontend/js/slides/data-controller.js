/** Data Studio Interactive Controller: 8x8 Grid Picker, 120ms Hover Preview, Inline Cell Edit, Mini-Drawer & Connectors. */
import { $, showToast } from "../core/events.js";
import { parseExcelClipboard, tableToTsv } from "../core/excel-parser.js";
import { activeSlide, commitHistoryNow, createBlankDataSlide, markDirty, state } from "../core/store.js";
import { renderStagePreview } from "../canvas/stage.js";
import { checkSlideLiveUpdates, openLiveDiffModal } from "../connectors/live-sync-ui.js";
import { RestJsonConnector } from "../connectors/rest-connector.js";
import { SampleConnector } from "../connectors/sample-connector.js";
import {
  addSubBlockToSlide,
  getActiveDataBlock,
  getSlideBlocks,
  openMergeDataSlidesModal,
  setDataAnnotDock,
  splitMultiBlockSlideBack,
  syncPrimaryFromSubBlock0,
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
  }
  syncPrimaryFromSubBlock0(slide);
  markDirty({ immediate: true });
}

export function handleDataRibbonAction(act, val, { renderAll }) {
  const s = activeSlide();
  if (!s || s.kind !== "data_sheet") return false;
  const blk = getActiveDataBlock(s);

  if (act === "ds_font_dec" || act === "ds_font_inc") {
    const cur = Number(blk.table_font_pt) || 12;
    blk.table_font_pt = Math.max(8, Math.min(20, cur + (act === "ds_font_dec" ? -1 : 1)));
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ds_align") {
    blk.table_align = val;
    markDirty({ immediate: true });
    renderAll();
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

  // Preload sample dataset list silently
  SampleConnector.listDatasets().then((list) => {
    state.sampleDatasets = list;
  });

  // 1) 8x8 Interactive Drag Grid Picker (hover highlight + click create)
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

  stage?.addEventListener("click", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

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
      applyTableToSlideOrBlock(s, ds.headers, ds.rows, {
        title: ds.name,
        data_source: { connector_id: "sample", target: ds.id, label: ds.name },
      });
      renderAll();
      showToast(`已接入内置数据集：${ds.name}`);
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

    // Select active sub-block in multi-block slide
    const subCard = e.target.closest("[data-sub-idx]");
    if (subCard) {
      const idx = Number(subCard.dataset.subIdx);
      if (idx !== state.activeSubBlockIdx) {
        state.activeSubBlockIdx = idx;
        renderAll();
      }
    }
  });

  // 2) Inline Editable Styled Table Cells (T1~T4, K3) — Alt/Shift+Enter multiline, Enter/Tab auto-expand!
  stage?.addEventListener("input", (e) => {
    const cell = e.target.closest("[data-ds-cell]");
    const s = activeSlide();
    if (!cell || !s || s.kind !== "data_sheet") return;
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
    if (s.data_source) s.source_edited = true;
    syncPrimaryFromSubBlock0(s);
    markDirty();
  });

  stage?.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const cell = e.target.closest("[data-ds-cell]");
    const s = activeSlide();
    if (!cell || !s || s.kind !== "data_sheet") return;

    // Alt+Enter or Shift+Enter inserts multiline break inside cell
    if (e.key === "Enter" && (e.altKey || e.shiftKey)) {
      return;
    }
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

  // 3) Global Excel / WPS TSV Paste into Data Slide (preserves empty A1 & multiline headers)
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

  // 4) Right Drawer: 16-Style Gallery (120ms debounced zero-side-effect hover preview + click commit)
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

    const catBtn = e.target.closest("[data-gal-cat]");
    if (catBtn) {
      state.galleryCat = catBtn.dataset.galCat;
      renderAll();
      return;
    }

    const stCard = e.target.closest("[data-style-id]");
    if (stCard) {
      clearTimeout(_hoverTimer);
      state.previewStyle = null;
      const blk = getActiveDataBlock(s);
      if (blk) {
        blk.variant = stCard.dataset.styleId;
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      }
      return;
    }

    const dockBtn = e.target.closest("[data-annot-dock]");
    if (dockBtn) {
      setDataAnnotDock(s, dockBtn.dataset.annotDock);
      renderAll();
      return;
    }

    const sumBtn = e.target.closest("[data-sum-mode]");
    if (sumBtn) {
      const blk = getActiveDataBlock(s);
      if (blk) {
        blk.summary_mode = sumBtn.dataset.sumMode;
        syncPrimaryFromSubBlock0(s);
        markDirty({ immediate: true });
        renderAll();
      }
    }
  });

  drawer?.addEventListener("change", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;
    const blk = getActiveDataBlock(s);
    if (e.target.id === "chkAutoAvoid") {
      s.auto_avoid = Boolean(e.target.checked);
      markDirty({ immediate: true });
    } else if (e.target.id === "inpTargetVal" && blk) {
      blk.target_value = Number(e.target.value) || 90;
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartLbl" && blk) {
      blk.chart_show_labels = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartTbl" && blk) {
      blk.chart_show_table = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkChartGrad" && blk) {
      blk.chart_gradient = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderStagePreview();
    }
  });

  // 5) Bottom Editor Bar & Live Diff & Multi-Block Controls
  edBar?.addEventListener("click", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "data_sheet") return;

    if (e.target.id === "btnToggleDataDrawer") {
      state.dataDrawerOpen = !state.dataDrawerOpen;
      renderMiniDataDrawer(s);
      renderAll();
      return;
    }
    if (e.target.id === "btnAddSubBlock") {
      if (addSubBlockToSlide(s)) {
        renderAll();
        showToast("已新增同页数据块（可在右侧分别切换 16 套商务风格）");
      }
      return;
    }
    if (e.target.id === "btnSplitSubBlocks") {
      const cnt = splitMultiBlockSlideBack(s);
      renderAll();
      showToast(`已拆回为 ${cnt} 页独立数据页`);
      return;
    }
    if (e.target.id === "btnRepullData") {
      openRepullDataModal(s, { onDone: renderAll });
      return;
    }
    if (e.target.id === "btnCopyTsv") {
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
    const subBtn = e.target.closest("[data-select-sub]");
    if (subBtn) {
      state.activeSubBlockIdx = Number(subBtn.dataset.selectSub) || 0;
      renderAll();
      return;
    }
    if (e.target.id === "btnOpenLiveDiff") {
      openLiveDiffModal(s, { onApply: renderAll });
      return;
    }
    if (e.target.id === "btnDismissLiveDiff") {
      s._liveDiff = null;
      renderAll();
    }
  });

  edBar?.addEventListener("change", (e) => {
    const s = activeSlide();
    if (e.target.id === "selMultiLay" && s?.kind === "data_sheet") {
      s.multi_layout = e.target.value;
      markDirty({ immediate: true });
      renderStagePreview();
    }
  });

  // 6) Bottom Mini-Data Drawer Events
  miniDrawer?.addEventListener("click", (e) => {
    const s = activeSlide();
    const act = e.target.closest("[data-mdd-act]")?.dataset?.mddAct;
    if (!s || !act) return;
    if (act === "close") {
      state.dataDrawerOpen = false;
      renderMiniDataDrawer(s);
      renderAll();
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

  // 7) Merge Data Slides Button in Outline Footer
  $("btnMergeDataSlides")?.addEventListener("click", () => {
    openMergeDataSlidesModal({ onDone: renderAll });
  });

  // Background check live updates helper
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
      markDirty({ immediate: true });
      renderAll();
      showToast("已新建数据工作台页面");
    },
    checkActiveSlideLiveDiff: async () => {
      const s = activeSlide();
      if (s?.kind === "data_sheet" && s.data_source?.connector_id) {
        const diff = await checkSlideLiveUpdates(s);
        if (diff && diff.changed) renderAll();
      }
    },
  };
}
