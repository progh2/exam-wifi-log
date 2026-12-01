export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function safeUrl(url: string): string {
  if (url.startsWith("data:image/") || url.startsWith("blob:") || url.startsWith("https://")) return url;
  return "";
}

export function signalWidth(dbm: number | null): number {
  if (dbm == null) return 0;
  const clamped = Math.max(-100, Math.min(-30, dbm));
  return Math.round(((clamped + 100) / 70) * 100);
}
