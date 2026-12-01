import { AiFailure, classifyAiError, kindFromHttp } from "./ai-errors";

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRateRetry<T>(
  fn: () => Promise<T>,
  options?: { waits?: number[]; sleep?: (ms: number) => Promise<void> },
): Promise<T> {
  const waits = options?.waits ?? [1500, 4000];
  const sleep = options?.sleep ?? delay;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      const kind = classifyAiError(error).kind;
      if (kind !== "rate" || attempt >= waits.length) throw error;
      await sleep(waits[attempt] ?? 0);
      attempt += 1;
    }
  }
}

export async function readResponse(response: Response): Promise<{ ok: true; json: unknown } | { ok: false; error: AiFailure }> {
  if (response.status === 429) return { ok: false, error: new AiFailure("rate", "429", 429) };
  if (!response.ok) {
    const body = await response.text();
    return { ok: false, error: new AiFailure(kindFromHttp(response.status, body), body.slice(0, 500), response.status) };
  }
  return { ok: true, json: await response.json() };
}
