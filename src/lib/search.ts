/** Reads a URL search value as text; the router parses "12" as a number. */
export function searchText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}
