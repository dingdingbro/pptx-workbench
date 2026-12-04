/** Zero-obstruction 8-handle interactive box builder (thin border + tiny top-left grip only). */
import { escapeHtml } from "../core/events.js";
import { state } from "../core/store.js";

const HANDLES_HTML =
  '<span class="ih ih-nw" data-ih="nw"></span>' +
  '<span class="ih ih-ne" data-ih="ne"></span>' +
  '<span class="ih ih-sw" data-ih="sw"></span>' +
  '<span class="ih ih-se" data-ih="se"></span>' +
  '<span class="ih ih-w" data-ih="w"></span>' +
  '<span class="ih ih-e" data-ih="e"></span>' +
  '<span class="ih ih-n" data-ih="n"></span>' +
  '<span class="ih ih-s" data-ih="s"></span>';

const DRAG_EDGES_HTML =
  '<span class="drag-edge de-t" data-drag-grip="1" title="按住边框拖动"></span>' +
  '<span class="drag-edge de-b" data-drag-grip="1" title="按住边框拖动"></span>' +
  '<span class="drag-edge de-l" data-drag-grip="1" title="按住边框拖动"></span>' +
  '<span class="drag-edge de-r" data-drag-grip="1" title="按住边框拖动"></span>';

export function buildInteractiveBoxHtml(opts) {
  const { id, label, rect, innerHtml, extraClass = "", isPresent = false } = opts;
  const isSel = !isPresent && state.selBoxId === id;
  const isEd = !isPresent && state.editBoxId === id;
  const topNear = Number(rect.y) < 10;
  const valignCls = rect.valign === "top" ? "is-valign-top" : rect.valign === "bottom" ? "is-valign-bottom" : "";
  const cls = [
    "ibox",
    extraClass,
    valignCls,
    isSel ? "is-sel" : "",
    isEd ? "is-editing" : "",
    topNear ? "is-top-near" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `<div class="${cls}" data-box-id="${escapeHtml(id)}" data-box-label="${escapeHtml(label)}" data-box-pt="${rect.font_pt || ""}" style="left:${rect.x}%;top:${rect.y}%;width:${rect.w}%;height:${rect.h}%">
    ${isPresent ? "" : `<span class="ibox-grip" data-drag-grip="1" title="按住拖动整框（${escapeHtml(label)}）">⠿<span class="ibox-grip-lbl"> ${escapeHtml(label)}</span></span>${DRAG_EDGES_HTML}`}
    ${innerHtml}
    ${isPresent ? "" : HANDLES_HTML}
  </div>`;
}
