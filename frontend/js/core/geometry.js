/** Shared 1:1 geometry math (cm <-> %, WPS rich-text height estimation, TOC 1~8 grid). */

export const SLIDE_W_CM = 33.8667;
export const SLIDE_H_CM = 19.05;

export function cmX(cm, sw = SLIDE_W_CM) {
  return Math.round((cm / sw) * 10000) / 100;
}

export function cmY(cm, sh = SLIDE_H_CM) {
  return Math.round((cm / sh) * 10000) / 100;
}

export function getBoxRect(slide, boxId, def) {
  const ov = slide?.box_overrides?.[boxId];
  const base = Object.assign({ x: 4, y: 18, w: 40, h: 12, font_pt: null, align: "left", valign: "middle" }, def || {});
  if (!ov || typeof ov !== "object") return Object.assign({}, base, { orig_pt: base.font_pt });
  return {
    x: ov.x !== undefined && ov.x !== null ? Number(ov.x) : base.x,
    y: ov.y !== undefined && ov.y !== null ? Number(ov.y) : base.y,
    w: ov.w !== undefined && ov.w !== null ? Number(ov.w) : base.w,
    h: ov.h !== undefined && ov.h !== null ? Number(ov.h) : base.h,
    font_pt: ov.font_pt !== undefined && ov.font_pt !== null ? Number(ov.font_pt) : base.font_pt,
    orig_pt: base.font_pt,
    align: ov.align || base.align,
    valign: ov.valign || base.valign,
  };
}

export function stripLeadingListPrefix(line) {
  return String(line || "")
    .replace(
      /^\s*(?:[（(]\s*[0-9一二三四五六七八九十]+\s*[)）]|[0-9]{1,2}\s*[.、)）\-—]|[一二三四五六七八九十]+\s*[、.．:：]|[-•·*])\s*/,
      ""
    )
    .trim();
}

