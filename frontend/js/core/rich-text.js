/** Whitelist rich-text HTML sanitizer & inline selection formatting (B/I/U/highlight/color/pt/list). */
import { escapeHtml } from "./events.js";

export const RICH_SWATCHES = [
  ["#18181B", "深炭黑"],
  ["#52525B", "暖深灰"],
  ["#2563EB", "商务蓝"],
  ["#D96B27", "暖陶橙"],
  ["#D9262A", "警示红"],
  ["#0F7A4A", "达标绿"],
];

export const HIGHLIGHT_CYCLE = ["", "#FFF3B0", "#FDE8D5", "#DDF3E4", "#DBEAFE"];

export function plainToSafeHtml(text) {
  return escapeHtml(String(text || "")).replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
}

export function cssColorToHex(c) {
  if (!c) return "";
  const s = String(c).trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  }
  const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return "";
  return (
    "#" +
    [m[1], m[2], m[3]]
      .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/** Sanitize contenteditable HTML into strict whitelist semantic markup synced 1:1 with backend rich_text.py. */
export function sanitizeRichHtml(rawHtml, scalePx = null) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(rawHtml || "");

  function walk(node) {
    if (node.nodeType === 3) {
      return escapeHtml(node.nodeValue || "");
    }
    if (node.nodeType !== 1) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return "<br>";
    const inner = Array.from(node.childNodes).map(walk).join("");
    if (tag === "div" || tag === "p" || tag === "li") {
      return inner ? `<div>${inner}</div>` : "<div><br></div>";
    }
    if (tag === "b" || tag === "strong") return `<b>${inner}</b>`;
    if (tag === "i" || tag === "em") return `<i>${inner}</i>`;
    if (tag === "u") return `<u>${inner}</u>`;

    const color = node.getAttribute("data-color") || cssColorToHex(node.style?.color) || cssColorToHex(node.getAttribute("color"));
    const bg = node.getAttribute("data-bg") || (tag === "mark" ? "#FFF3B0" : "") || cssColorToHex(node.style?.backgroundColor);
    const ptAttr = node.getAttribute("data-pt");
    const pt = ptAttr && Number(ptAttr) >= 8 ? Math.max(8, Math.min(72, Number(ptAttr))) : null;
    const fw = node.style?.fontWeight || "";
    const isBold = fw === "bold" || Number(fw) >= 600;
    const isNormalWeight = fw === "normal" || fw === "400";
    const isItalic = (node.style?.fontStyle || "").includes("italic");
    const isUnderline = (node.style?.textDecoration || "").includes("underline");

    const attrs = [];
    const styles = [];
    if (color) {
      attrs.push(`data-color="${color}"`);
      styles.push(`color:${color}`);
    }
    if (bg && bg !== "#FFFFFF") {
      attrs.push(`data-bg="${bg}"`);
      styles.push(`background-color:${bg}`);
    }
    if (pt) {
      attrs.push(`data-pt="${pt}"`);
      if (scalePx) styles.push(`font-size:${Math.max(8, Math.round(pt * scalePx))}px`);
    }
    if (isBold) styles.push("font-weight:700");
    else if (isNormalWeight) styles.push("font-weight:400");
    if (isItalic) styles.push("font-style:italic");
    if (isUnderline) styles.push("text-decoration:underline");

    if (attrs.length || styles.length) {
      return `<span ${attrs.join(" ")}${styles.length ? ` style="${styles.join(";")}"` : ""}>${inner}</span>`;
    }
    return inner;
  }

  let res = Array.from(tpl.content.childNodes).map(walk).join("");
  // Clean wrapper div around single first line
  res = res.replace(/^<div>(.*?)<\/div>$/i, "$1");
  return res;
}

export function renderRichForStage(richHtml, fallbackPlain, scalePx = 0.75) {
  const src = String(richHtml || "").trim();
  if (!src) return plainToSafeHtml(fallbackPlain || "");
  return sanitizeRichHtml(src, scalePx);
}

export const cleanRichOrPlain = renderRichForStage;

