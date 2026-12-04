/** LAYER 3: Progressive Context-Sensitive WPS Format Ribbon (L0 Page Bar -> L1 Element/Column/Attachment Bar). */
import { $, escapeHtml } from "../core/events.js";
import { RICH_SWATCHES } from "../core/rich-text.js";
import { activeSlide, findExtraTextbox, findFreeImage, state } from "../core/store.js";
import { ATT_LABELS, ATT_SIDE_POSITIONS } from "../slides/data-attachments.js";
import { hasColView } from "../slides/data-col-view.js";
import { DATA_STYLES, analyzeDataProfile, detectKeyCol, rankStylesForProfile } from "../slides/data-profile.js";
import { getActiveDataBlock, getSlideBlocks, isMultiBlockSlide, resolveSplitLayout } from "../slides/multi-block.js";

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
      label: isMultiBlockSlide(s) ? `数据块 #${(Number(state.activeSubBlockIdx) || 0) + 1}` : "主数据区",
      font_pt: Number(blk?.table_font_pt) || 12,
      align: blk?.table_align || "auto",
      hasAnnot: (s.annot_dock || "bottom") !== "none",
      frameless: Boolean(blk?.hide_frame),
    };
  }
  if (bid.startsWith("card_") && s.kind === "photo_report") {
    const idx = Number(bid.slice(5));
    const it = s.layout === "photo_before_after" ? s.items?.[0] : s.items?.[idx];
    const ov = s.box_overrides?.[bid] || {};
    return {
      kind: "photo_card",
      label: s.layout === "photo_before_after" ? (idx === 0 ? "改善前照片" : "改善后照片") : `照片卡 ${idx + 1}`,
      cardIdx: idx,
      item: it || {},
      fit: it?.photo_fit || s.photo_fit || "stretch",
      hideHeader: Boolean(it?.hide_card_header),
      frameless: Boolean(ov.frameless),
      font_pt: Number(ov.font_pt || s.card_font_pt || 12),
    };
  }
  if (bid.startsWith("etb:")) {
    const tb = findExtraTextbox(s, bid.slice(4));
    if (!tb) return null;
    const isAnnot = tb.id === "data_annot" || tb.role === "data_annot";
    return {
      kind: "etb",
      label: isAnnot ? "核心解读框" : "自由文本框",
      isDataAnnot: isAnnot,
      font_pt: Number(tb.font_pt) || 13,
      align: tb.align || "left",
      valign: tb.valign || "top",
      style: tb.frameless ? "transparent" : tb.style || "card",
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
      frameless: im.show_border === false || Boolean(im.frameless),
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
      ? state.templateSlots?.cover?.[bid]?.font_pt || (bid === "title" ? 44 : 18)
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

function _renderDataL0PageRibbon(s) {
  const blocks = getSlideBlocks(s);
  const hasData = blocks.some((b) => Array.isArray(b.headers) && b.headers.length > 0);
  if (!hasData) {
    return `<span class="rib-badge is-idle">数据页</span>
      <span class="rib-idle-txt">在下方画布选择 8×8 表格、直接 <b>Ctrl+V</b> 粘贴 Excel 数据，或一键载入示例数据集（自动匹配最佳商务风格）</span>`;
  }

  const blk = getActiveDataBlock(s);
  const curStyle = DATA_STYLES.find((x) => x.id === (blk?.variant || "tbl_three_line")) || DATA_STYLES[0];
  const isMulti = isMultiBlockSlide(s);
  const curLay = isMulti ? resolveSplitLayout(s, blocks.length) : "single";
  const dock = s.annot_dock || "bottom";

  let ddMenu = "";
  if (state.l0StyleMenuOpen) {
    const prof = analyzeDataProfile(blk.headers || [], blk.rows || [], blk);
    const { ranked } = rankStylesForProfile(prof);
    const topItems = ranked
      .map((id, i) => {
        const st = DATA_STYLES.find((x) => x.id === id);
        if (!st) return "";
        return `<button type="button" class="rib-dd-item${st.id === curStyle.id ? " active" : ""}" data-rib-act="ds_pick_style" data-val="${st.id}">
          <span class="gal-code">${st.code}</span>
          <span>${escapeHtml(st.name)}</span>
          ${i === 0 ? '<span class="gal-best-pill" style="margin-left:auto">★推荐</span>' : ""}
        </button>`;
      })
      .join("");
    ddMenu = `<div class="rib-dd-menu">
      <div class="rib-dd-hd">基于当前数据智能推荐</div>
      ${topItems}
      <div class="rib-dd-sep"></div>
      <button type="button" class="rib-dd-item" data-rib-act="ds_open_gallery">浏览全部 22 套风格 ▸</button>
    </div>`;
  }

  return `
    <span class="rib-dd-wrap">
      <button type="button" class="rib-btn on" data-rib-act="ds_toggle_style_menu" title="快速切换推荐风格或展开右侧 22 套风格库">
        样式：${curStyle.code} ${escapeHtml(curStyle.name)} ▾
      </button>
      ${ddMenu}
    </span>
    <span class="rib-sep"></span>
    <span class="rib-grp">
      <span class="muted-xs" style="padding:0 2px">排布</span>
      ${[
        ["single", "单表"],
        ["split_h", "左右"],
        ["stack_v", "上下"],
        ["row_3", "三并排"],
        ["grid_4", "四宫格"],
      ]
        .map(
          ([k, l]) =>
            `<button type="button" class="rib-btn${curLay === k ? " on" : ""}" data-rib-act="ds_set_layout" data-val="${k}">${l}</button>`
        )
        .join("")}
      ${blocks.length < 4 ? `<button type="button" class="rib-btn" data-rib-act="ds_add_sub" title="同页新增一个并行数据块">+加表</button>` : ""}
      ${isMulti ? `<button type="button" class="rib-btn" data-rib-act="ds_split_back" title="将多表无损拆回独立数据页">拆回独立页</button>` : ""}
    </span>
    <span class="rib-sep"></span>
    <span class="rib-grp" title="${s._auto_hid_annot ? "当前款式/挂件已自带说明栏，已自动收起底部解读框；点击「底/右/顶」可手动恢复" : "控制整页通用数据解读框位置"}">
      <span class="muted-xs" style="padding:0 2px">解读框${s._auto_hid_annot ? "(内置)" : ""}</span>
      ${[
        ["bottom", "底"],
        ["right", "右"],
        ["top", "顶"],
        ["none", "无"],
      ]
        .map(
          ([d, l]) =>
            `<button type="button" class="rib-btn${dock === d ? " on" : ""}" data-rib-act="ds_annot_dock" data-val="${d}">${l}</button>`
        )
        .join("")}
    </span>
    <span class="rib-sep"></span>
    <span class="rib-grp">
      <button type="button" class="rib-btn${state.dataDrawerOpen ? " on" : ""}" data-rib-act="ds_drawer">✎ 改数浮层</button>
      <button type="button" class="rib-btn" data-rib-act="ds_paste_excel" title="直接读取剪贴板粘贴 Excel / TSV 数据">贴Excel</button>
      <button type="button" class="rib-btn" data-rib-act="ds_repull">↻ 数据源</button>
    </span>`;
}

function _renderDataColRibbon(s) {
  const isMulti = isMultiBlockSlide(s);
  const bi = isMulti ? Math.max(0, Number(state.activeSubBlockIdx) || 0) : 0;
  const sel = state.selDataCol;
  const blk = getSlideBlocks(s)[sel.blockIdx ?? bi];
  if (!blk || !Array.isArray(blk.headers) || blk.headers[sel.rawCol] === undefined) return null;

  const ci = sel.rawCol;
  const colName = blk.headers[ci] || `列 ${ci + 1}`;
  const keyCol = detectKeyCol(blk.headers, blk.rows || [], blk);
  const isFocus = ci >= 1 && ci === keyCol;
  const curSort = blk.sort && Number(blk.sort.col) === ci ? blk.sort.dir : "none";
  const curAlign = (blk.col_align && blk.col_align[String(ci)]) || "";
  const numFmt = blk.num_format || "auto";
  const hidCnt = (blk.hidden_cols || []).length;
  const canHide = ci >= 1 && blk.headers.length - hidCnt > 2;

  return `
    <span class="rib-badge">⠿ 列：${escapeHtml(colName)}</span>
    <span class="rib-sep"></span>
    ${
      ci >= 1
        ? `<button type="button" class="rib-btn${isFocus ? " on" : ""}" data-rib-act="col_focus" title="将该列指定为核心高亮/排名计算列">★ 聚焦列</button>`
        : ""
    }
    <span class="rib-grp">
      <button type="button" class="rib-btn${curSort === "desc" ? " on" : ""}" data-rib-act="col_sort" data-val="desc" title="按此列降序排列（合计/均值行自动置底锁定）">降序 ↓</button>
      <button type="button" class="rib-btn${curSort === "asc" ? " on" : ""}" data-rib-act="col_sort" data-val="asc" title="按此列升序排列（合计/均值行自动置底锁定）">升序 ↑</button>
      ${curSort !== "none" ? `<button type="button" class="rib-btn" data-rib-act="col_sort" data-val="none">原序</button>` : ""}
    </span>
    ${canHide ? `<button type="button" class="rib-btn" data-rib-act="col_hide" title="仅在视图中隐藏此列，底层原始数据 100% 保留">隐藏此列</button>` : ""}
    <span class="rib-sep"></span>
    <span class="rib-grp">
      ${[
        ["", "自动"],
        ["left", "左"],
        ["center", "中"],
        ["right", "右"],
      ]
        .map(
          ([a, l]) =>
            `<button type="button" class="rib-btn${curAlign === a ? " on" : ""}" data-rib-act="col_align" data-val="${a}">${l}</button>`
        )
        .join("")}
    </span>
    <span class="rib-sep"></span>
    <span class="rib-grp">
      ${[
        ["auto", "原样"],
        ["int", "整数"],
        ["1dp", "1位"],
        ["pct", "%"],
      ]
        .map(
          ([f, l]) =>
            `<button type="button" class="rib-btn${numFmt === f ? " on" : ""}" data-rib-act="col_numfmt" data-val="${f}">${l}</button>`
        )
        .join("")}
    </span>
    ${hasColView(blk) ? `<button type="button" class="rib-btn" data-rib-act="col_reset">重置列视图</button>` : ""}
    <span class="sp"></span>
    <button type="button" class="rib-btn" data-rib-act="col_clear_sel">返回整表</button>`;
}

function _renderDataAttRibbon(s) {
  const sel = state.selAtt;
  const blk = getSlideBlocks(s)[sel.blockIdx ?? 0];
  if (!blk) return null;
  const type = sel.type;
  const att = blk.attachments || blk.att || {};
  const canFlipSide = type === "side" || type === "points";
  const canFlipAlert = type === "alert";

  const curSidePos = att.side_pos || "auto";
  return `
    <span class="rib-badge">⠿ 挂件：${escapeHtml(ATT_LABELS[type] || type)}</span>
    <span class="rib-sep"></span>
    ${
      canFlipSide
        ? `<span class="rib-grp" title="自由选择说明栏停靠方向（自动模式按内容宽度智能避挤）">
            <span class="muted-xs" style="padding:0 2px">位置</span>
            ${ATT_SIDE_POSITIONS.map(
              ([k, l]) =>
                `<button type="button" class="rib-btn${curSidePos === k ? " on" : ""}" data-rib-act="att_set_side_pos" data-val="${k}">${l}</button>`
            ).join("")}
          </span>`
        : ""
    }
    ${
      canFlipAlert
        ? `<button type="button" class="rib-btn" data-rib-act="att_flip">位置：${att.alert_pos === "top" ? "顶部" : "底部"} ⇅ 切换</button>`
        : ""
    }
    <button type="button" class="rib-btn" data-rib-act="ds_open_gallery">编辑挂件文案 ▸</button>
    <button type="button" class="rib-btn is-danger" data-rib-act="att_hide" title="快捷键 Delete 也可隐藏">隐藏此挂件</button>
    <span class="sp"></span>
    <button type="button" class="rib-btn" data-rib-act="att_clear_sel">返回整表</button>`;
}

export function renderWpsRibbon() {
  const bar = $("wpsRibbon");
  if (!bar) return;
  const s = activeSlide();
  const bid = state.selBoxId;

  // Data Studio L1 Priority: Selected Universal Attachment or Selected Column
  if (s?.kind === "data_sheet") {
    if (state.selAtt) {
      const html = _renderDataAttRibbon(s);
      if (html) {
        bar.classList.add("is-active");
        bar.innerHTML = html;
        return;
      }
    }
    if (state.selDataCol) {
      const html = _renderDataColRibbon(s);
      if (html) {
        bar.classList.add("is-active");
        bar.innerHTML = html;
        return;
      }
    }
  }

  const meta = _currentBoxMeta(s, bid);

  if (!s || s.kind === "ending" || !meta) {
    if (s?.kind === "data_sheet") {
      bar.classList.remove("is-active");
      bar.innerHTML = _renderDataL0PageRibbon(s);
      return;
    }
    bar.classList.remove("is-active");
    bar.innerHTML = `<span class="rib-badge is-idle">WPS 格式条</span>
      <span class="rib-idle-txt">${
        s?.kind === "ending"
          ? "封底页：100% 原样搬运母版末尾页，纯静态保护，无需编辑"
          : s?.kind === "photo_report"
            ? "点击照片卡调出圈画标注/纯图/无外框工具，双击任意照片直接打开红框与箭头圈画标注器"
            : "点击画布中任意文字或图片即可在此使用完整排版工具（加粗 / 斜体 / 下划线 / 荧光高亮 / 对齐 / 列表 / 缩放）"
      }</span>`;
    return;
  }

  bar.classList.add("is-active");

  // 1. Data Main Block Ribbon (L1 Whole Block / Sub-Block)
  if (meta.kind === "data_main") {
    const isMulti = isMultiBlockSlide(s);
    const blocks = getSlideBlocks(s);
    const actIdx = Math.max(0, Number(state.activeSubBlockIdx) || 0);
    const multiSubOps = isMulti
      ? `<span class="rib-sep"></span>
         <span class="rib-grp">
           ${blocks
             .map(
               (_, i) =>
                 `<button type="button" class="rib-btn${i === actIdx ? " on" : ""}" data-rib-act="ds_sel_sub" data-val="${i}">#${i + 1}</button>`
             )
             .join("")}
           <button type="button" class="rib-btn" data-rib-act="ds_sub_prev" title="前移当前子块">←</button>
           <button type="button" class="rib-btn" data-rib-act="ds_sub_next" title="后移当前子块">→</button>
           <button type="button" class="rib-btn is-danger" data-rib-act="ds_sub_del" title="移除当前子数据块">删此块</button>
         </span>`
      : "";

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
      <button type="button" class="rib-btn${meta.frameless ? " on" : ""}" data-rib-act="ds_toggle_frame">无外框</button>
      <button type="button" class="rib-btn" data-rib-act="ds_drawer">✎ 改数浮层</button>
      <button type="button" class="rib-btn" data-rib-act="ds_toggle_annot">${meta.hasAnnot ? "去解读框" : "+ 加解读框"}</button>
      ${multiSubOps}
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
      <button type="button" class="rib-btn${meta.frameless ? " on" : ""}" data-rib-act="ph_toggle_frame" title="去除单张卡片外框与浅底">无外框</button>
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

  // 3. FreeCanvas Image Ribbon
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
      <span class="rib-sep"></span>
      <button type="button" class="rib-btn${meta.frameless ? " on" : ""}" data-rib-act="fimg_toggle_border" title="去除图片边框与阴影">无边框</button>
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
         <button type="button" class="rib-btn" data-rib-act="etb_style" title="切换框体风格（含无边框透明纯字）">${STYLE_LABELS[meta.style] || "白底细框"}</button>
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
