export function analyzerSvg(input: {
  clock: string;
  rows: { ssid: string; meta: string; dbm: number }[];
}): string {
  const rowH = 58;
  const height = 168 + input.rows.length * rowH;
  const rows = input.rows.map((row, index) => {
    const y = 150 + index * rowH;
    const width = Math.max(8, Math.min(120, Math.round(((row.dbm + 100) / 70) * 120)));
    const color = row.dbm >= -50 ? "#7ddea2" : row.dbm >= -70 ? "#e6c36a" : "#8d8d8d";
    return `
      <text x="20" y="${y}" fill="#f4f1ea" font-size="18" font-family="sans-serif">${escapeXml(row.ssid)}</text>
      <text x="20" y="${y + 22}" fill="#b7b1a6" font-size="13" font-family="sans-serif">${escapeXml(row.meta)}</text>
      <rect x="230" y="${y - 14}" width="${width}" height="8" rx="4" fill="${color}"/>
      <text x="338" y="${y}" fill="#f4f1ea" font-size="14" font-family="sans-serif" text-anchor="end">${row.dbm}</text>`;
  }).join("");
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="360" height="${height}" viewBox="0 0 360 ${height}">
  <rect width="360" height="${height}" fill="#161410"/>
  <rect x="118" y="10" width="124" height="22" rx="11" fill="#000"/>
  <text x="20" y="28" fill="#f4f1ea" font-size="14" font-family="sans-serif">${escapeXml(input.clock)}</text>
  <text x="300" y="28" fill="#f4f1ea" font-size="12" font-family="sans-serif">5G</text>
  <text x="20" y="78" fill="#d7c4a3" font-size="13" font-family="sans-serif">Wi-Fi ANALYZER</text>
  <text x="20" y="112" fill="#f7f3eb" font-size="28" font-family="sans-serif">무선랜 목록</text>
  <text x="338" y="112" fill="#8d887f" font-size="13" font-family="sans-serif" text-anchor="end">dBm</text>
  ${rows}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
