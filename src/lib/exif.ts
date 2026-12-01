import { parseExifStamp, type WallClock } from "./time";

export function parseImageDate(buffer: ArrayBuffer): WallClock | null {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return parseJpeg(bytes);
  }
  if (isPng(bytes)) return parsePng(bytes);
  return null;
}

function isPng(bytes: Uint8Array): boolean {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8) return false;
  return sig.every((b, i) => bytes[i] === b);
}

function parseJpeg(bytes: Uint8Array): WallClock | null {
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd9) break;
    if (marker === 0xd8 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2) return null;
    const start = offset + 4;
    const end = offset + 2 + length;
    if (end > bytes.length) return null;
    if (marker === 0xe1 && hasExifHeader(bytes, start)) {
      const wall = parseTiff(bytes, start + 6);
      if (wall) return wall;
    }
    offset = end;
  }
  return null;
}

function hasExifHeader(bytes: Uint8Array, start: number): boolean {
  const header = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  return header.every((b, i) => bytes[start + i] === b);
}

function parsePng(bytes: Uint8Array): WallClock | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let timeChunk: WallClock | null = null;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const data = offset + 8;
    if (data + length > bytes.length) return timeChunk;
    if (type === "eXIf") {
      const wall = parseTiff(bytes, data);
      if (wall) return wall;
    }
    if (type === "tIME" && length >= 7) {
      timeChunk = {
        year: view.getUint16(data),
        month: bytes[data + 2],
        day: bytes[data + 3],
        hour: bytes[data + 4],
        minute: bytes[data + 5],
        second: bytes[data + 6],
      };
    }
    if (type === "IEND") break;
    offset = data + length + 4;
  }
  return timeChunk;
}

function parseTiff(bytes: Uint8Array, tiffStart: number): WallClock | null {
  if (tiffStart + 8 > bytes.length) return null;
  const little = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
  const big = bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d;
  if (!little && !big) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, little);
  const u32 = (offset: number) => view.getUint32(offset, little);
  if (u16(tiffStart + 2) !== 0x002a) return null;
  const ifd0 = tiffStart + u32(tiffStart + 4);
  const exifPointer = readLong(bytes, u16, u32, ifd0, 0x8769);
  const original = exifPointer == null
    ? null
    : readDate(bytes, u16, u32, tiffStart, tiffStart + exifPointer, [0x9003, 0x9004]);
  return original ?? readDate(bytes, u16, u32, tiffStart, ifd0, [0x0132]);
}

function readLong(
  bytes: Uint8Array,
  u16: (offset: number) => number,
  u32: (offset: number) => number,
  ifd: number,
  tag: number,
): number | null {
  if (ifd + 2 > bytes.length) return null;
  const count = u16(ifd);
  for (let i = 0; i < count; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > bytes.length) return null;
    if (u16(entry) === tag && u16(entry + 2) === 4) return u32(entry + 8);
  }
  return null;
}

function readDate(
  bytes: Uint8Array,
  u16: (offset: number) => number,
  u32: (offset: number) => number,
  tiffStart: number,
  ifd: number,
  tags: number[],
): WallClock | null {
  if (ifd + 2 > bytes.length) return null;
  const count = u16(ifd);
  for (const tag of tags) {
    for (let i = 0; i < count; i += 1) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > bytes.length) return null;
      if (u16(entry) !== tag || u16(entry + 2) !== 2) continue;
      const size = u32(entry + 4);
      if (size === 0 || size > 64) continue;
      const pos = size <= 4 ? entry + 8 : tiffStart + u32(entry + 8);
      let text = "";
      for (let c = 0; c < size - 1 && pos + c < bytes.length; c += 1) {
        text += String.fromCharCode(bytes[pos + c]);
      }
      const wall = parseExifStamp(text);
      if (wall) return wall;
    }
  }
  return null;
}
