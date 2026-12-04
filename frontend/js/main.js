/** PPTX Workbench — Unified 3-Cabin Modular ES Entry Point (Shell + Data Studio + Photo Studio). */
import { $, escapeHtml, on, showToast } from "./core/events.js";
import { stripLeadingListPrefix } from "./core/geometry.js";
import { applySelectionFormat, sanitizeRichHtml, toggleParagraphListFormat } from "./core/rich-text.js";
import {
  activeSlide,
  canRedo,
  canUndo,
  clearBoxOverride,
  commitHistoryNow,
  createFreeCanvasSlide,
  findExtraTextbox,
  findFreeImage,
  makeStarterDraft,
  markDirty,
  performRedo,
  performUndo,
  resetHistoryBaseline,
  setBoxOverride,
  slideMode,
  state,
} from "./core/store.js";
import { applyThemeToDocument, resolveActiveTokens } from "./core/theme.js";
import { getGlobalTypo } from "./core/typography.js";
import {
  deleteTemplateApi,
  exportPptxBlob,
  fetchAppConfig,
  fetchTemplateSlots,
  fetchTemplates,
  setDefaultTemplate,
  updateTemplateLayoutMap,
  uploadTemplateFile,
} from "./storage/api-client.js";
import {
  deleteDraftById,
  duplicateDraftWithNextMonth,
  ensureInitialDraft,
  exportDeckJsonFile,
  importDeckJsonFile,
  listDraftsMeta,
  loadDraftById,
  saveDraft,
} from "./storage/draft-manager.js";
import { collectReferencedImages, ingestImageFile, listLocalImages } from "./storage/image-db.js";
import { initDragResize, selectBoxWithoutRerender, updateStageHud } from "./canvas/drag-resize.js";
import { autoGrowAnchoredDetailBox } from "./canvas/photo-linkage.js";
import { renderWpsRibbon } from "./canvas/ribbon.js";
import { renderStagePreview } from "./canvas/stage.js";
import { bindOutlineEvents, renderOutline } from "./slides/outline.js";
import {
  clearTocBoxOverrides,
  renderShellControlsHtml,
  runWithTocSmoothTransition,
} from "./slides/shell-view.js";
import {
  addFreeImageToSlide,
  addFreeTextboxToSlide,
  renderFreeCanvasControlsHtml,
  switchFreeCanvasPreset,
} from "./slides/free-canvas-view.js";
import { renderDataGalleryHtml } from "./slides/data-style-gallery.js";
import { renderDataControlsHtml, renderMiniDataDrawer } from "./slides/data-view.js";
import { bindDataStudioEvents, handleDataRibbonAction } from "./slides/data-controller.js";
import { renderPhotoControlsHtml, renderPhotoDrawerHtml } from "./slides/photo-view.js";
import { bindPhotoStudioEvents, handlePhotoRibbonAction } from "./slides/photo-controller.js";
import { initFullscreenPreview, openFullscreenPreview } from "./tools/fullscreen-preview.js";
import { initPhotoAnnotator } from "./tools/photo-annotator.js";

let _autosaveTimer = null;
let _dataCtrl = null;
let _photoCtrl = null;

function scheduleAutosave() {
  clearTimeout(_autosaveTimer);
  _autosaveTimer = setTimeout(() => {
    if (state.draft) {
      saveDraft(state.draft);
      state.dirty = false;
      state.draftsMeta = listDraftsMeta();
      renderDraftStatus();
    }
  }, 600);
}

function syncActiveTheme() {
  const tCfg = state.draft?.theme || { mode: "template", preset_id: "executive_slate", font_family: "黑体" };
  const presets = state.appConfig?.theme_presets || [];
  const tokens = resolveActiveTokens(tCfg, state.templateDerivedTheme, presets);
  applyThemeToDocument(tokens, tCfg.font_family || "黑体");

  const lbl = $("themePopLabel");
  if (lbl) lbl.textContent = tokens.label || "模板主题";
  const fontSel = $("selFont");
  if (fontSel && tCfg.font_family) fontSel.value = tCfg.font_family;
}

function renderUndoRedoButtons() {
  const bu = $("btnUndo");
  const br = $("btnRedo");
  if (bu) bu.disabled = !canUndo();
  if (br) br.disabled = !canRedo();
}

function renderDraftStatus() {
  const pill = $("btnDraftBox");
  const lbl = $("lblDraftStatus");
  const cnt = state.draftsMeta.length || 1;
  if (pill) pill.classList.toggle("is-dirty", state.dirty);
  if (lbl) {
    const shortT = String(state.draft?.title || "未命名").slice(0, 12);
    lbl.textContent = `${shortT}${state.dirty ? " *" : ""} (${cnt}份)`;
  }
}

function renderDraftPopover() {
  const box = $("draftList");
  if (!box) return;
  state.draftsMeta = listDraftsMeta();
  if (!state.draftsMeta.length) {
    box.innerHTML = '<div class="muted-xs" style="padding:12px;text-align:center">暂无草稿</div>';
    return;
  }
  box.innerHTML = state.draftsMeta
    .map((d) => {
      const act = d.id === state.draft?.id;
      const dt = d.updated_at ? new Date(d.updated_at).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      return `<div class="draft-row${act ? " active" : ""}" data-draft-open="${escapeHtml(d.id)}">
        <div class="draft-row-main">
          <div class="draft-row-title">${escapeHtml(d.title || "未命名演示文稿")}</div>
          <div class="draft-row-meta">${d.slide_count || 0} 页 · 更新于 ${dt}</div>
        </div>
        <div class="draft-row-ops">
          <button type="button" data-draft-dup="${escapeHtml(d.id)}" title="复制为下月新草稿（自动顺延月份）">复</button>
          <button type="button" data-draft-ren="${escapeHtml(d.id)}" title="重命名">名</button>
          ${state.draftsMeta.length > 1 ? `<button type="button" class="is-del" data-draft-del="${escapeHtml(d.id)}" title="删除">删</button>` : ""}
        </div>
      </div>`;
    })
    .join("");
}

function renderTemplateSelect() {
  const sel = $("selTemplate");
  if (!sel) return;
  sel.innerHTML = (state.templates || [])
    .map((t) => `<option value="${escapeHtml(t.id)}"${t.id === state.templateId ? " selected" : ""}>${escapeHtml(t.name)}</option>`)
    .join("");
}

