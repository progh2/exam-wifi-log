import { parseTimetableDraft, parseWifiRead, requireWifiJson } from "../lib/parse-ai";
import type { TimetableDraft, WifiRead } from "../types";
import type { AiClient, AiContext } from "./ai";
import { blobToBase64 } from "./ai-bytes";
import { timetablePrompt, wifiPrompt } from "./ai-prompt";
import { AiFailure } from "./ai-errors";
import { readResponse, withRateRetry } from "./ai-http";
import { anthropicToolInput, buildAnthropicTimetableRequest, buildAnthropicWifiRequest } from "./ai-request";

export class AnthropicClient implements AiClient {
  readonly mode = "anthropic" as const;

  constructor(
    private key: string,
    private model: string,
    private deps: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; waits?: number[] } = {},
  ) {}

  async readWifi(image: Blob, context: AiContext): Promise<WifiRead> {
    const text = await this.complete(buildAnthropicWifiRequest({
      key: this.key,
      model: this.model,
      prompt: wifiPrompt(context),
      dataBase64: await blobToBase64(image),
    }));
    try {
      return parseWifiRead(requireWifiJson(text));
    } catch (error) {
      throw new AiFailure("other", error instanceof Error ? error.message : "응답을 읽지 못했습니다.");
    }
  }

  async readTimetable(file: Blob, mime: string): Promise<TimetableDraft> {
    const text = await this.complete(buildAnthropicTimetableRequest({
      key: this.key,
      model: this.model,
      prompt: timetablePrompt(),
      dataBase64: await blobToBase64(file),
      mime: mime || file.type || "image/jpeg",
    }));
    return parseTimetableDraft(text);
  }

  private async complete(request: { url: string; headers: Record<string, string>; body: Record<string, unknown> }): Promise<string> {
    const fetchImpl = this.deps.fetch ?? fetch;
    const payload = await withRateRetry(async () => {
      let response: Response;
      try {
        response = await fetchImpl(request.url, {
          method: "POST",
          headers: request.headers,
          body: JSON.stringify(request.body),
        });
      } catch {
        throw new AiFailure("network", "network");
      }
      const result = await readResponse(response);
      if (!result.ok) throw result.error;
      return result.json;
    }, { sleep: this.deps.sleep, waits: this.deps.waits });
    return anthropicToolInput(payload);
  }
}
