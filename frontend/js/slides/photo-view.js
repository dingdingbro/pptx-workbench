/** Photo Report Studio: 5 Auto-Scaling Layouts, Ghost Upload/Paste Slots, Local Photo Library & Anchored Detail Boxes. */
import { escapeHtml, uid } from "../core/events.js";
import { cleanRichOrPlain } from "../core/rich-text.js";
import { markDirty, state } from "../core/store.js";
import { getGlobalTypo } from "../core/typography.js";
import { buildInteractiveBoxHtml } from "../canvas/interactive-box.js";

export const PHOTO_LAYOUTS = [
  { id: "photo_single_deep", name: "单页深度说明", slots: 1 },
  { id: "photo_before_after", name: "前后对比双大图", slots: 1 },
  { id: "photo_theme_2", name: "主题 + 双图", slots: 2 },
  { id: "photo_theme_3", name: "主题 + 三图", slots: 3 },
  { id: "photo_grid_4", name: "四宫格图文", slots: 4 },
];

export function resolvePhotoUrl(ref) {
  if (!ref) return "";
  if (String(ref).startsWith("data:")) return ref;
  const hit = (state.localImages || []).find((x) => x.id === ref);
  return hit ? hit.dataUrl : "";
}

export function ensurePhotoSlots(slide) {
  const lay = slide.layout || "photo_theme_2";
  const need = PHOTO_LAYOUTS.find((l) => l.id === lay)?.slots || 2;
  slide.items = Array.isArray(slide.items) ? slide.items : [];
  while (slide.items.length < need) {
    const i = slide.items.length + 1;
    slide.items.push({
      id: uid("ph"),
      tag: `现场点位 ${i}`,
      subtitle: "关键观察项",
      summary: "点击编辑现场发现或核心亮点说明",
      action: "明确后续跟进动作与节点",
      before_photo: "",
      after_photo: "",
      local_photo: "",
      photo_slot: "before",
      hide_card_header: false,
    });
  }
  return slide.items;
}

export function pickCardPhotoRef(item, forceSlot = null) {
  if (!item) return "";
  const slot = forceSlot || item.photo_slot || "before";
  if (slot === "after") return item.after_photo || item.before_photo || item.local_photo || "";
  if (slot === "local") return item.local_photo || item.before_photo || "";
  return item.before_photo || item.local_photo || item.after_photo || "";
}

function _defaultCardHeaderHtml(it, idx) {
  const tag = escapeHtml(it.tag || `现场点位 ${idx + 1}`);
  const rest = [it.subtitle, it.summary].filter(Boolean).map(escapeHtml).join(" · ");
  return rest
    ? `<span data-color="#1D4ED8" style="color:var(--pri-deep)"><b>${tag}</b></span> · ${rest}`
    : `<span data-color="#1D4ED8" style="color:var(--pri-deep)"><b>${tag}</b></span>`;
}

function _renderImgSlot(item, idx, slotKey, badgeText, badgeCls, fitMode, isPresent) {
  const ref = slotKey === "after" ? item.after_photo || "" : pickCardPhotoRef(item, slotKey);
  const url = resolvePhotoUrl(ref);
  const itemFit = item.photo_fit || fitMode || "stretch";
  const badge = badgeText ? `<span class="ph-img-badge ${badgeCls}">${escapeHtml(badgeText)}</span>` : "";

  if (url) {
    return `<div class="ph-img-slot" data-photo-slot="${idx}:${slotKey}" title="双击打开红框/箭头圈画标注器">
      ${badge}
      <img src="${url}" class="fit-${escapeHtml(itemFit)}" alt="" />
      ${isPresent ? "" : '<span class="ph-img-annot-hint">双击圈画标注</span>'}
    </div>`;
  }
  return `<div class="ph-img-slot" data-photo-slot="${idx}:${slotKey}" data-photo-empty="1">
    ${badge}
    <div class="ph-img-empty">
      <strong>+ 放入现场照片</strong>
      <span>点击右侧图库 / 上传 / Ctrl+V 粘贴截图</span>
    </div>
  </div>`;
}

