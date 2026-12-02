/** Built-in Neutral Sample Data Connector (fetches /api/connectors/samples with offline fallback). */
import { registerConnector } from "./connector-registry.js";

const FALLBACK_SAMPLES = [
  {
    id: "regional_sales",
    name: "区域季度营收与达成率",
    hint: "5 大区目标 / 实际 / 达成率 / 同比",
    headers: ["区域", "目标(万)", "实际(万)", "同比", "达成率"],
    rows: [
      ["华东区", "1200", "1344", "+14.2%", "112.0%"],
      ["华南区", "950", "988", "+9.8%", "104.0%"],
      ["华北区", "820", "779", "+4.1%", "95.0%"],
      ["西南区", "600", "528", "-2.3%", "88.0%"],
      ["西北区", "450", "378", "+1.5%", "84.0%"],
    ],
  },
  {
    id: "ops_sla",
    name: "服务团队月度 SLA 履约总览",
    hint: "订单量 / 按期交付 / 逾期项 / 按期率",
    headers: ["团队", "工单总数", "按期完成", "逾期项", "返工项", "按期率"],
    rows: [
      ["交付一组", "418", "405", "4", "3", "96.9%"],
      ["交付二组", "362", "341", "9", "5", "94.2%"],
      ["交付三组", "295", "270", "12", "7", "91.5%"],
      ["交付四组", "241", "207", "18", "11", "85.9%"],
      ["支持中心", "168", "161", "3", "2", "95.8%"],
    ],
  },
  {
    id: "quality_trend",
    name: "产线质检月度评分趋势",
    hint: "5 产线 4~9 月得分矩阵 + 历史均分（含缺月断线）",
    headers: ["产线", "4月", "5月", "6月", "7月", "8月", "9月", "均分"],
    rows: [
      ["A 产线", "91", "93", "94", "95", "96", "97", "94.3"],
      ["B 产线", "86", "88", "87", "90", "91", "93", "89.2"],
      ["C 产线", "—", "84", "86", "85", "88", "90", "86.6"],
      ["D 产线", "82", "79", "83", "84", "86", "88", "83.7"],
      ["E 产线", "78", "76", "79", "81", "83", "85", "80.3"],
    ],
  },
  {
    id: "project_milestones",
    name: "重点项目交付里程碑看板",
    hint: "需求 / 研发 / 联调 / 上线状态与完成率",
    headers: ["项目模块", "负责人", "完成率", "当前状态", "计划节点"],
    rows: [
      ["核心引擎重构", "研发一组", "100%", "已完成", "09-15"],
      ["数据总线对接", "平台团队", "100%", "已完成", "09-22"],
      ["报表导出压测", "质量团队", "85%", "推进中", "10-10"],
      ["权限审计改造", "安全团队", "62%", "滞后预警", "10-05"],
      ["客户试点上线", "交付团队", "92%", "推进中", "10-20"],
    ],
  },
];

export const SampleConnector = {
  id: "sample",
  name: "内置商务示例数据集",
  async listDatasets() {
    try {
      const r = await fetch("/api/connectors/samples");
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d.datasets) && d.datasets.length) return d.datasets;
      }
    } catch (_) {}
    return FALLBACK_SAMPLES.map(({ id, name, hint }) => ({ id, name, hint }));
  },
  async fetchTable(datasetId) {
    try {
      const r = await fetch(`/api/connectors/samples/${encodeURIComponent(datasetId)}`);
      if (r.ok) return await r.json();
    } catch (_) {}
    const fb = FALLBACK_SAMPLES.find((x) => x.id === datasetId) || FALLBACK_SAMPLES[0];
    return JSON.parse(JSON.stringify(fb));
  },
};

registerConnector(SampleConnector);
