import type { ShotStatus } from "../types";

export function statusLabel(status: ShotStatus | null): string {
  if (status === "의심") return "의심 기기";
  if (status === "주의") return "확인 필요";
  if (status === "정상") return "정상";
  if (status === "미분석") return "분석 전";
  return "";
}

export function statusHelp(status: ShotStatus): string {
  if (status === "의심") return "핫스팟이나 개인 공유기로 보이는 강한 신호";
  if (status === "주의") return "미등록 신호가 기준 세기 이상";
  if (status === "정상") return "등록된 학교 AP만 보임";
  return "화면을 아직 분석하지 않음";
}

export const LEGEND: { klass: string; name: string; help: string }[] = [
  { klass: "bad", name: "의심 기기", help: "핫스팟이나 개인 공유기로 보이는 강한 신호" },
  { klass: "warn", name: "확인 필요", help: "미등록 신호가 기준 세기 이상" },
  { klass: "ok", name: "정상", help: "등록된 학교 AP만 보임" },
  { klass: "gap", name: "대역 빠짐", help: "2.4·5·6GHz 중 안 찍은 대역이 있음" },
  { klass: "miss", name: "점검 안 함", help: "이 교시 스크린샷이 없음" },
  { klass: "na", name: "해당 없음", help: "이 교실은 이 교시에 시험이 없음" },
];

export const BOARD_FILTERS: { id: "all" | "missing" | "suspect" | "caution" | "bands"; label: string; help: string }[] = [
  { id: "all", label: "모든 칸", help: "교실과 교시 전체를 봅니다" },
  { id: "missing", label: "점검 안 함", help: "이 교시에 스크린샷이 없는 칸만 봅니다" },
  { id: "suspect", label: "의심 기기", help: "핫스팟이나 개인 공유기로 보이는 칸만 봅니다" },
  { id: "caution", label: "확인 필요", help: "미등록 신호가 기준 이상인 칸만 봅니다" },
  { id: "bands", label: "대역 빠짐", help: "필요한 대역을 다 찍지 않은 칸만 봅니다" },
];

export const DAY_FILTERS: { id: "real" | "test" | "all"; label: string; help: string }[] = [
  { id: "real", label: "실전 고사", help: "테스트로 표시한 날짜는 빼 둡니다" },
  { id: "test", label: "테스트", help: "연습 기록만 봅니다. 실전 보고서에는 넣지 않습니다" },
  { id: "all", label: "모든 날짜", help: "실전과 테스트를 함께 봅니다" },
];
