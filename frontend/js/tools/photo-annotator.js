/** Pure Frontend Canvas Photo Annotator: Red Box + Double-Stroke White-Backed Red Arrow + Restore Original. */
import { $, showToast, uid } from "../core/events.js";
import { markDirty, state } from "../core/store.js";
import { putLocalImage } from "../storage/image-db.js";

let _session = null;

function _resolveDataUrl(src) {
  if (!src) return "";
  if (String(src).startsWith("data:")) return src;
  const hit = (state.localImages || []).find((x) => x.id === src);
  return hit ? hit.dataUrl : "";
}

function _drawArrow(ctx, x1, y1, x2, y2, widthPx) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const ang = Math.atan2(dy, dx);
  const headLen = Math.max(14, widthPx * 4.2);
  const headSpread = Math.PI / 7;

  const drawPass = (strokeColor, extraW) => {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = widthPx + extraW;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Shaft stopping slightly inside arrowhead
    const sx2 = x2 - Math.cos(ang) * (headLen * 0.65);
    const sy2 = y2 - Math.sin(ang) * (headLen * 0.65);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(sx2, sy2);
    ctx.stroke();

    // Solid arrowhead triangle
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(ang - headSpread), y2 - headLen * Math.sin(ang - headSpread));
    ctx.lineTo(x2 - headLen * Math.cos(ang + headSpread), y2 - headLen * Math.sin(ang + headSpread));
    ctx.closePath();
    if (extraW > 0) {
      ctx.lineWidth = extraW + 2;
      ctx.stroke();
    }
    ctx.fill();
    ctx.restore();
  };

  // Double-stroke: crisp white outer halo first so red arrow pops on dark/busy photos!
  drawPass("#ffffff", Math.max(4, widthPx * 0.85));
  drawPass("#e11d48", 0);
}

function _drawRect(ctx, x1, y1, x2, y2, widthPx) {
  const rx = Math.min(x1, x2);
  const ry = Math.min(y1, y2);
  const rw = Math.abs(x2 - x1);
  const rh = Math.abs(y2 - y1);
  if (rw < 4 || rh < 4) return;

  ctx.save();
  ctx.lineJoin = "round";
  // White outer halo
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = widthPx + Math.max(3, widthPx * 0.75);
  ctx.strokeRect(rx, ry, rw, rh);
  // Crisp red box
  ctx.strokeStyle = "#e11d48";
  ctx.lineWidth = widthPx;
  ctx.strokeRect(rx, ry, rw, rh);
  ctx.restore();
}

function _redraw() {
  if (!_session) return;
  const { canvas, ctx, img, strokes, draftStroke } = _session;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const scaleFactor = Math.max(1, Math.max(canvas.width, canvas.height) / 900);
  const renderOne = (st) => {
    const wPx = st.width * scaleFactor;
    if (st.tool === "arrow") _drawArrow(ctx, st.x1, st.y1, st.x2, st.y2, wPx);
    else _drawRect(ctx, st.x1, st.y1, st.x2, st.y2, wPx);
  };
  strokes.forEach(renderOne);
  if (draftStroke) renderOne(draftStroke);
}

export function openPhotoAnnotator({ currentSrc, origSrc, label, onApply }) {
  const modal = $("annotModal");
  const canvas = $("annotCanvas");
  if (!modal || !canvas) return;

  const dataUrl = _resolveDataUrl(currentSrc);
  if (!dataUrl) {
    showToast("当前槽位尚未放入图片，请先上传或粘贴截图");
    return;
  }

  const img = new Image();
  img.onload = () => {
    const maxEdge = 1600;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (Math.max(w, h) > maxEdge) {
      const s = maxEdge / Math.max(w, h);
      w = Math.round(w * s);
      h = Math.round(h * s);
    }
    canvas.width = w;
    canvas.height = h;

    _session = {
      canvas,
      ctx: canvas.getContext("2d"),
      img,
      currentSrc,
      origSrc: origSrc || currentSrc,
      label: label || "圈画标注",
      tool: "rect",      // "rect" | "arrow"
      width: 5,          // 3 (细) | 5 (中) | 8 (粗)
      strokes: [],
      draftStroke: null,
      drawing: false,
      onApply,
    };

    const titleEl = $("annotTitle");
    if (titleEl) titleEl.textContent = `现场图片圈画标注 — ${_session.label}`;
    const btnRestore = $("btnAnnotRestore");
    if (btnRestore) btnRestore.hidden = !(origSrc && origSrc !== currentSrc);

    _syncToolbarUi();
    _redraw();
    modal.hidden = false;
  };
  img.onerror = () => showToast("图片解码失败，无法打开圈画器");
  img.src = dataUrl;
}

