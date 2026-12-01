import { describe, expect, it } from "vitest";
import { defaultSlots } from "../lib/defaults";
import { parseWifiRead } from "../lib/parse-ai";
import type { Shot } from "../types";
import { renderApp } from "../ui/view";
import type { AppState } from "../ui/state";
import { firebaseTimetableSchema, firebaseWifiSchema } from "./ai";
import { analyzeSavedShots } from "./ai-batch";
import { AiFailure, AI_MESSAGES, classifyAiError } from "./ai-errors";
import { withRateRetry } from "./ai-http";
import { wifiPrompt } from "./ai-prompt";
import {
  buildAnthropicModelRequest,
  buildAnthropicWifiRequest,
  buildOpenAiModelRequest,
  buildOpenAiWifiRequest,
  sortModels,
} from "./ai-request";
import { enumsContainEmpty, wifiJsonSchema } from "./ai-schema";
import {
  AI_SETUP_NOTICE,
  clearAiKeys,
  defaultAiSettings,
  loadAiSettings,
  saveAiSettings,
  setupNotice,
  type KeyValueStorage,
} from "./ai-settings";
import { AnthropicClient } from "./anthropic-client";
import { OpenAiClient } from "./openai-client";

describe("AI 스키마", () => {
  it("Gemini·OpenAI·Anthropic 요청의 enum에 빈 문자열이 없고 unknown을 쓴다", () => {
    const gemini = JSON.parse(JSON.stringify(firebaseWifiSchema()));
    const geminiTable = JSON.parse(JSON.stringify(firebaseTimetableSchema()));
    const openai = buildOpenAiWifiRequest({ key: "sk-test", model: "gpt-4o", prompt: "읽기", dataBase64: "QUJD" });
    const anthropic = buildAnthropicWifiRequest({ key: "sk-ant-test", model: "claude-sonnet", prompt: "읽기", dataBase64: "QUJD" });
    for (const schema of [gemini, geminiTable, openai.body, anthropic.body]) {
      expect(enumsContainEmpty(schema)).toBe(false);
    }
    expect(JSON.stringify(gemini)).toContain("unknown");
    expect(JSON.stringify(gemini)).not.toContain('""');
    expect(JSON.stringify(openai.body)).toContain("coveredBands");
    expect(JSON.stringify(openai.body)).toContain("data:image/jpeg;base64,QUJD");
    expect(openai.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(openai.headers.Authorization).toBe("Bearer sk-test");
    expect(anthropic.url).toBe("https://api.anthropic.com/v1/messages");
    expect(anthropic.headers["x-api-key"]).toBe("sk-ant-test");
    expect(anthropic.headers["anthropic-version"]).toBe("2023-06-01");
    expect(anthropic.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(JSON.stringify(anthropic.body)).toContain('"type":"base64"');
    expect(JSON.stringify(openai.body)).toContain('"strict":true');
    expect(JSON.stringify(openai.body)).not.toContain('"temperature"');
    expect(JSON.stringify(anthropic.body)).not.toContain("additionalProperties");
    const networkRequired = wifiJsonSchema().properties?.networks?.items?.required ?? [];
    expect(networkRequired).toEqual(["ssid", "bssid", "band", "channel", "signalDbm", "hidden"]);
    expect(wifiPrompt({ threshold: -70, knownSummary: "", ignoreSummary: "" })).toContain("coveredBands");
    expect(wifiPrompt({ threshold: -70, knownSummary: "", ignoreSummary: "" })).toContain("unknown");
  });

  it("unknown 대역은 빈 값으로 읽고, 모델 목록 요청 헤더를 만든다", () => {
    const read = parseWifiRead('{"statusBarTime":"","opinion":"탭","coveredBands":["6"],"networks":[{"ssid":"a","band":"unknown","hidden":false}]}');
    expect(read.networks[0]?.band).toBe("");
    expect(read.coveredBands).toEqual(["6"]);
    const openai = buildOpenAiModelRequest("sk-test");
    const anthropic = buildAnthropicModelRequest("sk-ant-test");
    expect(openai.url).toBe("https://api.openai.com/v1/models");
    expect(openai.headers.Authorization).toBe("Bearer sk-test");
    expect(anthropic.url).toBe("https://api.anthropic.com/v1/models");
    expect(anthropic.headers["x-api-key"]).toBe("sk-ant-test");
    expect(anthropic.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    const sorted = sortModels("openai", ["whisper-1", "gpt-4o", "text-embedding-3-small", "gpt-4.1"]);
    expect(sorted.filter((item) => item.vision).map((item) => item.id)).toEqual(["gpt-4.1", "gpt-4o"]);
    expect(sorted.at(-1)?.vision).toBe(false);
  });
});

describe("AI 실패와 여러 장", () => {
  it("키 없음, 401, 429, 모델 없음, 네트워크를 한국어로 구분한다", () => {
    expect(classifyAiError(new AiFailure("no-key", AI_SETUP_NOTICE)).message).toBe(AI_SETUP_NOTICE);
    expect(classifyAiError(new Error("AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta [401] unauthorized")).message).toContain("401");
    expect(classifyAiError(new Error("[429]")).message).toContain("나중에 분석");
    expect(classifyAiError(new Error("The model does not exist [404]")).kind).toBe("model");
    expect(classifyAiError(new TypeError("Failed to fetch")).kind).toBe("network");
    const schemaError = classifyAiError(new Error("AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/exam-wifi-log/models/gemini-flash-latest:generateContent: [400] enum[3]: cannot be empty"));
    expect(schemaError.kind).toBe("other");
    expect(schemaError.message).not.toContain("firebasevertexai");
    expect(schemaError.message).toContain("다시 분석");
    expect(schemaError.message).toContain("HTTP 400");
    expect(schemaError.message).toContain("cannot be empty");
    const provider = classifyAiError(new AiFailure("other", "Invalid schema for response_format: missing required", 400));
    expect(provider.message).toContain("HTTP 400");
    expect(provider.message).toContain("Invalid schema");
  });

  it("429는 기다렸다가 다시 시도하고, 계속이면 나중에 분석으로 남긴다", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const value = await withRateRetry(async () => {
      calls += 1;
      if (calls < 3) throw new AiFailure("rate", "429");
      return "ok";
    }, { waits: [5, 9], sleep: async (ms) => { sleeps.push(ms); } });
    expect(value).toBe("ok");
    expect(sleeps).toEqual([5, 9]);
    await expect(withRateRetry(async () => {
      throw new AiFailure("rate", "429");
    }, { waits: [1], sleep: async () => {} })).rejects.toMatchObject({ kind: "rate" });
  });

  it("세 장을 한 장씩 저장하고, 가운데 분석이 실패해도 사진은 남긴다", async () => {
    const order: string[] = [];
    const result = await analyzeSavedShots(3, {
      save: async (index) => { order.push(`save-${index}`); },
      analyze: async (index) => {
        order.push(`analyze-${index}`);
        if (index === 1) throw new AiFailure("rate", "429");
      },
      message: (error) => classifyAiError(error).message,
    });
    expect(order).toEqual(["save-0", "analyze-0", "save-1", "analyze-1", "save-2", "analyze-2"]);
    expect(result.saved).toBe(3);
    expect(result.failed).toEqual([{ index: 1, message: AI_MESSAGES.rate }]);
  });
});

describe("AI 설정 화면", () => {
  it("키가 없으면 업로드와 칸 화면에 안내가 있고, 키 문자열은 화면에 없다", () => {
    stubDocument();
    const upload = renderApp(appState({ route: "upload", mode: "firebase" }));
    expect(upload).toContain(AI_SETUP_NOTICE);
    expect(upload).toContain("#/settings");
    const cell = renderApp(appState({
      route: "cell",
      mode: "firebase",
      roomId: "r-1-1",
      slotId: "baseline",
    }));
    expect(cell).toContain(AI_SETUP_NOTICE);
    expect(cell).toContain("다시 분석");
    const secret = "sk-secret-do-not-render";
    const settings = renderApp(appState({
      route: "settings",
      mode: "firebase",
      ai: { ...defaultAiSettings(), provider: "openai", openaiKey: secret },
    }));
    expect(settings).toContain("키 지우기");
    expect(settings).toContain("이 브라우저에만 저장됨");
    expect(settings).not.toContain(secret);
    expect(setupNotice("mock", defaultAiSettings())).toBeNull();
    expect(setupNotice("firebase", defaultAiSettings())).toBe(AI_SETUP_NOTICE);
  });

  it("키는 넘긴 저장소에만 있고, 지우면 비운다", () => {
    const storage = memoryStorage();
    const settings = { ...defaultAiSettings(), provider: "openai" as const, openaiKey: "sk-local", openaiModel: "gpt-4o" };
    saveAiSettings(settings, storage);
    expect(loadAiSettings(storage).openaiKey).toBe("sk-local");
    expect(JSON.stringify(storage.dump())).not.toContain("firestore");
    const cleared = clearAiKeys(loadAiSettings(storage));
    saveAiSettings(cleared, storage);
    expect(loadAiSettings(storage).openaiKey).toBe("");
    expect(loadAiSettings(storage).provider).toBe("off");
  });

  it("목 fetch로 OpenAI와 Anthropic 본문을 보내고 응답을 읽는다", async () => {
    const sent: { url: string; body: string; headers: Record<string, string> }[] = [];
    const fetchOpenAi = (async (url: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(url), body: String(init?.body ?? ""), headers: headersOf(init?.headers) });
      if (sent.length === 1) return new Response("limit", { status: 429 });
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ statusBarTime: "09:12", opinion: "탭", coveredBands: ["6"], networks: [] }) } }],
      }), { status: 200 });
    }) as typeof fetch;
    const openai = new OpenAiClient("sk-test", "gpt-4o", { fetch: fetchOpenAi, waits: [1], sleep: async () => {} });
    const read = await openai.readWifi(new Blob(["img"]), { threshold: -70, knownSummary: "", ignoreSummary: "" });
    expect(read.coveredBands).toEqual(["6"]);
    expect(sent).toHaveLength(2);
    expect(sent[0]?.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(sent[0]?.headers.Authorization).toBe("Bearer sk-test");
    expect(enumsContainEmpty(JSON.parse(sent[1]?.body ?? "{}"))).toBe(false);

    const fetchAnthropic = (async (url: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(url), body: String(init?.body ?? ""), headers: headersOf(init?.headers) });
      return new Response(JSON.stringify({
        content: [{ type: "tool_use", name: "record_wifi", input: { statusBarTime: "", opinion: "", coveredBands: ["2.4", "5"], networks: [{ ssid: "A", band: "unknown", hidden: false }] } }],
      }), { status: 200 });
    }) as typeof fetch;
    const anthropic = new AnthropicClient("sk-ant-test", "claude-sonnet", { fetch: fetchAnthropic, sleep: async () => {} });
    const claude = await anthropic.readWifi(new Blob(["img"]), { threshold: -70, knownSummary: "", ignoreSummary: "" });
    expect(claude.networks[0]?.band).toBe("");
    expect(claude.coveredBands).toEqual(["2.4", "5"]);
    const last = sent.at(-1);
    expect(last?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(last?.headers["x-api-key"]).toBe("sk-ant-test");
    expect(last?.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(enumsContainEmpty(JSON.parse(last?.body ?? "{}"))).toBe(false);
  });
});

