/** Single-slide Multi-Table Composer (stack_v / split_h / row_3 / grid_4), Merge/Split slides & clean data_annot removal. */
import { $, escapeHtml, showToast, uid } from "../core/events.js";
import { markDirty, state } from "../core/store.js";

export function isMultiBlockSlide(slide) {
  return Array.isArray(slide?.sub_blocks) && slide.sub_blocks.length >= 2;
}

export function getSlideBlocks(slide) {
  if (!slide) return [];
  if (isMultiBlockSlide(slide)) return slide.sub_blocks;
  return [slide];
}

export function getActiveDataBlock(slide) {
  const blocks = getSlideBlocks(slide);
  if (!blocks.length) return slide;
  const idx = Math.max(0, Math.min(blocks.length - 1, Number(state.activeSubBlockIdx) || 0));
  return blocks[idx];
}

export function ensureSubBlocksArray(slide) {
  if (!slide) return [];
  if (Array.isArray(slide.sub_blocks) && slide.sub_blocks.length) return slide.sub_blocks;
  const first = {
    id: uid("blk"),
    subtitle: slide.title || "数据块 1",
    variant: slide.variant || "tbl_three_line",
    headers: JSON.parse(JSON.stringify(slide.headers || [])),
    rows: JSON.parse(JSON.stringify(slide.rows || [])),
    highlight_col: slide.highlight_col ?? null,
    summary_mode: slide.summary_mode || "none",
    target_value: slide.target_value ?? null,
    table_font_pt: slide.table_font_pt ?? null,
    table_align: slide.table_align || "auto",
    chart_show_labels: slide.chart_show_labels,
    chart_show_table: slide.chart_show_table,
    chart_gradient: slide.chart_gradient,
  };
  slide.sub_blocks = [first];
  return slide.sub_blocks;
}

export function syncPrimaryFromSubBlock0(slide) {
  if (!isMultiBlockSlide(slide)) return;
  const b0 = slide.sub_blocks[0];
  if (!b0) return;
  slide.headers = b0.headers;
  slide.rows = b0.rows;
  slide.variant = b0.variant;
}

export function addSubBlockToSlide(slide, preset = null) {
  const blocks = ensureSubBlocksArray(slide);
  if (blocks.length >= 4) {
    showToast("单页最多支持 4 个并行数据块");
    return false;
  }
  const nb = preset
    ? Object.assign({ id: uid("blk") }, JSON.parse(JSON.stringify(preset)))
    : {
        id: uid("blk"),
        subtitle: `数据块 ${blocks.length + 1}`,
        variant: "tbl_three_line",
        headers: ["维度", "目标", "实际", "达成率"],
        rows: [
          ["华东区", "120", "132", "110%"],
          ["华南区", "100", "98", "98%"],
          ["华北区", "90", "84", "93%"],
        ],
        summary_mode: "none",
        table_align: "auto",
      };
  blocks.push(nb);
  if (!slide.multi_layout) {
    slide.multi_layout = blocks.length === 2 ? "split_h" : blocks.length === 3 ? "row_3" : "grid_4";
  } else if (blocks.length === 3 && (slide.multi_layout === "stack_v" || slide.multi_layout === "split_h")) {
    slide.multi_layout = "row_3";
  } else if (blocks.length === 4) {
    slide.multi_layout = "grid_4";
  }
  state.activeSubBlockIdx = blocks.length - 1;
  markDirty({ immediate: true });
  return true;
}

export function removeSubBlockAt(slide, idx) {
  if (!isMultiBlockSlide(slide)) return;
  slide.sub_blocks.splice(idx, 1);
  if (slide.sub_blocks.length === 1) {
    const only = slide.sub_blocks[0];
    Object.assign(slide, {
      variant: only.variant,
      headers: only.headers,
      rows: only.rows,
      highlight_col: only.highlight_col,
      summary_mode: only.summary_mode,
      target_value: only.target_value,
      table_font_pt: only.table_font_pt,
      table_align: only.table_align,
    });
    delete slide.sub_blocks;
    delete slide.multi_layout;
    state.activeSubBlockIdx = 0;
  } else {
    state.activeSubBlockIdx = Math.max(0, Math.min(slide.sub_blocks.length - 1, idx - 1));
    syncPrimaryFromSubBlock0(slide);
  }
  markDirty({ immediate: true });
}

