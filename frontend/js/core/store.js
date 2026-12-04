/** Central reactive workbench store with 50-step Undo/Redo history & 3-Cabin starter deck factory. */
import { emit, uid } from "./events.js";
import { DEFAULT_TYPOGRAPHY } from "./typography.js";

const MAX_HISTORY = 50;

export const state = {
  appConfig: null,
  templates: [],
  templateId: "",
  templateSlots: null,
  templateDerivedTheme: null,

  mode: "shell",            // "shell" | "data" | "photo"
  draftsMeta: [],           // [{ id, title, updated_at, template_id }]
  activeDraftId: "",
  draft: null,
  activeSlideId: "",
  selBoxId: null,
  editBoxId: null,
  dirty: false,

  // Data Studio & Photo Studio live UI states
  previewStyle: null,       // Temporary hover-preview style ID (zero draft mutation)
  galleryCat: "all",        // "all" | "table" | "kpi" | "progress" | "chart"
  activeSubBlockIdx: 0,
  selDataCol: null,         // { blockIdx, rawCol } when a table column is selected
  selAtt: null,             // { blockIdx, type: "kpi"|"side"|"points"|"alert" } when universal attachment selected
  propsDrawerOpen: false,   // Overlay state on narrow screens (< 1280px)
  l0StyleMenuOpen: false,   // L0 quick style dropdown open flag
  unfitFoldOpen: false,     // Whether unfit styles accordion is expanded
  editingCellFrozenMap: null, // Frozen rowMap during inline cell focus to prevent mid-typing sort jumps
  dataDrawerOpen: false,
  photoLinkage: true,       // [✓] 同行详解与照片统一联动
  sampleDatasets: null,
  pendingPhotoSlot: null,   // { cardIdx, slotKey } when user clicks an empty photo card

  localImages: [],          // [{ id, name, dataUrl }]
  savedRangeRef: { current: null },

  // 50-step Undo/Redo stack
  history: [],
  historyIdx: -1,
};

export function slideMode(s) {
  if (!s) return "shell";
  if (s.kind === "cover" || s.kind === "toc" || s.kind === "ending" || s.kind === "free_canvas") return "shell";
  if (s.kind === "photo_report") return "photo";
  return "data";
}

export function buildFreeCanvasPreset(preset = "summary") {
  if (preset === "section") {
    return {
      free_preset: "section",
      hide_header: true,
      title: "章节过渡",
      subtitle: "",
      free_images: [],
      extra_textboxes: [
        {
          id: uid("etb"),
          x: 10.0, y: 24.0, w: 22.0, h: 15.0,
          title: "", text: "01",
          font_pt: 52, bold: true, align: "left", valign: "middle", style: "transparent",
        },
        {
          id: uid("etb"),
          x: 10.0, y: 47.0, w: 74.0, h: 16.0,
          title: "", text: "核心经营与运营复盘",
          font_pt: 36, bold: true, align: "left", valign: "middle", style: "transparent",
        },
        {
          id: uid("etb"),
          x: 10.0, y: 63.0, w: 68.0, h: 11.0,
          title: "", text: "点击直接修改章节副标题或核心导语（支持局部改色与字号调节）",
          font_pt: 16, bold: false, align: "left", valign: "top", style: "transparent",
        },
      ],
    };
  }
  if (preset === "blank") {
    return {
      free_preset: "blank",
      hide_header: false,
      title: "自由图文白板",
      subtitle: "支持随时插入多个自由文本框（最高 64pt）或直接 Ctrl+V 粘贴配图",
      free_images: [],
      extra_textboxes: [
        {
          id: uid("etb"),
          x: 4.0, y: 21.0, w: 45.0, h: 66.0,
          title: "核心要点说明：",
          text: "• 单击此处直接输入正文内容\n• 支持上方 WPS 格式条加粗、斜体、下划线、荧光高亮与编号\n• 也可按 Ctrl+V 直接在画布粘贴截图配图并圈画标注",
          font_pt: 14, bold: false, align: "left", valign: "top", style: "accent_bar",
        },
      ],
    };
  }
  return {
    free_preset: "summary",
    hide_header: false,
    title: "本阶段工作总结与下阶段计划",
    subtitle: "聚焦关键交付里程碑，明确责任分工与闭环时间节点",
    free_images: [],
    extra_textboxes: [
      {
        id: uid("etb"),
        x: 3.8, y: 20.5, w: 44.8, h: 69.0,
        title: "一、本阶段核心工作总结",
        text: "1. 重点目标达成：核心交付指标稳步提升，标准化模板全面落地。\n2. 流程效率优化：跨团队数据统计与周月报输出耗时大幅压降。\n3. 遗留风险治理：完成重点瓶颈项闭环复盘，建立常态化追踪机制。",
        font_pt: 13.5, bold: false, align: "left", valign: "top", style: "accent_bar",
      },
      {
        id: uid("etb"),
        x: 51.4, y: 20.5, w: 44.8, h: 69.0,
        title: "二、下阶段重点行动计划",
        text: "1. 深化数据联动：接入业务系统实时数据源，提升周报分析时效。\n2. 推进标杆复制：整理优秀交付现场案例，在全团队推广标准化作业。\n3. 关键节点管控：聚焦季度末交付峰值，提前做好资源排期与预案。",
        font_pt: 13.5, bold: false, align: "left", valign: "top", style: "tint",
      },
    ],
  };
}

