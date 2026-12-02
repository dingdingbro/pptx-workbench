/** RFC-4180 Excel / WPS / Google Sheets clipboard TSV parser (preserves empty A1 leading tabs & multiline quoted headers). */

export function parseExcelClipboard(raw) {
  const src = String(raw || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Trim trailing empty newlines ONLY — NEVER trim leading '\t' (which represents an empty A1 cell!)
  const trimmedEnd = src.replace(/\n+$/, "");
  if (!trimmedEnd) return { headers: [], rows: [] };

  const records = [];
  let row = [];
  let cell = "";
  let inQuote = false;

  for (let i = 0; i < trimmedEnd.length; i++) {
    const ch = trimmedEnd[i];
    if (inQuote) {
      if (ch === '"') {
        if (trimmedEnd[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuote = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"' && cell.length === 0) {
        inQuote = true;
      } else if (ch === "\t") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\n") {
        row.push(cell.trim());
        records.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell.trim());
  records.push(row);

  // Fallback for comma-separated plain CSV when no tabs exist
  if (records.every((r) => r.length === 1) && trimmedEnd.includes(",")) {
    const csvRecs = trimmedEnd.split("\n").map((ln) => ln.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
    if (csvRecs.some((r) => r.length >= 2)) {
      return _normalizeRecords(csvRecs);
    }
  }

  return _normalizeRecords(records);
}

function _normalizeRecords(records) {
  const nonEmpty = records.filter((r) => r.some((c) => c !== ""));
  if (!nonEmpty.length) return { headers: [], rows: [] };
  const maxC = Math.max(2, ...nonEmpty.map((r) => r.length));
  const padded = nonEmpty.map((r) => {
    const copy = r.slice();
    while (copy.length < maxC) copy.push("");
    return copy;
  });

  if (padded.length === 1) {
    return {
      headers: padded[0].map((h, i) => h || `列${i + 1}`),
      rows: [new Array(maxC).fill("")],
    };
  }
  const headers = padded[0].map((h, i) => h || (i === 0 ? "分类" : `列${i + 1}`));
  const rows = padded.slice(1);
  return { headers, rows };
}

export function tableToTsv(headers, rows) {
  const esc = (v) => {
    const s = String(v ?? "");
    if (/[\t\n"]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    (headers || []).map(esc).join("\t"),
    ...(rows || []).map((r) => (r || []).map(esc).join("\t")),
  ];
  return lines.join("\n");
}
