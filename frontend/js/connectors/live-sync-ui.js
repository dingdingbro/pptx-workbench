/** Restrained Live Data Sync Notification & Diff Modal (NEVER silently overwrites text or hand edits). */
import { $, escapeHtml, showToast } from "../core/events.js";
import { markDirty } from "../core/store.js";
import { computeLiveDiff, computeTableSig, getConnector } from "./connector-registry.js";

export async function checkSlideLiveUpdates(slide) {
  if (!slide || !slide.data_source || !slide.data_source.connector_id) return null;
  const conn = getConnector(slide.data_source.connector_id);
  if (!conn) return null;
  try {
    const fresh = await conn.fetchTable(slide.data_source.target);
    const diff = computeLiveDiff(slide.headers || [], slide.rows || [], fresh.headers || [], fresh.rows || []);
    slide._liveDiff = diff.changed ? { ...diff, fresh, checkedAt: Date.now() } : null;
    return slide._liveDiff;
  } catch (_) {
    return null;
  }
}

export function renderLiveDiffBarHtml(slide) {
  const ld = slide?._liveDiff;
  if (!ld || !ld.changed) return "";
  return `<div class="live-diff-bar" id="liveDiffBar">
    <span>⚠ 外部数据源存在 <strong>${ld.count || 1} 处数据更新</strong>（绝不自动覆盖你的解读文字或手工修改）</span>
    <span class="sp"></span>
    <button type="button" class="btn btn-xs btn-pri" id="btnOpenLiveDiff">核对差异并决定</button>
    <button type="button" class="btn btn-xs" id="btnDismissLiveDiff">暂不处理</button>
  </div>`;
}

export function openLiveDiffModal(slide, { onApply }) {
  const modal = $("liveDiffModal");
  const body = $("liveDiffBody");
  const ld = slide?._liveDiff;
  if (!modal || !body || !ld) return;

  const rowsHtml = (ld.changes || [])
    .slice(0, 30)
    .map(
      (c) => `<tr>
        <td><b>${escapeHtml(c.rowKey)}</b></td>
        <td>${escapeHtml(c.colName)}</td>
        <td class="diff-old">${escapeHtml(c.oldVal)}</td>
        <td class="diff-new">${escapeHtml(c.newVal)}</td>
        <td class="diff-delta">${escapeHtml(c.delta || "")}</td>
      </tr>`
    )
    .join("");

  body.innerHTML = `
    <div class="muted-xs">检测到数据源 <b>${escapeHtml(slide.data_source?.label || slide.data_source?.target || "")}</b> 有以下变更。仅更新表格数值，你的「核心解读说明框」与标题文字将 100% 保留：</div>
    <table class="diff-tbl">
      <thead><tr><th>行标识</th><th>指标列</th><th>当前草稿值</th><th>最新数据源值</th><th>变化</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="5">表头结构发生变化</td></tr>'}</tbody>
    </table>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
      <button type="button" class="btn btn-sm" id="btnCancelLiveDiff">保留当前草稿</button>
      <button type="button" class="btn btn-sm btn-pri" id="btnConfirmLiveDiff">仅同步最新数据（保留讲解文字）</button>
    </div>`;

  modal.hidden = false;

  $("btnCancelLiveDiff")?.addEventListener("click", () => { modal.hidden = true; }, { once: true });
  $("btnConfirmLiveDiff")?.addEventListener(
    "click",
    () => {
      slide.headers = JSON.parse(JSON.stringify(ld.fresh.headers || []));
      slide.rows = JSON.parse(JSON.stringify(ld.fresh.rows || []));
      slide.source_sig = computeTableSig(slide.headers, slide.rows);
      slide.source_edited = false;
      slide._liveDiff = null;
      markDirty({ immediate: true });
      modal.hidden = true;
      showToast("已同步最新数据（原有讲解文字与排版已完整保留）");
      if (onApply) onApply();
    },
    { once: true }
  );
}
