/** 60fps Bidirectional Linkage for Photo Report Studio (synced row bottom edge, detail auto-grow & neighbor push). */
import { $ } from "../core/events.js";
import { findExtraTextbox, setBoxOverride, state } from "../core/store.js";

const GAP_Y = 1.4;
const SAFE_BOT = 93.4;

export function syncLivePhotoLinkage(slide, movedBid, rect) {
  if (!slide || slide.kind !== "photo_report" || state.photoLinkage === false) return null;
  const stage = $("stage");
  if (!stage) return null;
  const updates = [];

  // 1) photo_single_deep: resizing card_0 width or moving right edge syncs detail_0 split bar
  if (slide.layout === "photo_single_deep") {
    if (movedBid === "card_0") {
      const det = stage.querySelector('.ibox[data-box-id="detail_0"]');
      if (det) {
        const nx = Math.min(82, rect.x + rect.w + 1.8);
        const nw = Math.max(14, 96.2 - nx);
        det.style.left = nx.toFixed(2) + "%";
        det.style.width = nw.toFixed(2) + "%";
        det.style.top = rect.y.toFixed(2) + "%";
        det.style.height = rect.h.toFixed(2) + "%";
        updates.push({ bid: "detail_0", patch: { x: +nx.toFixed(2), y: rect.y, w: +nw.toFixed(2), h: rect.h } });
      }
    } else if (movedBid === "detail_0") {
      const c0 = stage.querySelector('.ibox[data-box-id="card_0"]');
      if (c0) {
        const c0x = parseFloat(c0.style.left) || 3.8;
        const nw = Math.max(20, rect.x - c0x - 1.8);
        c0.style.width = nw.toFixed(2) + "%";
        c0.style.top = rect.y.toFixed(2) + "%";
        c0.style.height = rect.h.toFixed(2) + "%";
        updates.push({ bid: "card_0", patch: { x: +c0x.toFixed(2), y: rect.y, w: +nw.toFixed(2), h: rect.h } });
      }
    }
    return updates.length ? updates : null;
  }

  // 2) photo_theme_2 / photo_theme_3 / photo_before_after: sync row bottom edge + anchored detail boxes
  if (movedBid.startsWith("card_")) {
    const idx = Number(movedBid.slice(5));
    const cards = Array.from(stage.querySelectorAll('.ibox[data-box-id^="card_"]'));
    const sameRowCards = cards.filter((el) => {
      const b = el.dataset.boxId;
      if (b === movedBid) return false;
      const ey = parseFloat(el.style.top) || 0;
      return Math.abs(ey - rect.y) < 6;
    });

    // Sync row height across cards in the same horizontal row
    sameRowCards.forEach((el) => {
      const bid = el.dataset.boxId;
      const ex = parseFloat(el.style.left) || 0;
      const ey = parseFloat(el.style.top) || 0;
      const ew = parseFloat(el.style.width) || 30;
      el.style.top = rect.y.toFixed(2) + "%";
      el.style.height = rect.h.toFixed(2) + "%";
      updates.push({ bid, patch: { x: +ex.toFixed(2), y: rect.y, w: +ew.toFixed(2), h: rect.h } });
    });

    // Push & align anchored detail box(es) below the row
    const newRowBot = rect.y + rect.h;
    (slide.extra_textboxes || []).forEach((tb) => {
      if (!tb || tb.anchor_card === undefined || tb.anchor_card === null) return;
      const etbBid = `etb:${tb.id}`;
      const etbEl = stage.querySelector(`.ibox[data-box-id="${etbBid}"]`);
      if (!etbEl) return;
      const isMine = Number(tb.anchor_card) === idx;
      const ny = Math.min(SAFE_BOT - 8, newRowBot + GAP_Y);
      const nh = Math.max(8, Math.min(parseFloat(etbEl.style.height) || 14, SAFE_BOT - ny));
      const nx = isMine ? rect.x : parseFloat(etbEl.style.left) || tb.x;
      const nw = isMine ? rect.w : parseFloat(etbEl.style.width) || tb.w;
      etbEl.style.left = nx.toFixed(2) + "%";
      etbEl.style.top = ny.toFixed(2) + "%";
      etbEl.style.width = nw.toFixed(2) + "%";
      etbEl.style.height = nh.toFixed(2) + "%";
      updates.push({ bid: etbBid, patch: { x: +nx.toFixed(2), y: +ny.toFixed(2), w: +nw.toFixed(2), h: +nh.toFixed(2) } });
    });

    // Push right neighbor card if width overlaps
    const nextCard = stage.querySelector(`.ibox[data-box-id="card_${idx + 1}"]`);
    if (nextCard && slide.layout !== "photo_grid_4") {
      const nx0 = parseFloat(nextCard.style.left) || 0;
      const nw0 = parseFloat(nextCard.style.width) || 30;
      const myRight = rect.x + rect.w + 1.4;
      if (myRight > nx0) {
        const shift = myRight - nx0;
        const nRight = Math.min(96.2, nx0 + nw0);
        const newNw = Math.max(16, nRight - myRight);
        nextCard.style.left = myRight.toFixed(2) + "%";
        nextCard.style.width = newNw.toFixed(2) + "%";
        const ex = updates.find((u) => u.bid === `card_${idx + 1}`);
        if (ex) { ex.patch.x = +myRight.toFixed(2); ex.patch.w = +newNw.toFixed(2); }
        else updates.push({ bid: `card_${idx + 1}`, patch: { x: +myRight.toFixed(2), y: parseFloat(nextCard.style.top) || rect.y, w: +newNw.toFixed(2), h: parseFloat(nextCard.style.height) || rect.h } });
        void shift;
      }
    }
  } else if (movedBid.startsWith("etb:")) {
    // Moving/resizing an anchored detail box upward smoothly shrinks row cards above
    const tb = findExtraTextbox(slide, movedBid.slice(4));
    if (tb && tb.anchor_card !== undefined && tb.anchor_card !== null) {
      const cards = Array.from(stage.querySelectorAll('.ibox[data-box-id^="card_"]'));
      cards.forEach((el) => {
        const cy = parseFloat(el.style.top) || 18;
        const ch = parseFloat(el.style.height) || 48;
        if (cy + ch + GAP_Y > rect.y) {
          const newH = Math.max(24, rect.y - GAP_Y - cy);
          el.style.height = newH.toFixed(2) + "%";
          updates.push({
            bid: el.dataset.boxId,
            patch: { x: parseFloat(el.style.left) || 3.8, y: cy, w: parseFloat(el.style.width) || 40, h: +newH.toFixed(2) },
          });
        }
      });
    }
  }

  return updates.length ? updates : null;
}

