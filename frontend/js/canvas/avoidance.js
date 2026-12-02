/** 60fps Auto Collision Avoidance between main_block & data_annot on Data Slides. */
import { $ } from "../core/events.js";
import { setBoxOverride } from "../core/store.js";

const GAP_Y = 1.6;
const GAP_X = 1.6;
const SAFE_TOP = 18.2;
const SAFE_BOT = 93.4;
const SAFE_LEFT = 3.8;
const SAFE_RIGHT = 96.2;

export function syncLiveDataAvoidance(slide, movedBid, rect) {
  if (!slide || slide.kind !== "data_sheet" || slide.auto_avoid === false) return null;
  if (movedBid !== "main_block" && movedBid !== "etb:data_annot") return null;

  const stage = $("stage");
  if (!stage) return null;
  const dock = slide.annot_dock || "bottom";
  if (dock === "none") return null;

  const otherBid = movedBid === "main_block" ? "etb:data_annot" : "main_block";
  const otherEl = stage.querySelector(`.ibox[data-box-id="${otherBid}"]`);
  if (!otherEl) return null;

  let ox = parseFloat(otherEl.style.left) || SAFE_LEFT;
  let oy = parseFloat(otherEl.style.top) || SAFE_TOP;
  let ow = parseFloat(otherEl.style.width) || 92.4;
  let oh = parseFloat(otherEl.style.height) || 18;
  let changed = false;

  if (dock === "bottom") {
    if (movedBid === "main_block") {
      const mBot = rect.y + rect.h;
      if (mBot + GAP_Y > oy) {
        const ny = Math.min(SAFE_BOT - 9, mBot + GAP_Y);
        const nh = Math.max(9, SAFE_BOT - ny);
        oy = ny; oh = nh; changed = true;
      }
    } else {
      // Moved data_annot upward -> compress main_block height cleanly
      if (rect.y - GAP_Y < oy + oh) {
        const nh = Math.max(22, rect.y - GAP_Y - oy);
        oh = nh; changed = true;
      }
    }
  } else if (dock === "top") {
    if (movedBid === "etb:data_annot") {
      const aBot = rect.y + rect.h;
      if (aBot + GAP_Y > oy) {
        const ny = Math.min(SAFE_BOT - 24, aBot + GAP_Y);
        const nh = Math.max(24, SAFE_BOT - ny);
        oy = ny; oh = nh; changed = true;
      }
    } else {
      if (rect.y - GAP_Y < oy + oh) {
        oh = Math.max(9, rect.y - GAP_Y - oy);
        changed = true;
      }
    }
  } else if (dock === "right") {
    if (movedBid === "main_block") {
      const mRight = rect.x + rect.w;
      if (mRight + GAP_X > ox) {
        const nx = Math.min(SAFE_RIGHT - 16, mRight + GAP_X);
        ow = Math.max(16, SAFE_RIGHT - nx);
        ox = nx; changed = true;
      }
    } else {
      if (rect.x - GAP_X < ox + ow) {
        ow = Math.max(30, rect.x - GAP_X - ox);
        changed = true;
      }
    }
  }

  if (!changed) return null;
  const patched = {
    x: Math.round(ox * 100) / 100,
    y: Math.round(oy * 100) / 100,
    w: Math.round(ow * 100) / 100,
    h: Math.round(oh * 100) / 100,
  };
  otherEl.style.left = patched.x + "%";
  otherEl.style.top = patched.y + "%";
  otherEl.style.width = patched.w + "%";
  otherEl.style.height = patched.h + "%";
  return { otherBid, patched };
}

export function commitLiveDataAvoidance(slide, avoidanceResult) {
  if (!slide || !avoidanceResult) return;
  setBoxOverride(slide, avoidanceResult.otherBid, avoidanceResult.patched);
}