export function splitMultiBlockSlideBack(slide) {
  if (!isMultiBlockSlide(slide) || !state.draft) return 0;
  const slides = state.draft.slides;
  const curIdx = slides.findIndex((x) => x.id === slide.id);
  if (curIdx < 0) return 0;

  const blocks = slide.sub_blocks.slice();
  // Keep block 0 in current slide
  const b0 = blocks[0];
  Object.assign(slide, {
    title: b0.subtitle || slide.title,
    variant: b0.variant || "tbl_three_line",
    headers: b0.headers || [],
    rows: b0.rows || [],
    highlight_col: b0.highlight_col ?? null,
    summary_mode: b0.summary_mode || "none",
    target_value: b0.target_value ?? null,
    table_font_pt: b0.table_font_pt ?? null,
    table_align: b0.table_align || "auto",
  });
  delete slide.sub_blocks;
  delete slide.multi_layout;

  const extras = blocks.slice(1).map((b) => ({
    id: uid("sl"),
    kind: "data_sheet",
    title: b.subtitle || "拆分数据页",
    subtitle: "",
    variant: b.variant || "tbl_three_line",
    headers: JSON.parse(JSON.stringify(b.headers || [])),
    rows: JSON.parse(JSON.stringify(b.rows || [])),
    highlight_col: b.highlight_col ?? null,
    summary_mode: b.summary_mode || "none",
    target_value: b.target_value ?? null,
    table_font_pt: b.table_font_pt ?? null,
    table_align: b.table_align || "auto",
    annot_dock: "bottom",
    auto_avoid: true,
    box_overrides: {},
    extra_textboxes: [],
  }));
  slides.splice(curIdx + 1, 0, ...extras);
  state.activeSubBlockIdx = 0;
  markDirty({ immediate: true });
  return extras.length + 1;
}

