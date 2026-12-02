/** Browser IndexedDB local image library + 1600px / 0.84 compression (zero server disk usage). */
import { uid } from "../core/events.js";

const DB_NAME = "pptx_workbench_imgs_v1";
const STORE_NAME = "images";
let _dbPromise = null;

function openDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve) => {
    if (!window.indexedDB) { resolve(null); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return _dbPromise;
}

export async function listLocalImages() {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function putLocalImage(rec) {
  const db = await openDb();
  if (!db) return rec;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(rec);
    tx.oncomplete = () => resolve(rec);
    tx.onerror = () => resolve(rec);
  });
}

export async function deleteLocalImage(id) {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Compress image file to 1600px max edge / 0.84 JPEG quality (-60.5% payload, sharp on 2K projectors). */
export function compressImageFile(file, maxEdge = 1600, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("无效的图片格式"));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (Math.max(w, h) > maxEdge) {
          const s = maxEdge / Math.max(w, h);
          w = Math.round(w * s);
          h = Math.round(h * s);
        }
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function ingestImageFile(file, label = "") {
  const dataUrl = await compressImageFile(file);
  const rec = {
    id: `local:${uid("img")}`,
    name: label || file.name || `截图_${new Date().toTimeString().slice(0, 8)}`,
    dataUrl,
    created_at: Date.now(),
  };
  await putLocalImage(rec);
  return rec;
}

/** Collect only local:* image refs actually used by the current draft for streaming export or .deck.json. */
export function collectReferencedImages(draft, localImages) {
  const map = new Map((localImages || []).map((x) => [x.id, x.dataUrl]));
  const needed = {};
  (draft?.slides || []).forEach((sl) => {
    (sl.free_images || []).forEach((im) => {
      if (im?.src && String(im.src).startsWith("local:") && map.has(im.src)) {
        needed[im.src] = map.get(im.src);
      }
    });
    (sl.items || []).forEach((it) => {
      ["local_photo", "before_photo", "after_photo", "review_photo", "orig_before_photo", "orig_after_photo"].forEach((k) => {
        const v = it?.[k];
        if (typeof v === "string" && v.startsWith("local:") && map.has(v)) {
          needed[v] = map.get(v);
        }
      });
    });
  });
  return needed;
}
