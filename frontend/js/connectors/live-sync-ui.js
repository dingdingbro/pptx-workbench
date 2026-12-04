/** Restrained Live Data Sync Notification & Per-Sub-Block Diff Modal (NEVER silently overwrites commentary text). */
import { $, escapeHtml, showToast } from "../core/events.js";
import { markDirty } from "../core/store.js";
import { getSlideBlocks, isMultiBlockSlide, syncPrimaryFromSubBlock0 } from "../slides/multi-block.js";
import { computeLiveDiff, computeTableSig, getConnector } from "./connector-registry.js";

export function getBlockDataSource(slide, bi = 0) {
  const blocks = getSlideBlocks(slide);
  const blk = blocks[bi];
  if (blk?.data_source?.connector_id) return blk.data_source;
  if (bi === 0 && slide?.data_source?.connector_id) return slide.data_source;
  return null;
}

export async function checkSlideLiveUpdates(slide) {
  if (!slide) return null;
  const blocks = getSlideBlocks(slide);
  await Promise.all(
    blocks.map(async (blk, bi) => {
      const ds = getBlockDataSource(slide, bi);
      if (!ds || !ds.connector_id) {
        blk._liveDiff = null;
        return;
      }
      const conn = getConnector(ds.connector_id);
      if (!conn) return;
      try {
        const fresh = await conn.fetchTable(ds.target);
        const diff = computeLiveDiff(blk.headers || [], blk.rows || [], fresh.headers || [], fresh.rows || []);
        blk._liveDiff = diff.changed ? { ...diff, fresh, dataSource: ds, checkedAt: Date.now() } : null;
      } catch (_) {
        blk._liveDiff = null;
      }
    })
  );
  const firstChanged = blocks.find((b) => b?._liveDiff?.changed);
  slide._liveDiff = firstChanged ? firstChanged._liveDiff : null;
  return slide._liveDiff;
}

export function renderSubBlockLiveBadgeHtml(slide, bi) {
  const blk = getSlideBlocks(slide)[bi];
  const ld = blk?._liveDiff;
  if (!ld || !ld.changed) return "";
  return `<span class="ds-sub-live" data-sub-live="${bi}">
    <i></i><span>有 ${ld.count || 1} 处更新</span>
    <button type="button" data-open-sub-diff="${bi}">核对</button>
    <button type="button" data-dismiss-sub-diff="${bi}" title="忽略本次提示">×</button>
  </span>`;
}

export function renderLiveDiffBarHtml(slide) {
  if (!slide) return "";
  const blocks = getSlideBlocks(slide);
  const changedBlocks = blocks
    .map((b, bi) => ({ blk: b, bi, ld: b?._liveDiff }))
    .filter((x) => x.ld && x.ld.changed);

  if (!changedBlocks.length) {
    const legacyLd = slide._liveDiff;
    if (!legacyLd || !legacyLd.changed) return "";
    changedBlocks.push({ blk: blocks[0] || slide, bi: 0, ld: legacyLd });
  }

  const first = changedBlocks[0];
  const totalCount = changedBlocks.reduce((s, x) => s + (x.ld.count || 1), 0);
  const multiHint =
    isMultiBlockSlide(slide) && changedBlocks.length > 1
      ? `（涉及 ${changedBlocks.length} 张子表，共 ${totalCount} 处变更）`
      : `（共 ${first.ld.count || 1} 处数据更新）`;

  return `<div class="live-diff-bar" id="liveDiffBar">
    <span>⚠ 外部数据源有更新 ${escapeHtml(multiHint)} · 绝不自动覆盖你的解读文字或手工排版</span>
    <span class="sp"></span>
    <button type="button" class="btn btn-xs btn-pri" id="btnOpenLiveDiff" data-diff-bi="${first.bi}">核对差异并决定</button>
    <button type="button" class="btn btn-xs" id="btnDismissLiveDiff" data-diff-bi="${first.bi}">暂不处理</button>
  </div>`;
}

export function dismissBlockLiveDiff(slide, bi = null) {
  const blocks = getSlideBlocks(slide);
  if (bi !== null && blocks[bi]) {
    blocks[bi]._liveDiff = null;
  } else {
    blocks.forEach((b) => { if (b) b._liveDiff = null; });
  }
  const rem = blocks.find((b) => b?._liveDiff?.changed);
  slide._liveDiff = rem ? rem._liveDiff : null;
}

export function openLiveDiffModal(slide, { blockIdx = null, onApply } = {}) {
  const modal = $("liveDiffModal");
  const body = $("liveDiffBody");
  if (!modal || !body || !slide) return;

  const blocks = getSlideBlocks(slide);
  const bi =
    blockIdx !== null && blockIdx !== undefined
      ? Number(blockIdx)
      : Math.max(0, blocks.findIndex((b) => b?._liveDiff?.changed));
  const targetBlk = blocks[bi] || slide;
  const ld = targetBlk?._liveDiff || slide._liveDiff;
  if (!ld) return;

  const ds = ld.dataSource || getBlockDataSource(slide, bi);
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

  const blkLabel = isMultiBlockSlide(slide) ? `（子表 #${bi + 1}：${targetBlk.subtitle || "数据块"}）` : "";

  body.innerHTML = `
    <div class="muted-xs">检测到数据源 <b>${escapeHtml(ds?.label || ds?.target || "")}</b> ${escapeHtml(blkLabel)} 有以下变更。仅同步该表数值，你的「核心解读说明框」、列视图与标题文字将 100% 保留：</div>
    <table class="diff-tbl">
      <thead><tr><th>行标识</th><th>指标列</th><th>当前草稿值</th><th>最新数据源值</th><th>变化</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="5">表头或行结构发生变化</td></tr>'}</tbody>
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
      targetBlk.headers = JSON.parse(JSON.stringify(ld.fresh.headers || []));
      targetBlk.rows = JSON.parse(JSON.stringify(ld.fresh.rows || []));
      targetBlk.source_sig = computeTableSig(targetBlk.headers, targetBlk.rows);
      targetBlk.source_edited = false;
      targetBlk._liveDiff = null;
      syncPrimaryFromSubBlock0(slide);
      const rem = getSlideBlocks(slide).find((b) => b?._liveDiff?.changed);
      slide._liveDiff = rem ? rem._liveDiff : null;
      markDirty({ immediate: true });
      modal.hidden = true;
      showToast("已同步最新数据（原有讲解文字与排版已完整保留）");
      if (onApply) onApply();
    },
    { once: true }
  );
}