export function openMergeDataSlidesModal({ onDone }) {
  const modal = $("mergeDataModal");
  const body = $("mergeDataBody");
  if (!modal || !body || !state.draft) return;

  const candidates = (state.draft.slides || []).filter(
    (s) => s.kind === "data_sheet" && ((s.headers && s.headers.length) || isMultiBlockSlide(s))
  );
  if (candidates.length < 2) {
    showToast("至少需要 2 页已有数据的数据页才能合并同页对比");
    return;
  }

  body.innerHTML = `
    <div class="muted-xs" style="margin-bottom:8px">勾选 2~4 页数据页合并至一页多表对比（支持随时一键「拆回独立页」）：</div>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto;margin-bottom:10px">
      ${candidates
        .map(
          (s, i) => `<label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--border);border-radius:8px;cursor:pointer">
            <input type="checkbox" class="chk-merge-sl" value="${escapeHtml(s.id)}" ${i < 2 ? "checked" : ""} />
            <b>${escapeHtml(s.title || "数据页")}</b>
            <span class="muted-xs">(${(s.rows || []).length} 行 · ${escapeHtml(s.variant || "tbl_three_line")})</span>
          </label>`
        )
        .join("")}
    </div>
    <div class="ed-row" style="justify-content:space-between">
      <label class="chk-mini">
        <span>排布：</span>
        <select id="selMergeLayout" class="sel">
          <option value="split_h">左右双栏对比 (split_h)</option>
          <option value="stack_v">上下叠放 (stack_v)</option>
          <option value="row_3">三列并排 (row_3)</option>
          <option value="grid_4">四宫格 (grid_4)</option>
        </select>
      </label>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-sm" id="btnCancelMerge">取消</button>
        <button type="button" class="btn btn-sm btn-pri" id="btnConfirmMerge">合并为同页多表</button>
      </div>
    </div>`;

  modal.hidden = false;

  $("btnCancelMerge")?.addEventListener("click", () => { modal.hidden = true; }, { once: true });
  $("btnConfirmMerge")?.addEventListener(
    "click",
    () => {
      const ids = Array.from(body.querySelectorAll(".chk-merge-sl:checked")).map((c) => c.value);
      if (ids.length < 2 || ids.length > 4) {
        showToast("请勾选 2 ~ 4 个数据页");
        return;
      }
      const picked = ids.map((id) => state.draft.slides.find((x) => x.id === id)).filter(Boolean);
      const subBlocks = [];
      picked.forEach((s) => {
        if (isMultiBlockSlide(s)) {
          s.sub_blocks.forEach((b) => subBlocks.push(JSON.parse(JSON.stringify(b))));
        } else {
          subBlocks.push({
            id: uid("blk"),
            subtitle: s.title || "数据块",
            variant: s.variant || "tbl_three_line",
            headers: JSON.parse(JSON.stringify(s.headers || [])),
            rows: JSON.parse(JSON.stringify(s.rows || [])),
            highlight_col: s.highlight_col ?? null,
            summary_mode: s.summary_mode || "none",
            target_value: s.target_value ?? null,
            table_font_pt: s.table_font_pt ?? null,
            table_align: s.table_align || "auto",
          });
        }
      });
      const finalBlocks = subBlocks.slice(0, 4);
      let lay = $("selMergeLayout")?.value || "split_h";
      if (finalBlocks.length === 3 && (lay === "split_h" || lay === "stack_v")) lay = "row_3";
      if (finalBlocks.length === 4) lay = "grid_4";

      const merged = {
        id: uid("sl"),
        kind: "data_sheet",
        title: picked.map((x) => x.title).filter(Boolean).slice(0, 2).join(" & ") + " 对比",
        subtitle: `同页多表组合（共 ${finalBlocks.length} 个数据块）`,
        variant: finalBlocks[0].variant,
        headers: finalBlocks[0].headers,
        rows: finalBlocks[0].rows,
        sub_blocks: finalBlocks,
        multi_layout: lay,
        annot_dock: "bottom",
        auto_avoid: true,
        box_overrides: {},
        extra_textboxes: [
          {
            id: "data_annot",
            x: 3.8, y: 76.2, w: 92.4, h: 16.5,
            title: "核心对比结论：",
            text: "点击编辑跨表对比洞察（不需要时可在格式条一键「去解读框」释放全屏空间）",
            font_pt: 12.5, align: "left", valign: "top", style: "accent_bar",
          },
        ],
      };

      const slides = state.draft.slides;
      const endIdx = slides.findIndex((x) => x.kind === "ending");
      if (endIdx >= 0) slides.splice(endIdx, 0, merged);
      else slides.push(merged);

      state.activeSlideId = merged.id;
      state.activeSubBlockIdx = 0;
      state.mode = "data";
      markDirty({ immediate: true });
      modal.hidden = true;
      showToast(`已生成 ${finalBlocks.length} 表同页对比页`);
      if (onDone) onDone();
    },
    { once: true }
  );
}

export function setDataAnnotDock(slide, dock) {
  if (!slide) return;
  slide.annot_dock = dock;
  slide.extra_textboxes = Array.isArray(slide.extra_textboxes) ? slide.extra_textboxes : [];
  const idx = slide.extra_textboxes.findIndex((tb) => tb && tb.id === "data_annot");

  if (dock === "none") {
    if (idx >= 0) slide.extra_textboxes.splice(idx, 1);
    if (slide.box_overrides?.main_block) delete slide.box_overrides.main_block;
    if (state.selBoxId === "etb:data_annot") state.selBoxId = null;
  } else {
    const defCoords =
      dock === "right"
        ? { x: 68.0, y: 18.2, w: 28.2, h: 74.8 }
        : dock === "top"
          ? { x: 3.8, y: 18.2, w: 92.4, h: 15.2 }
          : { x: 3.8, y: 76.2, w: 92.4, h: 16.5 };
    if (idx >= 0) {
      Object.assign(slide.extra_textboxes[idx], defCoords);
    } else {
      slide.extra_textboxes.push(
        Object.assign(
          {
            id: "data_annot",
            title: "核心数据解读：",
            text: "点击直接编辑数据结论与跟进建议（支持局部改色与字号调节）",
            font_pt: 12.5,
            align: "left",
            valign: "top",
            style: "accent_bar",
          },
          defCoords
        )
      );
    }
    if (slide.box_overrides?.main_block) delete slide.box_overrides.main_block;
  }
  markDirty({ immediate: true });
}