export function estRichHeightCm(
  htmlOrText,
  widthCm,
  defaultPt = 12,
  lineSpacing = 1.28,
  padV = 0.28,
  spaceAfterPt = 2.5,
  indentEm = 0
) {
  const plain = String(htmlOrText || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ");
  const paras = plain.split("\n");
  const usableW = Math.max(1.2, widthCm - 0.16);
  const indCm = Math.max(0, Number(indentEm) || 0) * (defaultPt * 0.03528);
  const charW = defaultPt * 0.03528 * 1.15;
  let totalH = 0;

  paras.forEach((p, pi) => {
    if (pi > 0 && spaceAfterPt) totalH += spaceAfterPt * 0.03528;
    if (!p) {
      totalH += defaultPt * 0.03528 * lineSpacing * 1.12;
      return;
    }
    let curW = Math.min(usableW * 0.5, indCm);
    let lines = 1;
    for (let i = 0; i < p.length; i++) {
      const cw = p.charCodeAt(i) > 127 ? charW : charW * 0.58;
      if (curW + cw > usableW && curW > 0) {
        lines++;
        curW = cw;
      } else {
        curW += cw;
      }
    }
    totalH += lines * (defaultPt * 0.03528 * lineSpacing * 1.12);
  });
  return totalH + padV;
}

/** Golden 1~8 item TOC layout — 100% matches backend shell_renderer.compute_toc_grid_cm. */
export function computeTocLayout(s) {
  const rawItems = Array.isArray(s?.items) ? s.items : [];
  const rawHtmls = Array.isArray(s?.items_html) ? s.items_html : [];
  const entries = [];
  const len = Math.max(rawItems.length, rawHtmls.length);
  for (let i = 0; i < len && entries.length < 8; i++) {
    entries.push({
      idx: i,
      text: rawItems[i] != null ? String(rawItems[i]) : "",
      html: rawHtmls[i] != null ? String(rawHtmls[i]) : "",
    });
  }
  const n = Math.max(1, entries.length);
  const maxLen = entries.reduce((m, e) => Math.max(m, e.text.trim().length), 0);
  const lay = s?.toc_layout || "auto";
  let effMode = "double";
  if (lay === "single") effMode = "single";
  else if (lay === "double" && n >= 2) effMode = "double";
  else effMode = n <= 3 || (n === 4 && maxLen >= 10) ? "single" : "double";

  const order = s?.toc_order === "col" ? "col" : "row";
  const ySafeTop = 5.45;
  const ySafeBot = 16.95;
  const yMid = (ySafeTop + ySafeBot) / 2.0;

  const specs = [];
  let ghostSlot = null;

  if (effMode === "single") {
    const singleTbl = {
      1: [2.10, 30.0, 3.80],
      2: [2.10, 30.0, 3.80],
      3: [2.10, 30.0, 3.30],
      4: [1.95, 27.0, 2.72],
      5: [1.72, 23.5, 2.26],
      6: [1.52, 20.5, 1.90],
      7: [1.36, 18.5, 1.62],
      8: [1.24, 17.0, 1.42],
    };
    const [ring, fpt, pitch] = singleTbl[Math.min(8, n)] || [1.24, 17.0, 1.42];
    const numPt = Math.min(30.0, Math.round((ring / 2.10) * 30.0 * 10) / 10);
    const gap = Math.round(ring * 0.36 * 1000) / 1000;
    const totalH = (n - 1) * pitch + ring;
    const y0 = Math.max(ySafeTop, yMid - totalH / 2.0);
    const rx = 7.60;
    const totalW = 22.80;

    entries.forEach((ent, i) => {
      const ry = y0 + i * pitch;
      specs.push({
        idx: i, num: `0${i + 1}`, text: ent.text, html: ent.html,
        rx, ry, ring, gap, tx: rx + ring + gap, tw: totalW - ring - gap, totalW, fpt, numPt,
        x: cmX(rx), y: cmY(ry), w: cmX(totalW), h: cmY(ring),
      });
    });

    if (entries.length < 8) {
      const gy = Math.min(16.1, y0 + entries.length * pitch);
      const gring = Math.min(ring, 1.75);
      ghostSlot = { x: cmX(rx), y: cmY(gy), w: cmX(13.8), h: cmY(gring), ringCm: gring, nextNum: entries.length + 1 };
    }
  } else {
    const rows = Math.ceil(n / 2);
    const doubleTbl = {
      1: [2.10, 28.0, 3.60],
      2: [2.10, 28.0, 3.60],
      3: [1.88, 25.0, 3.15],
      4: [1.64, 22.0, 2.58],
    };
    let [ring, fpt, pitch] = doubleTbl[Math.min(4, rows)] || [1.64, 22.0, 2.58];
    if (rows === 2 && maxLen >= 8) fpt = 24.0;
    const numPt = Math.min(28.0, Math.round((ring / 2.10) * 28.0 * 10) / 10);
    const gap = Math.round(ring * 0.34 * 1000) / 1000;
    const totalH = (rows - 1) * pitch + ring;
    const y0 = Math.max(ySafeTop, yMid - totalH / 2.0);
    const colXs = [5.60, 18.80];
    const colWs = [12.40, 12.60];

    entries.forEach((ent, i) => {
      const col = order === "col" ? (i < rows ? 0 : 1) : i % 2;
      const row = order === "col" ? (i < rows ? i : i - rows) : Math.floor(i / 2);
      const rx = colXs[col];
      const totalW = colWs[col];
      const ry = y0 + row * pitch;
      specs.push({
        idx: i, num: `0${i + 1}`, text: ent.text, html: ent.html,
        rx, ry, ring, gap, tx: rx + ring + gap, tw: totalW - ring - gap, totalW, fpt, numPt,
        x: cmX(rx), y: cmY(ry), w: cmX(totalW), h: cmY(ring),
      });
    });

    if (entries.length < 8) {
      const isOdd = entries.length % 2 === 1;
      const gCol = isOdd ? 1 : 0;
      const gRow = isOdd ? rows - 1 : rows;
      const grx = colXs[gCol];
      const gry = Math.min(16.0, y0 + gRow * pitch);
      const gring = Math.min(ring, 1.75);
      ghostSlot = { x: cmX(grx), y: cmY(gry), w: cmX(colWs[gCol]), h: cmY(gring), ringCm: gring, nextNum: entries.length + 1 };
    }
  }

  return { effMode, order, maxLen, count: entries.length, items: specs, ghostSlot };
}
