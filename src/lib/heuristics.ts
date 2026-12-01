import { VERY_STRONG_DBM } from "../config";
import type { ExamDay, IgnoreRule, KnownAp, Network, Room, Shot, ShotStatus, Slot } from "../types";
import { isHiddenSsid, isHotspotName, normalizeBssid } from "./bssid";
import { defaultSlots } from "./defaults";

export type RowTier = "primary" | "weak" | "ignored";
export type RowLevel = "ok" | "caution" | "suspect" | "none";

export type AnnotatedNetwork = Network & {
  tier: RowTier;
  level: RowLevel;
  labels: string[];
  ignoreNote: string;
  ignoreScope: "" | "room" | "school" | "other-room";
  ignoreRuleId: string;
};

export type EvalResult = {
  status: Exclude<ShotStatus, "미분석">;
  opinion: string;
  flags: string[];
  rows: AnnotatedNetwork[];
};

export type EvalInput = {
  networks: Network[];
  roomId: string;
  baseline: Network[];
  missingBaseline: boolean;
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  thresholdDbm: number;
  roomNames: Record<string, string>;
};

type IgnoreHit =
  | { kind: "ignored"; rule: IgnoreRule }
  | { kind: "other-room"; rule: IgnoreRule };

export function ruleMatches(rule: IgnoreRule, network: Network): boolean {
  const ssid = network.ssid.trim().toLowerCase();
  const bssid = normalizeBssid(network.bssid);
  const value = rule.value.trim().toLowerCase();
  if (!value) return false;
  if (rule.match === "bssid") return Boolean(bssid) && bssid === normalizeBssid(rule.value);
  if (!ssid) return false;
  if (rule.match === "ssid") return ssid === value;
  if (rule.match === "prefix") return ssid.startsWith(value);
  return ssid.includes(value);
}

/** 학교 전체와 이 교실 규칙은 빼고, 다른 교실 규칙은 세기가 기준 이상일 때만 다시 표시합니다. */
export function resolveIgnore(
  rules: IgnoreRule[],
  network: Network,
  roomId: string,
  thresholdDbm: number,
): IgnoreHit | null {
  const matched = rules.filter((rule) => ruleMatches(rule, network));
  const school = matched.find((rule) => rule.scope === "school");
  if (school) return { kind: "ignored", rule: school };
  const here = matched.find((rule) => rule.scope === "room" && rule.roomId === roomId);
  if (here) return { kind: "ignored", rule: here };
  const elsewhere = matched.find((rule) => rule.scope === "room" && rule.roomId && rule.roomId !== roomId);
  if (!elsewhere) return null;
  const strong = network.signalDbm == null || network.signalDbm >= thresholdDbm;
  if (!strong) return null;
  return { kind: "other-room", rule: elsewhere };
}

export function evaluateShot(input: EvalInput): EvalResult {
  const rows = input.networks.map((network) => annotate(network, input));
  rows.sort(compareRows);
  const primary = rows.filter((row) => row.tier === "primary");
  const suspects = primary.filter((row) => row.level === "suspect");
  const cautions = primary.filter((row) => row.level === "caution");
  const status: EvalResult["status"] = suspects.length > 0 ? "의심" : cautions.length > 0 ? "주의" : "정상";
  const flags = unique(primary.flatMap((row) => flagCodes(row)));
  return {
    status,
    opinion: buildOpinion(status, rows, input),
    flags,
    rows,
  };
}

export type DecoratedShot = {
  status: ShotStatus;
  liveStatus: ShotStatus;
  opinion: string;
  flags: string[];
  rows: AnnotatedNetwork[];
};

