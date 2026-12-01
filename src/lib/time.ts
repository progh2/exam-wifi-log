const SEOUL = "Asia/Seoul";

export function seoulYmd(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SEOUL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function seoulMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SEOUL,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return ((hour === 24 ? 0 : hour) * 60) + minute;
}

export function seoulClock(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SEOUL,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return `${hour}:${pick("minute")}:${pick("second")}`;
}

export function formatSeoul(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: SEOUL, ...options }).format(date);
}

export function formatDayHeading(ymd: string): string {
  const date = wallToDate(ymd, "12:00:00");
  return formatSeoul(date, { month: "long", day: "numeric", weekday: "short" });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatSeoul(date, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function wallToDate(ymd: string, hms: string): Date {
  const time = hms.length === 5 ? `${hms}:00` : hms;
  return new Date(`${ymd}T${time}+09:00`);
}

export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function shiftYmd(ymd: string, days: number): string {
  const date = wallToDate(ymd, "12:00:00");
  date.setUTCDate(date.getUTCDate() + days);
  return seoulYmd(date);
}

export type WallClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function wallClockToDate(wall: WallClock): Date {
  return wallToDate(
    `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`,
    `${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}`,
  );
}

export function parseExifStamp(text: string): WallClock | null {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text.trim());
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6]),
  };
}

/** 상태줄의 오전/오후, HH:mm, HH:mm:ss */
export function parseClockText(text: string): { hour: number; minute: number; second: number } | null {
  const source = text.trim();
  const match = /(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*(\d{2}))?/.exec(source);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  if (minute > 59 || second > 59 || hour > 23) return null;
  if (/오후/.test(source) && hour < 12) hour += 12;
  if (/오전/.test(source) && hour === 12) hour = 0;
  return { hour, minute, second };
}
