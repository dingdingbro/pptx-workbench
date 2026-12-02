# Data Connector 开发与接入指南

PPTX Workbench 的数据工作台采用插件化 **Data Connector** 架构，允许团队零侵入接入内部 BI、数据库查询接口、飞书/钉钉多维表格导出接口、或任意 HTTP JSON / CSV 数据服务，并自动获得**克制型实时数据变动核对（绝不静默覆盖讲解文字）**能力。

---

## 1. 零代码直接接入外部 HTTP 接口（推荐）

内置的 `RestJsonConnector` 通过后端 CORS 安全代理端点 `POST /api/connectors/fetch-url` 支持以下三种标准返回格式：

### 格式 A：显式 `{ headers, rows }` JSON（推荐）
```json
{
  "headers": ["区域", "目标(万)", "实际(万)", "达成率"],
  "rows": [
    ["华东区", "1200", "1344", "112.0%"],
    ["华南区", "950", "988", "104.0%"]
  ]
}
```

### 格式 B：对象数组 JSON
```json
[
  { "团队": "交付一组", "工单数": 418, "按期率": "96.9%" },
  { "团队": "交付二组", "工单数": 362, "按期率": "94.2%" }
]
```

### 格式 C：标准 UTF-8 CSV
```csv
产线,4月,5月,6月,均分
A 产线,91,93,94,92.7
B 产线,86,88,87,87.0
```

在空白数据页的 **「② 接入 Data Connector 插件」** 或已有数据页的 **「↻ 重拉数据」** 弹窗中输入接口地址即可拉取。

---

## 2. 编写自定义前端 Data Connector 插件

在 `frontend/js/connectors/` 下新增模块并调用 `registerConnector()` 注册即可：

```js
import { registerConnector } from "./connector-registry.js";

export const MyErpConnector = {
  id: "my_erp",
  name: "企业 ERP 指标接口",
  async fetchTable(targetKey) {
    const res = await fetch(`/api/my-erp/report?key=${encodeURIComponent(targetKey)}`);
    const data = await res.json();
    return {
      id: targetKey,
      name: data.title || "ERP 报表",
      headers: data.columns,
      rows: data.records,
    };
  },
};

registerConnector(MyErpConnector);
```

---

## 3. 克制型变动核对机制（Live Diff）

当幻灯片记录了 `slide.data_source` 时，每次切换至该页，前端会静默调用 `checkSlideLiveUpdates(slide)` 与当前草稿表格逐格比对：
1. 若底层数据完全一致：界面零打扰；
2. 若检测到变更：在编辑区上方展示温和的琥珀色核对条，点击「核对差异并决定」弹出逐格变化与 `delta` 增量表；
3. 确认同步时，**仅刷新 `headers` 与 `rows`**，你的页面标题、二级说明、核心解读框 (`data_annot`) 及手动框体位置均 100% 保留。
