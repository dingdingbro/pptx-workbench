/** Lightweight EventBus, DOM helpers, HTML escape & toast utility. */

const _listeners = new Map();

export function on(event, fn) {
  if (!_listeners.has(event)) _listeners.set(event, new Set());
  _listeners.get(event).add(fn);
  return () => _listeners.get(event)?.delete(fn);
}

export function emit(event, payload) {
  const set = _listeners.get(event);
  if (!set) return;
  set.forEach((fn) => {
    try { fn(payload); } catch (e) { console.error(`[bus:${event}]`, e); }
  });
}

export const $ = (id) => document.getElementById(id);

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let _toastTimer = null;
export function showToast(msg, ms = 2400) {
  const el = $("toast");
  if (!el) return;
  el.textContent = String(msg || "");
  el.classList.add("show");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}
