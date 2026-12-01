export type AiProvider = "off" | "openai" | "anthropic" | "gemini";

export type AiSettings = {
  provider: AiProvider;
  openaiKey: string;
  anthropicKey: string;
  openaiModel: string;
  anthropicModel: string;
};

export const AI_STORAGE_KEY = "exam-wifi-log-ai-v1";
export const AI_SETUP_NOTICE = "AI 분석을 쓰려면 설정에서 본인 API 키를 넣으세요.";
export const AI_MODEL_NOTICE = "설정에서 분석에 쓸 모델을 고르세요.";

const PROVIDERS: readonly AiProvider[] = ["off", "openai", "anthropic", "gemini"];

export type KeyValueStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function defaultAiSettings(): AiSettings {
  return { provider: "off", openaiKey: "", anthropicKey: "", openaiModel: "", anthropicModel: "" };
}

export function loadAiSettings(storage: KeyValueStorage): AiSettings {
  try {
    const raw = storage.getItem(AI_STORAGE_KEY);
    if (!raw) return defaultAiSettings();
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const provider = PROVIDERS.includes(parsed.provider as AiProvider) ? parsed.provider as AiProvider : "off";
    return {
      provider,
      openaiKey: typeof parsed.openaiKey === "string" ? parsed.openaiKey : "",
      anthropicKey: typeof parsed.anthropicKey === "string" ? parsed.anthropicKey : "",
      openaiModel: typeof parsed.openaiModel === "string" ? parsed.openaiModel : "",
      anthropicModel: typeof parsed.anthropicModel === "string" ? parsed.anthropicModel : "",
    };
  } catch {
    return defaultAiSettings();
  }
}

export function saveAiSettings(settings: AiSettings, storage: KeyValueStorage): void {
  storage.setItem(AI_STORAGE_KEY, JSON.stringify(settings));
}

export function clearAiKeys(settings: AiSettings): AiSettings {
  return {
    ...settings,
    openaiKey: "",
    anthropicKey: "",
    openaiModel: "",
    anthropicModel: "",
    provider: settings.provider === "gemini" ? "gemini" : "off",
  };
}

export function activeKey(settings: AiSettings): string {
  if (settings.provider === "openai") return settings.openaiKey.trim();
  if (settings.provider === "anthropic") return settings.anthropicKey.trim();
  return "";
}

export function activeModel(settings: AiSettings): string {
  if (settings.provider === "openai") return settings.openaiModel.trim();
  if (settings.provider === "anthropic") return settings.anthropicModel.trim();
  return "";
}

/** 키나 모델이 없어 AI를 호출하면 안 될 때 화면에 보여줄 문장. 모의 분석과 Gemini 선택 시에는 null. */
export function setupNotice(appMode: "mock" | "firebase", settings: AiSettings): string | null {
  if (appMode === "mock" && settings.provider === "off") return null;
  if (settings.provider === "gemini" && appMode === "firebase") return null;
  if (settings.provider === "openai" || settings.provider === "anthropic") {
    if (!activeKey(settings)) return AI_SETUP_NOTICE;
    if (!activeModel(settings)) return AI_MODEL_NOTICE;
    return null;
  }
  return AI_SETUP_NOTICE;
}
