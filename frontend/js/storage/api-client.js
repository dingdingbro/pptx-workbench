/** Thin HTTP client for PPTX Workbench FastAPI backend. */

export async function fetchAppConfig() {
  const r = await fetch("/api/config");
  if (!r.ok) throw new Error("无法加载系统配置");
  return r.json();
}

export async function fetchTemplates() {
  const r = await fetch("/api/templates");
  if (!r.ok) throw new Error("无法加载母版列表");
  const d = await r.json();
  return d.templates || [];
}

export async function fetchTemplateSlots(templateId) {
  const r = await fetch(`/api/templates/${encodeURIComponent(templateId)}/slots`);
  if (!r.ok) throw new Error("无法解析母版槽位");
  return r.json();
}

export function templateBgUrl(templateId, slot) {
  return `/api/templates/${encodeURIComponent(templateId)}/bg/${encodeURIComponent(slot)}`;
}

export async function uploadTemplateFile(file, name = "") {
  const fd = new FormData();
  fd.append("file", file);
  if (name) fd.append("name", name);
  const r = await fetch("/api/templates", { method: "POST", body: fd });
  if (!r.ok) {
    let msg = "母版上传失败";
    try { msg = (await r.json()).detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  return (await r.json()).template;
}

export async function updateTemplateLayoutMap(templateId, layoutMap) {
  const r = await fetch(`/api/templates/${encodeURIComponent(templateId)}/layout-map`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(layoutMap),
  });
  if (!r.ok) throw new Error("更新版式映射失败");
  return (await r.json()).template;
}

export async function setDefaultTemplate(templateId) {
  const r = await fetch(`/api/templates/${encodeURIComponent(templateId)}/default`, { method: "POST" });
  if (!r.ok) throw new Error("设为默认母版失败");
  return (await r.json()).template;
}

export async function deleteTemplateApi(templateId) {
  const r = await fetch(`/api/templates/${encodeURIComponent(templateId)}`, { method: "DELETE" });
  if (!r.ok) {
    let msg = "删除母版失败";
    try { msg = (await r.json()).detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  return true;
}

export async function exportPptxBlob(templateId, draft, localImages) {
  const r = await fetch("/api/export/pptx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      template_id: templateId,
      draft,
      local_images: localImages || {},
    }),
  });
  if (!r.ok) {
    let msg = "导出 .pptx 失败";
    try { msg = (await r.json()).detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  return r.blob();
}