export function createFreeCanvasSlide(preset = "summary") {
  return Object.assign(
    {
      id: uid("sl"),
      kind: "free_canvas",
      box_overrides: {},
    },
    buildFreeCanvasPreset(preset)
  );
}

export function createBlankDataSlide(prefill = null) {
  const hasPrefill = Boolean(prefill && Array.isArray(prefill.headers) && prefill.headers.length);
  return {
    id: uid("sl"),
    kind: "data_sheet",
    title: prefill?.title || "新建数据页",
    subtitle: prefill?.subtitle || "",
    variant: prefill?.variant || "tbl_three_line",
    headers: hasPrefill ? JSON.parse(JSON.stringify(prefill.headers)) : [],
    rows: hasPrefill ? JSON.parse(JSON.stringify(prefill.rows || [])) : [],
    summary_mode: prefill?.summary_mode || "none",
    target_value: prefill?.target_value ?? 90,
    table_align: "auto",
    annot_dock: "bottom",
    auto_avoid: true,
    box_overrides: {},
    extra_textboxes: [
      {
        id: "data_annot",
        x: 3.8, y: 76.2, w: 92.4, h: 16.5,
        title: "核心数据解读：",
        text: prefill?.annotText || "点击此处直接补充关键结论与改善行动（若本页只需纯图表，可点击右侧「解读框：无」一键移除释放空间）。",
        font_pt: 12.5, align: "left", valign: "top", style: "accent_bar",
      },
    ],
  };
}

export function createBlankPhotoSlide(layout = "photo_theme_2") {
  return {
    id: uid("sl"),
    kind: "photo_report",
    layout,
    title: "现场图文实拍复盘",
    subtitle: "支持 5 套自动版式、Ctrl+V 粘贴截图与纯前端红框/箭头圈画标注",
    theme_text: "本页聚焦关键现场节点复盘：点击照片空位即可上传或直接 Ctrl+V 粘贴截图，双击照片即可进入圈画标注。",
    photo_fit: "stretch",
    card_gap_cm: 0.56,
    card_font_pt: 12,
    items: [
      {
        id: uid("ph"),
        tag: "点位 01",
        subtitle: "标准化示范区",
        summary: "物料定置定位清晰，现场标识可视化达成",
        action: "沉淀为班组标准作业图例",
        before_photo: "",
        after_photo: "",
        local_photo: "",
        photo_slot: "before",
        hide_card_header: false,
      },
      {
        id: uid("ph"),
        tag: "点位 02",
        subtitle: "待优化跟踪项",
        summary: "通道转角标识略有磨损，需安排补漆更新",
        action: "本周五前完成翻新并复拍闭环",
        before_photo: "",
        after_photo: "",
        local_photo: "",
        photo_slot: "before",
        hide_card_header: false,
      },
    ],
    box_overrides: {},
    extra_textboxes: [],
  };
}

export function makeStarterDraft(templateId, title = "") {
  const now = new Date();
  const ym = `${now.getFullYear()}年${now.getMonth() + 1}月`;
  const dateStr = now.toISOString().slice(0, 10);
  const deckTitle = title || `${ym}运营与项目复盘汇报`;
  return {
    schema_version: "1.1",
    id: uid("draft"),
    title: deckTitle,
    template_id: templateId || "",
    updated_at: Date.now(),
    theme: {
      mode: "template",
      preset_id: "executive_slate",
      custom_primary: "#2563EB",
      mood: "warm_layered",
      font_family: "黑体",
    },
    typography: Object.assign({}, DEFAULT_TYPOGRAPHY),
    slides: [
      {
        id: uid("sl"),
        kind: "cover",
        title: deckTitle,
        presenter: "运营与项目团队",
        date: dateStr,
        box_overrides: {},
      },
      {
        id: uid("sl"),
        kind: "toc",
        toc_layout: "auto",
        toc_order: "row",
        items: ["区域营收与指标总览", "现场图文实拍复盘", "本阶段总结与计划", "重点行动闭环追踪"],
        items_html: ["", "", "", ""],
        box_overrides: {},
      },
      createBlankDataSlide({
        title: "区域季度营收与达成率总览",
        subtitle: "右侧栏支持 22 套商务风格实时预演、非破坏列视图与 4 类挂件 · 点击单元格原地编辑",
        variant: "tbl_focus_col",
        summary_mode: "sum",
        headers: ["区域", "目标(万)", "实际(万)", "同比", "达成率"],
        rows: [
          ["华东区", "1200", "1344", "+14.2%", "112.0%"],
          ["华南区", "950", "988", "+9.8%", "104.0%"],
          ["华北区", "820", "779", "+4.1%", "95.0%"],
          ["西南区", "600", "528", "-2.3%", "88.0%"],
          ["西北区", "450", "378", "+1.5%", "84.0%"],
        ],
        annotText: "华东与华南超额完成季度目标（112% / 104%）；西南与西北受渠道排期影响暂低于 90% 基准线，下月重点强化渠道交付协同。",
      }),
      createBlankPhotoSlide("photo_theme_2"),
      createFreeCanvasSlide("summary"),
      {
        id: uid("sl"),
        kind: "ending",
      },
    ],
  };
}

