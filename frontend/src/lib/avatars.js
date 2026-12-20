import { fileVariant } from "./files.js";

/** The 20 cartoon avatars every account starts with (files in /public/avatars). */
export const AVATARS = [
  "Boo Buddy", "Zorp", "Bolt", "Purrcy", "Sir Ribbit", "Pandamonium", "Glorp", "Pepperoni Pete", "Avo Cado", "Rex",
  "Inky", "Waddles", "Professor Hoot", "Señor Banana", "Sprinkles", "Pugsley", "Taco Tuesday", "Shadow", "Prickles", "Zed",
].map((name, i) => ({ key: `fun-${String(i + 1).padStart(2, "0")}`, name }));

export const presetUrl = (key) => `/avatars/${key}.svg`;

/** Photo if uploaded, else the account's cartoon (or a stable pick from its id for older payloads). */
export function avatarSrc(user) {
  if (!user) return null;
  if (user.avatar_url) return fileVariant(user.avatar_url, "thumb"); // 320 px copy: plenty for any avatar size
  if (user.avatar_preset) return presetUrl(user.avatar_preset);
  const seed = [...String(user.id || user.email || user.full_name || "x")].reduce((a, c) => a + c.charCodeAt(0), 0);
  return presetUrl(AVATARS[seed % AVATARS.length].key);
}
