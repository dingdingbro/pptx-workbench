/** LAYER 3: WPS-Style Fixed Docked Top Format Ribbon (zero canvas obstruction across all 3 cabins). */
import { $, escapeHtml } from "../core/events.js";
import { RICH_SWATCHES } from "../core/rich-text.js";
import { activeSlide, findExtraTextbox, findFreeImage, state } from "../core/store.js";
import { getActiveDataBlock } from "../slides/multi-block.js";

const STYLE_LABELS = {
  card: "白底细框",
  tint: "主题浅底",
  accent_bar: "左竖条白卡",
  transparent: "透明纯字",
};

const FIT_LABELS = {
  stretch: "铺满框体",
  contain: "完整原比",
  cover: "居中裁切",
};

function _currentBoxMeta(s, bid) {
  if (!s || !bid) return null;
  if (bid === "main_block" && s.kind === "data_sheet") {
    const blk = getActiveDataBlock(s);
    return {
      kind: "data_main",
      label: "主数据区",
      font_pt: Number(blk?.table_font_pt) || 12,
      align: blk?.table_align || "auto",
      hasAnnot: (s.annot_dock || "bottom") !== "none",
    };
  }
  if (bid.startsWith("card_") && s.kind === "photo_report") {
    const idx = Number(bid.slice(5));
    const it = s.layout === "photo_before_after" ? s.items?.[0] : s.items?.[idx];
    return {
      kind: "photo_card",
      label: s.layout === "photo_before_after" ? (idx === 0 ? "改善前照片" : "改善后照片") : `照片卡 ${idx + 1}`,
      cardIdx: idx,
      item: it || {},
      fit: it?.photo_fit || s.photo_fit || "stretch",
      hideHeader: Boolean(it?.hide_card_header),
      font_pt: Number(s.box_overrides?.[bid]?.font_pt || s.card_font_pt || 12),
    };
  }
  if (bid.startsWith("etb:")) {
    const tb = findExtraTextbox(s, bid.slice(4));
    if (!tb) return null;
    return {
      kind: "etb",
      label: tb.id === "data_annot" ? "核心解读框" : "自由文本框",
      isDataAnnot: tb.id === "data_annot",
      font_pt: Number(tb.font_pt) || 13,
      align: tb.align || "left",
      valign: tb.valign || "top",
      style: tb.style || "card",
      obj: tb,
    };
  }
  if (bid.startsWith("fimg:")) {
    const im = findFreeImage(s, bid.slice(5));
    if (!im) return null;
    return {
      kind: "fimg",
      label: "自由配图",
      fit: im.fit || "contain",
      obj: im,
    };
  }
  const ov = s.box_overrides?.[bid] || {};
  if (bid.startsWith("toc_")) {
    const idx = Number(bid.slice(4));
    return {
      kind: "toc",
      label: `目录 0${idx + 1}`,
      tocIdx: idx,
      font_pt: ov.font_pt || 26,
      align: ov.align || "left",
      valign: "middle",
    };
  }
  const defPt =
    s.kind === "cover"
      ? (state.templateSlots?.cover?.[bid]?.font_pt || (bid === "title" ? 44 : 18))
      : bid === "title"
        ? 24
        : 13;
  const lblMap = {
    title: s.kind === "cover" ? "封面标题" : "页面标题",
    presenter: "汇报人",
    date: "日期",
    subtitle: "二级说明",
    detail_0: "深度说明卡",
    ba_summary: "对比总结栏",
    theme_box: "顶部主题总结",
  };
  return {
    kind: "text",
    label: lblMap[bid] || bid,
    font_pt: ov.font_pt || defPt,
    align: ov.align || (s.kind === "cover" ? state.templateSlots?.cover?.[bid]?.align || "left" : "left"),
    valign: ov.valign || "middle",
  };
}

