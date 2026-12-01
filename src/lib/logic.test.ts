import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDemo } from "../demo/seed";
import { assignSlot, chooseUploadSlot } from "./assign-slot";
import { bandsFromRead, captureBands, cellBandCheck, effectiveBands, missingBandText, normalizeBands, restoreBands } from "./bands";
import { parseScreenshotName } from "./capture-time";
import { cellSummary, pickInitialDate, visibleDays } from "./cells";
import { defaultSlots } from "./defaults";
import { parseImageDate } from "./exif";
import { decorateShots, evaluateShot, resolveIgnore } from "./heuristics";
import { parseWifiRead } from "./parse-ai";
import { applyDraft } from "./timetable";
import { wallClockToDate, wallToDate } from "./time";
import { href, parseHash } from "../ui/route";
import type { IgnoreRule, Network } from "../types";

const rooms = { "r-1-1": "1-1", "r-2-2": "2-2" };
const ac: Network = { ssid: "[AC]1-1", bssid: "20:11:22:33:44:55", band: "2.4", channel: 6, signalDbm: -58, hidden: false };
const rules: IgnoreRule[] = [
  { id: "school", scope: "school", roomId: "", match: "contains", value: "iptime", note: "이웃", addedBy: "a@b.c" },
  { id: "room", scope: "room", roomId: "r-1-1", match: "ssid", value: "[AC]1-1", note: "에어컨", addedBy: "a@b.c" },
];

describe("시각", () => {
  it("삼성 스크린샷 파일 이름을 서울 시각으로 읽는다", () => {
    const wall = parseScreenshotName("Screenshot_20261208_091204_Galaxy.jpg");
    expect(wall && wallClockToDate(wall).toISOString()).toBe("2026-12-08T00:12:04.000Z");
  });

  it("JPEG EXIF DateTimeOriginal을 읽는다", () => {
    const raw = buildExifJpeg("2026:12:08 09:10:11");
    const copy = new ArrayBuffer(raw.byteLength);
    new Uint8Array(copy).set(raw);
    const wall = parseImageDate(copy);
    expect(wall).toEqual({ year: 2026, month: 12, day: 8, hour: 9, minute: 10, second: 11 });
  });

  it("찍은 시각이 교시 안에 있으면 그 교시를 고른다", () => {
    const assigned = assignSlot(wallToDate("2026-12-08", "09:10:00"), defaultSlots());
    expect(assigned).toMatchObject({ slotId: "p1", confidence: "high" });
    expect(assignSlot(wallToDate("2026-12-01", "22:05:46"), defaultSlots())?.slotId).toBe("p4");
    const gap = assignSlot(wallToDate("2026-12-08", "08:22:00"), defaultSlots());
    expect(gap?.confidence).toBe("low");
  });
});

