export type AiFailureKind = "no-key" | "auth" | "rate" | "model" | "network" | "other";

export class AiFailure extends Error {
  readonly kind: AiFailureKind;

  constructor(kind: AiFailureKind, message: string) {
    super(message);
    this.name = "AiFailure";
    this.kind = kind;
  }
}

export const AI_MESSAGES: Record<AiFailureKind, string> = {
  "no-key": "AI 분석을 쓰려면 설정에서 본인 API 키를 넣으세요.",
  auth: "API 키가 거부되었습니다(401). 설정에서 키를 확인해 주세요.",
  rate: "나중에 분석. 호출 제한(429)에 걸렸습니다. 잠시 뒤 다시 분석을 눌러 주세요.",
  model: "고른 모델을 찾지 못했습니다. 설정에서 다른 모델을 고르세요.",
  network: "네트워크 오류로 분석하지 못했습니다. 연결을 확인한 뒤 다시 분석해 주세요.",
  other: "분석을 마치지 못했습니다. 다시 분석해 주세요.",
};

export function kindFromHttp(status: number, body: string): AiFailureKind {
  const text = body.toLowerCase();
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate";
  if (status === 404 || text.includes("model_not_found") || text.includes("model not found") || text.includes("does not exist")) return "model";
  if (status >= 500) return "network";
  if (text.includes("invalid api key") || text.includes("authentication") || text.includes("unauthorized")) return "auth";
  if (text.includes("rate limit") || text.includes("too many requests")) return "rate";
  return "other";
}

export function classifyAiError(error: unknown): { kind: AiFailureKind; message: string } {
  if (error instanceof AiFailure) {
    if (error.kind === "rate") return { kind: "rate", message: AI_MESSAGES.rate };
    if (error.kind === "no-key" || error.kind === "model") return { kind: error.kind, message: error.message || AI_MESSAGES[error.kind] };
    return { kind: error.kind, message: AI_MESSAGES[error.kind] };
  }
  const text = error instanceof Error ? error.message : String(error ?? "");
  const status = Number(/\[(\d{3})\]/.exec(text)?.[1] ?? "");
  if (/failed to fetch|networkerror|network error|timeout|load failed|ecconn|enotfound/i.test(text) || error instanceof TypeError) {
    return { kind: "network", message: AI_MESSAGES.network };
  }
  const kind = Number.isFinite(status) && status >= 400 ? kindFromHttp(status, text) : kindFromHttp(0, text);
  return { kind, message: AI_MESSAGES[kind] };
}
