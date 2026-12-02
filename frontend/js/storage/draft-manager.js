/** Local multi-draft box (up to 30 drafts in localStorage), smart month-increment duplicate & .deck.json IO. */
import { uid } from "../core/events.js";
import { makeStarterDraft } from "../core/store.js";
import { collectReferencedImages, putLocalImage } from "./image-db.js";

const INDEX_KEY = "pptx_workbench_draft_index_v1";
const DRAFT_PREFIX = "pptx_workbench_draft_";
const ACTIVE_KEY = "pptx_workbench_active_draft_v1";
const MAX_DRAFTS = 30;

function readIndex() {
  try {
    const arr = JSON.parse(localStorage.getItem(INDEX_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function writeIndex(arr) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(arr.slice(0, MAX_DRAFTS)));
}

export function listDraftsMeta() {
  return readIndex().sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
}

export function loadDraftById(draftId) {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + draftId);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function saveDraft(draft) {
  if (!draft || !draft.id) return;
  draft.updated_at = Date.now();
  localStorage.setItem(DRAFT_PREFIX + draft.id, JSON.stringify(draft));
  localStorage.setItem(ACTIVE_KEY, draft.id);

  const idx = readIndex().filter((x) => x && x.id !== draft.id);
  idx.unshift({
    id: draft.id,
    title: draft.title || "未命名演示文稿",
    template_id: draft.template_id || "",
    slide_count: (draft.slides || []).length,
    updated_at: draft.updated_at,
  });
  // Evict oldest if exceeding MAX_DRAFTS
  while (idx.length > MAX_DRAFTS) {
    const dropped = idx.pop();
    if (dropped?.id) localStorage.removeItem(DRAFT_PREFIX + dropped.id);
  }
  writeIndex(idx);
}

export function deleteDraftById(draftId) {
  localStorage.removeItem(DRAFT_PREFIX + draftId);
  const idx = readIndex().filter((x) => x && x.id !== draftId);
  writeIndex(idx);
  return idx;
}

export function getLastActiveDraftId() {
  return localStorage.getItem(ACTIVE_KEY) || "";
}

/** Smart month increment for one-click recurring report reuse (e.g. 2026年11月 -> 2026年12月). */
export function incrementTitleMonth(title) {
  const s = String(title || "未命名演示文稿").trim();
  const ym = s.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
  if (ym) {
    let year = Number(ym[1]);
    let mon = Number(ym[2]) + 1;
    if (mon > 12) { mon = 1; year += 1; }
    return s.replace(ym[0], `${year}年${mon}月`);
  }
  const mOnly = s.match(/(\d{1,2})\s*月/);
  if (mOnly) {
    let mon = Number(mOnly[1]) + 1;
    if (mon > 12) mon = 1;
    return s.replace(mOnly[0], `${mon}月`);
  }
  return `${s}（副本）`;
}

export function duplicateDraftWithNextMonth(sourceDraft) {
  const copy = JSON.parse(JSON.stringify(sourceDraft));
  copy.id = uid("draft");
  copy.title = incrementTitleMonth(sourceDraft.title);
  copy.updated_at = Date.now();
  // Also advance cover title if it matched the old deck title
  const cover = (copy.slides || []).find((sl) => sl.kind === "cover");
  if (cover && cover.title === sourceDraft.title) {
    cover.title = copy.title;
    cover.title_html = "";
  }
  saveDraft(copy);
  return copy;
}

export function ensureInitialDraft(defaultTemplateId) {
  const lastId = getLastActiveDraftId();
  if (lastId) {
    const loaded = loadDraftById(lastId);
    if (loaded) return loaded;
  }
  const list = listDraftsMeta();
  if (list.length) {
    const first = loadDraftById(list[0].id);
    if (first) return first;
  }
  const starter = makeStarterDraft(defaultTemplateId);
  saveDraft(starter);
  return starter;
}

export function exportDeckJsonFile(draft, localImages, includeImages = true) {
  const payload = JSON.parse(JSON.stringify(draft));
  payload.schema_version = "1.1";
  payload.embedded_images = includeImages ? collectReferencedImages(draft, localImages) : {};
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  const safe = String(draft.title || "deck").replace(/[\\/:*?"<>|\r\n]+/g, "_");
  a.href = URL.createObjectURL(blob);
  a.download = `${safe}${includeImages ? "" : "_lite"}.deck.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export async function importDeckJsonFile(file, existingLocalImages) {
  const txt = await file.text();
  const parsed = JSON.parse(txt);
  if (!parsed || !Array.isArray(parsed.slides)) {
    throw new Error("无效的 .deck.json 工程文件（缺少 slides 结构）");
  }
  const embedded = parsed.embedded_images || {};
  const newImgs = [];
  for (const [imgId, dataUrl] of Object.entries(embedded)) {
    if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
      const rec = { id: imgId, name: imgId.replace(/^local:/, ""), dataUrl, created_at: Date.now() };
      await putLocalImage(rec);
      if (!existingLocalImages.some((x) => x.id === imgId)) {
        newImgs.push(rec);
      }
    }
  }
  delete parsed.embedded_images;
  parsed.id = uid("draft");
  parsed.updated_at = Date.now();
  saveDraft(parsed);
  return { draft: parsed, importedImages: newImgs };
}
