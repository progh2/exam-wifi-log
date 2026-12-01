import type { FirebaseApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, Schema } from "firebase/ai";
import { aiModel } from "../config";
import { defaultSlots } from "../lib/defaults";
import { parseTimetableDraft, parseWifiRead } from "../lib/parse-ai";
import type { Network, TimetableDraft, WifiRead } from "../types";
import { blobToBase64 } from "./ai-bytes";
import { AiFailure } from "./ai-errors";
import { timetablePrompt, wifiPrompt } from "./ai-prompt";
import { BAND_VALUES, COVERED_BAND_VALUES } from "./ai-schema";
import { withRateRetry } from "./ai-http";

export type AiContext = {
  threshold: number;
  ignoreSummary: string;
  knownSummary: string;
};

export type AiMode = "mock" | "firebase" | "openai" | "anthropic" | "off";

export interface AiClient {
  readonly mode: AiMode;
  readWifi(image: Blob, context: AiContext): Promise<WifiRead>;
  readTimetable(file: Blob, mime: string): Promise<TimetableDraft>;
}

export class OffAi implements AiClient {
  readonly mode = "off" as const;

  async readWifi(): Promise<WifiRead> {
    throw new AiFailure("no-key", "AI 분석을 쓰려면 설정에서 본인 API 키를 넣으세요.");
  }

  async readTimetable(): Promise<TimetableDraft> {
    throw new AiFailure("no-key", "AI 분석을 쓰려면 설정에서 본인 API 키를 넣으세요.");
  }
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
      coveredBands: ["2.4", "5"],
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
    const text = await withRateRetry(async () => {
      const model = this.model(firebaseWifiSchema());
      const result = await model.generateContent([
        { text: wifiPrompt(context) },
        { inlineData: { mimeType: "image/jpeg", data: await blobToBase64(image) } },
      ]);
      return result.response.text();
    });
    return parseWifiRead(text);
  }

  async readTimetable(file: Blob, mime: string): Promise<TimetableDraft> {
    const text = await withRateRetry(async () => {
      const model = this.model(firebaseTimetableSchema());
      const result = await model.generateContent([
        { text: timetablePrompt() },
        { inlineData: { mimeType: mime || file.type || "application/pdf", data: await blobToBase64(file) } },
      ]);
      return result.response.text();
    });
    return parseTimetableDraft(text);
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

export function firebaseWifiSchema(): Schema {
  return Schema.object({
    properties: {
      statusBarTime: Schema.string(),
      opinion: Schema.string(),
      coveredBands: Schema.array({
        items: Schema.enumString({ enum: [...COVERED_BAND_VALUES] }),
      }),
      networks: Schema.array({
        items: Schema.object({
          properties: {
            ssid: Schema.string(),
            bssid: Schema.string(),
            band: Schema.enumString({ enum: [...BAND_VALUES] }),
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

export function firebaseTimetableSchema(): Schema {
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

