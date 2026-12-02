/** Live theme token derivation & CSS variable injection (syncs with template theme1.xml / presets). */

const FONT_CSS_MAP = {
  "黑体": '"SimHei", "Heiti SC", "Hiragino Sans GB", "PingFang SC", "Microsoft YaHei", sans-serif',
  "微软雅黑": '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif',
  "思源黑体 CN": '"Source Han Sans CN", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  "苹方-简": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  "宋体": '"SimSun", "Songti SC", Georgia, serif',
  "Arial": 'Arial, Helvetica, "PingFang SC", sans-serif',
  "Calibri": 'Calibri, "Helvetica Neue", "PingFang SC", sans-serif',
};

function hexToHsl(hex) {
  const h = String(hex || "#2563EB").replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let hue = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: hue = (g - b) / d + (g < b ? 6 : 0); break;
      case g: hue = (b - r) / d + 2; break;
      default: hue = (r - g) / d + 4; break;
    }
    hue /= 6;
  }
  return [hue, s, l];
}

function hslToHex(h, s, l) {
  const cl = Math.max(0, Math.min(1, l));
  const cs = Math.max(0, Math.min(1, s));
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r, g, b;
  if (cs === 0) {
    r = g = b = cl;
  } else {
    const q = cl < 0.5 ? cl * (1 + cs) : cl + cs - cl * cs;
    const p = 2 * cl - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return (
    "#" +
    [r, g, b]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function deriveClientTokens(primaryHex) {
  const [h, s, l] = hexToHsl(primaryHex);
  const ml = Math.max(0.34, Math.min(0.54, l));
  const ms = s > 0.08 ? Math.max(0.18, Math.min(0.88, s)) : s;
  return {
    primary_main: hslToHex(h, ms, ml),
    primary_deep: hslToHex(h, Math.min(0.92, ms * 1.05), Math.max(0.24, ml - 0.1)),
    primary_mid: hslToHex(h, ms * 0.94, Math.min(0.62, ml + 0.09)),
    primary_soft: hslToHex(h, ms * 0.8, Math.min(0.74, ml + 0.22)),
    primary_pale: hslToHex(h, Math.min(0.55, ms * 0.65), 0.88),
    tint_bg: hslToHex(h, Math.min(0.55, ms * 0.6), 0.96),
    tint_line: hslToHex(h, Math.min(0.45, ms * 0.45), 0.87),
  };
}

export function resolveActiveTokens(themeCfg, templateDerivedTheme, presets) {
  const cfg = themeCfg || { mode: "template", preset_id: "executive_slate" };
  if (cfg.mode === "custom" && cfg.custom_primary) {
    return Object.assign({ label: "自定义色" }, deriveClientTokens(cfg.custom_primary));
  }
  if (cfg.mode === "preset") {
    const found = (presets || []).find((p) => p.id === cfg.preset_id) || (presets || [])[0];
    if (found?.tokens) {
      return Object.assign({ label: found.name.split(" ")[0] }, found.tokens);
    }
  }
  if (templateDerivedTheme?.primary_main) {
    return Object.assign({ label: "模板主题" }, templateDerivedTheme);
  }
  return Object.assign({ label: "商务深蓝" }, deriveClientTokens("#2563EB"));
}

export function applyThemeToDocument(tokens, fontFamily = "黑体") {
  const root = document.documentElement;
  if (tokens) {
    root.style.setProperty("--theme-primary", tokens.primary_main || "#2563EB");
    root.style.setProperty("--theme-deep", tokens.primary_deep || "#1D4ED8");
    root.style.setProperty("--theme-mid", tokens.primary_mid || "#3B82F6");
    root.style.setProperty("--theme-soft", tokens.primary_soft || "#93C5FD");
    root.style.setProperty("--theme-pale", tokens.primary_pale || "#DBEAFE");
    root.style.setProperty("--theme-tint", tokens.tint_bg || "#EFF6FF");
    root.style.setProperty("--theme-tint-line", tokens.tint_line || "#BFDBFE");
  }
  const fontCss = FONT_CSS_MAP[fontFamily] || `"${fontFamily}", ${FONT_CSS_MAP["黑体"]}`;
  root.style.setProperty("--font-slide", fontCss);
}
