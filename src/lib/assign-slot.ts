import type { Slot } from "../types";
import { hmToMinutes, seoulMinutes } from "./time";

export type SlotAssignment = {
  slotId: string;
  confidence: "high" | "low";
  note: string;
};

export function assignSlot(when: Date, slots: Slot[]): SlotAssignment | null {
  if (slots.length === 0) return null;
  const minutes = seoulMinutes(when);
  const ranges = slots.map((slot) => ({
    slot,
    start: hmToMinutes(slot.start),
    end: hmToMinutes(slot.end),
  }));
  const inside = ranges.filter((range) => minutes >= range.start && minutes <= range.end);
  if (inside.length === 1) {
    return { slotId: inside[0].slot.id, confidence: "high", note: `${inside[0].slot.name} 시간 안입니다.` };
  }
  if (inside.length > 1) {
    inside.sort((a, b) => distance(minutes, a) - distance(minutes, b));
    return { slotId: inside[0].slot.id, confidence: "low", note: "시간이 겹칩니다. 교시를 확인하세요." };
  }
  const margin = ranges.filter((range) => minutes >= range.start - 10 && minutes <= range.end + 10);
  if (margin.length > 0) {
    margin.sort((a, b) => distance(minutes, a) - distance(minutes, b));
    return {
      slotId: margin[0].slot.id,
      confidence: "low",
      note: `${margin[0].slot.name} 경계 시각입니다. 확인하세요.`,
    };
  }
  const nearest = [...ranges].sort((a, b) => distance(minutes, a) - distance(minutes, b))[0];
  return {
    slotId: nearest.slot.id,
    confidence: "low",
    note: "비는 시간에 가깝습니다. 교시를 확인하세요.",
  };
}

function distance(minutes: number, range: { start: number; end: number }): number {
  if (minutes < range.start) return range.start - minutes;
  if (minutes > range.end) return minutes - range.end;
  return 0;
}
