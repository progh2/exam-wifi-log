import { DEFAULT_THRESHOLD_DBM } from "../config";
import type { IgnoreRule, KnownAp, Room, Slot } from "../types";

export { DEFAULT_THRESHOLD_DBM };

export function defaultRooms(): Room[] {
  const rooms: Room[] = [];
  let order = 0;
  for (const grade of [1, 2]) {
    for (let n = 1; n <= 6; n += 1) {
      rooms.push({ id: `r-${grade}-${n}`, name: `${grade}-${n}`, order, active: true });
      order += 1;
    }
  }
  rooms.push({ id: "r-extra", name: "교사실", order, active: true });
  return rooms;
}

export function defaultSlots(): Slot[] {
  return [
    { id: "baseline", name: "아침 사전점검", start: "07:20", end: "08:10", kind: "baseline" },
    { id: "p1", name: "1교시", start: "08:40", end: "10:00", kind: "period" },
    { id: "p2", name: "2교시", start: "10:20", end: "11:40", kind: "period" },
    { id: "p3", name: "3교시", start: "13:00", end: "14:20", kind: "period" },
    { id: "p4", name: "4교시", start: "14:40", end: "16:00", kind: "period" },
  ];
}

export function defaultKnownAps(): KnownAp[] {
  return [
    { id: "ap-secure-5", ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:DD:EE:01", note: "복도 5GHz (예시)" },
    { id: "ap-secure-24", ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:DD:EE:02", note: "복도 2.4GHz (예시)" },
    { id: "ap-exam", ssid: "SCHOOL-EXAM", bssid: "AA:BB:CC:DD:EE:10", note: "고사실 전용 (예시)" },
  ];
}

/** 학교 전체로 넣을 이웃 공유기 예시. 가전 DIRECT는 교실마다 다르므로 넣지 않습니다. */
export function suggestedSchoolIgnores(addedBy: string): Omit<IgnoreRule, "id">[] {
  return [
    { scope: "school", roomId: "", match: "contains", value: "iptime", note: "이웃 공유기 (ipTIME)", addedBy },
    { scope: "school", roomId: "", match: "contains", value: "mercusys", note: "이웃 공유기", addedBy },
    { scope: "school", roomId: "", match: "contains", value: "kt_giga", note: "이웃 통신사 와이파이", addedBy },
  ];
}

export function naKey(roomId: string, slotId: string): string {
  return `${roomId}|${slotId}`;
}

export function isNa(na: string[], roomId: string, slotId: string): boolean {
  return na.includes(naKey(roomId, slotId));
}