function stubDocument(): void {
  if (typeof document !== "undefined") return;
  class Node {
    setAttribute() {}
    appendChild(child: Node) { return child; }
    get outerHTML() { return "<svg></svg>"; }
  }
  Object.assign(globalThis, { document: { createElementNS: () => new Node() } });
}

function headersOf(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

function memoryStorage(): KeyValueStorage & { dump: () => string } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    dump: () => [...map.values()].join("\n"),
  };
}

function appState(partial: Partial<AppState>): AppState {
  const base: AppState = {
    mode: "firebase",
    user: { uid: "u", email: "teacher@example.com", name: "홍길동", role: "teacher" },
    denied: null,
    toast: null,
    undoIgnoreId: null,
    loading: false,
    busy: false,
    route: "upload",
    date: "2026-12-08",
    roomId: "r-1-1",
    slotId: "baseline",
    dayFilter: "real",
    boardFilter: "all",
    starredScope: "real",
    rooms: [{ id: "r-1-1", name: "1-1", order: 0, active: true }],
    days: [{
      date: "2026-12-08",
      title: "기말",
      kind: "real",
      slots: defaultSlots(),
      na: [],
      updatedAt: "",
      updatedBy: "",
    }],
    shots: [failedShot()],
    starred: [],
    knownAps: [],
    ignoreRules: [],
    threshold: -70,
    allowed: [],
    comments: {},
    queue: [],
    ignoreDraftKey: null,
    editor: null,
    parseNotes: "",
    ignoreRoomId: "",
    decor: new Map(),
    ai: defaultAiSettings(),
    aiModels: [],
    aiModelError: null,
  };
  return { ...base, ...partial };
}

function failedShot(): Shot {
  return {
    id: "shot-fail",
    day: "2026-12-08",
    roomId: "r-1-1",
    slotId: "baseline",
    fileName: "wifi.jpg",
    contentType: "image/jpeg",
    byteSize: 10,
    width: 10,
    height: 10,
    imageUrl: "",
    storagePath: "screenshots/2026-12-08/shot-fail.jpg",
    capturedAt: "2026-12-08T00:12:00.000Z",
    captureSource: "filename",
    captureNote: "",
    starred: false,
    analysisStatus: "error",
    status: "미분석",
    statusSource: "none",
    opinion: AI_MESSAGES.auth,
    aiNote: "",
    flags: [],
    networks: [],
    coveredBands: [],
    uploadedBy: "teacher@example.com",
    uploadedByName: "홍길동",
    uploadedAt: "2026-12-08T00:12:00.000Z",
    analyzedAt: "",
  };
}