/** Apply inline formatting (color, highlight, bold, italic, underline, deltaPt, clearAll) to current selection. */
export function applySelectionFormat(editEl, opts, savedRangeRef) {
  if (!editEl) return false;
  const { color, highlightCycle, boldToggle, italicToggle, underlineToggle, deltaPt, basePt, scalePx, clearAll } = opts;
  const sc = scalePx || 0.75;

  if (clearAll) {
    const plain = (editEl.innerText || "").replace(/\r\n/g, "\n");
    editEl.innerHTML = plainToSafeHtml(plain);
    return true;
  }

  const sel = window.getSelection();
  let range = null;
  if (sel && sel.rangeCount > 0) {
    const r0 = sel.getRangeAt(0);
    if (editEl.contains(r0.commonAncestorContainer) && !r0.collapsed) {
      range = r0;
    }
  }
  if (!range && savedRangeRef?.current && editEl.contains(savedRangeRef.current.commonAncestorContainer) && !savedRangeRef.current.collapsed) {
    range = savedRangeRef.current;
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }
  }
  if (!range) return false;

  let curPt = Number(basePt) || 12;
  let curBold = false;
  let curItalic = false;
  let curUnderline = false;
  let curBg = "";
  const anc = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  if (anc && editEl.contains(anc)) {
    const ptHost = anc.closest("[data-pt]");
    if (ptHost && editEl.contains(ptHost)) curPt = Number(ptHost.getAttribute("data-pt")) || curPt;
    const bgHost = anc.closest("[data-bg]");
    if (bgHost && editEl.contains(bgHost)) curBg = (bgHost.getAttribute("data-bg") || "").toUpperCase();
    const cs = window.getComputedStyle(anc);
    curBold = cs && (cs.fontWeight === "bold" || Number(cs.fontWeight) >= 600);
    curItalic = cs && cs.fontStyle === "italic";
    curUnderline = cs && (cs.textDecorationLine || cs.textDecoration || "").includes("underline");
  }

  const frag = range.extractContents();
  const wrap = document.createElement("span");

  if (color) {
    wrap.setAttribute("data-color", color);
    wrap.style.color = color;
    frag.querySelectorAll?.("[data-color]").forEach((el) => {
      el.removeAttribute("data-color");
      el.style.color = "";
    });
  }
  if (highlightCycle) {
    const idx = HIGHLIGHT_CYCLE.indexOf(curBg);
    const nextBg = HIGHLIGHT_CYCLE[(idx + 1) % HIGHLIGHT_CYCLE.length];
    if (nextBg) {
      wrap.setAttribute("data-bg", nextBg);
      wrap.style.backgroundColor = nextBg;
    }
    frag.querySelectorAll?.("[data-bg], mark").forEach((el) => {
      el.removeAttribute("data-bg");
      el.style.backgroundColor = "";
    });
  }
  if (deltaPt) {
    const nextPt = Math.max(8, Math.min(72, curPt + deltaPt));
    wrap.setAttribute("data-pt", String(nextPt));
    wrap.style.fontSize = Math.max(8, Math.round(nextPt * sc)) + "px";
    frag.querySelectorAll?.("[data-pt]").forEach((el) => {
      el.removeAttribute("data-pt");
      el.style.fontSize = "";
    });
  }
  if (boldToggle) {
    wrap.style.fontWeight = !curBold ? "700" : "400";
    frag.querySelectorAll?.("b, strong").forEach((el) => {
      const sp = document.createElement("span");
      sp.innerHTML = el.innerHTML;
      el.replaceWith(sp);
    });
  }
  if (italicToggle) {
    wrap.style.fontStyle = !curItalic ? "italic" : "normal";
    frag.querySelectorAll?.("i, em").forEach((el) => {
      const sp = document.createElement("span");
      sp.innerHTML = el.innerHTML;
      el.replaceWith(sp);
    });
  }
  if (underlineToggle) {
    wrap.style.textDecoration = !curUnderline ? "underline" : "none";
    frag.querySelectorAll?.("u").forEach((el) => {
      const sp = document.createElement("span");
      sp.innerHTML = el.innerHTML;
      el.replaceWith(sp);
    });
  }

  wrap.appendChild(frag);
  range.insertNode(wrap);

  const newRange = document.createRange();
  newRange.selectNodeContents(wrap);
  if (sel) { sel.removeAllRanges(); sel.addRange(newRange); }
  if (savedRangeRef) savedRangeRef.current = newRange.cloneRange();
  return true;
}

/** Toggle bullet (• ) or numbered (1. ) prefixes across all non-empty lines of an editable element. */
export function toggleParagraphListFormat(editEl, mode) {
  if (!editEl) return;
  const plain = (editEl.innerText || "").replace(/\r\n/g, "\n");
  const lines = plain.split("\n");
  const isBullet = lines.some((l) => /^\s*•\s+/.test(l));
  const isNum = lines.some((l) => /^\s*\d+\.\s+/.test(l));

  let seq = 1;
  const out = lines.map((ln) => {
    const cleaned = ln.replace(/^\s*(?:•\s+|\d+\.\s+)/, "");
    if (!cleaned.trim()) return "";
    if (mode === "bullet") return isBullet ? cleaned : `• ${cleaned}`;
    if (mode === "number") return isNum ? cleaned : `${seq++}. ${cleaned}`;
    return cleaned;
  });
  editEl.innerHTML = plainToSafeHtml(out.join("\n"));
}