export function decorateShots(input: {
  shots: Shot[];
  slots: Slot[];
  rooms: Room[];
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  thresholdDbm: number;
}): Map<string, DecoratedShot> {
  const baselineSlot = input.slots.find((slot) => slot.kind === "baseline")?.id ?? "";
  const roomNames = Object.fromEntries(input.rooms.map((room) => [room.id, room.name]));
  const baselineByRoom = new Map<string, Network[]>();
  for (const shot of input.shots) {
    if (shot.slotId !== baselineSlot || shot.analysisStatus !== "done") continue;
    const list = baselineByRoom.get(shot.roomId) ?? [];
    list.push(...shot.networks);
    baselineByRoom.set(shot.roomId, list);
  }
  const out = new Map<string, DecoratedShot>();
  for (const shot of input.shots) {
    if (shot.analysisStatus !== "done") {
      out.set(shot.id, {
        status: shot.status,
        liveStatus: shot.status === "미분석" ? "정상" : shot.status === "의심" || shot.status === "주의" ? shot.status : "정상",
        opinion: shot.opinion,
        flags: shot.flags,
        rows: [],
      });
      continue;
    }
    const isBaseline = shot.slotId === baselineSlot;
    const baseline = isBaseline ? [] : baselineByRoom.get(shot.roomId) ?? [];
    const live = evaluateShot({
      networks: shot.networks,
      roomId: shot.roomId,
      baseline,
      missingBaseline: !isBaseline && baseline.length === 0,
      knownAps: input.knownAps,
      ignoreRules: input.ignoreRules,
      thresholdDbm: input.thresholdDbm,
      roomNames,
    });
    out.set(shot.id, {
      status: shot.statusSource === "teacher" ? shot.status : live.status,
      liveStatus: live.status,
      opinion: live.opinion,
      flags: live.flags,
      rows: live.rows,
    });
  }
  return out;
}

export function decorateAll(input: {
  shots: Shot[];
  days: ExamDay[];
  rooms: Room[];
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  thresholdDbm: number;
}): Map<string, DecoratedShot> {
  const grouped = new Map<string, Shot[]>();
  for (const shot of input.shots) {
    const list = grouped.get(shot.day) ?? [];
    list.push(shot);
    grouped.set(shot.day, list);
  }
  const out = new Map<string, DecoratedShot>();
  for (const [day, shots] of grouped) {
    const slots = input.days.find((item) => item.date === day)?.slots ?? defaultSlots();
    const part = decorateShots({ ...input, shots, slots });
    for (const [id, value] of part) out.set(id, value);
  }
  return out;
}

function annotate(network: Network, input: EvalInput): AnnotatedNetwork {
  const hidden = isHiddenSsid(network.ssid, network.hidden);
  const hit = resolveIgnore(input.ignoreRules, network, input.roomId, input.thresholdDbm);
  const weak = network.signalDbm != null && network.signalDbm < input.thresholdDbm;
  const base: AnnotatedNetwork = {
    ...network,
    hidden,
    tier: "primary",
    level: "ok",
    labels: [],
    ignoreNote: "",
    ignoreScope: "",
    ignoreRuleId: "",
  };
  if (hit?.kind === "ignored") {
    base.tier = "ignored";
    base.level = "none";
    base.ignoreScope = hit.rule.scope;
    base.ignoreRuleId = hit.rule.id;
    base.ignoreNote = hit.rule.note;
    base.labels = [hit.rule.scope === "school" ? "학교 전체 무시" : "이 교실 무시"];
    if (hit.rule.note) base.labels.push(hit.rule.note);
    return base;
  }
  if (weak) {
    base.tier = "weak";
    base.level = "none";
    base.labels = ["약함"];
    return base;
  }
  if (hit?.kind === "other-room") {
    const roomName = input.roomNames[hit.rule.roomId] || hit.rule.roomId;
    const very = network.signalDbm != null && network.signalDbm >= VERY_STRONG_DBM;
    const hotspot = isHotspotName(network.ssid) || hidden;
    base.level = very || hotspot ? "suspect" : "caution";
    base.ignoreScope = "other-room";
    base.ignoreRuleId = hit.rule.id;
    base.ignoreNote = hit.rule.note;
    base.labels = [`${roomName} 전용 기기`];
    if (very) base.labels.push("매우 셈");
    if (isHotspotName(network.ssid)) base.labels.push("핫스팟 이름");
    if (hidden) base.labels.push("숨은 이름");
    return base;
  }
  const known = matchKnown(input.knownAps, network);
  const seen = inBaseline(input.baseline, network);
  if (isHotspotName(network.ssid)) {
    base.level = "suspect";
    base.labels = ["핫스팟 이름"];
  } else if (hidden) {
    base.level = "suspect";
    base.labels = ["숨은 이름"];
  } else if (known.by === "bssid") {
    base.level = "ok";
    base.labels = ["등록 AP"];
  } else if (known.by === "ssid") {
    base.level = "ok";
    base.labels = ["등록 AP (이름만)"];
  } else if (network.signalDbm != null && network.signalDbm >= VERY_STRONG_DBM) {
    base.level = "suspect";
    base.labels = ["매우 셈", "목록에 없음"];
  } else if (!seen) {
    base.level = "caution";
    base.labels = [input.missingBaseline ? "등록 AP 아님" : "아침에 없던 이름"];
  } else {
    base.level = "ok";
    base.labels = ["아침과 같음"];
  }
  return base;
}

