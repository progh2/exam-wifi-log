import type {
  AllowedUser,
  Comment,
  ExamDay,
  IgnoreRule,
  KnownAp,
  Room,
  SessionUser,
  Shot,
} from "../types";

export type Basics = {
  rooms: Room[];
  days: ExamDay[];
  knownAps: KnownAp[];
  ignoreRules: IgnoreRule[];
  threshold: number;
  allowed: AllowedUser[];
};

export interface Repository {
  readonly mode: "mock" | "firebase";
  init(onSession: (user: SessionUser | null, denied: string | null) => void): void;
  signIn(): Promise<void>;
  signInMock(role: "admin" | "teacher"): Promise<void>;
  signOut(): Promise<void>;
  loadBasics(): Promise<Basics>;
  saveRooms(rooms: Room[]): Promise<void>;
  saveDay(day: ExamDay): Promise<void>;
  deleteDay(date: string): Promise<void>;
  listShots(day: string): Promise<Shot[]>;
  listStarred(): Promise<Shot[]>;
  saveShot(shot: Shot): Promise<void>;
  updateShot(id: string, patch: Partial<Shot>): Promise<void>;
  deleteShot(shot: Shot): Promise<void>;
  listComments(shotId: string): Promise<Comment[]>;
  addComment(comment: Comment): Promise<void>;
  deleteComment(shotId: string, commentId: string): Promise<void>;
  upsertAllowed(user: AllowedUser): Promise<void>;
  removeAllowed(email: string): Promise<void>;
  saveKnownAp(ap: KnownAp): Promise<void>;
  deleteKnownAp(id: string): Promise<void>;
  saveIgnoreRule(rule: IgnoreRule): Promise<void>;
  deleteIgnoreRule(id: string): Promise<void>;
  saveThreshold(value: number): Promise<void>;
  uploadImage(day: string, id: string, blob: Blob): Promise<{ storagePath: string; imageUrl: string }>;
  imageBlob(shot: Shot): Promise<Blob | null>;
}