export function renderPhotoStageHtml(slide, ctx) {
  const { scalePx, isPresent } = ctx;
  const ovs = slide.box_overrides || {};
  const lay = slide.layout || "photo_theme_2";
  const fitMode = slide.photo_fit || "stretch";
  const items = ensurePhotoSlots(slide);
  const gapPct = Math.max(0.6, Math.min(5.0, ((Number(slide.card_gap_cm) || 0.56) / 33.8667) * 100));
  const parts = [];

  // Title & Subtitle (with modular hide & vertical space reclamation)
  if (!slide.hide_header && !slide.hide_title) {
    const tRect = Object.assign({ x: 3.8, y: 4.0, w: 92.4, h: 7.4, font_pt: 24, align: "left" }, ovs.title || {});
    const tPx = Math.max(14, Math.round((tRect.font_pt || 24) * scalePx * 1.15));
    parts.push(
      buildInteractiveBoxHtml({
        id: "title",
        label: "页面标题",
        rect: tRect,
        isPresent,
        innerHtml: `<div class="ibox-ed" contenteditable="${!isPresent}" data-rich-field="title_html" data-base-pt="${tRect.font_pt || 24}" style="font-size:${tPx}px;font-weight:700;text-align:${tRect.align || "left"};color:var(--text)">${cleanRichOrPlain(slide.title_html, slide.title || "现场图文实拍复盘")}</div>`,
      })
    );
  }

  if (!slide.hide_header && !slide.hide_subtitle && (slide.subtitle || slide.subtitle_html || !isPresent)) {
    const sRect = Object.assign({ x: 3.8, y: slide.hide_title ? 6.2 : 11.4, w: 92.4, h: 4.8, font_pt: 13.5, align: "left" }, ovs.subtitle || {});
    const sPx = Math.max(10, Math.round((sRect.font_pt || 13.5) * scalePx * 1.15));
    parts.push(
      buildInteractiveBoxHtml({
        id: "subtitle",
        label: "二级说明",
        rect: sRect,
        isPresent,
        innerHtml: `<div class="ibox-ed" contenteditable="${!isPresent}" data-rich-field="subtitle_html" data-base-pt="${sRect.font_pt || 13.5}" data-placeholder="点击补充巡检日期、区域或专项说明…" style="font-size:${sPx}px;text-align:${sRect.align || "left"};color:var(--muted)">${cleanRichOrPlain(slide.subtitle_html, slide.subtitle || "")}</div>`,
      })
    );
  }

  const safeTop = (slide.hide_header || (slide.hide_title && slide.hide_subtitle)) ? 7.6 : (slide.hide_subtitle || slide.hide_title ? 13.0 : 18.2);
  const safeBot = 93.2;
  const fullW = 92.4;
  const typo = getGlobalTypo(state.draft);
  const isCardFl = (k) => Boolean(slide.hide_frame || ovs[k]?.frameless);

  if (lay === "photo_single_deep") {
    const it = items[0];
    const hidePhoto = Boolean(slide.hide_deep_photo || slide.hide_warn_photo);
    const lw = hidePhoto ? 0 : (fullW - gapPct) * 0.5;
    const rw = hidePhoto ? fullW : fullW - gapPct - lw;
    const cRect = Object.assign({ x: 3.8, y: safeTop, w: lw, h: safeBot - safeTop }, ovs.card_0 || {});
    const dRect = Object.assign({ x: hidePhoto ? 3.8 : 3.8 + lw + gapPct, y: safeTop, w: rw, h: safeBot - safeTop, font_pt: 13, align: "left" }, ovs.detail_0 || {});
    const dPx = Math.max(10, Math.round((dRect.font_pt || 13) * scalePx * 1.15));
    const defaultDet = `<b>${escapeHtml(it.tag || "重点案例")} · ${escapeHtml(it.subtitle || "")}</b><br><br><b>现场情况：</b>${escapeHtml(it.summary || "")}<br><br><b>改进 / 落地方案：</b>${escapeHtml(it.action || "")}`;
    const detFl = isCardFl("detail_0") || isCardFl("card_0");

    if (!hidePhoto) {
      parts.push(
        buildInteractiveBoxHtml({
          id: "card_0",
          label: "主图照片",
          rect: cRect,
          isPresent,
          innerHtml: `<div class="ph-card"${isCardFl("card_0") ? ' style="background:transparent;border:none;box-shadow:none;padding:0"' : ""}>${_renderImgSlot(it, 0, it.photo_slot || "before", "", "", fitMode, isPresent)}</div>`,
        })
      );
    }
    parts.push(
      buildInteractiveBoxHtml({
        id: "detail_0",
        label: "深度说明卡",
        rect: dRect,
        isPresent,
        extraClass: detFl ? "ibox-etb etb-trans" : "ibox-etb etb-accent",
        innerHtml: `<div class="etb-inner" style="text-align:${dRect.align || "left"}"><div class="etb-body" contenteditable="${!isPresent}" data-rich-field="photo_detail:0" data-base-pt="${dRect.font_pt || 13}" style="font-size:${dPx}px;line-height:${typo.line_spacing}">${cleanRichOrPlain(it.detail_html, "") || defaultDet}</div></div>`,
      })
    );
  } else if (lay === "photo_before_after") {
    const it = items[0];
    const cw = (fullW - gapPct) / 2;
    const hideBa = Boolean(slide.hide_theme_box);
    const cardH = hideBa ? safeBot - safeTop : 56.0;
    const r0 = Object.assign({ x: 3.8, y: safeTop, w: cw, h: cardH }, ovs.card_0 || {});
    const r1 = Object.assign({ x: 3.8 + cw + gapPct, y: safeTop, w: cw, h: cardH }, ovs.card_1 || {});
    const barRect = Object.assign({ x: 3.8, y: safeTop + cardH + 2.0, w: fullW, h: Math.max(10, safeBot - (safeTop + cardH + 2.0)), font_pt: 12.5 }, ovs.ba_summary || {});
    const bPx = Math.max(10, Math.round((barRect.font_pt || 12.5) * scalePx * 1.15));
    const defBa = `<b>${escapeHtml(it.tag || "优化对比")}</b>：${escapeHtml(it.summary || "左图为改进前现状，右图为落地改进后效果")} · <b>措施：</b>${escapeHtml(it.action || "标准化固化")}`;

    parts.push(
      buildInteractiveBoxHtml({
        id: "card_0",
        label: "对比前照片",
        rect: r0,
        isPresent,
        innerHtml: `<div class="ph-card"${isCardFl("card_0") ? ' style="background:transparent;border:none;box-shadow:none;padding:0"' : ""}>${_renderImgSlot(it, 0, "before", "改善前 BEFORE", "is-before", fitMode, isPresent)}</div>`,
      })
    );
    parts.push(
      buildInteractiveBoxHtml({
        id: "card_1",
        label: "对比后照片",
        rect: r1,
        isPresent,
        innerHtml: `<div class="ph-card"${isCardFl("card_1") ? ' style="background:transparent;border:none;box-shadow:none;padding:0"' : ""}>${_renderImgSlot(it, 0, "after", "改善后 AFTER", "is-after", fitMode, isPresent)}</div>`,
      })
    );
    if (!hideBa) {
      parts.push(
        buildInteractiveBoxHtml({
          id: "ba_summary",
          label: "对比总结栏",
          rect: barRect,
          isPresent,
          innerHtml: `<div class="ph-ba-bar"${slide.theme_style === "transparent" || isCardFl("ba_summary") ? ' style="background:transparent;border:none"' : ""}><div class="etb-body" contenteditable="${!isPresent}" data-rich-field="photo_ba:0" data-base-pt="${barRect.font_pt || 12.5}" style="font-size:${bPx}px;line-height:${typo.line_spacing}">${cleanRichOrPlain(it.ba_html, "") || defBa}</div></div>`,
        })
      );
    }
  } else if (lay === "photo_theme_2" || lay === "photo_theme_3") {
    const nCols = lay === "photo_theme_2" ? 2 : 3;
    const hasTheme = !slide.hide_theme_box && Boolean(slide.theme_text || slide.theme_html || !isPresent);
    let cardY = safeTop;
    if (hasTheme) {
      const thRect = Object.assign({ x: 3.8, y: safeTop, w: fullW, h: 12.0, font_pt: 12.5, align: "left" }, ovs.theme_box || {});
      const thPx = Math.max(10, Math.round((thRect.font_pt || 12.5) * scalePx * 1.15));
      const thTrans = slide.theme_style === "transparent" || isCardFl("theme_box");
      parts.push(
        buildInteractiveBoxHtml({
          id: "theme_box",
          label: "顶部主题总结",
          rect: thRect,
          isPresent,
          innerHtml: `<div class="ph-theme-box"${thTrans ? ' style="background:transparent;border:none;box-shadow:none"' : ""}><div class="etb-body" contenteditable="${!isPresent}" data-rich-field="theme_html" data-base-pt="${thRect.font_pt || 12.5}" data-placeholder="点击填写本页主题总结（多行时导出自动下推卡片防重叠）…" style="font-size:${thPx}px;text-align:${thRect.align || "left"};line-height:${typo.line_spacing}">${cleanRichOrPlain(slide.theme_html, slide.theme_text || "")}</div></div>`,
        })
      );
      cardY = thRect.y + thRect.h + 1.8;
    }

    const cw = (fullW - gapPct * (nCols - 1)) / nCols;
    const hasAnchored = (slide.extra_textboxes || []).some((tb) => tb && tb.anchor_card !== undefined && tb.anchor_card !== null);
    const cardH = Math.max(28, (hasAnchored ? 74.0 : safeBot) - cardY);

    for (let i = 0; i < nCols; i++) {
      const it = items[i];
      const defR = { x: +(3.8 + i * (cw + gapPct)).toFixed(2), y: +cardY.toFixed(2), w: +cw.toFixed(2), h: +cardH.toFixed(2) };
      const r = Object.assign(defR, ovs[`card_${i}`] || {});
      const cPt = Number(ovs[`card_${i}`]?.font_pt || slide.card_font_pt || (nCols === 2 ? 12 : 11));
      const cPx = Math.max(9.5, Math.round(cPt * scalePx * 1.12));
      const cAln = ovs[`card_${i}`]?.align || "left";
      const fl = isCardFl(`card_${i}`);
      const hdrHtml = it.hide_card_header
        ? ""
        : `<div class="ph-card-hdr" contenteditable="${!isPresent}" data-rich-field="photo_hdr:${i}" data-base-pt="${cPt}" style="font-size:${cPx}px;text-align:${cAln}">${cleanRichOrPlain(it.header_html, "") || _defaultCardHeaderHtml(it, i)}</div>`;

      parts.push(
        buildInteractiveBoxHtml({
          id: `card_${i}`,
          label: `照片卡 ${i + 1}`,
          rect: r,
          isPresent,
          innerHtml: `<div class="ph-card"${fl ? ' style="background:transparent;border:none;box-shadow:none;padding:0"' : ""}>${hdrHtml}${_renderImgSlot(it, i, it.photo_slot || "before", "", "", fitMode, isPresent)}</div>`,
        })
      );
    }
  } else {
    // photo_grid_4: 2x2 left-photo / right-text
    const cw = (fullW - gapPct) / 2;
    const gy = Math.max(1.4, gapPct * 1.2);
    const ch = (safeBot - safeTop - gy) / 2;
    for (let i = 0; i < 4; i++) {
      const it = items[i];
      const defR = {
        x: +(3.8 + (i % 2) * (cw + gapPct)).toFixed(2),
        y: +(safeTop + Math.floor(i / 2) * (ch + gy)).toFixed(2),
        w: +cw.toFixed(2),
        h: +ch.toFixed(2),
      };
      const r = Object.assign(defR, ovs[`card_${i}`] || {});
      const cPt = Number(ovs[`card_${i}`]?.font_pt || slide.card_font_pt || 11);
      const cPx = Math.max(9.5, Math.round(cPt * scalePx * 1.1));
      const cAln = ovs[`card_${i}`]?.align || "left";
      const fl = isCardFl(`card_${i}`);
      const defCard = `<span data-color="#1D4ED8" style="color:var(--pri-deep)"><b>${escapeHtml(it.tag || `案例 ${i + 1}`)}</b></span><br><b>${escapeHtml(it.subtitle || "")}</b><br>${escapeHtml(it.summary || "")}<br><span style="color:#64748b">措施：${escapeHtml(it.action || "")}</span>`;

      parts.push(
        buildInteractiveBoxHtml({
          id: `card_${i}`,
          label: `图文卡 ${i + 1}`,
          rect: r,
          isPresent,
          innerHtml: `<div class="ph-card is-grid4"${fl ? ' style="background:transparent;border:none;box-shadow:none"' : ""}>
            ${_renderImgSlot(it, i, it.photo_slot || "before", "", "", fitMode, isPresent)}
            <div class="ph-grid4-txt" contenteditable="${!isPresent}" data-rich-field="photo_card:${i}" data-base-pt="${cPt}" style="font-size:${cPx}px;text-align:${cAln}">${cleanRichOrPlain(it.card_html, "") || defCard}</div>
          </div>`,
        })
      );
    }
  }

  // Extra textboxes (card-anchored detail boxes + free textboxes)
  (slide.extra_textboxes || []).forEach((tb) => {
    const px = Math.max(10, Math.round((Number(tb.font_pt) || 12) * scalePx * 1.15));
    const stCls = tb.style === "tint" ? "etb-tint" : tb.style === "accent_bar" ? "etb-accent" : tb.style === "transparent" ? "etb-trans" : "etb-card";
    const tHtml = cleanRichOrPlain(tb.title_html, tb.title || "");
    const bHtml = cleanRichOrPlain(tb.text_html, tb.text || "");
    parts.push(
      buildInteractiveBoxHtml({
        id: `etb:${tb.id}`,
        label: tb.anchor_card !== undefined && tb.anchor_card !== null ? `卡${tb.anchor_card + 1}详解` : "自由文本框",
        rect: tb,
        isPresent,
        extraClass: `ibox-etb ${stCls}`,
        innerHtml: `<div class="etb-inner" style="text-align:${tb.align || "left"}">
          ${tHtml || !isPresent ? `<div class="etb-ttl" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:title_html" data-base-pt="${tb.font_pt || 12}" data-placeholder="小标题…" style="font-size:${px}px">${tHtml}</div>` : ""}
          <div class="etb-body" contenteditable="${!isPresent}" data-rich-field="etb:${escapeHtml(tb.id)}:text_html" data-base-pt="${tb.font_pt || 12}" data-placeholder="输入照片详细说明（启用联动后自动撑高）…" style="font-size:${px}px;line-height:${typo.line_spacing}">${bHtml}</div>
        </div>`,
      })
    );
  });

  return parts.join("");
}

export function renderPhotoDrawerHtml(slide) {
  const lay = slide?.layout || "photo_theme_2";
  const imgs = state.localImages || [];
  const layBtns = PHOTO_LAYOUTS.map(
    (l) => `<button type="button" class="ph-lay-btn${lay === l.id ? " active" : ""}" data-photo-lay="${l.id}">${escapeHtml(l.name)}</button>`
  ).join("");

  const libCards = imgs.length
    ? imgs
        .slice()
        .reverse()
        .map(
          (im) => `<div class="ph-lib-card" data-lib-pick="${escapeHtml(im.id)}" title="点击填入当前选中或首个空照片槽位">
            <img src="${im.dataUrl}" alt="" />
            <button type="button" class="ph-lib-del" data-lib-del="${escapeHtml(im.id)}" title="从本地图库移除">×</button>
            <div class="ph-lib-meta">${escapeHtml(im.name || "本地照片")}</div>
          </div>`
        )
        .join("")
    : '<div class="muted-xs" style="grid-column:1/-1;padding:18px 8px;text-align:center">本地图库为空<br/>点击「批量导入照片」或直接按 <b>Ctrl+V</b> 粘贴截图</div>';

  return `
    <div class="ph-drawer-head">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <strong style="font-size:12.5px">5 套自动图文版式</strong>
        <span class="muted-xs">65% 照片保底</span>
      </div>
      <div class="ph-lay-grid">${layBtns}</div>
    </div>
    <div class="ph-lib-bar">
      <strong style="font-size:11.5px">本地图片库 (${imgs.length})</strong>
      <span class="sp"></span>
      <button type="button" class="btn btn-xs btn-pri" id="btnUploadPhotos">+ 批量导入照片</button>
    </div>
    <div class="ph-lib-grid" id="photoLibGrid">${libCards}</div>`;
}

export function renderPhotoControlsHtml(slide) {
  const fit = slide.photo_fit || "stretch";
  const gap = Number(slide.card_gap_cm ?? 0.56).toFixed(2);
  const fpt = Number(slide.card_font_pt || 12);
  return `<div class="ed-row">
    <span class="ed-lbl">照片适配：</span>
    ${[
      ["stretch", "铺满框体"],
      ["contain", "完整原比"],
      ["cover", "居中裁切"],
    ]
      .map(([m, l]) => `<button type="button" class="pill-btn${fit === m ? " active" : ""}" data-photo-fit="${m}">${l}</button>`)
      .join("")}
    <span class="ed-sep"></span>
    <span class="ed-lbl">间距：</span>
    <input type="range" id="rngPhotoGap" min="0.2" max="1.6" step="0.06" value="${gap}" style="width:74px" />
    <span class="mono-tag">${gap}cm</span>
    <span class="ed-sep"></span>
    <span class="ed-lbl">卡片字号：</span>
    <button type="button" class="btn btn-xs" data-photo-fpt="-1">A-</button>
    <span class="mono-tag">${fpt}pt</span>
    <button type="button" class="btn btn-xs" data-photo-fpt="1">A+</button>
    <span class="ed-sep"></span>
    <label class="chk-mini"><input type="checkbox" id="chkPhHideSub" ${slide.hide_subtitle ? "checked" : ""} /><span>隐副标题</span></label>
    ${["photo_before_after", "photo_theme_2", "photo_theme_3"].includes(slide.layout || "photo_theme_2") ? `<label class="chk-mini"><input type="checkbox" id="chkPhHideTheme" ${slide.hide_theme_box ? "checked" : ""} /><span>隐摘要框</span></label>` : ""}
    ${slide.layout === "photo_single_deep" ? `<label class="chk-mini"><input type="checkbox" id="chkPhHideDeepPic" ${slide.hide_deep_photo ? "checked" : ""} /><span>隐照片(全宽文字)</span></label>` : ""}
    <label class="chk-mini"><input type="checkbox" id="chkPhFrameless" ${slide.hide_frame ? "checked" : ""} /><span>无外框</span></label>
    <label class="chk-mini" title="启用后，拖拽行底边或输入卡片详解时，同行照片与下方详解自动联动对齐">
      <input type="checkbox" id="chkPhotoLinkage" ${state.photoLinkage !== false ? "checked" : ""} />
      <span>同行联动</span>
    </label>
    <span class="sp"></span>
    <button type="button" class="btn btn-xs" id="btnAddPhotoDetail">+ 照片下方加详解</button>
    <button type="button" class="btn btn-xs" id="btnResetSlideOvs">还原排版</button>
  </div>`;
}

export function addCardAnchoredDetailBox(slide, cardIdx = 0) {
  if (!slide) return null;
  slide.extra_textboxes = Array.isArray(slide.extra_textboxes) ? slide.extra_textboxes : [];
  const nCols = slide.layout === "photo_theme_3" ? 3 : 2;
  const gapPct = Math.max(0.6, Math.min(5.0, ((Number(slide.card_gap_cm) || 0.56) / 33.8667) * 100));
  const cw = (92.4 - gapPct * (nCols - 1)) / nCols;
  const idx = Math.max(0, Math.min(nCols - 1, cardIdx));

  const tb = {
    id: uid("etb"),
    anchor_card: idx,
    x: +(3.8 + idx * (cw + gapPct)).toFixed(2),
    y: 75.5,
    w: +cw.toFixed(2),
    h: 16.5,
    title: `图 ${idx + 1} 详细说明：`,
    text: "点击输入详细说明或根因分析（开启联动后输入超长将自动上推照片底边）",
    font_pt: 11.5,
    align: "left",
    valign: "top",
    style: "card",
  };
  slide.extra_textboxes.push(tb);
  state.selBoxId = `etb:${tb.id}`;
  markDirty({ immediate: true });
  return tb;
}

export function placePhotoIntoSlideSlot(slide, imageId, targetCardIdx = null, forceSlot = null) {
  const items = ensurePhotoSlots(slide);
  const lay = slide.layout || "photo_theme_2";

  if (lay === "photo_before_after") {
    const it = items[0];
    if (forceSlot === "after" || (targetCardIdx === 1)) {
      it.after_photo = imageId;
      it.orig_after_photo = imageId;
    } else if (forceSlot === "before" || targetCardIdx === 0 || !it.before_photo) {
      it.before_photo = imageId;
      it.orig_before_photo = imageId;
    } else {
      it.after_photo = imageId;
      it.orig_after_photo = imageId;
    }
    markDirty({ immediate: true });
    return true;
  }

  let idx = targetCardIdx;
  if (idx === null || idx === undefined || idx < 0 || idx >= items.length) {
    idx = items.findIndex((it) => !pickCardPhotoRef(it));
    if (idx < 0) idx = 0;
  }
  const it = items[idx];
  it.before_photo = imageId;
  it.orig_before_photo = imageId;
  it.photo_slot = "before";
  markDirty({ immediate: true });
  return true;
}
