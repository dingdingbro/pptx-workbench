/** Data Connector Registry, Table Fingerprinting & Restrained Live Diff Engine. */

const _registry = new Map();

export function registerConnector(connector) {
  if (!connector || !connector.id) return;
  _registry.set(connector.id, connector);
}

export function listConnectors() {
  return Array.from(_registry.values());
}

export function getConnector(id) {
  return _registry.get(id) || null;
}

export function computeTableSig(headers, rows) {
  const h = (headers || []).map((x) => String(x ?? "").trim());
  const r = (rows || []).map((row) => (row || []).map((c) => String(c ?? "").trim()));
  return JSON.stringify({ h, r });
}

function _toNum(v) {
  const s = String(v ?? "").trim().replace(/,/g, "").replace(/%$/, "");
  if (!s || /^[-—–/]+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatCellDelta(oldVal, newVal) {
  const a = _toNum(oldVal);
  const b = _toNum(newVal);
  if (a === null || b === null) return "";
  const d = b - a;
  if (Math.abs(d) < 1e-9) return "";
  const isPct = String(oldVal).includes("%") || String(newVal).includes("%");
  const sign = d > 0 ? "+" : "";
  return `${sign}${Number(d.toFixed(1))}${isPct ? "pp" : ""}`;
}

export function computeLiveDiff(oldHeaders, oldRows, newHeaders, newRows) {
  const changes = [];
  const oldMap = new Map();
  (oldRows || []).forEach((r, ri) => {
    const k = String(r?.[0] || `行${ri + 1}`).trim();
    oldMap.set(k, r);
  });

  const maxC = Math.max((oldHeaders || []).length, (newHeaders || []).length);
  (newRows || []).forEach((nr, ri) => {
    const key = String(nr?.[0] || `行${ri + 1}`).trim();
    const or = oldMap.get(key);
    if (!or) {
      changes.push({ type: "row_added", rowKey: key, colName: "整行", oldVal: "—", newVal: nr.slice(1).join(" / "), delta: "新增行" });
      return;
    }
    for (let ci = 1; ci < maxC; ci++) {
      const ov = String(or[ci] ?? "").trim();
      const nv = String(nr[ci] ?? "").trim();
      if (ov !== nv) {
        changes.push({
          type: "cell_changed",
          rowKey: key,
          colName: String(newHeaders?.[ci] || oldHeaders?.[ci] || `列${ci + 1}`),
          oldVal: ov,
          newVal: nv,
          delta: formatCellDelta(ov, nv),
        });
      }
    }
  });

  const newKeys = new Set((newRows || []).map((r, ri) => String(r?.[0] || `行${ri + 1}`).trim()));
  (oldRows || []).forEach((or, ri) => {
    const k = String(or?.[0] || `行${ri + 1}`).trim();
    if (!newKeys.has(k)) {
      changes.push({ type: "row_removed", rowKey: k, colName: "整行", oldVal: or.slice(1).join(" / "), newVal: "—", delta: "已移除" });
    }
  });

  return {
    changed: changes.length > 0 || computeTableSig(oldHeaders, oldRows) !== computeTableSig(newHeaders, newRows),
    changes,
    count: changes.length,
  };
}
