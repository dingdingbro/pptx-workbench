/** Photo Report Studio Interactive Controller: 5 Layouts, Local Photo Library, Ctrl+V Paste, Annotator & Linkage. */
import { $, showToast } from "../core/events.js";
import { activeSlide, createBlankPhotoSlide, findFreeImage, markDirty, state } from "../core/store.js";
import { deleteLocalImage, ingestImageFile } from "../storage/image-db.js";
import { openPhotoAnnotator } from "../tools/photo-annotator.js";
import {
  addCardAnchoredDetailBox,
  ensurePhotoSlots,
  pickCardPhotoRef,
  placePhotoIntoSlideSlot,
} from "./photo-view.js";

export function openCardPhotoAnnotator(slide, cardIdx, forceSlot, { renderAll }) {
  if (!slide || slide.kind !== "photo_report") return;
  const items = ensurePhotoSlots(slide);
  const isBa = slide.layout === "photo_before_after";
  const it = isBa ? items[0] : items[cardIdx];
  if (!it) return;

  const slotKey = isBa ? (cardIdx === 1 || forceSlot === "after" ? "after" : "before") : (forceSlot || it.photo_slot || "before");
  const prop = slotKey === "after" ? "after_photo" : "before_photo";
  const origProp = slotKey === "after" ? "orig_after_photo" : "orig_before_photo";
  const curSrc = slotKey === "after" ? it.after_photo : pickCardPhotoRef(it, slotKey);
  if (!curSrc) {
    showToast("该槽位暂无照片，请先上传或粘贴截图后再圈画");
    return;
  }
  openPhotoAnnotator({
    currentSrc: curSrc,
    origSrc: it[origProp] || curSrc,
    label: isBa ? (slotKey === "after" ? "改善后对比图" : "改善前对比图") : `照片卡 ${cardIdx + 1}`,
    onApply: (newSrc, origSrc) => {
      it[prop] = newSrc;
      it[origProp] = origSrc;
      if (prop === "before_photo") it.photo_slot = "before";
      renderAll();
    },
  });
}

export function handlePhotoRibbonAction(act, val, { renderAll }) {
  const s = activeSlide();
  const bid = state.selBoxId || "";

  // FreeCanvas image annotator shortcut!
  if (act === "fimg_annotate" && bid.startsWith("fimg:") && s) {
    const im = findFreeImage(s, bid.slice(5));
    if (!im) return true;
    openPhotoAnnotator({
      currentSrc: im.src,
      origSrc: im.orig_src || im.src,
      label: "自由白板配图",
      onApply: (newSrc, origSrc) => {
        im.src = newSrc;
        im.orig_src = origSrc;
        renderAll();
      },
    });
    return true;
  }

  if (!s || s.kind !== "photo_report" || !bid.startsWith("card_")) return false;
  const idx = Number(bid.slice(5));
  const items = ensurePhotoSlots(s);
  const isBa = s.layout === "photo_before_after";
  const it = isBa ? items[0] : items[idx];
  if (!it) return false;

  if (act === "ph_annotate") {
    openCardPhotoAnnotator(s, idx, isBa ? (idx === 1 ? "after" : "before") : null, { renderAll });
    return true;
  }
  if (act === "ph_replace_img") {
    state.pendingPhotoSlot = { cardIdx: idx, slotKey: isBa ? (idx === 1 ? "after" : "before") : "before" };
    $("inpPhotoFiles")?.click();
    return true;
  }
  if (act === "ph_fit") {
    it.photo_fit = val;
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ph_toggle_hdr") {
    it.hide_card_header = !it.hide_card_header;
    markDirty({ immediate: true });
    renderAll();
    showToast(it.hide_card_header ? "已切换为纯图模式（隐藏卡片顶部标题）" : "已恢复卡片顶部标题");
    return true;
  }
  if (act === "ph_toggle_frame") {
    s.box_overrides = s.box_overrides || {};
    const cur = s.box_overrides[bid] || {};
    cur.frameless = !cur.frameless;
    s.box_overrides[bid] = cur;
    markDirty({ immediate: true });
    renderAll();
    return true;
  }
  if (act === "ph_add_detail") {
    addCardAnchoredDetailBox(s, idx);
    renderAll();
    showToast("已在照片下方添加对齐详解框（开启联动将自动保持同行齐平）");
    return true;
  }
  return false;
}