function renderTemplateModal() {
  const box = $("tplList");
  if (!box) return;
  box.innerHTML = (state.templates || [])
    .map((t) => {
      const lmap = t.layout_map || {};
      const layOpts = (selectedIdx) =>
        (t.layouts || [])
          .map((l) => `<option value="${l.index}"${Number(selectedIdx) === l.index ? " selected" : ""}>[${l.index}] ${escapeHtml(l.name)}</option>`)
          .join("");
      return `<div class="tpl-row${t.is_default ? " is-def" : ""}" data-tpl-id="${escapeHtml(t.id)}">
        <div class="tpl-row-top">
          <span class="tpl-row-name">${escapeHtml(t.name)}</span>
          ${t.is_default ? '<span class="tpl-badge">默认</span>' : ""}
          ${t.builtin ? '<span class="tpl-badge is-mit">MIT 内置</span>' : ""}
          <span class="sp"></span>
          <button type="button" class="btn btn-xs" data-tpl-use="${escapeHtml(t.id)}">切换使用</button>
          ${!t.is_default ? `<button type="button" class="btn btn-xs" data-tpl-def="${escapeHtml(t.id)}">设为默认</button>` : ""}
          ${!t.builtin ? `<button type="button" class="btn btn-xs btn-danger" data-tpl-del="${escapeHtml(t.id)}">删除</button>` : ""}
        </div>
        <div class="tpl-row-desc">${escapeHtml(t.description || "")} · ${t.width_cm}×${t.height_cm}cm</div>
        <div class="tpl-map-grid">
          <label>封面版式<select data-lmap-k="cover_layout">${layOpts(lmap.cover_layout)}</select></label>
          <label>目录版式<select data-lmap-k="toc_layout">${layOpts(lmap.toc_layout)}</select></label>
          <label>正文版式<select data-lmap-k="content_layout">${layOpts(lmap.content_layout)}</select></label>
          <label>封底版式<select data-lmap-k="ending_layout">${layOpts(lmap.ending_layout)}</select></label>
        </div>
      </div>`;
    })
    .join("");
}

function renderEditorBar() {
  const bar = $("editorBar");
  const s = activeSlide();
  if (!bar) return;
  if (!s) {
    bar.innerHTML = '<div class="ed-hint">请从左侧大纲选择或新建一页幻灯片。</div>';
    renderMiniDataDrawer(null);
    return;
  }
  if (s.kind === "cover" || s.kind === "toc" || s.kind === "ending") {
    bar.innerHTML = renderShellControlsHtml(s);
    renderMiniDataDrawer(null);
  } else if (s.kind === "free_canvas") {
    bar.innerHTML = renderFreeCanvasControlsHtml(s);
    renderMiniDataDrawer(null);
  } else if (s.kind === "data_sheet") {
    bar.innerHTML = renderDataControlsHtml(s);
    renderMiniDataDrawer(s);
  } else if (s.kind === "photo_report") {
    bar.innerHTML = renderPhotoControlsHtml(s);
    renderMiniDataDrawer(null);
  }
}

function renderModeTabsAndDrawer() {
  const s = activeSlide();
  document.querySelectorAll(".mode-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.mode);
  });
  const ws = $("workspace");
  const rd = $("rightDrawer");
  const showRight = (state.mode === "data" && s?.kind === "data_sheet") || (state.mode === "photo" && s?.kind === "photo_report");

  if (ws) ws.classList.toggle("is-wide", !showRight);
  if (rd) {
    rd.hidden = !showRight;
    rd.classList.toggle("is-drawer-open", Boolean(showRight && state.propsDrawerOpen));
    if (showRight) {
      rd.innerHTML = s.kind === "data_sheet" ? renderDataGalleryHtml(s) : renderPhotoDrawerHtml(s);
    }
  }
}

export function renderAll() {
  syncActiveTheme();
  renderTemplateSelect();
  renderModeTabsAndDrawer();
  renderOutline();
  renderStagePreview();
  renderEditorBar();
  renderDraftStatus();
  renderUndoRedoButtons();
}

async function selectTemplate(tid) {
  state.templateId = tid;
  if (state.draft) {
    state.draft.template_id = tid;
    markDirty();
  }
  try {
    const info = await fetchTemplateSlots(tid);
    state.templateSlots = info.slots;
    state.templateDerivedTheme = info.derived_theme;
  } catch (e) {
    console.warn("load slots failed:", e);
  }
  renderAll();
}

function syncEditableFieldToModel(edEl) {
  const s = activeSlide();
  const field = edEl?.dataset?.richField;
  if (!s || !field) return;
  const html = sanitizeRichHtml(edEl.innerHTML);
  const plain = (edEl.innerText || "").replace(/\r\n/g, "\n").replace(/\u200B/g, "").trim();

  if (field === "title_html") {
    s.title_html = html;
    s.title = plain;
    if (s.kind === "cover" && state.draft && plain) state.draft.title = plain;
  } else if (field === "subtitle_html") {
    s.subtitle_html = html;
    s.subtitle = plain;
  } else if (field === "presenter_html") {
    s.presenter_html = html;
    s.presenter = plain.replace(/^汇报人[:：]\s*/, "");
  } else if (field === "date_html") {
    s.date_html = html;
    s.date = plain.replace(/^日期[:：]\s*/, "");
  } else if (field === "theme_html") {
    s.theme_html = html;
    s.theme_text = plain;
  } else if (field.startsWith("toc_html:")) {
    const idx = Number(field.slice(9));
    s.items = Array.isArray(s.items) ? s.items : [];
    s.items_html = Array.isArray(s.items_html) ? s.items_html : [];
    s.items[idx] = plain;
    s.items_html[idx] = html;
  } else if (field.startsWith("photo_hdr:")) {
    const idx = Number(field.slice(10));
    if (s.items?.[idx]) s.items[idx].header_html = html;
  } else if (field.startsWith("photo_detail:")) {
    const idx = Number(field.slice(13));
    if (s.items?.[idx]) s.items[idx].detail_html = html;
  } else if (field.startsWith("photo_ba:")) {
    const idx = Number(field.slice(9));
    if (s.items?.[idx]) s.items[idx].ba_html = html;
  } else if (field.startsWith("photo_card:")) {
    const idx = Number(field.slice(11));
    if (s.items?.[idx]) s.items[idx].card_html = html;
  } else if (field.startsWith("etb:")) {
    const [, etbId, prop] = field.split(":");
    const tb = findExtraTextbox(s, etbId);
    if (tb) {
      tb[prop] = html;
      tb[prop === "title_html" ? "title" : "text"] = plain;
      if (s.kind === "photo_report") autoGrowAnchoredDetailBox(s, edEl);
    }
  }
  markDirty();
  renderOutline();
}