export function commitLivePhotoLinkage(slide, updates) {
  if (!slide || !Array.isArray(updates)) return;
  updates.forEach((u) => setBoxOverride(slide, u.bid, u.patch));
}

export function autoGrowAnchoredDetailBox(slide, edEl) {
  if (!slide || slide.kind !== "photo_report" || state.photoLinkage === false) return;
  const box = edEl?.closest?.(".ibox");
  if (!box || !String(box.dataset.boxId || "").startsWith("etb:")) return;
  const tb = findExtraTextbox(slide, box.dataset.boxId.slice(4));
  if (!tb || tb.anchor_card === undefined || tb.anchor_card === null) return;

  const stage = $("stage");
  if (!stage) return;
  const sr = stage.getBoundingClientRect();
  if (sr.height < 60) return;

  const needPx = box.scrollHeight + 4;
  const curPx = box.clientHeight;
  if (needPx <= curPx + 2) return;

  const needH = Math.min(34, (needPx / sr.height) * 100);
  const curY = parseFloat(box.style.top) || tb.y;
  let newY = curY;
  if (curY + needH > SAFE_BOT) {
    newY = Math.max(48, SAFE_BOT - needH);
  }
  const rect = {
    x: parseFloat(box.style.left) || tb.x,
    y: +newY.toFixed(2),
    w: parseFloat(box.style.width) || tb.w,
    h: +needH.toFixed(2),
  };
  box.style.top = rect.y + "%";
  box.style.height = rect.h + "%";
  setBoxOverride(slide, box.dataset.boxId, rect);
  const linked = syncLivePhotoLinkage(slide, box.dataset.boxId, rect);
  if (linked) commitLivePhotoLinkage(slide, linked);
}
