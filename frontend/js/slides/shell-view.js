/** Shell slides renderer: Cover (1:1 template slots), TOC (FLIP 280ms 1~8 items), Ending. */
import { $, escapeHtml } from "../core/events.js";
import { SLIDE_H_CM, SLIDE_W_CM, computeTocLayout, getBoxRect } from "../core/geometry.js";
import { renderRichForStage } from "../core/rich-text.js";
import { clearBoxOverride, markDirty, state } from "../core/store.js";
import { buildInteractiveBoxHtml } from "../canvas/interactive-box.js";

const DEFAULT_COVER_SLOTS = {
  title: { x: 36.0, y: 28.4, w: 57.9, h: 18.9, font_pt: 44, bold: true, color: "#18181B", letter_spacing_pt: 1.5, align: "right", valign: "middle" },
  presenter: { x: 58.5, y: 51.4, w: 35.4, h: 7.4, font_pt: 18, bold: false, color: "#52525B", letter_spacing_pt: 0, align: "right", valign: "middle" },
  date: { x: 58.5, y: 59.8, w: 35.4, h: 6.3, font_pt: 18, bold: false, color: "#52525B", letter_spacing_pt: 0, align: "right", valign: "top" },
};

export function clearTocBoxOverrides(s) {
  if (!s?.box_overrides) return;
  Object.keys(s.box_overrides).forEach((k) => {
    if (k.startsWith("toc_")) delete s.box_overrides[k];
  });
}

let _tocAnimTimer = null;
/** FLIP 280ms smooth transition whenever TOC layout, order, or item count changes. */
export function runWithTocSmoothTransition(mutator, rerenderFn, focusIdx = null) {
  const stage = $("stage");
  const prevRects = new Map();
  if (stage) {
    stage.querySelectorAll('.ibox[data-box-id^="toc_"]').forEach((el) => {
      prevRects.set(el.dataset.boxId, {
        left: el.style.left,
        top: el.style.top,
        width: el.style.width,
        height: el.style.height,
      });
    });
  }
  mutator();
  rerenderFn();

  if (stage && prevRects.size) {
    const nextEls = [];
    stage.querySelectorAll('.ibox[data-box-id^="toc_"]').forEach((el) => {
      const old = prevRects.get(el.dataset.boxId);
      if (old) {
        const target = {
          left: el.style.left,
          top: el.style.top,
          width: el.style.width,
          height: el.style.height,
        };
        el.style.left = old.left;
        el.style.top = old.top;
        el.style.width = old.width;
        el.style.height = old.height;
        nextEls.push([el, target]);
      }
    });
    if (nextEls.length) {
      void stage.offsetWidth;
      clearTimeout(_tocAnimTimer);
      stage.classList.add("is-toc-animating");
      nextEls.forEach(([el, target]) => {
        el.style.left = target.left;
        el.style.top = target.top;
        el.style.width = target.width;
        el.style.height = target.height;
      });
      _tocAnimTimer = setTimeout(() => stage.classList.remove("is-toc-animating"), 310);
    }
  }

  if (focusIdx !== null && focusIdx !== undefined && stage) {
    const ed = stage.querySelector(`[data-rich-field="toc_html:${focusIdx}"]`);
    if (ed) {
      ed.focus();
      try {
        const r = document.createRange();
        r.selectNodeContents(ed);
        r.collapse(false);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(r); }
      } catch (_) {}
    }
  }
}

