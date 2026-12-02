/** External HTTP(S) JSON / CSV Data Connector (via backend CORS-safe proxy). */
import { registerConnector } from "./connector-registry.js";

export const RestJsonConnector = {
  id: "rest_json",
  name: "外部 HTTP JSON / CSV 接口",
  async fetchTable(url) {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl) throw new Error("请输入有效的 http:// 或 https:// 接口地址");
    const r = await fetch("/api/connectors/fetch-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: cleanUrl }),
    });
    if (!r.ok) {
      let msg = "拉取外部数据源失败";
      try { msg = (await r.json()).detail || msg; } catch (_) {}
      throw new Error(msg);
    }
    const d = await r.json();
    return {
      id: cleanUrl,
      name: cleanUrl.split("/").pop() || "外部数据表",
      headers: d.headers || [],
      rows: d.rows || [],
    };
  },
};

registerConnector(RestJsonConnector);