export function renderWpsRibbon() {
  const bar = $("wpsRibbon");
  if (!bar) return;
  const s = activeSlide();
  const bid = state.selBoxId;
  const meta = _currentBoxMeta(s, bid);

  if (!s || s.kind === "ending" || !meta) {
    bar.classList.remove("is-active");
    bar.innerHTML = `<span class="rib-badge is-idle">WPS 格式条</span>
      <span class="rib-idle-txt">${
        s?.kind === "ending"
          ? "封底页：100% 原样搬运母版末尾页，纯静态保护，无需编辑"
          : s?.kind === "data_sheet"
            ? "点击表格单元格原地改数，点击数据框边框/⠿使用字号/对齐/增删行列工具，或悬停右侧 16 套商务风格实时预演"
            : s?.kind === "photo_report"
              ? "点击照片卡调出圈画标注/纯图切换/适配工具，双击任意照片直接打开红框与箭头圈画标注器"
              : "点击画布中任意文字或图片即可在此使用完整排版工具（加粗 / 斜体 / 下划线 / 荧光高亮 / 对齐 / 列表 / 缩放）"
      }</span>`;
    return;
  }

  bar.classList.add("is-active");

  // 1. Data Main Block Ribbon
  if (meta.kind === "data_main") {
    bar.innerHTML = `
      <span class="rib-badge">⠿ ${escapeHtml(meta.label)}</span>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        <button type="button" class="rib-btn" data-rib-act="ds_font_dec" title="缩小表格字号 (8~20pt)">A-</button>
        <span class="rib-pt">${Math.round(meta.font_pt)}pt</span>
        <button type="button" class="rib-btn" data-rib-act="ds_font_inc" title="放大表格字号 (8~20pt)">A+</button>
      </span>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        ${[
          ["auto", "智能"],
          ["left", "左"],
          ["center", "中"],
          ["right", "右"],
        ]
          .map(
            ([a, l]) =>
              `<button type="button" class="rib-btn${meta.align === a ? " on" : ""}" data-rib-act="ds_align" data-val="${a}">${l}</button>`
          )
          .join("")}
      </span>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        <button type="button" class="rib-btn" data-rib-act="ds_add_row">+行</button>
        <button type="button" class="rib-btn" data-rib-act="ds_del_row">-行</button>
        <button type="button" class="rib-btn" data-rib-act="ds_add_col">+列</button>
        <button type="button" class="rib-btn" data-rib-act="ds_del_col">-列</button>
      </span>
      <span class="rib-sep"></span>
      <button type="button" class="rib-btn" data-rib-act="ds_drawer">✎ 改数浮层</button>
      <button type="button" class="rib-btn" data-rib-act="ds_repull">↻ 重拉数据</button>
      <button type="button" class="rib-btn" data-rib-act="ds_toggle_annot">${meta.hasAnnot ? "去解读框" : "+ 加解读框"}</button>
      <button type="button" class="rib-btn" data-rib-act="reset_box">还原</button>`;
    return;
  }

  // 2. Photo Card Ribbon
  if (meta.kind === "photo_card") {
    bar.innerHTML = `
      <span class="rib-badge">⠿ ${escapeHtml(meta.label)}</span>
      <span class="rib-sep"></span>
      <button type="button" class="rib-btn on" data-rib-act="ph_annotate" title="打开纯前端 Canvas 红框/双描边箭头圈画器">✎ 圈画标注</button>
      <button type="button" class="rib-btn" data-rib-act="ph_replace_img">换图</button>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        ${["stretch", "contain", "cover"]
          .map(
            (m) =>
              `<button type="button" class="rib-btn${meta.fit === m ? " on" : ""}" data-rib-act="ph_fit" data-val="${m}">${FIT_LABELS[m]}</button>`
          )
          .join("")}
      </span>
      <span class="rib-sep"></span>
      <button type="button" class="rib-btn${meta.hideHeader ? " on" : ""}" data-rib-act="ph_toggle_hdr" title="纯图模式：隐藏卡片顶部标题栏释放最大照片视野">${meta.hideHeader ? "显标题" : "隐标题(纯图)"}</button>
      <button type="button" class="rib-btn" data-rib-act="ph_add_detail">+ 下方加详解</button>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        <button type="button" class="rib-btn" data-rib-act="font_dec">A-</button>
        <span class="rib-pt">${Math.round(meta.font_pt)}pt</span>
        <button type="button" class="rib-btn" data-rib-act="font_inc">A+</button>
      </span>
      <button type="button" class="rib-btn" data-rib-act="reset_box">还原</button>`;
    return;
  }

  // 3. FreeCanvas Image Ribbon (with Canvas Photo Annotator!)
  if (meta.kind === "fimg") {
    const curFit = meta.fit;
    bar.innerHTML = `
      <span class="rib-badge">⠿ ${escapeHtml(meta.label)}</span>
      <span class="rib-sep"></span>
      <button type="button" class="rib-btn on" data-rib-act="fimg_annotate" title="打开纯前端 Canvas 红框/箭头圈画标注器">✎ 圈画标注</button>
      <span class="rib-sep"></span>
      <span class="rib-grp">
        ${["stretch", "contain", "cover"]
          .map(
            (m) =>
              `<button type="button" class="rib-btn${curFit === m ? " on" : ""}" data-rib-act="fimg_fit" data-val="${m}">${FIT_LABELS[m]}</button>`
          )
          .join("")}
      </span>
      <span class="sp"></span>
      <button type="button" class="rib-btn is-danger" data-rib-act="fimg_del">删除配图</button>`;
    return;
  }

  // 4. Rich Text / TOC / Extra Textbox Ribbon
  const swatches = RICH_SWATCHES.map(
    ([hex, nm]) =>
      `<button type="button" class="rib-dot" data-rib-color="${hex}" title="改色：${nm}" style="background:${hex}"></button>`
  ).join("");

  const alignBtns = [
    ["left", "左"],
    ["center", "中"],
    ["right", "右"],
  ]
    .map(
      ([a, lbl]) =>
        `<button type="button" class="rib-btn${meta.align === a ? " on" : ""}" data-rib-act="align" data-val="${a}" title="水平对齐：${lbl}">${lbl}</button>`
    )
    .join("");

  const valignBtns =
    meta.kind === "etb"
      ? `<span class="rib-sep"></span><span class="rib-grp">${[
          ["top", "顶"],
          ["middle", "垂中"],
          ["bottom", "底"],
        ]
          .map(
            ([v, lbl]) =>
              `<button type="button" class="rib-btn${meta.valign === v ? " on" : ""}" data-rib-act="valign" data-val="${v}" title="垂直对齐：${lbl}">${lbl}</button>`
          )
          .join("")}</span>`
      : "";

  const extraOps =
    meta.kind === "etb"
      ? `<span class="rib-sep"></span>
         <button type="button" class="rib-btn" data-rib-act="etb_style" title="切换框体风格">${STYLE_LABELS[meta.style] || "白底细框"}</button>
         ${meta.isDataAnnot ? `<button type="button" class="rib-btn is-danger" data-rib-act="ds_toggle_annot">去解读框</button>` : `<button type="button" class="rib-btn" data-rib-act="etb_dup" title="复制文本框">复制</button><button type="button" class="rib-btn is-danger" data-rib-act="etb_del" title="删除文本框">删除</button>`}`
      : meta.kind === "toc"
        ? `<span class="rib-sep"></span>
           <button type="button" class="rib-btn" data-rib-act="toc_prev" title="前移一项">←</button>
           <button type="button" class="rib-btn" data-rib-act="toc_next" title="后移一项">→</button>
           <button type="button" class="rib-btn is-danger" data-rib-act="toc_del" title="删除此目录项">删此项</button>
           <button type="button" class="rib-btn" data-rib-act="reset_box" title="还原对齐">还原</button>`
        : `<span class="rib-sep"></span>
           <button type="button" class="rib-btn" data-rib-act="reset_box" title="还原位置与原字号">还原</button>`;

  bar.innerHTML = `
    <span class="rib-badge">⠿ ${escapeHtml(meta.label)}</span>
    <span class="rib-sep"></span>
    <span class="rib-grp">
      <button type="button" class="rib-btn" data-rib-act="font_dec" title="缩小选中文字（未选则缩整框）">A-</button>
      <span class="rib-pt">${Math.round(meta.font_pt)}pt</span>
      <button type="button" class="rib-btn" data-rib-act="font_inc" title="放大选中文字（未选则放整框）">A+</button>
    </span>
    <span class="rib-sep"></span>
    <span class="rib-grp">
      <button type="button" class="rib-btn" data-rib-act="bold" title="加粗 (Ctrl/Cmd+B)"><b>B</b></button>
      <button type="button" class="rib-btn" data-rib-act="italic" title="斜体 (Ctrl/Cmd+I)"><i>I</i></button>
      <button type="button" class="rib-btn" data-rib-act="underline" title="下划线 (Ctrl/Cmd+U)"><u>U</u></button>
      <button type="button" class="rib-btn" data-rib-act="highlight" title="循环荧光高亮底色（导出原生 OOXML highlight）">萤</button>
    </span>
    <span class="rib-sep"></span>
    <span class="rib-dots">${swatches}<label class="rib-pick" title="自定义文字颜色"><input type="color" id="inpRibCustomColor" value="#2563EB" /></label></span>
    <span class="rib-sep"></span>
    <span class="rib-grp">${alignBtns}</span>
    ${valignBtns}
    <span class="rib-sep"></span>
    <span class="rib-grp">
      <button type="button" class="rib-btn" data-rib-act="list_bullet" title="切换项目符号">• 列表</button>
      <button type="button" class="rib-btn" data-rib-act="list_number" title="切换自动编号">1. 编号</button>
      <button type="button" class="rib-btn" data-rib-act="clear_fmt" title="清除局部颜色/字号/高亮格式">清格式</button>
    </span>
    ${extraOps}
  `;
}