describe("무시 목록", () => {
  it("학교 전체 규칙은 어느 교실에서나 뺀다", () => {
    const network: Network = { ssid: "iptime-301", bssid: "", band: "2.4", channel: 1, signalDbm: -40, hidden: false };
    expect(resolveIgnore(rules, network, "r-2-2", -70)?.kind).toBe("ignored");
  });

  it("이 교실 규칙은 그 교실에서만 빼고, 다른 교실의 센 신호는 다시 표시한다", () => {
    expect(resolveIgnore(rules, ac, "r-1-1", -70)?.kind).toBe("ignored");
    expect(resolveIgnore(rules, { ...ac, signalDbm: -38 }, "r-2-2", -70)?.kind).toBe("other-room");
    expect(resolveIgnore(rules, { ...ac, signalDbm: -62 }, "r-2-2", -70)?.kind).toBe("other-room");
    expect(resolveIgnore(rules, { ...ac, signalDbm: -88 }, "r-2-2", -70)).toBeNull();
  });

  it("다른 교실 전용 기기가 세게 보이면 의심이고, 약한 누설은 판정하지 않는다", () => {
    const strong = evaluateShot({
      networks: [{ ...ac, signalDbm: -38 }],
      roomId: "r-2-2",
      baseline: [],
      missingBaseline: true,
      knownAps: [],
      ignoreRules: rules,
      thresholdDbm: -70,
      roomNames: rooms,
    });
    expect(strong.status).toBe("의심");
    expect(strong.flags).toContain("other-room");
    const weak = evaluateShot({
      networks: [{ ...ac, signalDbm: -91 }, { ssid: "SCHOOL-EXAM", bssid: "AA:BB:CC:DD:EE:10", band: "5", channel: 36, signalDbm: -48, hidden: false }],
      roomId: "r-2-2",
      baseline: [],
      missingBaseline: false,
      knownAps: [{ id: "ap", ssid: "SCHOOL-EXAM", bssid: "AA:BB:CC:DD:EE:10", note: "" }],
      ignoreRules: rules,
      thresholdDbm: -70,
      roomNames: rooms,
    });
    expect(weak.status).toBe("정상");
    expect(weak.rows.find((row) => row.ssid === "[AC]1-1")?.tier).toBe("weak");
  });

  it("기준보다 약한 새 이름은 올리지 않고, 핫스팟 이름은 의심이다", () => {
    const result = evaluateShot({
      networks: [
        { ssid: "Galaxy S24", bssid: "", band: "2.4", channel: 11, signalDbm: -36, hidden: false },
        { ssid: "far-new", bssid: "", band: "2.4", channel: 1, signalDbm: -90, hidden: false },
        { ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:00:00:01", band: "5", channel: 36, signalDbm: -45, hidden: false },
      ],
      roomId: "r-1-1",
      baseline: [],
      missingBaseline: false,
      knownAps: [{ id: "ap", ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:00:00:01", note: "" }],
      ignoreRules: [],
      thresholdDbm: -70,
      roomNames: rooms,
    });
    expect(result.status).toBe("의심");
    expect(result.rows.find((row) => row.ssid === "far-new")?.tier).toBe("weak");
    expect(result.rows.find((row) => row.ssid === "SCHOOL-SECURE")?.level).toBe("ok");
  });

  it("BSSID가 다르면 같은 이름이라도 등록 AP로 보지 않는다", () => {
    const result = evaluateShot({
      networks: [{ ssid: "SCHOOL-SECURE", bssid: "FF:FF:FF:FF:FF:FF", band: "2.4", channel: 1, signalDbm: -35, hidden: false }],
      roomId: "r-1-1",
      baseline: [],
      missingBaseline: true,
      knownAps: [{ id: "ap", ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:DD:EE:01", note: "" }],
      ignoreRules: [],
      thresholdDbm: -70,
      roomNames: rooms,
    });
    expect(result.status).toBe("의심");
  });
});

describe("예시 데이터", () => {
  it("1-1 에어컨은 그 교실에서 빠지고 2-2에서 세게 잡히면 의심이다", () => {
    const demo = buildDemo();
    const view = decorateShots({
      shots: demo.shots.filter((item) => item.day === "2026-12-08"),
      slots: defaultSlots(),
      rooms: demo.rooms,
      knownAps: demo.knownAps,
      ignoreRules: demo.ignoreRules,
      thresholdDbm: demo.threshold,
    });
    expect(view.get("shot-11-base")?.rows.find((row) => row.ssid === "[AC]1-1")?.tier).toBe("ignored");
    expect(view.get("shot-11-p1")?.status).toBe("의심");
    expect(view.get("shot-12-p1")?.status).toBe("주의");
    expect(view.get("shot-22-p1")?.status).toBe("의심");
    expect(view.get("shot-13-base")?.rows.find((row) => row.ssid === "[AC]1-1")?.tier).toBe("weak");
    expect(view.get("shot-13-base")?.status).toBe("정상");
  });
});

describe("대역 점검", () => {
  it("연 칸이 있으면 저녁 시각의 4교시보다 그 칸에 올린다", () => {
    const evening = assignSlot(wallToDate("2026-12-01", "22:05:46"), defaultSlots());
    expect(chooseUploadSlot({
      selectedSlotId: "p1",
      slots: defaultSlots(),
      timeSlotId: evening?.slotId,
    })).toBe("p1");
    expect(chooseUploadSlot({ slots: defaultSlots(), timeSlotId: evening?.slotId })).toBe("p4");
    expect(parseHash("#/d/2026-12-08/upload/r-1-1/p1")).toEqual({
      route: "upload",
      date: "2026-12-08",
      roomId: "r-1-1",
      slotId: "p1",
    });
    expect(href("upload", "2026-12-08", "r-1-1", "p1")).toBe("#/d/2026-12-08/upload/r-1-1/p1");
  });

  it("분석이 실패하면 이미 있던 대역을 비우지 않는다", () => {
    const shot = {
      coveredBands: ["2.4"],
      networks: [{ band: "2.4", ssid: "SCHOOL" }],
    };
    const saved = captureBands(shot);
    shot.coveredBands = [];
    shot.networks = [];
    restoreBands(shot, saved);
    expect(shot.coveredBands).toEqual(["2.4"]);
    expect(shot.networks[0]?.ssid).toBe("SCHOOL");
  });

  it("네트워크 대역과 화면 탭을 합치고, 한 장이 여러 대역을 채운다", () => {
    expect(bandsFromRead(["6"], [{ band: "2.4" }, { band: "5" }, { band: "" }])).toEqual(["2.4", "5", "6"]);
    expect(effectiveBands({ coveredBands: ["6"], networks: [] })).toEqual(["6"]);
    expect(normalizeBands(["6GHz", "6", "5", "wifi"])).toEqual(["5", "6"]);
  });

  it("칸에 스크린샷이 여러 장이면 대역을 합치고, 수동 목록이 있으면 그 값을 따른다", () => {
    const merged = cellBandCheck([
      { coveredBands: ["2.4"], networks: [{ band: "2.4" }] },
      { networks: [{ band: "5" }, { band: "6" }] },
    ]);
    expect(merged.missing).toEqual([]);
    const overridden = cellBandCheck([
      { coveredBands: ["2.4", "5"], networks: [{ band: "2.4" }, { band: "5" }, { band: "6" }] },
    ]);
    expect(missingBandText(overridden.missing)).toBe("6G 안 찍음");
    expect(missingBandText(["2.4", "6"])).toBe("2.4G·6G 안 찍음");
    expect(cellBandCheck([]).missing).toEqual([]);
  });

  it("모델 JSON의 대역 탭을 읽고, 네트워크가 없어도 그 대역을 남긴다", () => {
    const read = parseWifiRead('{"statusBarTime":"","opinion":"6G 탭만 보입니다.","coveredBands":["6GHz","5G","2.4"],"networks":[]}');
    expect(read.networks).toEqual([]);
    expect(read.coveredBands).toEqual(["2.4", "5", "6"]);
    expect(bandsFromRead(read.coveredBands, read.networks)).toEqual(["2.4", "5", "6"]);
  });

  it("예시에서는 1-2 아침 사전점검만 6GHz가 빠진다", () => {
    const demo = buildDemo();
    const byCell = new Map<string, typeof demo.shots>();
    for (const shot of demo.shots.filter((item) => item.day === "2026-12-08")) {
      const key = `${shot.roomId}|${shot.slotId}`;
      byCell.set(key, [...(byCell.get(key) ?? []), shot]);
    }
    const gaps = [...byCell.entries()]
      .map(([key, shots]) => ({ key, text: missingBandText(cellBandCheck(shots).missing) }))
      .filter((item) => item.text);
    expect(gaps).toEqual([{ key: "r-1-2|baseline", text: "6G 안 찍음" }]);
  });

  it("스크린샷 규칙은 대역 목록을 만들 때 비우고, 고칠 때 2.4·5·6만 허용한다", () => {
    const rules = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
    const create = rules.slice(rules.indexOf("function shotCreate"), rules.indexOf("function shotUpdate"));
    const updateStart = rules.indexOf("function shotUpdate");
    const update = rules.slice(updateStart, rules.indexOf("allow read: if isAllowed();", updateStart));
    expect(create).toContain("'coveredBands'");
    expect(create).toContain("!('coveredBands' in request.resource.data)");
    expect(create).toContain("coveredBands.size() == 0");
    expect(update).toContain("'coveredBands'");
    expect(update).toContain("bandList(request.resource.data.coveredBands)");
    expect(rules).toContain("bands.hasOnly(['2.4', '5', '6'])");
  });
});

describe("날짜와 화면 읽기", () => {
  it("테스트 날짜는 실전 목록에서 빠진다", () => {
    const days = [
      { date: "2026-12-08", kind: "real" as const },
      { date: "2026-12-03", kind: "test" as const },
    ];
    expect(visibleDays(days, "real").map((day) => day.date)).toEqual(["2026-12-08"]);
    expect(pickInitialDate(days, "real", "2026-12-01")).toBe("2026-12-08");
  });

  it("칸 상태는 의심이 정상을 이긴다", () => {
    expect(cellSummary({ na: false, shots: [] }).kind).toBe("missing");
    expect(cellSummary({ na: true, shots: [] }).kind).toBe("na");
    expect(cellSummary({
      na: false,
      shots: [{ status: "정상", starred: false }, { status: "의심", starred: true }],
    }).status).toBe("의심");
  });

  it("모델 JSON과 시간표 초안을 고친다", () => {
    const read = parseWifiRead("```json\n{\"statusBarTime\":\"09:12\",\"opinion\":\"갤럭시\",\"networks\":[{\"ssid\":\"Galaxy S24\",\"bssid\":\"\",\"band\":\"2.4\",\"channel\":11,\"signalDbm\":-36,\"hidden\":false}]}\n```");
    expect(read.networks[0]?.ssid).toBe("Galaxy S24");
    expect(read.statusBarTime).toBe("09:12");
    const day = {
      date: "2026-12-08",
      title: "기존",
      kind: "real" as const,
      slots: defaultSlots(),
      na: [],
      updatedAt: "",
      updatedBy: "",
    };
    const next = applyDraft(day, {
      title: "기말",
      slots: defaultSlots(),
      naByRoomName: [{ roomName: "2-6", slotName: "3교시" }],
      notes: "",
    }, [{ id: "r-2-6", name: "2-6", order: 0, active: true }]);
    expect(next.title).toBe("기말");
    expect(next.na).toEqual(["r-2-6|p3"]);
  });
});

function buildExifJpeg(stamp: string): Uint8Array {
  const text = new TextEncoder().encode(`${stamp}\0`);
  const tiff = new Uint8Array(44 + text.length);
  const view = new DataView(tiff.buffer);
  tiff[0] = 0x49;
  tiff[1] = 0x49;
  view.setUint16(2, 0x002a, true);
  view.setUint32(4, 8, true);
  view.setUint16(8, 1, true);
  view.setUint16(10, 0x8769, true);
  view.setUint16(12, 4, true);
  view.setUint32(14, 1, true);
  view.setUint32(18, 26, true);
  view.setUint32(22, 0, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 0x9003, true);
  view.setUint16(30, 2, true);
  view.setUint32(32, text.length, true);
  view.setUint32(36, 44, true);
  view.setUint32(40, 0, true);
  tiff.set(text, 44);
  const payload = new Uint8Array(6 + tiff.length);
  payload.set(new TextEncoder().encode("Exif\0\0"), 0);
  payload.set(tiff, 6);
  const out = new Uint8Array(2 + 2 + 2 + payload.length);
  out[0] = 0xff;
  out[1] = 0xd8;
  out[2] = 0xff;
  out[3] = 0xe1;
  out[4] = (payload.length + 2) >> 8;
  out[5] = (payload.length + 2) & 0xff;
  out.set(payload, 6);
  return out;
}