function getActiveRichEditor() {
  const stage = $("stage");
  if (!stage || !state.selBoxId) return null;
  const box = stage.querySelector(`.ibox[data-box-id="${state.selBoxId}"]`);
  if (!box) return null;
  if (document.activeElement && box.contains(document.activeElement) && document.activeElement.matches("[data-rich-field]")) {
    return document.activeElement;
  }
  return box.querySelector("[data-rich-field]");
}

function handleRibbonCommand(act, val) {
  const s = activeSlide();
  if (!s) return;

  // Delegate Data Studio & Photo Studio contextual ribbon actions first (supports L0/L1 when selBoxId is null)
  if (handleDataRibbonAction(act, val, { renderAll })) return;
  if (handlePhotoRibbonAction(act, val, { renderAll })) return;

  const bid = state.selBoxId;
  if (!bid) return;

  const stage = $("stage");
  const scalePx = Math.max(0.45, (stage?.clientWidth || 860) / 960);

  if (act === "fimg_fit" && bid.startsWith("fimg:")) {
    const im = findFreeImage(s, bid.slice(5));
    if (im) { im.fit = val; markDirty({ immediate: true }); renderStagePreview(); }
    return;
  }
  if (act === "fimg_toggle_border" && bid.startsWith("fimg:")) {
    const im = findFreeImage(s, bid.slice(5));
    if (im) {
      im.show_border = im.show_border === false ? true : false;
      im.frameless = im.show_border === false;
      markDirty({ immediate: true });
      renderAll();
    }
    return;
  }
  if (act === "fimg_del" && bid.startsWith("fimg:")) {
    const id = bid.slice(5);
    s.free_images = (s.free_images || []).filter((x) => x.id !== id);
    state.selBoxId = null;
    markDirty({ immediate: true });
    renderAll();
    return;
  }
  if (act === "reset_box") {
    clearBoxOverride(s, bid);
    renderStagePreview();
    return;
  }
  if (act === "etb_del" && bid.startsWith("etb:")) {
    const id = bid.slice(4);
    s.extra_textboxes = (s.extra_textboxes || []).filter((x) => x.id !== id);
    state.selBoxId = null;
    state.editBoxId = null;
    markDirty({ immediate: true });
    renderAll();
    return;
  }
  if (act === "etb_dup" && bid.startsWith("etb:")) {
    const tb = findExtraTextbox(s, bid.slice(4));
    if (tb) {
      const cp = JSON.parse(JSON.stringify(tb));
      cp.id = "etb_" + Math.random().toString(36).slice(2, 8);
      cp.x = Math.min(100 - cp.w, Math.round((cp.x + 2.5) * 10) / 10);
      cp.y = Math.min(100 - cp.h, Math.round((cp.y + 2.5) * 10) / 10);
      s.extra_textboxes.push(cp);
      state.selBoxId = `etb:${cp.id}`;
      markDirty({ immediate: true });
      renderAll();
    }
    return;
  }
  if (act === "etb_style" && bid.startsWith("etb:")) {
    const tb = findExtraTextbox(s, bid.slice(4));
    if (tb) {
      const order = ["card", "tint", "accent_bar", "transparent"];
      tb.style = order[(order.indexOf(tb.style || "card") + 1) % order.length];
      markDirty({ immediate: true });
      renderStagePreview();
    }
    return;
  }
  if (act === "align") {
    setBoxOverride(s, bid, { align: val });
    renderStagePreview();
    return;
  }
  if (act === "valign" && bid.startsWith("etb:")) {
    setBoxOverride(s, bid, { valign: val });
    renderStagePreview();
    return;
  }
  if ((act === "toc_prev" || act === "toc_next") && bid.startsWith("toc_")) {
    const idx = Number(bid.slice(4));
    const tgt = idx + (act === "toc_prev" ? -1 : 1);
    if (Array.isArray(s.items) && tgt >= 0 && tgt < s.items.length) {
      s.items_html = Array.isArray(s.items_html) ? s.items_html : s.items.map(() => "");
      runWithTocSmoothTransition(() => {
        [s.items[idx], s.items[tgt]] = [s.items[tgt], s.items[idx]];
        [s.items_html[idx], s.items_html[tgt]] = [s.items_html[tgt], s.items_html[idx]];
        clearTocBoxOverrides(s);
        state.selBoxId = `toc_${tgt}`;
        markDirty({ immediate: true });
      }, renderAll);
    }
    return;
  }
  if (act === "toc_del" && bid.startsWith("toc_")) {
    const idx = Number(bid.slice(4));
    if (Array.isArray(s.items) && s.items.length > 1) {
      runWithTocSmoothTransition(() => {
        s.items.splice(idx, 1);
        if (Array.isArray(s.items_html)) s.items_html.splice(idx, 1);
        clearTocBoxOverrides(s);
        state.selBoxId = null;
        markDirty({ immediate: true });
      }, renderAll);
    }
    return;
  }

  // Inline rich text commands (fall back to whole-box font/bold when selection is collapsed)
  const ed = getActiveRichEditor();
  const basePt = Number(ed?.dataset?.basePt) || 13;

  if (act === "list_bullet" || act === "list_number") {
    if (ed) {
      toggleParagraphListFormat(ed, act === "list_bullet" ? "bullet" : "number");
      syncEditableFieldToModel(ed);
      commitHistoryNow();
    }
    return;
  }

  const fmtMap = {
    color: { color: val },
    bold: { boldToggle: true },
    italic: { italicToggle: true },
    underline: { underlineToggle: true },
    highlight: { highlightCycle: true },
    font_dec: { deltaPt: -2 },
    font_inc: { deltaPt: 2 },
    clear_fmt: { clearAll: true },
  };
  const opts = fmtMap[act];
  if (!opts) return;

  const appliedToSelection = ed && applySelectionFormat(ed, Object.assign({ basePt, scalePx }, opts), state.savedRangeRef);
  if (appliedToSelection) {
    syncEditableFieldToModel(ed);
    commitHistoryNow();
    return;
  }

  if (act === "font_dec" || act === "font_inc") {
    const step = act === "font_dec" ? -2 : 2;
    const nextPt = Math.max(8, Math.min(64, Math.round(basePt + step)));
    setBoxOverride(s, bid, { font_pt: nextPt });
    commitHistoryNow();
    renderStagePreview();
  } else if (act === "bold" && bid.startsWith("etb:")) {
    const tb = findExtraTextbox(s, bid.slice(4));
    if (tb) { tb.bold = !tb.bold; markDirty({ immediate: true }); renderStagePreview(); }
  } else {
    showToast("请先在文本框中拖选部分文字后再设置局部样式");
  }
}

