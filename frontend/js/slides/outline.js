/** Left Sidebar: All-Slide Custom Order Overview (drag reorder, jump-to-page, duplicate, delete). */
import { $, escapeHtml, showToast, uid } from "../core/events.js";
import { markDirty, slideMode, state } from "../core/store.js";

function slideBadge(s) {
  if (s.kind === "cover") return { text: "封面", cls: "" };
  if (s.kind === "toc") return { text: "目录", cls: "" };
  if (s.kind === "ending") return { text: "封底", cls: "" };
  if (s.kind === "free_canvas") {
    const map = { summary: "总结", section: "过渡", blank: "白板" };
    return { text: map[s.free_preset] || "自由页", cls: "is-free" };
  }
  if (s.kind === "photo_report") return { text: "实拍", cls: "is-photo" };
  return { text: "数据", cls: "is-data" };
}

function slideTitleSummary(s) {
  if (s.kind === "cover") return s.title || "封面页";
  if (s.kind === "toc") return `目录（${(s.items || []).filter(Boolean).length} 项）`;
  if (s.kind === "ending") return "封底页（原版克隆）";
  if (s.kind === "free_canvas" && s.free_preset === "section") {
    const t2 = (s.extra_textboxes || [])[1]?.text || s.title || "章节过渡页";
    return t2.slice(0, 26);
  }
  return s.title || "未命名页面";
}

function isPinnedShell(s) {
  return s.kind === "cover" || s.kind === "toc" || s.kind === "ending";
}

export function renderOutline() {
  const listEl = $("outlineList");
  const totalEl = $("outlineTotal");
  const slides = state.draft?.slides || [];

  // Update mode tab badges
  const cnts = { shell: 0, data: 0, photo: 0 };
  slides.forEach((sl) => { cnts[slideMode(sl)] = (cnts[slideMode(sl)] || 0) + 1; });
  if ($("cntModeShell")) $("cntModeShell").textContent = String(cnts.shell);
  if ($("cntModeData")) $("cntModeData").textContent = String(cnts.data);
  if ($("cntModePhoto")) $("cntModePhoto").textContent = String(cnts.photo);
  if (totalEl) totalEl.textContent = `${slides.length} 页`;

  if (!listEl) return;
  listEl.innerHTML = slides
    .map((sl, idx) => {
      const act = sl.id === state.activeSlideId;
      const badge = slideBadge(sl);
      const pinned = isPinnedShell(sl);
      return `<div class="ol-item${act ? " active" : ""}" data-slide-id="${escapeHtml(sl.id)}" data-slide-idx="${idx}" draggable="${pinned ? "false" : "true"}">
        <div class="ol-top">
          <span class="ol-pno" data-ol-jump="${idx}" title="${pinned ? "固定骨架页" : "点击输入目标页号调整顺序"}">P${idx + 1}</span>
          <span class="ol-tag ${badge.cls}">${escapeHtml(badge.text)}</span>
          ${
            pinned
              ? ""
              : `<span class="ol-ops">
                   <button type="button" data-ol-dup="${escapeHtml(sl.id)}" title="复制此页">复</button>
                   <button type="button" class="is-del" data-ol-del="${escapeHtml(sl.id)}" title="删除此页">删</button>
                 </span>`
          }
        </div>
        <div class="ol-title">${escapeHtml(slideTitleSummary(sl))}</div>
        <div class="ol-sub">${pinned ? "母版固定骨架页" : "支持拖拽调序 · 点击页码跳位"}</div>
      </div>`;
    })
    .join("");
}

