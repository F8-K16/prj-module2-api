const NEW_RELEASE_WINDOW_MS = 18 * 30 * 24 * 60 * 60 * 1000;

export function decodeBasicEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#0*39;|&#x0*27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function albumKind(value: string): string {
  const kind = value.trim().toLowerCase();
  if (kind === "ep") return "EP";
  if (kind === "single") return "Single";
  return "Album";
}

export function isRecentRelease(value: Date, now = new Date()): boolean {
  const time = value.getTime();
  if (!Number.isFinite(time)) return false;
  const age = now.getTime() - time;
  return age >= 0 && age <= NEW_RELEASE_WINDOW_MS;
}
