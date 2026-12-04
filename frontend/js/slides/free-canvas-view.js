/** FreeCanvas slide view (Summary/Plan, Section Divider, Free Whiteboard) + reusable ExtraTextboxes & FreeImages. */
import { escapeHtml, uid } from "../core/events.js";
import { getBoxRect } from "../core/geometry.js";
import { renderRichForStage } from "../core/rich-text.js";
import { buildFreeCanvasPreset, markDirty, state } from "../core/store.js";
import { resolveBoxTypo } from "../core/typography.js";
import { buildInteractiveBoxHtml } from "../canvas/interactive-box.js";

export function resolveLocalImgSrc(ref) {
  if (!ref) return "";
  if (String(ref).startsWith("data:image/")) return ref;
  const hit = (state.localImages || []).find((x) => x.id === ref);
  return hit ? hit.dataUrl : "";
}

export function renderExtraTextboxesHtml(s, { scalePx, isPresent }) {
  return (s.extra_textboxes || [])
    .map((tb, ti) => {
      if (!tb || !tb.id) return "";
      const bid = `etb:${tb.id}`;
      const fpt = Math.max(8, Math.min(64, Number(tb.font_pt) || 13));
      const pxF = Math.max(9, Math.round(fpt * scalePx));
      const tPx = Math.max(10, Math.round(Math.min(64, fpt + 0.5) * scalePx));
      const sty = tb.style || "card";
      const aln = tb.align || "left";
      const valn = tb.valign || "top";
      const rect = {
        x: Number(tb.x) ?? 4,
        y: Number(tb.y) ?? 68,
        w: Number(tb.w) ?? 44,
        h: Number(tb.h) ?? 22,
        font_pt: fpt,
        align: aln,
        valign: valn,
      };
      const typo = resolveBoxTypo(state.draft, s, bid, tb.role === "data_annot" ? "annot" : "etb_body", tb);
      const effSty = tb.frameless ? "transparent" : sty;
      const indEm = fpt >= 24 || effSty === "transparent" || aln === "center" || aln === "right" ? 0 : typo.indent_em;
      const tHtml = renderRichForStage(tb.title_html, tb.title || "", scalePx);
      const bHtml = renderRichForStage(tb.text_html, tb.text || "", scalePx);
      const showTitle = Boolean(tb.title || tb.title_html);
      const lbl = tb.role === "data_annot" ? "数据解读框" : `自由文本框 ${ti + 1}`;
      const jc = valn === "middle" ? "center" : valn === "bottom" ? "flex-end" : "flex-start";

      return buildInteractiveBoxHtml({
        id: bid,
        label: lbl,
        rect,
        isPresent,
        innerHtml: `<div class="etb-card is-style-${escapeHtml(effSty)}" style="text-align:${aln};justify-content:${jc}">
          ${
            showTitle
              ? `<div class="etb-title rich-ed" data-rich-field="etb:${escapeHtml(tb.id)}:title_html" data-base-pt="${Math.min(64, fpt + 0.5)}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="可选小标题" style="font-size:${tPx}px">${tHtml}</div>`
              : ""
          }
          <div class="etb-body rich-ed" data-rich-field="etb:${escapeHtml(tb.id)}:text_html" data-base-pt="${fpt}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="单击输入内容（支持 Enter 换行与 WPS 格式条）" style="font-size:${pxF}px;font-weight:${tb.bold ? 700 : 400};line-height:${typo.line_spacing};text-indent:${indEm}em">${bHtml}</div>
        </div>`,
      });
    })
    .join("");
}

export function renderFreeImagesHtml(s, { isPresent }) {
  return (s.free_images || [])
    .map((im, idx) => {
      if (!im || !im.id) return "";
      const bid = `fimg:${im.id}`;
      const src = resolveLocalImgSrc(im.src);
      const fit = im.fit || "contain";
      const rect = {
        x: Number(im.x) ?? 52,
        y: Number(im.y) ?? 22,
        w: Number(im.w) ?? 42,
        h: Number(im.h) ?? 62,
      };
      const frameless = im.show_border === false || Boolean(im.frameless);
      return buildInteractiveBoxHtml({
        id: bid,
        label: `自由配图 ${idx + 1}`,
        rect,
        isPresent,
        innerHtml: `<div class="fimg-frame is-fit-${escapeHtml(fit)}${frameless ? " is-frameless" : ""}"${frameless ? ' style="background:transparent;border:none"' : ""}>${
          src ? `<img src="${src}" alt="" />` : '<span class="muted-xs">图片未找到</span>'
        }</div>`,
      });
    })
    .join("");
}

export function renderContentHeaderBoxesHtml(s, { scalePx, isPresent }) {
  if (s.hide_header || (s.hide_title && s.hide_subtitle)) return "";
  const rTitle = getBoxRect(s, "title", { x: 3.8, y: 1.8, w: 80.0, h: 8.6, font_pt: 24, align: "left", valign: "middle" });
  const rSub = getBoxRect(s, "subtitle", { x: 3.8, y: s.hide_title ? 6.8 : 12.2, w: 91.0, h: 4.8, font_pt: 14.5, align: "left", valign: "middle" });
  const boxes = [];
  if (!s.hide_title) {
    boxes.push(
      buildInteractiveBoxHtml({
        id: "title", label: "页面大标题", rect: rTitle, isPresent,
        innerHtml: `<div class="rich-ed" data-rich-field="title_html" data-base-pt="${rTitle.font_pt || 24}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="点击直接输入页面大标题（支持多行换行）" style="font-size:${Math.max(13, Math.round((rTitle.font_pt || 24) * scalePx))}px;font-weight:800;color:#18181B;text-align:${rTitle.align}">${renderRichForStage(s.title_html, s.title || "", scalePx)}</div>`,
      })
    );
  }
  if (!s.hide_subtitle) {
    boxes.push(
      buildInteractiveBoxHtml({
        id: "subtitle", label: "二级标题", rect: rSub, isPresent,
        innerHtml: `<div class="rich-ed" data-rich-field="subtitle_html" data-base-pt="${rSub.font_pt || 14.5}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="点击输入二级小标题（留空则导出隐藏）" style="font-size:${Math.max(10, Math.round((rSub.font_pt || 14.5) * scalePx))}px;font-weight:700;color:var(--theme-primary);text-align:${rSub.align}">${renderRichForStage(s.subtitle_html, s.subtitle || "", scalePx)}</div>`,
      })
    );
  }
  return boxes.join("");
}

