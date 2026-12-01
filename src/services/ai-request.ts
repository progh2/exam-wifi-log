import { schemaForAnthropic, timetableJsonSchema, wifiJsonSchema, type JsonSchema } from "./ai-schema";

export type AiHttpRequest = {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

export function openAiHeaders(key: string): Record<string, string> {
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

export function anthropicHeaders(key: string): Record<string, string> {
  return {
    "x-api-key": key,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
    "content-type": "application/json",
  };
}

export function buildOpenAiModelRequest(key: string): { url: string; headers: Record<string, string> } {
  return { url: "https://api.openai.com/v1/models", headers: openAiHeaders(key) };
}

export function buildAnthropicModelRequest(key: string): { url: string; headers: Record<string, string> } {
  return { url: "https://api.anthropic.com/v1/models", headers: anthropicHeaders(key) };
}

export function buildOpenAiChatRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
  mime: string;
  schemaName: string;
  schema: JsonSchema;
}): AiHttpRequest {
  const mime = input.mime || "image/jpeg";
  if (mime === "application/pdf") {
    return {
      url: "https://api.openai.com/v1/responses",
      headers: openAiHeaders(input.key),
      body: {
        model: input.model,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: input.prompt },
              { type: "input_file", filename: "timetable.pdf", file_data: `data:application/pdf;base64,${input.dataBase64}` },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: input.schemaName,
            strict: true,
            schema: input.schema,
          },
        },
      },
    };
  }
  return {
    url: "https://api.openai.com/v1/chat/completions",
    headers: openAiHeaders(input.key),
    body: {
      model: input.model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: input.prompt },
            { type: "image_url", image_url: { url: `data:${mime};base64,${input.dataBase64}` } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: input.schemaName,
          strict: true,
          schema: input.schema,
        },
      },
    },
  };
}

export function buildAnthropicMessageRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
  mime: string;
  toolName: string;
  schema: JsonSchema;
}): AiHttpRequest {
  const mime = input.mime || "image/jpeg";
  const block = mime === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: input.dataBase64 } }
    : { type: "image", source: { type: "base64", media_type: mime, data: input.dataBase64 } };
  return {
    url: "https://api.anthropic.com/v1/messages",
    headers: anthropicHeaders(input.key),
    body: {
      model: input.model,
      max_tokens: 4096,
      tools: [
        {
          name: input.toolName,
          description: "읽어 온 내용을 이 스키마로만 반환합니다.",
          input_schema: schemaForAnthropic(input.schema),
        },
      ],
      tool_choice: { type: "tool", name: input.toolName },
      messages: [
        {
          role: "user",
          content: [block, { type: "text", text: input.prompt }],
        },
      ],
    },
  };
}

export function buildOpenAiWifiRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
}): AiHttpRequest {
  return buildOpenAiChatRequest({ ...input, mime: "image/jpeg", schemaName: "wifi_read", schema: wifiJsonSchema() });
}

export function buildAnthropicWifiRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
}): AiHttpRequest {
  return buildAnthropicMessageRequest({
    ...input,
    mime: "image/jpeg",
    toolName: "record_wifi",
    schema: wifiJsonSchema(),
  });
}

export function buildOpenAiTimetableRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
  mime: string;
}): AiHttpRequest {
  return buildOpenAiChatRequest({ ...input, schemaName: "timetable_draft", schema: timetableJsonSchema() });
}

export function buildAnthropicTimetableRequest(input: {
  key: string;
  model: string;
  prompt: string;
  dataBase64: string;
  mime: string;
}): AiHttpRequest {
  return buildAnthropicMessageRequest({ ...input, toolName: "record_timetable", schema: timetableJsonSchema() });
}

export function modelSeesImages(provider: "openai" | "anthropic", id: string): boolean {
  if (provider === "anthropic") {
    if (/claude-instant|^claude-2/i.test(id)) return false;
    return /claude/i.test(id);
  }
  if (/embedding|whisper|tts|dall-e|moderation|transcribe|realtime|audio|babbage|davinci|^ada|search/i.test(id)) return false;
  return /gpt-4o|gpt-4\.1|gpt-5|gpt-4-turbo|chatgpt-4o|^o1|^o3|^o4|vision/i.test(id);
}

export function sortModels(provider: "openai" | "anthropic", ids: string[]): { id: string; vision: boolean }[] {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  return unique
    .map((id) => ({ id, vision: modelSeesImages(provider, id) }))
    .sort((a, b) => Number(b.vision) - Number(a.vision) || a.id.localeCompare(b.id));
}

export function modelIdsFromList(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || !("data" in payload)) return [];
  const data = (payload as { data: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data.map((item) => {
    if (!item || typeof item !== "object") return "";
    const id = (item as { id?: unknown }).id;
    return typeof id === "string" ? id : "";
  }).filter(Boolean);
}

export function openAiText(payload: unknown): string {
  const record = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const message = choices[0] && typeof choices[0] === "object" ? (choices[0] as { message?: { content?: unknown } }).message : undefined;
  if (typeof message?.content === "string") return message.content;
  if (Array.isArray(message?.content)) {
    const parts = message.content.map((part) => {
      if (!part || typeof part !== "object") return "";
      const text = (part as { text?: unknown }).text;
      return typeof text === "string" ? text : "";
    }).filter(Boolean);
    if (parts.length) return parts.join("\n");
  }
  if (typeof record.output_text === "string") return record.output_text;
  const output = Array.isArray(record.output) ? record.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block && typeof block === "object" && typeof (block as { text?: unknown }).text === "string") {
        return (block as { text: string }).text;
      }
    }
  }
  return "";
}

export function anthropicToolInput(payload: unknown): string {
  const record = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const content = Array.isArray(record.content) ? record.content : [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const row = block as { type?: string; input?: unknown; text?: unknown };
    if (row.type === "tool_use") return JSON.stringify(row.input ?? {});
    if (row.type === "text" && typeof row.text === "string") return row.text;
  }
  return "";
}
