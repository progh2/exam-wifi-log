/** 제공자 공통 JSON 스키마. enum에 빈 문자열을 넣지 않습니다. 모르면 unknown이고, 파서는 ''로 바꿉니다. */
export const BAND_VALUES = ["2.4", "5", "6", "unknown"] as const;
export const COVERED_BAND_VALUES = ["2.4", "5", "6"] as const;

export type JsonSchema = {
  type?: string;
  enum?: readonly string[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
};

export function wifiJsonSchema(): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["statusBarTime", "opinion", "coveredBands", "networks"],
    properties: {
      statusBarTime: { type: "string" },
      opinion: { type: "string" },
      coveredBands: {
        type: "array",
        items: { type: "string", enum: COVERED_BAND_VALUES },
      },
      networks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["ssid", "bssid", "band", "channel", "signalDbm", "hidden"],
          properties: {
            ssid: { type: "string" },
            bssid: { type: "string" },
            band: { type: "string", enum: BAND_VALUES },
            channel: { type: "integer" },
            signalDbm: { type: "integer" },
            hidden: { type: "boolean" },
          },
        },
      },
    },
  };
}

export function timetableJsonSchema(): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["title", "notes", "slots", "na"],
    properties: {
      title: { type: "string" },
      notes: { type: "string" },
      slots: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "start", "end", "kind"],
          properties: {
            name: { type: "string" },
            start: { type: "string" },
            end: { type: "string" },
            kind: { type: "string", enum: ["baseline", "period"] },
          },
        },
      },
      na: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["room", "slot"],
          properties: {
            room: { type: "string" },
            slot: { type: "string" },
          },
        },
      },
    },
  };
}

export function collectEnums(value: unknown, out: unknown[][] = []): unknown[][] {
  if (!value || typeof value !== "object") return out;
  if (Array.isArray(value)) {
    for (const item of value) collectEnums(item, out);
    return out;
  }
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.enum)) out.push(record.enum);
  for (const child of Object.values(record)) collectEnums(child, out);
  return out;
}

export function enumsContainEmpty(value: unknown): boolean {
  return collectEnums(value).some((list) => list.some((item) => item === ""));
}

/** Anthropic 도구 스키마는 additionalProperties를 400으로 거절합니다. */
export function schemaForAnthropic(schema: JsonSchema): JsonSchema {
  return stripAdditional(structuredClone(schema));
}

function stripAdditional(schema: JsonSchema): JsonSchema {
  const next: JsonSchema = { ...schema };
  delete next.additionalProperties;
  if (schema.properties) {
    next.properties = Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, stripAdditional(value)]));
  }
  if (schema.items) next.items = stripAdditional(schema.items);
  return next;
}