function closeAllPopovers(exceptId = "") {
  ["popTheme", "popTypo", "popDrafts"].forEach((id) => {
    if (id !== exceptId && $(id)) $(id).hidden = true;
  });
}

function bindEvents() {
  on("draft:dirty", () => {
    renderDraftStatus();
    scheduleAutosave();
  });
  on("history:changed", renderUndoRedoButtons);
  on("draft:restored", () => {
    renderAll();
    scheduleAutosave();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".pop-wrap")) closeAllPopovers();
    if (state.l0StyleMenuOpen && !e.target.closest(".rib-dd-wrap")) {
      state.l0StyleMenuOpen = false;
      renderWpsRibbon();
    }
  });

  // Layer 1 controls
  $("selTemplate")?.addEventListener("change", (e) => selectTemplate(e.target.value));
  $("selFont")?.addEventListener("change", (e) => {
    if (!state.draft) return;
    state.draft.theme = Object.assign({}, state.draft.theme, { font_family: e.target.value });
    markDirty({ immediate: true });
    syncActiveTheme();
    showToast(`已切换正文字体为：${e.target.value}（导出强制写入 EA XML）`);
  });

  $("btnThemePop")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = $("popTheme");
    const open = pop.hidden;
    closeAllPopovers("popTheme");
    pop.hidden = !open;
  });

  $("popTheme")?.addEventListener("change", (e) => {
    if (!state.draft) return;
    state.draft.theme = state.draft.theme || { mode: "template", preset_id: "executive_slate", mood: "warm_layered", font_family: "黑体" };
    if (e.target.name === "themeMode") {
      state.draft.theme.mode = e.target.value;
    } else if (e.target.id === "inpCustomPrimary") {
      state.draft.theme.mode = "custom";
      state.draft.theme.custom_primary = e.target.value;
      const rad = $("popTheme").querySelector('input[value="custom"]');
      if (rad) rad.checked = true;
    }
    markDirty({ immediate: true });
    renderAll();
  });

  $("popTheme")?.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-preset-id]");
    if (sw && state.draft) {
      state.draft.theme.mode = "preset";
      state.draft.theme.preset_id = sw.dataset.presetId;
      const rad = $("popTheme").querySelector('input[value="preset"]');
      if (rad) rad.checked = true;
      $("themePresetList").querySelectorAll(".preset-swatch").forEach((x) => x.classList.toggle("active", x === sw));
      markDirty({ immediate: true });
      renderAll();
      return;
    }
    const mb = e.target.closest("[data-mood]");
    if (mb && state.draft) {
      state.draft.theme.mood = mb.dataset.mood;
      $("moodSegRow").querySelectorAll("[data-mood]").forEach((x) => x.classList.toggle("active", x === mb));
      markDirty({ immediate: true });
      renderAll();
      showToast(`已切换视觉氛围：${mb.textContent}`);
    }
  });

  // Global Typography Popover
  $("btnTypoPop")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = $("popTypo");
    const open = pop.hidden;
    closeAllPopovers("popTypo");
    pop.hidden = !open;
    if (open) {
      const g = getGlobalTypo(state.draft);
      $("inpTypoLs").value = g.line_spacing;
      $("inpTypoInd").value = g.first_line_indent_em;
      $("rngTypoSa").value = g.space_after_pt;
      $("lblTypoSa").textContent = `${g.space_after_pt}pt`;
    }
  });

  function applyGlobalTypo(patch) {
    if (!state.draft) return;
    state.draft.typography = Object.assign(getGlobalTypo(state.draft), patch);
    markDirty({ immediate: true });
    renderStagePreview();
  }

  $("typoLsRow")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ls]");
    if (!b) return;
    const v = Number(b.dataset.ls);
    $("inpTypoLs").value = v;
    $("typoLsRow").querySelectorAll("[data-ls]").forEach((x) => x.classList.toggle("active", x === b));
    applyGlobalTypo({ line_spacing: v });
  });
  $("inpTypoLs")?.addEventListener("change", (e) => applyGlobalTypo({ line_spacing: Number(e.target.value) || 1.3 }));

  $("typoIndRow")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ind]");
    if (!b) return;
    const v = Number(b.dataset.ind);
    $("inpTypoInd").value = v;
    $("typoIndRow").querySelectorAll("[data-ind]").forEach((x) => x.classList.toggle("active", x === b));
    applyGlobalTypo({ first_line_indent_em: v });
  });
  $("inpTypoInd")?.addEventListener("change", (e) => applyGlobalTypo({ first_line_indent_em: Number(e.target.value) || 0 }));
  $("rngTypoSa")?.addEventListener("input", (e) => {
    const v = Number(e.target.value) || 0;
    $("lblTypoSa").textContent = `${v}pt`;
    applyGlobalTypo({ space_after_pt: v });
  });

  $("btnUndo")?.addEventListener("click", () => { if (performUndo()) showToast("已撤销"); });
  $("btnRedo")?.addEventListener("click", () => { if (performRedo()) showToast("已重做"); });

  // Multi-Draft Box Popover
  $("btnDraftBox")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = $("popDrafts");
    const open = pop.hidden;
    closeAllPopovers("popDrafts");
    if (open) {
      if (state.draft) saveDraft(state.draft);
      renderDraftPopover();
    }
    pop.hidden = !open;
  });

  $("btnNewDraft")?.addEventListener("click", () => {
    if (state.draft) saveDraft(state.draft);
    const fresh = makeStarterDraft(state.templateId);
    saveDraft(fresh);
    state.draft = fresh;
    state.activeSlideId = fresh.slides[0].id;
    state.mode = "shell";
    state.selBoxId = null;
    resetHistoryBaseline();
    closeAllPopovers();
    renderAll();
    showToast("已创建新空白草稿");
  });

  $("draftList")?.addEventListener("click", (e) => {
    const dupBtn = e.target.closest("[data-draft-dup]");
    if (dupBtn) {
      e.stopPropagation();
      const src = dupBtn.dataset.draftDup === state.draft?.id ? state.draft : loadDraftById(dupBtn.dataset.draftDup);
      if (src) {
        if (state.draft) saveDraft(state.draft);
        const cloned = duplicateDraftWithNextMonth(src);
        state.draft = cloned;
        state.activeSlideId = cloned.slides[0]?.id || "";
        state.mode = slideMode(activeSlide());
        resetHistoryBaseline();
        closeAllPopovers();
        renderAll();
        showToast(`已复制为新草稿：${cloned.title}`);
      }
      return;
    }
    const renBtn = e.target.closest("[data-draft-ren]");
    if (renBtn) {
      e.stopPropagation();
      const target = renBtn.dataset.draftRen === state.draft?.id ? state.draft : loadDraftById(renBtn.dataset.draftRen);
      if (target) {
        const nextName = prompt("重命名草稿：", target.title || "");
        if (nextName && nextName.trim()) {
          target.title = nextName.trim();
          saveDraft(target);
          renderDraftPopover();
          renderDraftStatus();
        }
      }
      return;
    }
    const delBtn = e.target.closest("[data-draft-del]");
    if (delBtn) {
      e.stopPropagation();
      if (!confirm("确定删除这份本地草稿吗？")) return;
      const id = delBtn.dataset.draftDel;
      const remain = deleteDraftById(id);
      if (state.draft?.id === id && remain.length) {
        state.draft = loadDraftById(remain[0].id);
        state.activeSlideId = state.draft?.slides?.[0]?.id || "";
        state.mode = slideMode(activeSlide());
        resetHistoryBaseline();
      }
      renderDraftPopover();
      renderAll();
      return;
    }
    const row = e.target.closest("[data-draft-open]");
    if (row) {
      const id = row.dataset.draftOpen;
      if (state.draft) saveDraft(state.draft);
      const loaded = loadDraftById(id);
      if (loaded) {
        state.draft = loaded;
        state.activeSlideId = loaded.slides?.[0]?.id || "";
        state.mode = slideMode(activeSlide());
        state.selBoxId = null;
        resetHistoryBaseline();
        if (loaded.template_id && state.templates.some((t) => t.id === loaded.template_id)) {
          selectTemplate(loaded.template_id);
        } else {
          renderAll();
        }
        closeAllPopovers();
        showToast(`已切换至：${loaded.title}`);
      }
    }
  });

  // Portable .deck.json
  $("btnExportDeck")?.addEventListener("click", () => {
    if (!state.draft) return;
    const includeImgs = Boolean($("chkExportEmbedImgs")?.checked);
    exportDeckJsonFile(state.draft, state.localImages, includeImgs);
    showToast(includeImgs ? "已导出便携工程文件 .deck.json（含本地配图）" : "已导出轻量工程文件 .deck.json（纯结构）");
  });
  $("btnImportDeck")?.addEventListener("click", () => $("inpImportDeck")?.click());
  $("inpImportDeck")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { draft, importedImages } = await importDeckJsonFile(file, state.localImages);
      state.localImages.push(...importedImages);
      state.draft = draft;
      state.activeSlideId = draft.slides?.[0]?.id || "";
      state.mode = slideMode(activeSlide());
      state.selBoxId = null;
      resetHistoryBaseline();
      closeAllPopovers();
      renderAll();
      showToast(`已导入工程：${draft.title}（还原 ${importedImages.length} 张内联图片）`);
    } catch (err) {
      alert("导入失败：" + err.message);
    }
  });

  // Template Manager Modal
  $("btnTplModal")?.addEventListener("click", () => {
    renderTemplateModal();
    $("tplModal").hidden = false;
  });
  document.querySelectorAll("[data-close-modal]").forEach((b) => {
    b.addEventListener("click", () => { $(b.dataset.closeModal).hidden = true; });
  });
  $("tplList")?.addEventListener("click", async (e) => {
    const useBtn = e.target.closest("[data-tpl-use]");
    if (useBtn) {
      await selectTemplate(useBtn.dataset.tplUse);
      $("tplModal").hidden = true;
      showToast("已切换当前企业母版");
      return;
    }
    const defBtn = e.target.closest("[data-tpl-def]");
    if (defBtn) {
      await setDefaultTemplate(defBtn.dataset.tplDef);
      state.templates = await fetchTemplates();
      renderTemplateModal();
      renderTemplateSelect();
      showToast("已设为默认母版");
      return;
    }
    const delBtn = e.target.closest("[data-tpl-del]");
    if (delBtn) {
      if (!confirm("确定删除该上传母版吗？")) return;
      try {
        await deleteTemplateApi(delBtn.dataset.tplDel);
        state.templates = await fetchTemplates();
        if (state.templateId === delBtn.dataset.tplDel && state.templates[0]) {
          await selectTemplate(state.templates[0].id);
        }
        renderTemplateModal();
        renderTemplateSelect();
        showToast("已删除母版");
      } catch (err) {
        alert(err.message);
      }
    }
  });
  $("tplList")?.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-lmap-k]");
    if (!sel) return;
    const row = sel.closest("[data-tpl-id]");
    const tid = row.dataset.tplId;
    const tpl = state.templates.find((t) => t.id === tid);
    if (!tpl) return;
    const lmap = Object.assign({}, tpl.layout_map || {});
    lmap[sel.dataset.lmapK] = Number(sel.value);
    const updated = await updateTemplateLayoutMap(tid, lmap);
    Object.assign(tpl, updated);
    if (tid === state.templateId) await selectTemplate(tid);
    showToast("已更新母版版式映射");
  });

  $("tplUploadForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = $("inpTplFile")?.files?.[0];
    if (!f) return;
    const btn = $("btnUploadTpl");
    btn.disabled = true;
    btn.textContent = "解析中…";
    try {
      const rec = await uploadTemplateFile(f, $("inpTplName")?.value || "");
      state.templates = await fetchTemplates();
      $("inpTplName").value = "";
      $("inpTplFile").value = "";
      renderTemplateModal();
      await selectTemplate(rec.id);
      showToast(`已成功解析企业母版：${rec.name}`);
    } catch (err) {
      alert("上传解析失败：" + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "上传并解析";
    }
  });

  // Fullscreen & Streaming Export .pptx
  $("btnFullscreen")?.addEventListener("click", () => openFullscreenPreview(state.activeSlideId));
  $("btnExportPptx")?.addEventListener("click", async () => {
    if (!state.draft) return;
    const btn = $("btnExportPptx");
    btn.disabled = true;
    btn.textContent = "流式生成中…";
    try {
      const needed = collectReferencedImages(state.draft, state.localImages);
      const blob = await exportPptxBlob(state.templateId, state.draft, needed);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const safe = String(state.draft.title || "presentation").replace(/[\\/:*?"<>|\r\n]+/g, "_");
      a.download = `${safe}.pptx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast("已导出原生可编辑 .pptx，可在 WPS / PowerPoint 零乱码打开");
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "↓ 导出 .pptx";
    }
  });

  // Layer 2: 3-Cabin Mode Tabs (auto-focus matching slide or create if empty)
  $("modeBar")?.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-mode]");
    if (!tab || !state.draft) return;
    const targetMode = tab.dataset.mode;
    state.mode = targetMode;
    state.selBoxId = null;
    state.selDataCol = null;
    state.selAtt = null;
    state.l0StyleMenuOpen = false;
    state.previewStyle = null;
    const cur = activeSlide();
    if (!cur || slideMode(cur) !== targetMode) {
      const match = (state.draft.slides || []).find((sl) => slideMode(sl) === targetMode);
      if (match) {
        state.activeSlideId = match.id;
      } else if (targetMode === "data") {
        _dataCtrl?.createAndInsertDataSlide();
        return;
      } else if (targetMode === "photo") {
        _photoCtrl?.createAndInsertPhotoSlide();
        return;
      }
    }
    renderAll();
    if (targetMode === "data") _dataCtrl?.checkActiveSlideLiveDiff();
  });

  // Outline: select, drag-reorder, jump, add slides
  bindOutlineEvents({
    onSelectSlide: (sid) => {
      state.activeSlideId = sid;
      state.selBoxId = null;
      state.editBoxId = null;
      state.selDataCol = null;
      state.selAtt = null;
      state.l0StyleMenuOpen = false;
      state.previewStyle = null;
      state.activeSubBlockIdx = 0;
      const sl = activeSlide();
      if (sl) state.mode = slideMode(sl);
      renderAll();
      if (sl?.kind === "data_sheet") _dataCtrl?.checkActiveSlideLiveDiff();
    },
    onChange: renderAll,
  });

  $("outlineFoot")?.addEventListener("click", (e) => {
    const addSl = e.target.closest("[data-add-slide]");
    if (addSl) {
      if (addSl.dataset.addSlide === "data") _dataCtrl?.createAndInsertDataSlide();
      else if (addSl.dataset.addSlide === "photo") _photoCtrl?.createAndInsertPhotoSlide();
      return;
    }
    const btn = e.target.closest("[data-add-free]");
    if (!btn || !state.draft) return;
    const sl = createFreeCanvasSlide(btn.dataset.addFree);
    const slides = state.draft.slides;
    const endIdx = slides.findIndex((x) => x.kind === "ending");
    if (endIdx >= 0) slides.splice(endIdx, 0, sl);
    else slides.push(sl);
    state.activeSlideId = sl.id;
    state.mode = "shell";
    state.selBoxId = null;
    markDirty({ immediate: true });
    renderAll();
    showToast("已新建页面并插入到封底前");
  });

  // Layer 3: WPS Docked Ribbon
  $("wpsRibbon")?.addEventListener("mousedown", (e) => {
    if (e.target.closest("button[data-rib-act], button[data-rib-color]")) {
      e.preventDefault();
    }
  });
  $("wpsRibbon")?.addEventListener("click", (e) => {
    const colBtn = e.target.closest("[data-rib-color]");
    if (colBtn) { handleRibbonCommand("color", colBtn.dataset.ribColor); return; }
    const actBtn = e.target.closest("[data-rib-act]");
    if (actBtn) handleRibbonCommand(actBtn.dataset.ribAct, actBtn.dataset.val);
  });
  $("wpsRibbon")?.addEventListener("input", (e) => {
    if (e.target.id === "inpRibCustomColor") {
      handleRibbonCommand("color", e.target.value);
    }
  });

  document.addEventListener("selectionchange", () => {
    const stage = $("stage");
    const sel = window.getSelection();
    if (!stage || !sel || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    if (stage.contains(r.commonAncestorContainer) && !r.collapsed) {
      state.savedRangeRef.current = r.cloneRange();
    }
  });

  // Stage Drag/Resize & Rich Text Events
  const stage = $("stage");
  initDragResize(stage, {
    onCommit: () => {
      commitHistoryNow();
      renderWpsRibbon();
    },
  });

  stage.addEventListener("focusin", (e) => {
    const ed = e.target.closest("[data-rich-field]");
    if (!ed) return;
    const box = ed.closest(".ibox");
    const bid = box?.dataset?.boxId;
    if (bid) selectBoxWithoutRerender(bid, true);
  });

  stage.addEventListener("input", (e) => {
    const ed = e.target.closest("[data-rich-field]");
    if (ed) syncEditableFieldToModel(ed);
  });

  stage.addEventListener("click", (e) => {
    const ghost = e.target.closest("[data-toc-ghost-add]");
    const s = activeSlide();
    if (ghost && s?.kind === "toc") {
      s.items = Array.isArray(s.items) ? s.items : [];
      s.items_html = Array.isArray(s.items_html) ? s.items_html : [];
      if (s.items.length >= 8) return;
      const newIdx = s.items.length;
      runWithTocSmoothTransition(() => {
        s.items.push(`新增章节 ${newIdx + 1}`);
        s.items_html.push("");
        clearTocBoxOverrides(s);
        markDirty({ immediate: true });
      }, renderAll, newIdx);
    }
  });

  stage.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const s = activeSlide();
    const tocEd = e.target.closest('[data-rich-field^="toc_html:"]');
    if (tocEd && s?.kind === "toc") {
      const idx = Number(tocEd.dataset.richField.slice(9));
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        s.items = Array.isArray(s.items) ? s.items : [];
        s.items_html = Array.isArray(s.items_html) ? s.items_html : s.items.map(() => "");
        if (s.items.length >= 8) { showToast("目录最多支持 8 项"); return; }
        const insAt = Math.min(s.items.length, idx + 1);
        runWithTocSmoothTransition(() => {
          s.items.splice(insAt, 0, "");
          s.items_html.splice(insAt, 0, "");
          clearTocBoxOverrides(s);
          markDirty({ immediate: true });
        }, renderAll, insAt);
        return;
      }
      if (e.key === "Backspace") {
        const plain = (tocEd.innerText || "").replace(/\u200B/g, "").trim();
        if (!plain && Array.isArray(s.items) && s.items.length > 1) {
          e.preventDefault();
          runWithTocSmoothTransition(() => {
            s.items.splice(idx, 1);
            if (Array.isArray(s.items_html)) s.items_html.splice(idx, 1);
            clearTocBoxOverrides(s);
            markDirty({ immediate: true });
          }, renderAll, Math.max(0, idx - 1));
        }
      }
    }
  });

  stage.addEventListener("paste", (e) => {
    const ed = e.target.closest('[data-rich-field][contenteditable="true"]');
    if (!ed) return;
    const txt = (e.clipboardData || window.clipboardData)?.getData("text/plain") || "";
    if (!txt) return;
    e.preventDefault();

    const s = activeSlide();
    if (s?.kind === "toc" && String(ed.dataset.richField).startsWith("toc_html:")) {
      const lines = txt.replace(/\r\n/g, "\n").split("\n").map(stripLeadingListPrefix).filter(Boolean);
      if (lines.length >= 2) {
        const idx = Number(ed.dataset.richField.slice(9)) || 0;
        runWithTocSmoothTransition(() => {
          const cur = (s.items || []).slice();
          const curH = (s.items_html || cur.map(() => "")).slice();
          if (lines.length >= 3 && (cur.length <= 4 || idx === 0)) {
            s.items = lines.slice(0, 8);
            s.items_html = s.items.map(() => "");
          } else {
            cur.splice(idx, 1, ...lines);
            curH.splice(idx, 1, ...lines.map(() => ""));
            s.items = cur.slice(0, 8);
            s.items_html = curH.slice(0, 8);
          }
          clearTocBoxOverrides(s);
          markDirty({ immediate: true });
        }, renderAll);
        showToast(`已自动拆分为 ${s.items.length} 项原版目录`);
        return;
      }
    }

    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const frag = document.createDocumentFragment();
    const lines = txt.replace(/\r\n/g, "\n").split("\n");
    let last = null;
    lines.forEach((ln, i) => {
      if (i > 0) { const br = document.createElement("br"); frag.appendChild(br); last = br; }
      if (ln) { const tn = document.createTextNode(ln); frag.appendChild(tn); last = tn; }
    });
    range.insertNode(frag);
    if (last) {
      const nr = document.createRange();
      nr.setStartAfter(last);
      nr.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nr);
    }
    ed.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // FreeCanvas Ctrl+V image paste
  window.addEventListener("paste", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "free_canvas") return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type && it.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    try {
      const rec = await ingestImageFile(file);
      state.localImages.push(rec);
      addFreeImageToSlide(s, rec);
      renderAll();
      showToast("已将剪贴板截图压缩入库并插入画布");
    } catch (err) {
      showToast("粘贴图片失败：" + err.message);
    }
  });

  // Bottom Editor Controls Bar (Shell & FreeCanvas)
  $("editorBar")?.addEventListener("click", (e) => {
    const s = activeSlide();
    if (!s) return;

    const layBtn = e.target.closest("[data-toc-lay]");
    if (layBtn && s.kind === "toc") {
      runWithTocSmoothTransition(() => {
        s.toc_layout = layBtn.dataset.tocLay;
        clearTocBoxOverrides(s);
        markDirty({ immediate: true });
      }, renderAll);
      return;
    }
    const ordBtn = e.target.closest("[data-toc-ord]");
    if (ordBtn && s.kind === "toc") {
      runWithTocSmoothTransition(() => {
        s.toc_order = ordBtn.dataset.tocOrd;
        clearTocBoxOverrides(s);
        markDirty({ immediate: true });
      }, renderAll);
      return;
    }
    if (e.target.id === "btnTocAdd" && s.kind === "toc") {
      s.items = Array.isArray(s.items) ? s.items : [];
      s.items_html = Array.isArray(s.items_html) ? s.items_html : [];
      if (s.items.length >= 8) return;
      const newIdx = s.items.length;
      runWithTocSmoothTransition(() => {
        s.items.push(`新增章节 ${newIdx + 1}`);
        s.items_html.push("");
        clearTocBoxOverrides(s);
        markDirty({ immediate: true });
      }, renderAll, newIdx);
      return;
    }
    if (e.target.id === "btnTocSyncSlides" && s.kind === "toc") {
      const titles = (state.draft?.slides || [])
        .filter((x) => !["cover", "toc", "ending"].includes(x.kind))
        .map((x) => (x.kind === "free_canvas" && x.free_preset === "section" ? (x.extra_textboxes?.[1]?.text || x.title) : x.title))
        .map((t) => String(t || "").trim())
        .filter(Boolean)
        .slice(0, 8);
      if (!titles.length) { showToast("正文中暂无可同步的章节标题"); return; }
      runWithTocSmoothTransition(() => {
        s.items = titles;
        s.items_html = titles.map(() => "");
        clearTocBoxOverrides(s);
        markDirty({ immediate: true });
      }, renderAll);
      showToast(`已从正文同步 ${titles.length} 项目录`);
      return;
    }
    if (e.target.id === "btnResetSlideOvs") {
      clearBoxOverride(s, null);
      renderStagePreview();
      showToast("已还原当前页默认位置与字号");
      return;
    }
    const fpBtn = e.target.closest("[data-free-preset]");
    if (fpBtn && s.kind === "free_canvas") {
      switchFreeCanvasPreset(s, fpBtn.dataset.freePreset);
      renderAll();
      return;
    }
    if (e.target.id === "btnAddFreeTb" && s.kind === "free_canvas") {
      addFreeTextboxToSlide(s);
      renderAll();
      return;
    }
    if (e.target.id === "btnAddFreeImg" && s.kind === "free_canvas") {
      $("inpFreeImgFile")?.click();
    }
  });

  $("editorBar")?.addEventListener("change", (e) => {
    const s = activeSlide();
    if (!s) return;
    if (e.target.id === "chkHideHeader" && s.kind === "free_canvas") {
      s.hide_header = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkHideSecAccent" && s.kind === "free_canvas") {
      s.hide_section_accent = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkCoverPresenter" && s.kind === "cover") {
      s.hide_presenter = !e.target.checked;
      markDirty({ immediate: true });
      renderStagePreview();
    } else if (e.target.id === "chkCoverDate" && s.kind === "cover") {
      s.hide_date = !e.target.checked;
      markDirty({ immediate: true });
      renderStagePreview();
    }
  });

  $("inpFreeImgFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const s = activeSlide();
    if (!file || !s || s.kind !== "free_canvas") return;
    try {
      const rec = await ingestImageFile(file);
      state.localImages.push(rec);
      addFreeImageToSlide(s, rec);
      renderAll();
      showToast("已压缩并插入配图");
    } catch (err) {
      showToast("插入失败：" + err.message);
    }
  });

  // Global keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (!$("annotModal")?.hidden) return;
    const mod = e.metaKey || e.ctrlKey;
    const inInput = Boolean(e.target.closest("input, textarea, select"));
    const inRich = Boolean(e.target.closest('[contenteditable="true"]'));

    if (mod && e.key.toLowerCase() === "z" && !inInput && !inRich) {
      e.preventDefault();
      if (e.shiftKey) { if (performRedo()) showToast("已重做"); }
      else { if (performUndo()) showToast("已撤销"); }
      return;
    }
    if (mod && inRich && ["b", "i", "u"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const map = { b: "bold", i: "italic", u: "underline" };
      handleRibbonCommand(map[e.key.toLowerCase()]);
      return;
    }
    if (!inInput && !inRich && (e.key === "Delete" || e.key === "Backspace") && state.selAtt) {
      e.preventDefault();
      handleDataRibbonAction("att_hide", null, { renderAll });
      return;
    }
    if (e.key === "Escape" && (state.selBoxId || state.editBoxId || state.selDataCol || state.selAtt || state.l0StyleMenuOpen)) {
      if (document.activeElement) document.activeElement.blur();
      state.selDataCol = null;
      state.selAtt = null;
      state.l0StyleMenuOpen = false;
      selectBoxWithoutRerender(null, false);
      return;
    }
    if (!inInput && !inRich && state.selBoxId && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      const s = activeSlide();
      const dom = $("stage")?.querySelector(`.ibox[data-box-id="${state.selBoxId}"]`);
      if (!s || !dom) return;
      const step = e.shiftKey ? 2.0 : 0.4;
      let x = parseFloat(dom.style.left) || 0;
      let y = parseFloat(dom.style.top) || 0;
      if (e.key === "ArrowLeft") x = Math.max(0, x - step);
      if (e.key === "ArrowRight") x = Math.min(96, x + step);
      if (e.key === "ArrowUp") y = Math.max(0, y - step);
      if (e.key === "ArrowDown") y = Math.min(96, y + step);
      x = Math.round(x * 100) / 100;
      y = Math.round(y * 100) / 100;
      dom.style.left = x + "%";
      dom.style.top = y + "%";
      setBoxOverride(s, state.selBoxId, { x, y });
      if (state.selBoxId === "etb:data_annot") {
        const tb = findExtraTextbox(s, "data_annot");
        if (tb) tb.user_moved = true;
      }
      updateStageHud();
    }
  });

  window.addEventListener("resize", () => renderStagePreview());

  // Bind Data Studio, Photo Studio, Photo Annotator & Fullscreen Preview
  _dataCtrl = bindDataStudioEvents({ renderAll });
  _photoCtrl = bindPhotoStudioEvents({ renderAll });
  initPhotoAnnotator();
  initFullscreenPreview({
    onJumpToEdit: (sid) => {
      state.activeSlideId = sid;
      const sl = activeSlide();
      if (sl) state.mode = slideMode(sl);
      renderAll();
    },
  });
}

async function bootstrap() {
  try {
    const [cfg, tpls, imgs] = await Promise.all([
      fetchAppConfig(),
      fetchTemplates(),
      listLocalImages(),
    ]);
    state.appConfig = cfg;
    state.templates = tpls;
    state.localImages = imgs;

    const fontSel = $("selFont");
    if (fontSel) {
      fontSel.innerHTML = (cfg.fonts || [])
        .map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label)}</option>`)
        .join("");
    }
    const presetBox = $("themePresetList");
    if (presetBox) {
      presetBox.innerHTML = (cfg.theme_presets || [])
        .map((p) => `<button type="button" class="preset-swatch" data-preset-id="${escapeHtml(p.id)}" title="${escapeHtml(p.name)}" style="background:${p.primary}"></button>`)
        .join("");
    }

    const defTpl = tpls.find((t) => t.is_default) || tpls[0];
    const draft = ensureInitialDraft(defTpl?.id || "");
    state.draft = draft;
    state.draftsMeta = listDraftsMeta();
    state.activeSlideId = draft.slides?.[0]?.id || "";
    state.mode = slideMode(activeSlide());
    const chosenTplId = (draft.template_id && tpls.some((t) => t.id === draft.template_id))
      ? draft.template_id
      : (defTpl?.id || "");

    bindEvents();
    resetHistoryBaseline();
    if (chosenTplId) {
      await selectTemplate(chosenTplId);
    } else {
      renderAll();
    }
  } catch (err) {
    console.error("[PPTX Workbench] init failed:", err);
    showToast("初始化失败：" + (err.message || err), 5000);
  }
}

bootstrap();
