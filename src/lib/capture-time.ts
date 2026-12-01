import type { CaptureSource } from "../types";
import { parseImageDate } from "./exif";
import { parseClockText, wallClockToDate, type WallClock } from "./time";

export type CaptureDetection = {
  date: Date;
  source: CaptureSource;
  note: string;
};

const NAME_PATTERNS = [
  /(?:Screenshot|스크린샷)[_-](\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/i,
  /(?:Screenshot|스크린샷)[_-](\d{8})[_-](\d{6})/i,
];

export function parseScreenshotName(name: string): WallClock | null {
  for (const pattern of NAME_PATTERNS) {
    const match = pattern.exec(name);
    if (!match) continue;
    if (match[1].length === 8) {
      const digits = match[1];
      const clock = match[2];
      return {
        year: Number(digits.slice(0, 4)),
        month: Number(digits.slice(4, 6)),
        day: Number(digits.slice(6, 8)),
        hour: Number(clock.slice(0, 2)),
        minute: Number(clock.slice(2, 4)),
        second: Number(clock.slice(4, 6)),
      };
    }
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      hour: Number(match[4]),
      minute: Number(match[5]),
      second: Number(match[6]),
    };
  }
  return null;
}

export async function detectCaptureTime(file: File): Promise<CaptureDetection> {
  const named = parseScreenshotName(file.name);
  if (named) {
    return {
      date: wallClockToDate(named),
      source: "filename",
      note: "파일 이름에서 찍은 시각을 읽었습니다.",
    };
  }
  try {
    const head = await file.slice(0, 512 * 1024).arrayBuffer();
    const exif = parseImageDate(head);
    if (exif) {
      return {
        date: wallClockToDate(exif),
        source: "exif",
        note: "사진 EXIF에서 찍은 시각을 읽었습니다.",
      };
    }
  } catch {
    // 파일 앞부분을 못 읽으면 수정 시각으로 넘어갑니다.
  }
  const modified = new Date(file.lastModified || Date.now());
  return {
    date: modified,
    source: "lastModified",
    note: "찍은 시각을 파일에서 찾지 못해 파일 수정 시각을 썼습니다. 상태줄이 보이면 분석 때 맞춥니다.",
  };
}

export function applyStatusBar(input: {
  capturedAt: Date;
  source: CaptureSource;
  statusBar: string;
  examYmd: string;
}): { capturedAt: Date; source: CaptureSource; note: string } | null {
  const clock = parseClockText(input.statusBar);
  if (!clock) return null;
  const current = seoulParts(input.capturedAt);
  const sameClock = current.hour === clock.hour
    && current.minute === clock.minute
    && Math.abs(current.second - clock.second) <= 60;
  if (input.source === "exif" || input.source === "filename") {
    if (sameClock) return { capturedAt: input.capturedAt, source: input.source, note: "상태줄 시계와 같습니다." };
    return {
      capturedAt: input.capturedAt,
      source: input.source,
      note: `상태줄은 ${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}로 보입니다. 파일 시각을 유지했습니다.`,
    };
  }
  const date = wallFrom(input.examYmd, clock);
  return {
    capturedAt: date,
    source: "statusbar",
    note: "상태줄 시계로 시각을 맞췄습니다.",
  };
}

function seoulParts(date: Date): { hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { hour: pick("hour") === 24 ? 0 : pick("hour"), minute: pick("minute"), second: pick("second") };
}

function wallFrom(ymd: string, clock: { hour: number; minute: number; second: number }): Date {
  const p = (n: number) => String(n).padStart(2, "0");
  return new Date(`${ymd}T${p(clock.hour)}:${p(clock.minute)}:${p(clock.second)}+09:00`);
}
