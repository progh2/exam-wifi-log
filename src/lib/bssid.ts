export function normalizeBssid(raw: string): string {
  const hex = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (hex.length !== 12) return "";
  return hex.match(/.{2}/g)!.join(":");
}

export function isHiddenSsid(ssid: string, hiddenFlag: boolean): boolean {
  if (hiddenFlag) return true;
  const value = ssid.trim().toLowerCase();
  return value === "" || value === "<hidden>" || value === "(hidden)" || value === "hidden" || value === "숨김";
}

export function isHotspotName(ssid: string): boolean {
  const value = ssid.trim().toLowerCase();
  if (!value) return false;
  return /galaxy|iphone|android\s*ap|androidap|아이폰|갤럭시|휴대용|hotspot|pixel|redmi|oneplus|xiaomi|wi-?fi\s*direct|^direct-/.test(value);
}
