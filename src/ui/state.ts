import type { DecoratedShot } from "../lib/heuristics";
import type {
  AllowedUser,
  CaptureSource,
  Comment,
  ExamDay,
  IgnoreMatch,
  IgnoreRule,
  KnownAp,
  Room,
  SessionUser,
  Shot,
} from "../types";
import type { AiSettings } from "../services/ai-settings";
import type { RouteName } from "./route";

export type QueueItem = {
  id: string;
  name: string;
  previewUrl: string;
  day: string;
  roomId: string;
  slotId: string;
  capturedAt: string;
  captureSource: CaptureSource;
  captureNote: string;
  width: number;
  height: number;
  byteSize: number;
  /** 사용자가 연 칸이거나 목록에서 고른 교시면 시각으로 다시 옮기지 않습니다. */
  lockSlot: boolean;
};

export type AppState = {
  mode: "mock" | "firebase";
  user: SessionUser | null;
  denied: string | null;
  toast: string | null;
  undoIgnoreId: string | null;
  loading: boolean;
  busy: boolean;
  route: RouteName;
  date: string | null;
  roomId: string | null;
  slotId: string | null;
  dayFilter: "real" | "test" | "all";
  boardFilter: "all" | "missing" | "suspect" | "caution" | "bands";
  starredScope: "real" | "all";
  rooms: Room[];
  days: ExamDay[];
  shots: Shot[];
  starred: Shot[];
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  threshold: number;
  allowed: AllowedUser[];
  comments: Record<string, Comment[]>;
  queue: QueueItem[];
  ignoreDraftKey: string | null;
  editor: ExamDay | null;
  parseNotes: string;
  ignoreRoomId: string;
  decor: Map<string, DecoratedShot>;
  ai: AiSettings;
  aiModels: { id: string; vision: boolean }[];
  aiModelError: string | null;
};

export type IgnoreMatchLabel = Record<IgnoreMatch, string>;
