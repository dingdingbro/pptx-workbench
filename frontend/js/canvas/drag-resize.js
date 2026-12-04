/** 60fps pointermove drag & 8-handle resize with snap guides, 3-state decoupling, data avoidance & photo linkage. */
import { $ } from "../core/events.js";
import { SLIDE_H_CM, SLIDE_W_CM } from "../core/geometry.js";
import { activeSlide, setBoxOverride, state } from "../core/store.js";
import { commitLiveDataAvoidance, syncLiveDataAvoidance } from "./avoidance.js";
import { commitLivePhotoLinkage, syncLivePhotoLinkage } from "./photo-linkage.js";
import { renderWpsRibbon } from "./ribbon.js";

export function updateStageHud(extraText = "") {
  const el = $("hudText");
  if (!el) return;
  if (extraText) { el.textContent = extraText; return; }
  const s = activeSlide();
  if (!s || s.kind === "ending") {
    el.textContent = s?.kind === "ending"
      ? "封底页：100% 原样搬运母版末尾页（静态保护）"
      : "点击画布中任意文字或元素开始编辑";
    return;
  }
  if (!state.selBoxId) {
    el.textContent = s.kind === "data_sheet"
      ? "表格单元格单击直接改数（Alt+Enter换行）· 拖边框或「⠿」移动整块 · Ctrl+V 粘贴 Excel"
      : s.kind === "photo_report"
        ? "单击标题改字 · 双击照片进入红框/箭头圈画标注 · Ctrl+V 粘贴截图入空槽"
        : "单击文字原地编辑与划词排版 · 按住边框或左上角「⠿」拖动 · 拉 8 手柄自由缩放 · Ctrl+V 直接粘贴截图";
    return;
  }
  const dom = $("stage")?.querySelector(`.ibox[data-box-id="${state.selBoxId}"]`);
  if (!dom) return;
  const x = parseFloat(dom.style.left) || 0;
  const y = parseFloat(dom.style.top) || 0;
  const w = parseFloat(dom.style.width) || 0;
  const h = parseFloat(dom.style.height) || 0;
  const sw = state.templateSlots?.width_cm || SLIDE_W_CM;
  const sh = state.templateSlots?.height_cm || SLIDE_H_CM;
  const lbl = dom.dataset.boxLabel || state.selBoxId;
  el.textContent = `已选中【${lbl}】 X=${x.toFixed(1)}% (${((x / 100) * sw).toFixed(2)}cm) · Y=${y.toFixed(1)}% (${((y / 100) * sh).toFixed(2)}cm) · 宽=${w.toFixed(1)}% · 高=${h.toFixed(1)}% · 方向键微调`;
}

export function selectBoxWithoutRerender(boxId, editing = false) {
  const stage = $("stage");
  if (!stage) return;
  state.selBoxId = boxId;
  state.editBoxId = editing ? boxId : null;
  if (!boxId) {
    stage.querySelectorAll(".is-col-sel").forEach((el) => el.classList.remove("is-col-sel"));
    stage.querySelectorAll(".ds-col-pill.is-on").forEach((el) => el.classList.remove("is-on"));
    stage.querySelectorAll("[data-att-sel]").forEach((el) => el.removeAttribute("data-att-sel"));
  }
  stage.querySelectorAll(".ibox.is-sel, .ibox.is-editing").forEach((el) => {
    const match = el.dataset.boxId === boxId;
    el.classList.toggle("is-sel", match);
    el.classList.toggle("is-editing", match && editing);
  });
  renderWpsRibbon();
  updateStageHud();
}

