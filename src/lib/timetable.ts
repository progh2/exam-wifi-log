import type { ExamDay, Room, Slot, TimetableDraft } from "../types";
import { naKey } from "./defaults";

export function validateDay(day: ExamDay): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) return "날짜 형식이 잘못되었습니다.";
  if (!day.title.trim()) return "날짜 이름을 적으세요.";
  if (day.title.trim().length > 80) return "날짜 이름이 너무 깁니다.";
  if (day.slots.length === 0) return "교시를 하나 이상 두세요.";
  if (day.slots.length > 16) return "교시는 16개를 넘길 수 없습니다.";
  const ids = new Set<string>();
  for (const slot of day.slots) {
    if (!slot.name.trim()) return "교시 이름이 비어 있습니다.";
    if (!/^\d{2}:\d{2}$/.test(slot.start) || !/^\d{2}:\d{2}$/.test(slot.end)) return "시간은 07:20처럼 적습니다.";
    if (slot.start >= slot.end) return `${slot.name}의 시작이 끝보다 늦습니다.`;
    if (ids.has(slot.id)) return "교시가 겹칩니다.";
    ids.add(slot.id);
  }
  return null;
}

export function applyDraft(day: ExamDay, draft: TimetableDraft, rooms: Room[]): ExamDay {
  const slots = draft.slots.length > 0 ? draft.slots : day.slots;
  const na: string[] = [];
  for (const item of draft.naByRoomName) {
    const room = rooms.find((candidate) => candidate.name.trim() === item.roomName.trim());
    const slot = slots.find((candidate) => candidate.name.trim() === item.slotName.trim());
    if (room && slot) na.push(naKey(room.id, slot.id));
  }
  return {
    ...day,
    title: draft.title.trim() || day.title,
    slots,
    na,
  };
}

export function emptySlot(partial: Partial<Slot> = {}): Slot {
  return {
    id: partial.id || `s-${crypto.randomUUID().slice(0, 8)}`,
    name: partial.name || "새 교시",
    start: partial.start || "16:00",
    end: partial.end || "17:00",
    kind: partial.kind || "period",
  };
}