export function renderCoverStageHtml(s, { scalePx, isPresent }) {
  const cSlots = state.templateSlots?.cover || DEFAULT_COVER_SLOTS;
  const tDef = cSlots.title || DEFAULT_COVER_SLOTS.title;
  const pDef = cSlots.presenter || DEFAULT_COVER_SLOTS.presenter;
  const dDef = cSlots.date || DEFAULT_COVER_SLOTS.date;

  const rTitle = getBoxRect(s, "title", tDef);
  const rPres = getBoxRect(s, "presenter", pDef);
  const rDate = getBoxRect(s, "date", dDef);

  const presVal = s.presenter
    ? (String(s.presenter).startsWith("汇报人") ? s.presenter : `汇报人：${s.presenter}`)
    : "";
  const dateVal = s.date
    ? (String(s.date).startsWith("日期") ? s.date : `日期：${s.date}`)
    : "";
  const tSpc = Math.round(Number(tDef.letter_spacing_pt || 0) * scalePx * 10) / 10;

  const boxes = [
    buildInteractiveBoxHtml({
      id: "title", label: "封面主标题", rect: rTitle, isPresent,
      innerHtml: `<div class="rich-ed" data-rich-field="title_html" data-base-pt="${rTitle.font_pt || 44}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="点击输入汇报主标题" style="font-size:${Math.max(14, Math.round((rTitle.font_pt || 44) * scalePx))}px;font-weight:${tDef.bold !== false ? 700 : 400};letter-spacing:${tSpc}px;text-align:${rTitle.align};color:${tDef.color || "#18181B"}">${renderRichForStage(s.title_html, s.title || "", scalePx)}</div>`,
    }),
  ];
  if (!s.hide_presenter) {
    boxes.push(
      buildInteractiveBoxHtml({
        id: "presenter", label: "汇报人", rect: rPres, isPresent,
        innerHtml: `<div class="rich-ed" data-rich-field="presenter_html" data-base-pt="${rPres.font_pt || 18}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="汇报人：团队名称" style="font-size:${Math.max(10, Math.round((rPres.font_pt || 18) * scalePx))}px;font-weight:${pDef.bold ? 700 : 400};text-align:${rPres.align};color:${pDef.color || "#52525B"}">${renderRichForStage(s.presenter_html, presVal, scalePx)}</div>`,
      })
    );
  }
  if (!s.hide_date) {
    boxes.push(
      buildInteractiveBoxHtml({
        id: "date", label: "日期", rect: rDate, isPresent,
        innerHtml: `<div class="rich-ed" data-rich-field="date_html" data-base-pt="${rDate.font_pt || 18}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="日期：2026-01-01" style="font-size:${Math.max(10, Math.round((rDate.font_pt || 18) * scalePx))}px;font-weight:${dDef.bold ? 700 : 400};text-align:${rDate.align};color:${dDef.color || "#52525B"}">${renderRichForStage(s.date_html, dateVal, scalePx)}</div>`,
      })
    );
  }
  return boxes.join("");
}

export function renderTocStageHtml(s, { stageW, stageH, scalePx, isPresent }) {
  const layout = computeTocLayout(s);
  const tStyle = state.templateSlots?.toc_style || {
    shape_kind: "oval",
    stroke: "var(--theme-primary)",
    fill: "#FFFFFF",
    num_color: "var(--theme-deep)",
    text_color: "#18181B",
  };
  const shapeCls = `is-${tStyle.shape_kind || "oval"}`;

  const boxes = layout.items
    .map((spec) => {
      const bid = `toc_${spec.idx}`;
      const def = { x: spec.x, y: spec.y, w: spec.w, h: spec.h, font_pt: spec.fpt, align: "left", valign: "middle" };
      const rect = getBoxRect(s, bid, def);
      const pxF = Math.max(11, Math.round((rect.font_pt || spec.fpt) * scalePx));
      const ringPx = Math.max(22, Math.round((spec.ring / SLIDE_H_CM) * stageH));
      const numPx = Math.max(11, Math.round(spec.numPt * scalePx));
      const borderPx = Math.max(1.4, Math.round(1.8 * scalePx * 10) / 10);
      const gapPx = Math.max(6, Math.round((spec.gap / SLIDE_W_CM) * stageW));

      return buildInteractiveBoxHtml({
        id: bid, label: `目录 ${spec.num}`, rect, isPresent,
        innerHtml: `<div class="toc-row-wrap" style="gap:${gapPx}px">
          <span class="toc-badge ${shapeCls}" data-drag-grip="1" title="按住序号拖动目录项" style="width:${ringPx}px;height:${ringPx}px;border:${borderPx}px solid ${tStyle.stroke};background:${tStyle.fill};color:${tStyle.num_color};font-size:${numPx}px">${escapeHtml(spec.num)}</span>
          <div class="rich-ed toc-txt" data-rich-field="toc_html:${spec.idx}" data-base-pt="${rect.font_pt || spec.fpt}" ${isPresent ? "" : 'contenteditable="true"'} data-placeholder="输入章节标题（按 Enter 新增下一项）" style="font-size:${pxF}px;text-align:${rect.align};color:${tStyle.text_color || "#18181B"}">${renderRichForStage(spec.html, spec.text, scalePx)}</div>
        </div>`,
      });
    })
    .join("");

  const g = !isPresent ? layout.ghostSlot : null;
  const ghostHtml = g
    ? (() => {
        const gRingPx = Math.max(20, Math.round((g.ringCm / SLIDE_H_CM) * stageH));
        const gF = Math.max(10.5, Math.round(13.5 * scalePx));
        return `<button type="button" class="toc-ghost" data-toc-ghost-add="1" title="点击新增第 ${g.nextNum} 项（或在任意目录按 Enter）" style="left:${g.x}%;top:${g.y}%;width:${g.w}%;height:${g.h}%">
          <span class="toc-ghost-ring" style="width:${gRingPx}px;height:${gRingPx}px;font-size:${Math.round(gRingPx * 0.54)}px">+</span>
          <span style="font-size:${gF}px;font-weight:600">点击新增第 ${g.nextNum} 项（或按 Enter）</span>
        </button>`;
      })()
    : "";

  return boxes + ghostHtml;
}