function matchKnown(aps: KnownAp[], network: Network): { by: "bssid" | "ssid" | "none" } {
  const bssid = normalizeBssid(network.bssid);
  if (bssid) {
    const found = aps.some((ap) => ap.bssid && normalizeBssid(ap.bssid) === bssid);
    return { by: found ? "bssid" : "none" };
  }
  const ssid = network.ssid.trim().toLowerCase();
  if (!ssid) return { by: "none" };
  const found = aps.some((ap) => ap.ssid.trim().toLowerCase() === ssid);
  return { by: found ? "ssid" : "none" };
}

function inBaseline(baseline: Network[], network: Network): boolean {
  const bssid = normalizeBssid(network.bssid);
  const ssid = network.ssid.trim().toLowerCase();
  return baseline.some((item) => {
    const other = normalizeBssid(item.bssid);
    if (bssid && other && bssid === other) return true;
    return Boolean(ssid) && ssid === item.ssid.trim().toLowerCase();
  });
}

function compareRows(a: AnnotatedNetwork, b: AnnotatedNetwork): number {
  const tier = { primary: 0, weak: 1, ignored: 2 };
  const level = { suspect: 0, caution: 1, ok: 2, none: 3 };
  if (tier[a.tier] !== tier[b.tier]) return tier[a.tier] - tier[b.tier];
  if (a.tier === "primary" && level[a.level] !== level[b.level]) return level[a.level] - level[b.level];
  return (b.signalDbm ?? -999) - (a.signalDbm ?? -999);
}

function flagCodes(row: AnnotatedNetwork): string[] {
  if (row.level === "suspect" && row.ignoreScope === "other-room") return ["other-room", "suspect"];
  if (row.level === "caution" && row.ignoreScope === "other-room") return ["other-room"];
  if (row.level === "suspect" && row.labels.includes("핫스팟 이름")) return ["hotspot"];
  if (row.level === "suspect" && row.labels.includes("숨은 이름")) return ["hidden"];
  if (row.level === "suspect") return ["very-strong"];
  if (row.level === "caution") return ["new-ssid"];
  return [];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function buildOpinion(status: EvalResult["status"], rows: AnnotatedNetwork[], input: EvalInput): string {
  const ignored = rows.filter((row) => row.tier === "ignored").length;
  const weak = rows.filter((row) => row.tier === "weak").length;
  const lines: string[] = [];
  if (rows.length === 0) {
    return "화면에서 무선랜 목록을 읽지 못했습니다. 사진을 다시 확인하세요.";
  }
  const flagged = rows.filter((row) => row.tier === "primary" && (row.level === "suspect" || row.level === "caution"));
  if (flagged.length === 0) {
    lines.push("기준 이상으로 새로운 의심 신호는 없습니다.");
  } else {
    lines.push(status === "의심" ? "의심 기기로 보이는 신호가 있습니다." : "확인이 필요한 미등록 신호가 있습니다.");
    for (const row of flagged.slice(0, 5)) {
      lines.push(`· ${rowLabel(row, input.roomNames)}`);
    }
    if (flagged.length > 5) lines.push(`· 외 ${flagged.length - 5}개`);
  }
  if (input.missingBaseline) lines.push("이 교실의 아침 사전점검 기록이 없어, 아침 목록과는 비교하지 않았습니다.");
  lines.push(`세기 기준 ${input.thresholdDbm}dBm 이상만 판정에 넣었습니다. 무시한 신호 ${ignored}개, 약한 신호 ${weak}개는 빼 두었습니다.`);
  lines.push("다른 교실 전용으로 무시된 기기가 이 교실에서 기준 이상으로 보이면 다시 표시합니다.");
  return lines.join("\n");
}

function rowLabel(row: AnnotatedNetwork, roomNames: Record<string, string>): string {
  const name = row.hidden && !row.ssid.trim() ? "(숨은 이름)" : row.ssid || "(이름 없음)";
  const signal = row.signalDbm == null ? "세기 불명" : `${row.signalDbm}dBm`;
  const band = row.band ? `${row.band}GHz` : "대역 불명";
  const why = row.labels.join(", ");
  const room = row.ignoreScope === "other-room" ? roomNamesFromNote(row, roomNames) : "";
  return `${name} (${band}, ${signal}${room}) — ${why}`;
}

function roomNamesFromNote(row: AnnotatedNetwork, _roomNames: Record<string, string>): string {
  const label = row.labels.find((item) => item.endsWith("전용 기기"));
  return label ? `, ${label}` : "";
}