export function bindOutlineEvents({ onSelectSlide, onChange }) {
  const listEl = $("outlineList");
  if (!listEl) return;

  let dragSrcIdx = -1;

  listEl.addEventListener("click", (e) => {
    const slides = state.draft?.slides || [];
    const jumpEl = e.target.closest("[data-ol-jump]");
    if (jumpEl) {
      e.stopPropagation();
      const idx = Number(jumpEl.dataset.olJump);
      const sl = slides[idx];
      if (!sl || isPinnedShell(sl)) return;
      const minPos = slides.findIndex((x) => !isPinnedShell(x)) + 1;
      const maxPos = slides.length - (slides[slides.length - 1]?.kind === "ending" ? 1 : 0);
      const ans = prompt(`将本页移动到第几页？（有效正文范围：${minPos} ~ ${maxPos}）`, String(idx + 1));
      if (!ans) return;
      const tgt = Math.max(minPos, Math.min(maxPos, parseInt(ans, 10) || idx + 1)) - 1;
      if (tgt !== idx) {
        const [moved] = slides.splice(idx, 1);
        slides.splice(tgt, 0, moved);
        markDirty({ immediate: true });
        onChange();
        showToast(`已移动至第 P${tgt + 1} 页`);
      }
      return;
    }

    const dupBtn = e.target.closest("[data-ol-dup]");
    if (dupBtn) {
      e.stopPropagation();
      const idx = slides.findIndex((x) => x.id === dupBtn.dataset.olDup);
      if (idx >= 0) {
        const cp = JSON.parse(JSON.stringify(slides[idx]));
        cp.id = uid("sl");
        if (cp.title) cp.title += "（副本）";
        slides.splice(idx + 1, 0, cp);
        state.activeSlideId = cp.id;
        state.selBoxId = null;
        state.editBoxId = null;
        markDirty({ immediate: true });
        onChange();
      }
      return;
    }

    const delBtn = e.target.closest("[data-ol-del]");
    if (delBtn) {
      e.stopPropagation();
      const idx = slides.findIndex((x) => x.id === delBtn.dataset.olDel);
      if (idx >= 0) {
        slides.splice(idx, 1);
        if (state.activeSlideId === delBtn.dataset.olDel) {
          state.activeSlideId = slides[Math.max(0, idx - 1)]?.id || slides[0]?.id || "";
        }
        state.selBoxId = null;
        state.editBoxId = null;
        markDirty({ immediate: true });
        onChange();
      }
      return;
    }

    const item = e.target.closest(".ol-item");
    if (item) {
      onSelectSlide(item.dataset.slideId);
    }
  });

  listEl.addEventListener("dragstart", (e) => {
    const item = e.target.closest(".ol-item");
    if (!item || item.getAttribute("draggable") !== "true") return;
    dragSrcIdx = Number(item.dataset.slideIdx);
    item.classList.add("is-dragging-ol");
    e.dataTransfer.effectAllowed = "move";
  });

  listEl.addEventListener("dragover", (e) => {
    if (dragSrcIdx < 0) return;
    const item = e.target.closest(".ol-item");
    if (!item || item.getAttribute("draggable") !== "true") return;
    e.preventDefault();
    listEl.querySelectorAll(".ol-item.is-drag-over").forEach((x) => x.classList.remove("is-drag-over"));
    item.classList.add("is-drag-over");
  });

  listEl.addEventListener("drop", (e) => {
    e.preventDefault();
    listEl.querySelectorAll(".ol-item.is-drag-over, .ol-item.is-dragging-ol").forEach((x) => {
      x.classList.remove("is-drag-over", "is-dragging-ol");
    });
    const item = e.target.closest(".ol-item");
    if (!item || dragSrcIdx < 0) { dragSrcIdx = -1; return; }
    const tgtIdx = Number(item.dataset.slideIdx);
    const slides = state.draft?.slides || [];
    if (tgtIdx >= 0 && tgtIdx !== dragSrcIdx && !isPinnedShell(slides[tgtIdx])) {
      const [moved] = slides.splice(dragSrcIdx, 1);
      slides.splice(tgtIdx, 0, moved);
      markDirty({ immediate: true });
      onChange();
      showToast(`已调整至第 P${tgtIdx + 1} 页`);
    }
    dragSrcIdx = -1;
  });

  listEl.addEventListener("dragend", () => {
    dragSrcIdx = -1;
    listEl.querySelectorAll(".ol-item.is-drag-over, .ol-item.is-dragging-ol").forEach((x) => {
      x.classList.remove("is-drag-over", "is-dragging-ol");
    });
  });
}
