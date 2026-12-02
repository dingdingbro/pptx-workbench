/** Global typography resolution & indentation exemption rules (1:1 with backend typography.py). */

export const DEFAULT_TYPOGRAPHY = {
  line_spacing: 1.30,
  first_line_indent_em: 0.0,
  space_after_pt: 3.0,
};

const BODY_ROLES = new Set(["annot", "etb_body", "theme_box", "warn_body", "free_body"]);

export function getGlobalTypo(draft) {
  const g = draft?.typography || {};
  return {
    line_spacing: Number(g.line_spacing) > 0 ? Number(g.line_spacing) : DEFAULT_TYPOGRAPHY.line_spacing,
    first_line_indent_em: Number.isFinite(Number(g.first_line_indent_em)) ? Number(g.first_line_indent_em) : 0,
    space_after_pt: Number.isFinite(Number(g.space_after_pt)) ? Number(g.space_after_pt) : DEFAULT_TYPOGRAPHY.space_after_pt,
  };
}

export function resolveBoxTypo(draft, slide, boxId, role, obj = null) {
  const g = getGlobalTypo(draft);
  const isBody = BODY_ROLES.has(role);
  const ov = slide?.box_overrides?.[boxId] || null;

  let ls = isBody ? g.line_spacing : 1.20;
  let ind = isBody ? g.first_line_indent_em : 0;
  let sa = isBody ? g.space_after_pt : 2.0;

  for (const src of [ov, obj]) {
    if (!src || typeof src !== "object") continue;
    if (src.line_spacing !== undefined && src.line_spacing !== null && src.line_spacing !== "") {
      ls = Number(src.line_spacing) || ls;
    }
    if (src.indent_em !== undefined && src.indent_em !== null && src.indent_em !== "") {
      ind = Number(src.indent_em);
    }
    if (src.space_after_pt !== undefined && src.space_after_pt !== null && src.space_after_pt !== "") {
      sa = Number(src.space_after_pt);
    }
  }

  return {
    line_spacing: Math.max(0.8, Math.min(3.0, ls)),
    indent_em: isBody ? Math.max(0, Math.min(6, ind)) : 0,
    space_after_pt: Math.max(0, Math.min(36, sa)),
    is_body: isBody,
  };
}
