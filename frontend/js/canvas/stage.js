/** Unified 16:9 Live Template Stage renderer (shared by Editor & Fullscreen Presentation Preview). */
import { $ } from "../core/events.js";
import { activeSlide, state } from "../core/store.js";
import { templateBgUrl } from "../storage/api-client.js";
import { renderCoverStageHtml, renderTocStageHtml } from "../slides/shell-view.js";
import { renderFreeCanvasStageHtml } from "../slides/free-canvas-view.js";
import { renderDataStageHtml } from "../slides/data-view.js";
import { renderPhotoStageHtml } from "../slides/photo-view.js";
import { renderWpsRibbon } from "./ribbon.js";
import { updateStageHud } from "./drag-resize.js";

function bgImgHtml(slot) {
  const tid = state.templateId || state.templates?.[0]?.id;
  if (!tid) return "";
  return `<img class="stage-bg" src="${templateBgUrl(tid, slot)}" alt="" onerror="this.style.display='none'" />`;
}

function syncHorizontalRowBands(stage) {
  const grid = stage.querySelector(".ds-multi-grid.lay-split_h, .ds-multi-grid.lay-row_3, .ds-multi-grid.lay-grid_4");
  if (!grid) return;
  const subCards = Array.from(grid.querySelectorAll(":scope > .ds-sub-card"));
  if (subCards.length < 2) return;
  const isGrid4 = grid.classList.contains("lay-grid_4");
  const rows = isGrid4
    ? [subCards.slice(0, 2), subCards.slice(2, 4)].filter((r) => r.length >= 2)
    : [subCards];

  rows.forEach((rowCards) => {
    const bands = rowCards
      .map((card) => {
        const tagged = card.querySelector('[data-row-sync-band="1"]');
        if (tagged) return tagged;
        const sideCard = card.querySelector(".ds-att-host.is-flex-v .ds-att-card.is-side.is-dock-bottom");
        const wrap = sideCard ? sideCard.parentElement : null;
        return wrap && !wrap.nextElementSibling ? wrap : null;
      })
      .filter(Boolean);
    if (bands.length < 2) return;
    bands.forEach((b) => {
      b.style.minHeight = "";
      b.querySelectorAll(".ds-att-card.is-side.is-dock-bottom").forEach((c) => {
        c.style.minHeight = "";
      });
    });
    const maxH = Math.ceil(Math.max(...bands.map((b) => b.getBoundingClientRect().height)));
    if (maxH > 0) {
      bands.forEach((b) => {
        b.style.minHeight = `${maxH}px`;
        b.dataset.rowSynced = String(maxH);
      });
    }
  });
}

export function renderStagePreview(overrideStage = null, overrideSlide = null, opts = {}) {
  const stage = overrideStage || $("stage");
  const s = overrideSlide || activeSlide();
  const isPresent = Boolean(opts.isPresent);
  if (!stage) return;

  stage.classList.toggle("is-present", isPresent);

  if (!s) {
    stage.innerHTML = `<div class="stage-layer" style="display:flex;align-items:center;justify-content:center;color:var(--muted)">请从左侧新建或选择一页幻灯片</div>`;
    if (!isPresent) { renderWpsRibbon(); updateStageHud(); }
    return;
  }

  const stageW = stage.clientWidth || 860;
  const stageH = stage.clientHeight || Math.round((stageW * 9) / 16);
  const scalePx = Math.max(0.45, stageW / 960);
  const guides = isPresent ? "" : '<div class="snap-v" id="snapV"></div><div class="snap-h" id="snapH"></div>';
  const ctx = { stageW, stageH, scalePx, isPresent };

  if (s.kind === "cover") {
    stage.innerHTML = `${bgImgHtml("cover")}${guides}<div class="stage-layer">${renderCoverStageHtml(s, ctx)}</div>`;
  } else if (s.kind === "toc") {
    stage.innerHTML = `${bgImgHtml("toc")}${guides}<div class="stage-layer">${renderTocStageHtml(s, ctx)}</div>`;
  } else if (s.kind === "ending") {
    stage.innerHTML = `${bgImgHtml("ending")}<div class="stage-layer"></div>`;
  } else if (s.kind === "free_canvas") {
    stage.innerHTML = `${bgImgHtml("content")}${guides}<div class="stage-layer">${renderFreeCanvasStageHtml(s, ctx)}</div>`;
  } else if (s.kind === "data_sheet") {
    stage.innerHTML = `${bgImgHtml("content")}${guides}<div class="stage-layer">${renderDataStageHtml(s, ctx)}</div>`;
    syncHorizontalRowBands(stage);
    requestAnimationFrame(() => syncHorizontalRowBands(stage));
  } else if (s.kind === "photo_report") {
    stage.innerHTML = `${bgImgHtml("content")}${guides}<div class="stage-layer">${renderPhotoStageHtml(s, ctx)}</div>`;
  } else {
    stage.innerHTML = `${bgImgHtml("content")}${guides}<div class="stage-layer"></div>`;
  }

  if (!isPresent) {
    renderWpsRibbon();
    updateStageHud();
  }
}
