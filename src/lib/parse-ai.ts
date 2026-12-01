import { normalizeBands } from "./bands";
import type { Band, Network, Slot, TimetableDraft, WifiRead } from "../types";

export function requireWifiJson(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("응답 본문이 비어 있습니다.");
  if (!/networks|coveredBands/.test(trimmed)) {
    throw new Error(`응답이 와이파이 JSON이 아닙니다. ${trimmed.slice(0, 180)}`);
  }
  return trimmed;
}

export function parseWifiRead(text: string): WifiRead {
  const data = readObject(text);
  const networks = Array.isArray(data.networks) ? data.networks.map(readNetwork).filter((item) => item != null) : [];
  const coveredRaw = Array.isArray(data.coveredBands) ? data.coveredBands.map(asBand) : [];
  return {
    networks,
    opinion: asString(data.opinion).slice(0, 2000),
    statusBarTime: asString(data.statusBarTime).slice(0, 16),
    coveredBands: normalizeBands(coveredRaw),
  };
}

export function parseTimetableDraft(text: string): TimetableDraft {
  const data = readObject(text);
  const slots = Array.isArray(data.slots) ? data.slots.map(readSlot).filter((item) => item != null) : [];
  const naRaw = Array.isArray(data.na) ? data.na : [];
  const naByRoomName = naRaw.map((item) => {
    const row = asRecord(item);
    return { roomName: asString(row.room), slotName: asString(row.slot) };
  }).filter((item) => item.roomName && item.slotName);
  return {
    title: asString(data.title).slice(0, 80),
    slots,
    naByRoomName,
    notes: asString(data.notes).slice(0, 2000),
  };
}

function readNetwork(value: unknown): Network | null {
  const row = asRecord(value);
  const ssid = asString(row.ssid).slice(0, 64);
  const band = asBand(row.band);
  const channel = asInt(row.channel);
  const signal = asInt(row.signalDbm);
  if (!ssid && !row.hidden && !row.bssid) return null;
  return {
    ssid,
    bssid: asString(row.bssid).slice(0, 20),
    band,
    channel: channel != null && channel >= 0 && channel < 300 ? channel : null,
    signalDbm: signal != null && signal > -200 && signal < 20 ? signal : null,
    hidden: Boolean(row.hidden) || ssid === "",
  };
}

function readSlot(value: unknown, index = 0): Slot | null {
  const row = asRecord(value);
  const name = asString(row.name).slice(0, 40);
  const start = normalizeHm(asString(row.start));
  const end = normalizeHm(asString(row.end));
  if (!name || !start || !end) return null;
  const kind = row.kind === "baseline" || /사전|아침/.test(name) ? "baseline" : "period";
  const id = kind === "baseline" && index === 0 ? "baseline" : `p-${index + 1}`;
  return { id, name, start, end, kind };
}

function normalizeHm(value: string): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function asBand(value: unknown): Band {
  const text = asString(value).trim().toLowerCase();
  if (!text || text === "unknown" || text === "none" || text === "null") return "";
  if (text.startsWith("2.4") || text === "2") return "2.4";
  if (text.startsWith("5")) return "5";
  if (text.startsWith("6")) return "6";
  return "";
}

function readObject(text: string): Record<string, unknown> {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return asRecord(JSON.parse(trimmed));
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return asRecord(JSON.parse(trimmed.slice(start, end + 1)));
      } catch {
        return {};
      }
    }
    return {};
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) return Math.round(Number(value));
  return null;
}
