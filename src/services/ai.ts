import type { FirebaseApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, Schema } from "firebase/ai";
import { aiModel } from "../config";
import { defaultSlots } from "../lib/defaults";
import { parseTimetableDraft, parseWifiRead } from "../lib/parse-ai";
import type { Network, TimetableDraft, WifiRead } from "../types";

export type AiContext = {
  threshold: number;
  ignoreSummary: string;
  knownSummary: string;
};

export interface AiClient {
  readonly mode: "mock" | "firebase";
  readWifi(image: Blob, context: AiContext): Promise<WifiRead>;
  readTimetable(file: Blob, mime: string): Promise<TimetableDraft>;
}

const SAMPLE: Network[] = [
  { ssid: "SCHOOL-SECURE", bssid: "AA:BB:CC:DD:EE:01", band: "5", channel: 36, signalDbm: -44, hidden: false },
  { ssid: "Galaxy S24", bssid: "", band: "2.4", channel: 11, signalDbm: -35, hidden: false },
  { ssid: "iptime-201", bssid: "10:22:33:44:55:01", band: "2.4", channel: 1, signalDbm: -63, hidden: false },
  { ssid: "distant-cafe", bssid: "", band: "2.4", channel: 11, signalDbm: -92, hidden: false },
];

export class MockAi implements AiClient {
  readonly mode = "mock" as const;

  async readWifi(): Promise<WifiRead> {
    return {
      networks: SAMPLE.map((item) => ({ ...item })),
      opinion: "모의 분석입니다. Firebase AI를 연결하면 화면의 글을 직접 읽습니다.",
      statusBarTime: "09:12",
    };
  }

  async readTimetable(): Promise<TimetableDraft> {
    return {
      title: "읽어 온 시간표 초안",
      slots: defaultSlots(),
      naByRoomName: [
        { roomName: "2-6", slotName: "3교시" },
        { roomName: "2-6", slotName: "4교시" },
      ],
      notes: "모의 읽기입니다. 2-6은 오후에 해당없음으로 잡아 두었습니다. 저장 전에 고치세요.",
    };
  }
}

export class FirebaseAi implements AiClient {
  readonly mode = "firebase" as const;

  constructor(private app: FirebaseApp) {}

  async readWifi(image: Blob, context: AiContext): Promise<WifiRead> {
    const model = this.model(wifiSchema());
    const result = await model.generateContent([
      {
        text: [
          "고등학교 시험 감독용 와이파이 분석 앱 스크린샷입니다.",
          "보이는 AP만 추출하세요. 추측으로 행을 만들지 마세요.",
          "상태 표시줄 시계가 보이면 statusBarTime을 HH:mm로, 없으면 빈 문자열로 적으세요.",
          "band는 2.4, 5, 6 중 보이면 적고 아니면 빈 문자열입니다.",
          "channel과 signalDbm은 보일 때만 정수로 적으세요. 신호는 음수 dBm입니다.",
          "숨은 네트워크면 hidden을 true로, ssid는 빈 문자열로 두세요.",
          "opinion은 화면에 실제로 보이는 사실만 한국어 두세 문장으로 적으세요.",
          `판정에 쓰는 신호 기준은 ${context.threshold}dBm 이상입니다. 이보다 약한 항목도 목록에는 넣되, opinion에서는 빼세요.`,
          context.knownSummary ? `학교 등록 AP: ${context.knownSummary}` : "",
          context.ignoreSummary ? `무시 목록: ${context.ignoreSummary}` : "",
        ].filter(Boolean).join("\n"),
      },
      { inlineData: { mimeType: "image/jpeg", data: await blobToBase64(image) } },
    ]);
    return parseWifiRead(result.response.text());
  }

  async readTimetable(file: Blob, mime: string): Promise<TimetableDraft> {
    const model = this.model(timetableSchema());
    const result = await model.generateContent([
      {
        text: [
          "고등학교 시험 시간표 이미지나 PDF입니다.",
          "아침 사전점검이 있으면 kind는 baseline, 교시면 period입니다.",
          "start와 end는 24시간 HH:mm, Asia/Seoul입니다.",
          "시험이 없는 실과 교시(공강, 조기 종료, 미실시)는 na에 room과 slot 이름으로 넣으세요.",
          "불명확하면 비워 두고 notes에 한국어로 적으세요.",
          "title은 시간표 제목입니다. 없으면 빈 문자열입니다.",
        ].join("\n"),
      },
      { inlineData: { mimeType: mime || file.type || "application/pdf", data: await blobToBase64(file) } },
    ]);
    return parseTimetableDraft(result.response.text());
  }

  private model(schema: Schema) {
    const ai = getAI(this.app, { backend: new GoogleAIBackend() });
    return getGenerativeModel(ai, {
      model: aiModel,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: schema,
      },
    });
  }
}

function wifiSchema(): Schema {
  return Schema.object({
    properties: {
      statusBarTime: Schema.string(),
      opinion: Schema.string(),
      networks: Schema.array({
        items: Schema.object({
          properties: {
            ssid: Schema.string(),
            bssid: Schema.string(),
            band: Schema.enumString({ enum: ["2.4", "5", "6", ""] }),
            channel: Schema.integer(),
            signalDbm: Schema.integer(),
            hidden: Schema.boolean(),
          },
          optionalProperties: ["bssid", "band", "channel", "signalDbm"],
        }),
      }),
    },
  });
}

function timetableSchema(): Schema {
  return Schema.object({
    properties: {
      title: Schema.string(),
      notes: Schema.string(),
      slots: Schema.array({
        items: Schema.object({
          properties: {
            name: Schema.string(),
            start: Schema.string(),
            end: Schema.string(),
            kind: Schema.enumString({ enum: ["baseline", "period"] }),
          },
        }),
      }),
      na: Schema.array({
        items: Schema.object({
          properties: {
            room: Schema.string(),
            slot: Schema.string(),
          },
        }),
      }),
    },
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    binary += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return btoa(binary);
}