export function initDragResize(stage, { onCommit }) {
  let drag = null;
  let rafId = 0;

  function showSnap(vPct, hPct) {
    const sv = $("snapV");
    const sh = $("snapH");
    if (sv) {
      sv.style.display = vPct !== null ? "block" : "none";
      if (vPct !== null) sv.style.left = vPct + "%";
    }
    if (sh) {
      sh.style.display = hPct !== null ? "block" : "none";
      if (hPct !== null) sh.style.top = hPct + "%";
    }
  }

  stage.addEventListener("pointerdown", (e) => {
    const s = activeSlide();
    if (!s || s.kind === "ending") return;
    if (
      e.target.closest(
        ".toc-ghost, .ds-onboard, .ph-img-empty, .ds-col-pill, .ds-col-resizer, .ds-split-handle, [data-att-type], [data-sub-ttl], [data-quick-sub-side], [data-open-sub-diff], [data-dismiss-sub-diff]"
      )
    ) {
      return;
    }

    const box = e.target.closest(".ibox");
    if (!box || !box.dataset.boxId) {
      const hadSubSel = Boolean(state.selDataCol || state.selAtt);
      state.selDataCol = null;
      state.selAtt = null;
      if (state.selBoxId || state.editBoxId || hadSubSel) {
        if (document.activeElement && stage.contains(document.activeElement)) {
          document.activeElement.blur();
        }
        selectBoxWithoutRerender(null, false);
      }
      return;
    }

    const bid = box.dataset.boxId;
    const handle = e.target.closest(".ih");
    const grip = e.target.closest("[data-drag-grip]");
    const dragEdge = e.target.closest(".drag-edge");

    // Strict 3-state decoupling: clicking inside rich text OR inline table cell -> native cursor & editing ONLY!
    if (!handle && !grip && e.target.closest("[data-rich-field], [data-ds-cell]")) {
      selectBoxWithoutRerender(bid, true);
      return;
    }

    // Multi-block data slides: clicking inside a sub-block (table/chart/KPI/card) selects that sub-block
    // instead of hijacking the pointer to drag the outer multi-table container! (Use border drag-edge or grip to move container.)
    if (!handle && !grip && !dragEdge && box.classList.contains("is-data-main") && e.target.closest("[data-sub-idx]")) {
      selectBoxWithoutRerender(bid, false);
      return;
    }

    // For photo slot clicks without grip/handle, allow dblclick to fire cleanly (still select box)
    if (!handle && !grip && e.target.closest("[data-photo-slot]") && e.detail >= 2) {
      return;
    }

    e.preventDefault();
    if (document.activeElement && stage.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    selectBoxWithoutRerender(bid, false);

    const sr = stage.getBoundingClientRect();
    const startX = parseFloat(box.style.left) || 0;
    const startY = parseFloat(box.style.top) || 0;
    const startW = parseFloat(box.style.width) || 20;
    const startH = parseFloat(box.style.height) || 10;

    drag = {
      bid,
      box,
      pointerId: e.pointerId,
      captured: false,
      mode: handle ? handle.dataset.ih : "move",
      px0: e.clientX,
      py0: e.clientY,
      sw: Math.max(100, sr.width),
      sh: Math.max(60, sr.height),
      x0: startX,
      y0: startY,
      w0: startW,
      h0: startH,
      cur: { x: startX, y: startY, w: startW, h: startH },
      moved: false,
      lastAvoid: null,
      lastLink: null,
    };
    if (handle || grip || dragEdge) {
      box.classList.add("is-dragging");
      try {
        box.setPointerCapture(e.pointerId);
        drag.captured = true;
      } catch (_) {}
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dxPct = ((e.clientX - drag.px0) / drag.sw) * 100;
    const dyPct = ((e.clientY - drag.py0) / drag.sh) * 100;
    if (Math.abs(dxPct) > 0.15 || Math.abs(dyPct) > 0.15) {
      if (!drag.moved) {
        drag.moved = true;
        drag.box.classList.add("is-dragging");
        if (!drag.captured) {
          try {
            drag.box.setPointerCapture(drag.pointerId);
            drag.captured = true;
          } catch (_) {}
        }
      }
    }

    let nx = drag.x0;
    let ny = drag.y0;
    let nw = drag.w0;
    let nh = drag.h0;
    const minW = 6;
    const minH = 4;
    let snapV = null;
    let snapH = null;

    if (drag.mode === "move") {
      nx = Math.max(0, Math.min(100 - nw, drag.x0 + dxPct));
      ny = Math.max(0, Math.min(100 - nh, drag.y0 + dyPct));
      const cx = nx + nw / 2;
      const cy = ny + nh / 2;
      if (Math.abs(cx - 50) < 1.1) { nx = 50 - nw / 2; snapV = 50; }
      else if (Math.abs(nx - 3.8) < 1.0) { nx = 3.8; snapV = 3.8; }
      if (Math.abs(cy - 50) < 1.1) { ny = 50 - nh / 2; snapH = 50; }
    } else {
      const m = drag.mode;
      if (m.includes("e")) nw = Math.max(minW, Math.min(100 - drag.x0, drag.w0 + dxPct));
      if (m.includes("s")) nh = Math.max(minH, Math.min(100 - drag.y0, drag.h0 + dyPct));
      if (m.includes("w")) {
        const right = drag.x0 + drag.w0;
        nx = Math.max(0, Math.min(right - minW, drag.x0 + dxPct));
        nw = right - nx;
      }
      if (m.includes("n")) {
        const bottom = drag.y0 + drag.h0;
        ny = Math.max(0, Math.min(bottom - minH, drag.y0 + dyPct));
        nh = bottom - ny;
      }
    }

    drag.cur = {
      x: Math.round(nx * 100) / 100,
      y: Math.round(ny * 100) / 100,
      w: Math.round(nw * 100) / 100,
      h: Math.round(nh * 100) / 100,
    };

    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!drag) return;
        drag.box.style.left = drag.cur.x + "%";
        drag.box.style.top = drag.cur.y + "%";
        drag.box.style.width = drag.cur.w + "%";
        drag.box.style.height = drag.cur.h + "%";
        drag.box.classList.toggle("is-top-near", drag.cur.y < 10);

        const s = activeSlide();
        if (s?.kind === "data_sheet") {
          drag.lastAvoid = syncLiveDataAvoidance(s, drag.bid, drag.cur);
        } else if (s?.kind === "photo_report") {
          drag.lastLink = syncLivePhotoLinkage(s, drag.bid, drag.cur);
        }

        showSnap(snapV, snapH);
        updateStageHud();
      });
    }
  });

  window.addEventListener("pointerup", () => {
    if (!drag) return;
    const finished = drag;
    drag = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    finished.box.classList.remove("is-dragging");
    showSnap(null, null);

    if (finished.moved) {
      const s = activeSlide();
      if (s) {
        setBoxOverride(s, finished.bid, finished.cur);
        if (finished.bid === "etb:data_annot") {
          const tb = (s.extra_textboxes || []).find((t) => t && t.id === "data_annot");
          if (tb) tb.user_moved = true;
        }
        if (finished.lastAvoid) commitLiveDataAvoidance(s, finished.lastAvoid);
        if (finished.lastLink) commitLivePhotoLinkage(s, finished.lastLink);
        if (onCommit) onCommit();
      }
    }
  });
}
