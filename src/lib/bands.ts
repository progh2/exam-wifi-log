import type { RequiredBand } from "../types";

export const REQUIRED_BANDS: readonly RequiredBand[] = ["2.4", "5", "6"];

export type BandCarrier = {
  /** 있으면 이 목록이 화면의 대역입니다. 없으면 네트워크 대역으로 봅니다. */
  coveredBands?: readonly string[] | null;
  networks?: readonly { band: string }[];
};

export function isRequiredBand(value: string): value is RequiredBand {
  return value === "2.4" || value === "5" || value === "6";
}

export function normalizeBands(values: readonly string[]): RequiredBand[] {
  const seen = new Set<RequiredBand>();
  for (const value of values) {
    if (isRequiredBand(value)) seen.add(value);
  }
  return REQUIRED_BANDS.filter((band) => seen.has(band));
}

/** 스크린샷 한 장이 덮는 대역. 수동 목록이 있으면 그 값이 자동 판정보다 우선합니다. */
export function effectiveBands(shot: BandCarrier): RequiredBand[] {
  if (shot.coveredBands != null) return normalizeBands(shot.coveredBands);
  return normalizeBands((shot.networks ?? []).map((network) => network.band));
}

/** 분석이 실패하면 이전 대역으로 되돌릴 수 있게 복사합니다. */
export function captureBands(shot: { coveredBands?: readonly string[] | null; networks: readonly { band: string }[] }): {
  hadBands: boolean;
  bands: string[];
  networks: { band: string }[];
} {
  return {
    hadBands: shot.coveredBands != null,
    bands: [...(shot.coveredBands ?? [])],
    networks: shot.networks.map((network) => ({ ...network })),
  };
}

export function restoreBands<T extends { coveredBands?: string[] | undefined; networks: { band: string }[] }>(
  shot: T,
  saved: { hadBands: boolean; bands: string[]; networks: { band: string }[] },
): void {
  shot.networks = saved.networks as T["networks"];
  if (saved.hadBands) shot.coveredBands = [...saved.bands] as T["coveredBands"];
  else delete shot.coveredBands;
}

export function bandsFromRead(covered: readonly string[], networks: readonly { band: string }[]): RequiredBand[] {
  return normalizeBands([...covered, ...networks.map((network) => network.band)]);
}

export function cellBandCheck(shots: readonly BandCarrier[]): { covered: RequiredBand[]; missing: RequiredBand[] } {
  const covered = new Set<RequiredBand>();
  for (const shot of shots) {
    for (const band of effectiveBands(shot)) covered.add(band);
  }
  return {
    covered: REQUIRED_BANDS.filter((band) => covered.has(band)),
    missing: shots.length === 0 ? [] : REQUIRED_BANDS.filter((band) => !covered.has(band)),
  };
}

export function bandGapName(band: RequiredBand): string {
  if (band === "2.4") return "2.4G";
  if (band === "5") return "5G";
  return "6G";
}

export function missingBandText(missing: readonly RequiredBand[]): string {
  if (missing.length === 0) return "";
  return `${missing.map((band) => bandGapName(band)).join("·")} 안 찍음`;
}
