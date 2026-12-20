/**
 * The "DQD system theme" for posters: palette colours read at runtime from the design tokens in styles/app.css
 * (`:root` = Graphite / dark, `[data-theme="light"]` = Paper / light). Nothing here hard-codes a colour.
 */
export const TOKEN_FOR = {
  bg: "--bg", bg2: "--bg-2", surface: "--surface-solid", text: "--text", muted: "--muted", primary: "--primary",
  primaryInk: "--primary-ink", onPrimary: "--on-primary", success: "--success", warn: "--warn", danger: "--danger", star: "--star",
};

function fromStyle(style) {
  const out = {};
  for (const [role, token] of Object.entries(TOKEN_FOR)) {
    const v = style.getPropertyValue(token).trim();
    if (v) out[role] = v;
  }
  return out;
}

/** { dark, light } palettes from the token rules in the loaded stylesheets; falls back to the live computed values. */
export function readPalettes() {
  let dark = null;
  let light = null;
  for (const sheet of Array.from(document.styleSheets)) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; } // cross-origin sheets (web fonts) can't be read
    for (const rule of Array.from(rules || [])) {
      const sel = rule.selectorText || "";
      if (!sel.includes(":root") || !rule.style?.getPropertyValue("--bg")) continue;
      if (sel.includes('data-theme="light"')) light = { ...(light || {}), ...fromStyle(rule.style) };
      else if (!sel.includes("data-theme") || sel.includes('data-theme="dark"')) dark = { ...(dark || {}), ...fromStyle(rule.style) };
    }
  }
  const live = fromStyle(getComputedStyle(document.documentElement));
  const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  dark = { ...(current === "dark" ? live : {}), ...(dark || live) };
  light = { ...(current === "light" ? live : {}), ...(light || live) };
  return { dark, light };
}

/** A single token value (for editor chrome such as selection handles). */
export function token(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
