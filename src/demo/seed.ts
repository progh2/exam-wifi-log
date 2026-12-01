import type { AllowedUser, Comment, ExamDay, IgnoreRule, KnownAp, Network, RequiredBand, Room, Shot } from "../types";
import { DEFAULT_THRESHOLD_DBM } from "../config";
import { decorateShots } from "../lib/heuristics";
import { defaultKnownAps, defaultRooms, defaultSlots, naKey } from "../lib/defaults";
import { analyzerSvg } from "./svg";

export const DEMO_REAL = "2026-12-08";
export const DEMO_TEST = "2026-12-03";

export type MockDb = {
  version: 2;
  rooms: Room[];
  days: ExamDay[];
  shots: Shot[];
  comments: Comment[];
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  allowed: AllowedUser[];
  threshold: number;
};

const school = (signal = -46): Network[] => [
  { ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:DD:EE:01", band: "5", channel: 36, signalDbm: signal, hidden: false },
  { ssid: "SCHOOL-EXAM", bssid: "AA:BB:CC:DD:EE:10", band: "2.4", channel: 6, signalDbm: signal - 5, hidden: false },
  { ssid: "iptime-B101", bssid: "10:22:33:44:55:66", band: "2.4", channel: 1, signalDbm: -66, hidden: false },
  { ssid: "KT_GiGA_5G_ABC", bssid: "", band: "5", channel: 44, signalDbm: -89, hidden: false },
];

const ac: Network = {
  ssid: "[AC]1-1",
  bssid: "20:11:22:33:44:55",
  band: "2.4",
  channel: 6,
  signalDbm: -58,
  hidden: false,
};

export function buildDemo(): MockDb {
  const rooms = defaultRooms();
  const slots = defaultSlots();
  const knownAps = defaultKnownAps();
  const ignoreRules: IgnoreRule[] = [
    { id: "ig-iptime", scope: "school", roomId: "", match: "contains", value: "iptime", note: "이웃 공유기", addedBy: "progh2@gmail.com" },
    { id: "ig-ac-11", scope: "room", roomId: "r-1-1", match: "ssid", value: "[AC]1-1", note: "1-1 에어컨", addedBy: "progh2@gmail.com" },
  ];
  const days: ExamDay[] = [
    {
      date: DEMO_REAL,
      title: "예시 기말고사",
      kind: "real",
      slots,
      na: [naKey("r-2-6", "p3"), naKey("r-2-6", "p4"), naKey("r-extra", "p2"), naKey("r-extra", "p3"), naKey("r-extra", "p4")],
      updatedAt: "2026-12-01T09:00:00+09:00",
      updatedBy: "progh2@gmail.com",
    },
    {
      date: DEMO_TEST,
      title: "예시 사전연습",
      kind: "test",
      slots,
      na: [],
      updatedAt: "2026-12-01T09:00:00+09:00",
      updatedBy: "progh2@gmail.com",
    },
  ];
  const normalSvg = analyzerSvg({
    clock: "07:41",
    rows: [
      { ssid: "SCHOOL-SECURE", meta: "5 GHz  ch 36", dbm: -46 },
      { ssid: "SCHOOL-EXAM", meta: "2.4 GHz  ch 6", dbm: -51 },
      { ssid: "iptime-B101", meta: "2.4 GHz  ch 1", dbm: -66 },
      { ssid: "KT_GiGA_5G_ABC", meta: "5 GHz  ch 44", dbm: -89 },
    ],
  });
  const shots: Shot[] = [
    shot({
      id: "shot-11-base",
      roomId: "r-1-1",
      slotId: "baseline",
      clock: "07:32:10",
      file: "Screenshot_20261208_073210_WiFi.jpg",
      networks: [...school(-44), { ...ac, signalDbm: -58 }],
      starred: false,
      image: analyzerSvg({
        clock: "07:32",
        rows: [
          { ssid: "SCHOOL-SECURE", meta: "5 GHz", dbm: -44 },
          { ssid: "[AC]1-1", meta: "2.4 GHz  DIRECT", dbm: -58 },
          { ssid: "iptime-B101", meta: "2.4 GHz", dbm: -66 },
          { ssid: "KT_GiGA_5G_ABC", meta: "5 GHz", dbm: -89 },
        ],
      }),
    }),
    shot({
      id: "shot-11-p1",
      roomId: "r-1-1",
      slotId: "p1",
      clock: "09:12:04",
      file: "Screenshot_20261208_091204_WiFi.jpg",
      networks: [
        ...school(-42),
        ac,
        { ssid: "Galaxy S24", bssid: "48:2C:A0:11:22:33", band: "2.4", channel: 11, signalDbm: -36, hidden: false },
      ],
      starred: true,
      image: analyzerSvg({
        clock: "09:12",
        rows: [
          { ssid: "Galaxy S24", meta: "2.4 GHz  ch 11", dbm: -36 },
          { ssid: "SCHOOL-SECURE", meta: "5 GHz", dbm: -42 },
          { ssid: "[AC]1-1", meta: "2.4 GHz", dbm: -58 },
          { ssid: "iptime-B101", meta: "2.4 GHz", dbm: -66 },
        ],
      }),
    }),
    shot({
      id: "shot-12-base",
      roomId: "r-1-2",
      slotId: "baseline",
      clock: "07:40:00",
      file: "Screenshot_20261208_074000_WiFi.jpg",
      networks: school(-47),
      coveredBands: ["2.4", "5"],
      aiNote: "6GHz 탭 화면이 없습니다.",
      image: normalSvg,
    }),
    shot({
      id: "shot-12-p1",
      roomId: "r-1-2",
      slotId: "p1",
      clock: "09:21:00",
      file: "Screenshot_20261208_092100_WiFi.jpg",
      networks: [
        ...school(-48),
        { ssid: "SETUP-1234", bssid: "02:00:00:00:00:21", band: "2.4", channel: 3, signalDbm: -58, hidden: false },
      ],
      image: analyzerSvg({
        clock: "09:21",
        rows: [
          { ssid: "SCHOOL-SECURE", meta: "5 GHz", dbm: -48 },
          { ssid: "SETUP-1234", meta: "2.4 GHz  ch 3", dbm: -58 },
          { ssid: "iptime-B101", meta: "2.4 GHz", dbm: -66 },
        ],
      }),
    }),
    shot({
      id: "shot-13-base",
      roomId: "r-1-3",
      slotId: "baseline",
      clock: "07:48:00",
      file: "Screenshot_20261208_074800_WiFi.jpg",
      networks: [...school(-50), { ...ac, signalDbm: -91 }],
      image: normalSvg,
    }),
    shot({
      id: "shot-22-p1",
      roomId: "r-2-2",
      slotId: "p1",
      clock: "09:28:00",
      file: "Screenshot_20261208_092800_WiFi.jpg",
      networks: [...school(-45), { ...ac, signalDbm: -38 }],
      image: analyzerSvg({
        clock: "09:28",
        rows: [
          { ssid: "[AC]1-1", meta: "2.4 GHz  1-1 에어컨", dbm: -38 },
          { ssid: "SCHOOL-SECURE", meta: "5 GHz", dbm: -45 },
          { ssid: "iptime-B101", meta: "2.4 GHz", dbm: -66 },
        ],
      }),
    }),
    shot({
      id: "shot-25-base",
      roomId: "r-2-5",
      slotId: "baseline",
      clock: "07:55:00",
      file: "Screenshot_20261208_075500_WiFi.jpg",
      networks: school(-49),
      image: normalSvg,
    }),
    shot({
      id: "shot-26-base",
      roomId: "r-2-6",
      slotId: "baseline",
      clock: "08:02:00",
      file: "Screenshot_20261208_080200_WiFi.jpg",
      networks: school(-52),
      image: normalSvg,
    }),
    shot({
      id: "shot-extra-base",
      roomId: "r-extra",
      slotId: "baseline",
      clock: "07:36:00",
      file: "Screenshot_20261208_073600_WiFi.jpg",
      networks: school(-40),
      image: normalSvg,
    }),
    shot({
      id: "shot-test",
      day: DEMO_TEST,
      roomId: "r-1-1",
      slotId: "baseline",
      clock: "07:30:00",
      file: "Screenshot_20261203_073000_WiFi.jpg",
      networks: school(-46),
      image: normalSvg,
    }),
  ];
  const realShots = shots.filter((item) => item.day === DEMO_REAL);
  const testShots = shots.filter((item) => item.day === DEMO_TEST);
  applyDecor(realShots, rooms, knownAps, ignoreRules);
  applyDecor(testShots, rooms, knownAps, ignoreRules);
  return {
    version: 2,
    rooms,
    days,
    shots,
    comments: [
      {
        id: "cmt-1",
        shotId: "shot-11-p1",
        text: "복도 쪽에서 갤럭시 핫스팟이 세게 보입니다. 재확인이 필요합니다.",
        authorEmail: "progh2@gmail.com",
        authorName: "홍길동",
        createdAt: "2026-12-08T09:16:00+09:00",
      },
    ],
    knownAps,
    ignoreRules,
    allowed: [
      { email: "progh2@gmail.com", role: "admin", displayName: "홍길동", addedBy: "progh2@gmail.com", addedAt: "2026-12-01T08:00:00+09:00" },
      { email: "ham@e-mirim.hs.kr", role: "admin", displayName: "관리자", addedBy: "progh2@gmail.com", addedAt: "2026-12-01T08:00:00+09:00" },
      { email: "teacher@example.com", role: "teacher", displayName: "홍길동", addedBy: "progh2@gmail.com", addedAt: "2026-12-01T08:00:00+09:00" },
    ],
    threshold: DEFAULT_THRESHOLD_DBM,
  };
}

function applyDecor(shots: Shot[], rooms: Room[], knownAps: KnownAp[], ignoreRules: IgnoreRule[]) {
  const decorated = decorateShots({
    shots,
    slots: defaultSlots(),
    rooms,
    knownAps,
    ignoreRules,
    thresholdDbm: DEFAULT_THRESHOLD_DBM,
  });
  for (const item of shots) {
    const view = decorated.get(item.id);
    if (!view) continue;
    item.status = view.status;
    item.opinion = view.opinion;
    item.flags = view.flags;
  }
}

function shot(input: {
  id: string;
  day?: string;
  roomId: string;
  slotId: string;
  clock: string;
  file: string;
  networks: Network[];
  image: string;
  starred?: boolean;
  coveredBands?: RequiredBand[];
  aiNote?: string;
}): Shot {
  const day = input.day ?? DEMO_REAL;
  return {
    id: input.id,
    day,
    roomId: input.roomId,
    slotId: input.slotId,
    fileName: input.file,
    contentType: "image/svg+xml",
    byteSize: input.image.length,
    width: 360,
    height: 640,
    imageUrl: input.image,
    storagePath: `screenshots/${day}/${input.id}.jpg`,
    capturedAt: `${day}T${input.clock}+09:00`,
    captureSource: "filename",
    captureNote: "파일 이름에서 찍은 시각을 읽었습니다.",
    starred: Boolean(input.starred),
    analysisStatus: "done",
    status: "정상",
    statusSource: "ai",
    opinion: "",
    aiNote: input.aiNote ?? "",
    flags: [],
    networks: input.networks,
    coveredBands: input.coveredBands ?? ["2.4", "5", "6"],
    uploadedBy: "progh2@gmail.com",
    uploadedByName: "홍길동",
    uploadedAt: `${day}T${input.clock}+09:00`,
    analyzedAt: `${day}T${input.clock}+09:00`,
  };
}