function _syncToolbarUi() {
  if (!_session) return;
  document.querySelectorAll("[data-annot-tool]").forEach((b) => {
    b.classList.toggle("active", b.dataset.annotTool === _session.tool);
  });
  document.querySelectorAll("[data-annot-w]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.annotW) === _session.width);
  });
}

function _canvasPoint(e) {
  const rect = _session.canvas.getBoundingClientRect();
  const sx = _session.canvas.width / Math.max(1, rect.width);
  const sy = _session.canvas.height / Math.max(1, rect.height);
  return {
    x: (e.clientX - rect.left) * sx,
    y: (e.clientY - rect.top) * sy,
  };
}

export function initPhotoAnnotator() {
  const modal = $("annotModal");
  const canvas = $("annotCanvas");
  if (!modal || !canvas) return;

  canvas.addEventListener("pointerdown", (e) => {
    if (!_session) return;
    e.preventDefault();
    const p = _canvasPoint(e);
    _session.drawing = true;
    _session.draftStroke = { tool: _session.tool, width: _session.width, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!_session || !_session.drawing || !_session.draftStroke) return;
    const p = _canvasPoint(e);
    _session.draftStroke.x2 = p.x;
    _session.draftStroke.y2 = p.y;
    _redraw();
  });

  const finishStroke = () => {
    if (!_session || !_session.drawing) return;
    _session.drawing = false;
    const st = _session.draftStroke;
    _session.draftStroke = null;
    if (st && Math.hypot(st.x2 - st.x1, st.y2 - st.y1) >= 6) {
      _session.strokes.push(st);
    }
    _redraw();
  };
  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);

  modal.addEventListener("click", async (e) => {
    if (!_session) return;
    const tBtn = e.target.closest("[data-annot-tool]");
    if (tBtn) {
      _session.tool = tBtn.dataset.annotTool;
      _syncToolbarUi();
      return;
    }
    const wBtn = e.target.closest("[data-annot-w]");
    if (wBtn) {
      _session.width = Number(wBtn.dataset.annotW) || 5;
      _syncToolbarUi();
      return;
    }
    if (e.target.id === "btnAnnotUndo") {
      _session.strokes.pop();
      _redraw();
      return;
    }
    if (e.target.id === "btnAnnotClear") {
      _session.strokes = [];
      _redraw();
      return;
    }
    if (e.target.id === "btnAnnotRestore") {
      const orig = _session.origSrc;
      const cb = _session.onApply;
      modal.hidden = true;
      _session = null;
      if (cb) cb(orig, orig);
      markDirty({ immediate: true });
      showToast("已恢复未标注原图");
      return;
    }
    if (e.target.id === "btnAnnotCancel" || e.target.closest("[data-close-modal='annotModal']")) {
      modal.hidden = true;
      _session = null;
      return;
    }
    if (e.target.id === "btnAnnotSave") {
      if (!_session.strokes.length) {
        modal.hidden = true;
        _session = null;
        return;
      }
      _redraw();
      const dataUrl = _session.canvas.toDataURL("image/jpeg", 0.9);
      const rec = {
        id: `local:${uid("ann")}`,
        name: `${_session.label}_圈画`,
        dataUrl,
        created_at: Date.now(),
      };
      await putLocalImage(rec);
      state.localImages.push(rec);
      const origSrc = _session.origSrc;
      const cb = _session.onApply;
      modal.hidden = true;
      _session = null;
      if (cb) cb(rec.id, origSrc);
      markDirty({ immediate: true });
      showToast("已保存圈画标注并保留无损原图备份");
    }
  });

  // Cmd/Ctrl+Z undo inside annotator modal
  window.addEventListener("keydown", (e) => {
    if (modal.hidden || !_session) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      _session.strokes.pop();
      _redraw();
    } else if (e.key === "Escape") {
      modal.hidden = true;
      _session = null;
    }
  });
}