export function activeSlide() {
  const slides = state.draft?.slides || [];
  if (!slides.length) return null;
  let found = slides.find((x) => x.id === state.activeSlideId);
  if (!found) {
    found = slides[0];
    state.activeSlideId = found.id;
  }
  return found;
}

export function findExtraTextbox(slide, etbId) {
  return (slide?.extra_textboxes || []).find((tb) => tb && tb.id === etbId) || null;
}

export function findFreeImage(slide, fimgId) {
  return (slide?.free_images || []).find((im) => im && im.id === fimgId) || null;
}

export function setBoxOverride(slide, boxId, patch) {
  if (!slide) return;
  if (String(boxId || "").startsWith("etb:")) {
    const tb = findExtraTextbox(slide, String(boxId).slice(4));
    if (tb) {
      Object.assign(tb, patch);
      markDirty();
    }
    return;
  }
  if (String(boxId || "").startsWith("fimg:")) {
    const im = findFreeImage(slide, String(boxId).slice(5));
    if (im) {
      Object.assign(im, patch);
      markDirty();
    }
    return;
  }
  slide.box_overrides = slide.box_overrides || {};
  slide.box_overrides[boxId] = Object.assign({}, slide.box_overrides[boxId] || {}, patch);
  markDirty();
}

export function clearBoxOverride(slide, boxId) {
  if (!slide) return;
  if (boxId && (String(boxId).startsWith("etb:") || String(boxId).startsWith("fimg:"))) return;
  if (!slide.box_overrides) return;
  if (boxId) delete slide.box_overrides[boxId];
  else slide.box_overrides = {};
  markDirty();
}

/* ---- 50-Step Undo / Redo ---- */
let _histTimer = null;

function _snap() {
  if (!state.draft) return "";
  return JSON.stringify({
    draft: state.draft,
    activeSlideId: state.activeSlideId,
  });
}

export function resetHistoryBaseline() {
  const s = _snap();
  state.history = s ? [s] : [];
  state.historyIdx = state.history.length - 1;
  emit("history:changed");
}

export function commitHistoryNow() {
  clearTimeout(_histTimer);
  const s = _snap();
  if (!s) return;
  if (state.history[state.historyIdx] === s) return;
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(s);
  if (state.history.length > MAX_HISTORY) {
    state.history.shift();
  }
  state.historyIdx = state.history.length - 1;
  emit("history:changed");
}

export function markDirty(opts = {}) {
  state.dirty = true;
  if (state.draft) state.draft.updated_at = Date.now();
  if (opts.immediate) {
    commitHistoryNow();
  } else {
    clearTimeout(_histTimer);
    _histTimer = setTimeout(commitHistoryNow, 380);
  }
  emit("draft:dirty");
}

export function canUndo() {
  return state.historyIdx > 0;
}

export function canRedo() {
  return state.historyIdx >= 0 && state.historyIdx < state.history.length - 1;
}

function _restoreAt(idx) {
  const raw = state.history[idx];
  if (!raw) return;
  const parsed = JSON.parse(raw);
  state.draft = parsed.draft;
  state.activeSlideId = parsed.activeSlideId || (state.draft.slides?.[0]?.id || "");
  state.selBoxId = null;
  state.editBoxId = null;
  state.historyIdx = idx;
  state.dirty = true;
  emit("history:changed");
  emit("draft:restored");
}

export function performUndo() {
  commitHistoryNow();
  if (!canUndo()) return false;
  _restoreAt(state.historyIdx - 1);
  return true;
}

export function performRedo() {
  if (!canRedo()) return false;
  _restoreAt(state.historyIdx + 1);
  return true;
}
