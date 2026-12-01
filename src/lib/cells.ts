import type { ShotStatus } from "../types";

const RANK: Record<ShotStatus, number> = { 의심: 4, 주의: 3, 미분석: 2, 정상: 1 };

export type CellKind = "na" | "missing" | "done";

export function cellSummary(input: {
  na: boolean;
  shots: { status: ShotStatus; starred: boolean }[];
}): { kind: CellKind; status: ShotStatus | null; count: number; starred: boolean } {
  if (input.shots.length === 0) {
    return { kind: input.na ? "na" : "missing", status: null, count: 0, starred: false };
  }
  const status = input.shots.reduce((worst, shot) => (RANK[shot.status] > RANK[worst] ? shot.status : worst), "정상" as ShotStatus);
  return {
    kind: "done",
    status,
    count: input.shots.length,
    starred: input.shots.some((shot) => shot.starred),
  };
}

export function visibleDays<T extends { date: string; kind: "real" | "test" }>(
  days: T[],
  filter: "real" | "test" | "all",
): T[] {
  return days
    .filter((day) => filter === "all" || day.kind === filter)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function pickInitialDate<T extends { date: string; kind: "real" | "test" }>(
  days: T[],
  filter: "real" | "test" | "all",
  today: string,
): string | null {
  const visible = visibleDays(days, filter);
  const exact = visible.find((day) => day.date === today);
  if (exact) return exact.date;
  const upcoming = visible.find((day) => day.date >= today);
  if (upcoming) return upcoming.date;
  return visible[visible.length - 1]?.date ?? null;
}