export function renderFreeCanvasStageHtml(s, opts) {
  const deco = s.free_preset === "section" && !s.hide_section_accent ? '<div class="sec-pillar"></div><div class="sec-rule"></div>' : "";
  return (
    deco +
    renderContentHeaderBoxesHtml(s, opts) +
    renderFreeImagesHtml(s, opts) +
    renderExtraTextboxesHtml(s, opts)
  );
}

export function addFreeTextboxToSlide(s) {
  s.extra_textboxes = Array.isArray(s.extra_textboxes) ? s.extra_textboxes : [];
  const off = (s.extra_textboxes.length % 5) * 2.5;
  const tb = {
    id: uid("etb"),
    x: Math.min(54, Math.round((6 + off) * 10) / 10),
    y: Math.min(68, Math.round((24 + off) * 10) / 10),
    w: 42.0,
    h: 26.0,
    title: "补充说明：",
    text: "单击此处直接编辑内容（支持 Enter 换行与上方 WPS 格式条）",
    font_pt: 13.5,
    bold: false,
    align: "left",
    valign: "top",
    style: "card",
  };
  s.extra_textboxes.push(tb);
  state.selBoxId = `etb:${tb.id}`;
  state.editBoxId = `etb:${tb.id}`;
  markDirty({ immediate: true });
  return tb;
}

export function addFreeImageToSlide(s, imgRec) {
  s.free_images = Array.isArray(s.free_images) ? s.free_images : [];
  const off = (s.free_images.length % 4) * 3;
  const item = {
    id: uid("fimg"),
    src: imgRec.id,
    x: Math.min(52, 50 + off),
    y: Math.min(34, 21 + off),
    w: 44,
    h: 64,
    fit: "contain",
  };
  s.free_images.push(item);
  state.selBoxId = `fimg:${item.id}`;
  state.editBoxId = null;
  markDirty({ immediate: true });
  return item;
}

export function switchFreeCanvasPreset(s, preset) {
  const next = buildFreeCanvasPreset(preset);
  Object.assign(s, next);
  s.box_overrides = {};
  state.selBoxId = null;
  state.editBoxId = null;
  markDirty({ immediate: true });
}

export function renderFreeCanvasControlsHtml(s) {
  const preset = s.free_preset || "summary";
  return `<div class="ed-row">
    <span class="ed-lbl">自由页预设</span>
    <div class="seg-row">
      <button type="button" class="pill-btn${preset === "summary" ? " active" : ""}" data-free-preset="summary">总结 / 计划双栏</button>
      <button type="button" class="pill-btn${preset === "section" ? " active" : ""}" data-free-preset="section">章节过渡页</button>
      <button type="button" class="pill-btn${preset === "blank" ? " active" : ""}" data-free-preset="blank">自由白板</button>
    </div>
    <span class="sp"></span>
    <button type="button" class="btn btn-xs btn-pri" id="btnAddFreeTb">+ 插入文本框 (最高 64pt)</button>
    <button type="button" class="btn btn-xs" id="btnAddFreeImg">+ 插入本地配图</button>
    ${preset === "section" ? `<label class="chk-mini"><input type="checkbox" id="chkHideSecAccent"${s.hide_section_accent ? " checked" : ""} /><span>隐装饰条</span></label>` : ""}
    <label class="chk-mini" title="章节过渡页常隐藏正文页眉大标题">
      <input type="checkbox" id="chkHideHeader"${s.hide_header ? " checked" : ""} />
      <span>隐藏顶部标题栏</span>
    </label>
  </div>
  <div class="ed-hint">提示：在自由图文页可直接按 <b>Ctrl+V / ⌘V</b> 粘贴电脑或微信截图为可拖拽配图，导出时 100% 原生嵌入 .pptx。</div>`;
}