export function bindPhotoStudioEvents({ renderAll }) {
  const stage = $("stage");
  const drawer = $("rightDrawer");
  const edBar = $("editorBar");

  // 1) Click empty photo slot -> file upload; Double-click filled photo -> Canvas Photo Annotator!
  stage?.addEventListener("click", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "photo_report") return;
    const emptySlot = e.target.closest("[data-photo-empty='1']");
    if (emptySlot) {
      const [cIdx, sKey] = String(emptySlot.dataset.photoSlot || "0:before").split(":");
      state.pendingPhotoSlot = { cardIdx: Number(cIdx), slotKey: sKey || "before" };
      $("inpPhotoFiles")?.click();
    }
  });

  stage?.addEventListener("dblclick", (e) => {
    const s = activeSlide();
    if (!s) return;
    const slot = e.target.closest("[data-photo-slot]");
    if (slot && s.kind === "photo_report") {
      const [cIdx, sKey] = String(slot.dataset.photoSlot || "0:before").split(":");
      openCardPhotoAnnotator(s, Number(cIdx), sKey, { renderAll });
      return;
    }
    const fimgBox = e.target.closest('.ibox[data-box-id^="fimg:"]');
    if (fimgBox && s.kind === "free_canvas") {
      const im = findFreeImage(s, fimgBox.dataset.boxId.slice(5));
      if (im) {
        openPhotoAnnotator({
          currentSrc: im.src,
          origSrc: im.orig_src || im.src,
          label: "自由白板配图",
          onApply: (newSrc, origSrc) => {
            im.src = newSrc;
            im.orig_src = origSrc;
            renderAll();
          },
        });
      }
    }
  });

  // 2) Global Ctrl+V screenshot paste directly into Photo Report empty slot & IndexedDB
  window.addEventListener("paste", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "photo_report") return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type && it.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    try {
      const rec = await ingestImageFile(file);
      state.localImages.push(rec);
      const selIdx = String(state.selBoxId || "").startsWith("card_") ? Number(state.selBoxId.slice(5)) : null;
      placePhotoIntoSlideSlot(s, rec.id, selIdx, null);
      renderAll();
      showToast("已将剪贴板截图压缩入库并填入照片槽位");
    } catch (err) {
      showToast("粘贴图片失败：" + err.message);
    }
  });

  // 3) Batch Photo File Input
  $("inpPhotoFiles")?.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const s = activeSlide();
    const pending = state.pendingPhotoSlot;
    state.pendingPhotoSlot = null;

    let added = 0;
    for (let i = 0; i < files.length; i++) {
      try {
        const rec = await ingestImageFile(files[i]);
        state.localImages.push(rec);
        added++;
        if (s?.kind === "photo_report") {
          if (pending && i === 0) {
            placePhotoIntoSlideSlot(s, rec.id, pending.cardIdx, pending.slotKey);
          } else {
            placePhotoIntoSlideSlot(s, rec.id, null, null);
          }
        }
      } catch (err) {
        console.warn("ingest photo failed:", err);
      }
    }
    if (added > 0) {
      renderAll();
      showToast(`已导入 ${added} 张照片并自动压缩入本地图库`);
    }
  });

  // 4) Right Drawer: 5 Photo Layouts + Local Photo Library Click/Delete/Upload
  drawer?.addEventListener("click", async (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "photo_report") return;

    const layBtn = e.target.closest("[data-photo-lay]");
    if (layBtn) {
      s.layout = layBtn.dataset.photoLay;
      s.box_overrides = {};
      ensurePhotoSlots(s);
      markDirty({ immediate: true });
      renderAll();
      return;
    }

    if (e.target.id === "btnUploadPhotos") {
      state.pendingPhotoSlot = null;
      $("inpPhotoFiles")?.click();
      return;
    }

    const delBtn = e.target.closest("[data-lib-del]");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.libDel;
      await deleteLocalImage(id);
      state.localImages = state.localImages.filter((x) => x.id !== id);
      renderAll();
      showToast("已从本地图库移除");
      return;
    }

    const pickCard = e.target.closest("[data-lib-pick]");
    if (pickCard) {
      const selIdx = String(state.selBoxId || "").startsWith("card_") ? Number(state.selBoxId.slice(5)) : null;
      placePhotoIntoSlideSlot(s, pickCard.dataset.libPick, selIdx, null);
      renderAll();
      showToast("已填入当前照片槽位");
    }
  });

  // 5) Bottom Editor Bar Controls (fit, gap, font size, linkage, +detail)
  edBar?.addEventListener("click", (e) => {
    const s = activeSlide();
    if (!s || s.kind !== "photo_report") return;

    const fitBtn = e.target.closest("[data-photo-fit]");
    if (fitBtn) {
      s.photo_fit = fitBtn.dataset.photoFit;
      (s.items || []).forEach((it) => { delete it.photo_fit; });
      markDirty({ immediate: true });
      renderAll();
      return;
    }
    const fptBtn = e.target.closest("[data-photo-fpt]");
    if (fptBtn) {
      const cur = Number(s.card_font_pt || 12);
      s.card_font_pt = Math.max(9, Math.min(20, cur + Number(fptBtn.dataset.photoFpt)));
      markDirty({ immediate: true });
      renderAll();
      return;
    }
    if (e.target.id === "btnAddPhotoDetail") {
      const selIdx = String(state.selBoxId || "").startsWith("card_") ? Number(state.selBoxId.slice(5)) : 0;
      addCardAnchoredDetailBox(s, selIdx);
      renderAll();
      showToast("已在照片下方添加对齐详解框");
    }
  });

  edBar?.addEventListener("input", (e) => {
    const s = activeSlide();
    if (e.target.id === "rngPhotoGap" && s?.kind === "photo_report") {
      s.card_gap_cm = Number(e.target.value) || 0.56;
      markDirty();
      renderAll();
    }
  });

  edBar?.addEventListener("change", (e) => {
    const s = activeSlide();
    if (e.target.id === "chkPhotoLinkage") {
      state.photoLinkage = Boolean(e.target.checked);
      showToast(state.photoLinkage ? "已启用同行详解与照片统一联动" : "已切换为独立自由拖拽模式");
      return;
    }
    if (!s || s.kind !== "photo_report") return;
    if (e.target.id === "chkPhHideSub") {
      s.hide_subtitle = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "chkPhHideTheme") {
      s.hide_theme_box = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "chkPhHideDeepPic") {
      s.hide_deep_photo = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    } else if (e.target.id === "chkPhFrameless") {
      s.hide_frame = Boolean(e.target.checked);
      markDirty({ immediate: true });
      renderAll();
    }
  });

  return {
    createAndInsertPhotoSlide: () => {
      if (!state.draft) return;
      const sl = createBlankPhotoSlide("photo_theme_2");
      const slides = state.draft.slides;
      const endIdx = slides.findIndex((x) => x.kind === "ending");
      if (endIdx >= 0) slides.splice(endIdx, 0, sl);
      else slides.push(sl);
      state.activeSlideId = sl.id;
      state.mode = "photo";
      state.selBoxId = null;
      markDirty({ immediate: true });
      renderAll();
      showToast("已新建图文实拍页面");
    },
  };
}
