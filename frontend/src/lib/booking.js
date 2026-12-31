/** Where "Book" goes: players book inside their dashboard (e-tickets, points), everyone else on /book. */
export function bookPath(user, kind, id) {
  const q = new URLSearchParams(Object.entries({ kind, id }).filter(([, v]) => v)).toString();
  return `${user?.role === "user" ? "/dashboard/book" : "/book"}${q ? `?${q}` : ""}`;
}