export function renderShellControlsHtml(s) {
  if (s.kind === "cover") {
    return `<div class="ed-row">
      <span class="ed-lbl">封面直接编辑</span>
      <label class="chk-mini"><input type="checkbox" id="chkCoverPresenter"${!s.hide_presenter ? " checked" : ""} /><span>显示汇报人</span></label>
      <label class="chk-mini"><input type="checkbox" id="chkCoverDate"${!s.hide_date ? " checked" : ""} /><span>显示日期</span></label>
      <span class="ed-hint">单击标题 / 汇报人 / 日期原地输入，未修改字体时 100% 保留母版原样式。</span>
      <span class="sp"></span>
      <button type="button" class="btn btn-xs" id="btnResetSlideOvs">还原母版原位与字号</button>
    </div>`;
  }
  if (s.kind === "toc") {
    const tl = computeTocLayout(s);
    const layMode = s.toc_layout || "auto";
    const ordMode = s.toc_order === "col" ? "col" : "row";
    return `<div class="ed-row">
      <span class="ed-lbl">目录排布</span>
      <div class="seg-row">
        <button type="button" class="pill-btn${layMode === "auto" ? " active" : ""}" data-toc-lay="auto">自动适配</button>
        <button type="button" class="pill-btn${layMode === "single" ? " active" : ""}" data-toc-lay="single">单列 1×${tl.count}</button>
        <button type="button" class="pill-btn${layMode === "double" ? " active" : ""}" data-toc-lay="double">双列 ${Math.ceil(tl.count / 2)}×2</button>
      </div>
      ${
        tl.effMode === "double"
          ? `<span class="ed-lbl">排序</span>
             <div class="seg-row">
               <button type="button" class="pill-btn${ordMode === "row" ? " active" : ""}" data-toc-ord="row">横排 01→02</button>
               <button type="button" class="pill-btn${ordMode === "col" ? " active" : ""}" data-toc-ord="col">纵排 01↓02</button>
             </div>`
          : ""
      }
      <button type="button" class="btn btn-xs btn-pri" id="btnTocAdd"${tl.count >= 8 ? " disabled" : ""}>+ 新增目录项 (${tl.count}/8)</button>
      <span class="sp"></span>
      <button type="button" class="btn btn-xs" id="btnTocSyncSlides">按正文标题同步</button>
      <button type="button" class="btn btn-xs" id="btnResetSlideOvs">还原对齐</button>
    </div>
    <div class="ed-hint">快捷技巧：编辑任意目录按 <b>Enter</b> 立即长出下一项，空项按 <b>Backspace</b> 收起；复制多行大纲 <b>Ctrl+V</b> 自动洗掉旧编号并拆为独立原版目录项。</div>`;
  }
  return `<div class="ed-row">
    <span class="ed-lbl">封底页</span>
    <span class="ed-hint">100% 原样搬运企业母版的「末尾幻灯片」，导出时零修改、零破坏、字节级保真。</span>
  </div>`;
}
