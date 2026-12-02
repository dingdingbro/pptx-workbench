/** Pure frontend Fullscreen Presentation Preview (zero server cost, E key jumps straight to edit). */
import { $ } from "../core/events.js";
import { state } from "../core/store.js";
import { renderStagePreview } from "../canvas/stage.js";

let _fsOpen = false;
let _fsIdx = 0;
let _onJumpToEdit = null;

function _slides() {
  return state.draft?.slides || [];
}

function _renderFs() {
  const slides = _slides();
  if (!slides.length) return;
  _fsIdx = Math.max(0, Math.min(slides.length - 1, _fsIdx));
  const sl = slides[_fsIdx];

  if ($("fsTitle")) $("fsTitle").textContent = state.draft?.title || "全屏顺一遍预览";
  if ($("fsCounter")) $("fsCounter").textContent = `P${_fsIdx + 1} / ${slides.length}`;

  const host = $("fsStageHost");
  if (host) {
    host.innerHTML = '<div class="stage is-present" id="fsStageInner" style="width:100%;height:100%"></div>';
    const inner = $("fsStageInner");
    renderStagePreview(inner, sl, { isPresent: true });
  }

  const bar = $("fsJumpBar");
  if (bar) {
    bar.innerHTML = slides
      .map((_, i) => `<button type="button" class="fs-jump${i === _fsIdx ? " active" : ""}" data-fs-idx="${i}">P${i + 1}</button>`)
      .join("");
  }
}

export function openFullscreenPreview(startSlideId = "") {
  const slides = _slides();
  if (!slides.length) return;
  const found = slides.findIndex((x) => x.id === startSlideId);
  _fsIdx = found >= 0 ? found : 0;
  _fsOpen = true;
  const ov = $("fsOverlay");
  if (ov) ov.hidden = false;
  requestAnimationFrame(_renderFs);
}

export function closeFullscreenPreview(jumpToEdit = false) {
  if (!_fsOpen) return;
  _fsOpen = false;
  const ov = $("fsOverlay");
  if (ov) ov.hidden = true;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  if (jumpToEdit && _onJumpToEdit) {
    const sl = _slides()[_fsIdx];
    if (sl) _onJumpToEdit(sl.id);
  }
}

export function initFullscreenPreview({ onJumpToEdit }) {
  _onJumpToEdit = onJumpToEdit;

  $("btnFsClose")?.addEventListener("click", () => closeFullscreenPreview(false));
  $("btnFsEdit")?.addEventListener("click", () => closeFullscreenPreview(true));
  $("btnFsPrev")?.addEventListener("click", () => { _fsIdx = Math.max(0, _fsIdx - 1); _renderFs(); });
  $("btnFsNext")?.addEventListener("click", () => { _fsIdx = Math.min(_slides().length - 1, _fsIdx + 1); _renderFs(); });
  $("btnFsNative")?.addEventListener("click", () => {
    const ov = $("fsOverlay");
    if (!document.fullscreenElement && ov?.requestFullscreen) {
      ov.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  });
  $("fsJumpBar")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fs-idx]");
    if (!btn) return;
    _fsIdx = Number(btn.dataset.fsIdx);
    _renderFs();
  });

  window.addEventListener("keydown", (e) => {
    if (!_fsOpen) return;
    if (e.key === "Escape") { e.preventDefault(); closeFullscreenPreview(false); }
    else if (e.key === "e" || e.key === "E") { e.preventDefault(); closeFullscreenPreview(true); }
    else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
      e.preventDefault();
      if (_fsIdx < _slides().length - 1) { _fsIdx++; _renderFs(); }
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      if (_fsIdx > 0) { _fsIdx--; _renderFs(); }
    } else if (e.key === "Home") { e.preventDefault(); _fsIdx = 0; _renderFs(); }
    else if (e.key === "End") { e.preventDefault(); _fsIdx = _slides().length - 1; _renderFs(); }
  });

  window.addEventListener("resize", () => {
    if (_fsOpen) _renderFs();
  });
}
