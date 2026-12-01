import type { SessionUser, Shot } from "../types";
import { buildDemo, type MockDb } from "../demo/seed";
import type { Repository } from "./repository";

const KEY = "exam-wifi-log-mock-v1";
const SESSION = "exam-wifi-log-session";

export class MockRepository implements Repository {
  readonly mode = "mock" as const;
  private db: MockDb;
  private user: SessionUser | null = null;
  private listener: ((user: SessionUser | null, denied: string | null) => void) | null = null;

  constructor() {
    this.db = this.read();
  }

  init(onSession: (user: SessionUser | null, denied: string | null) => void): void {
    this.listener = onSession;
    const raw = sessionStorage.getItem(SESSION);
    this.user = raw ? JSON.parse(raw) as SessionUser : null;
    onSession(this.user, null);
  }

  async signIn(): Promise<void> {
    await this.signInMock("admin");
  }

  async signInMock(role: "admin" | "teacher"): Promise<void> {
    const found = this.db.allowed.find((item) => item.role === role) ?? this.db.allowed[0];
    this.user = {
      uid: role,
      email: found.email,
      name: "홍길동",
      role: found.role,
    };
    sessionStorage.setItem(SESSION, JSON.stringify(this.user));
    this.listener?.(this.user, null);
  }

  async signOut(): Promise<void> {
    this.user = null;
    sessionStorage.removeItem(SESSION);
    this.listener?.(null, null);
  }

  async loadBasics() {
    return {
      rooms: this.db.rooms,
      days: this.db.days,
      knownAps: this.db.knownAps,
      ignoreRules: this.db.ignoreRules,
      threshold: this.db.threshold,
      allowed: this.user?.role === "admin" ? this.db.allowed : [],
    };
  }

  async saveRooms(rooms: MockDb["rooms"]): Promise<void> {
    this.db.rooms = rooms;
    this.write();
  }

  async saveDay(day: MockDb["days"][number]): Promise<void> {
    const index = this.db.days.findIndex((item) => item.date === day.date);
    if (index >= 0) this.db.days[index] = day;
    else this.db.days.push(day);
    this.write();
  }

  async deleteDay(date: string): Promise<void> {
    this.db.days = this.db.days.filter((item) => item.date !== date);
    this.write();
  }

  async listShots(day: string): Promise<Shot[]> {
    return this.db.shots.filter((item) => item.day === day);
  }

  async listStarred(): Promise<Shot[]> {
    return this.db.shots.filter((item) => item.starred);
  }

  async saveShot(shot: Shot): Promise<void> {
    this.db.shots.push(shot);
    this.write();
  }

  async updateShot(id: string, patch: Partial<Shot>): Promise<void> {
    const shot = this.db.shots.find((item) => item.id === id);
    if (shot) Object.assign(shot, patch);
    this.write();
  }

  async deleteShot(shot: Shot): Promise<void> {
    this.db.shots = this.db.shots.filter((item) => item.id !== shot.id);
    this.db.comments = this.db.comments.filter((item) => item.shotId !== shot.id);
    this.write();
  }

  async listComments(shotId: string) {
    return this.db.comments.filter((item) => item.shotId === shotId);
  }

  async addComment(comment: MockDb["comments"][number]): Promise<void> {
    this.db.comments.push(comment);
    this.write();
  }

  async deleteComment(shotId: string, commentId: string): Promise<void> {
    this.db.comments = this.db.comments.filter((item) => !(item.shotId === shotId && item.id === commentId));
    this.write();
  }

  async upsertAllowed(user: MockDb["allowed"][number]): Promise<void> {
    const index = this.db.allowed.findIndex((item) => item.email === user.email);
    if (index >= 0) this.db.allowed[index] = user;
    else this.db.allowed.push(user);
    this.write();
  }

  async removeAllowed(email: string): Promise<void> {
    this.db.allowed = this.db.allowed.filter((item) => item.email !== email);
    this.write();
  }

  async saveKnownAp(ap: MockDb["knownAps"][number]): Promise<void> {
    const index = this.db.knownAps.findIndex((item) => item.id === ap.id);
    if (index >= 0) this.db.knownAps[index] = ap;
    else this.db.knownAps.push(ap);
    this.write();
  }

  async deleteKnownAp(id: string): Promise<void> {
    this.db.knownAps = this.db.knownAps.filter((item) => item.id !== id);
    this.write();
  }

  async saveIgnoreRule(rule: MockDb["ignoreRules"][number]): Promise<void> {
    const index = this.db.ignoreRules.findIndex((item) => item.id === rule.id);
    if (index >= 0) this.db.ignoreRules[index] = rule;
    else this.db.ignoreRules.push(rule);
    this.write();
  }

  async deleteIgnoreRule(id: string): Promise<void> {
    this.db.ignoreRules = this.db.ignoreRules.filter((item) => item.id !== id);
    this.write();
  }

  async saveThreshold(value: number): Promise<void> {
    this.db.threshold = value;
    this.write();
  }

  async uploadImage(_day: string, id: string, blob: Blob): Promise<{ storagePath: string; imageUrl: string }> {
    const imageUrl = await blobToDataUrl(blob);
    return { storagePath: `screenshots/mock/${id}.jpg`, imageUrl };
  }

  async imageBlob(shot: Shot): Promise<Blob | null> {
    if (!shot.imageUrl) return null;
    const response = await fetch(shot.imageUrl);
    return response.blob();
  }

  private read(): MockDb {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return buildDemo();
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.version !== 1) return buildDemo();
      return parsed;
    } catch {
      return buildDemo();
    }
  }

  private write(): void {
    localStorage.setItem(KEY, JSON.stringify(this.db));
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
