import type { FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { BOOTSTRAP_ADMINS, DEFAULT_THRESHOLD_DBM } from "../config";
import { normalizeBands } from "../lib/bands";
import { defaultRooms } from "../lib/defaults";
import type {
  AllowedUser,
  Band,
  Comment,
  ExamDay,
  IgnoreRule,
  KnownAp,
  Network,
  Room,
  SessionUser,
  Shot,
  Slot,
} from "../types";
import type { Repository } from "./repository";

export class FirebaseRepository implements Repository {
  readonly mode = "firebase" as const;
  private auth;
  private db;
  private storage;
  private user: SessionUser | null = null;
  private denied: string | null = null;
  private generation = 0;

  constructor(app: FirebaseApp) {
    this.auth = getAuth(app);
    this.db = getFirestore(app);
    this.storage = getStorage(app);
  }

  init(onSession: (user: SessionUser | null, denied: string | null) => void): void {
    void setPersistence(this.auth, browserLocalPersistence);
    void getRedirectResult(this.auth).catch(() => undefined);
    onAuthStateChanged(this.auth, (user) => {
      const ticket = ++this.generation;
      void this.resolveUser(user, ticket, onSession);
    });
  }

  async signIn(): Promise<void> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(this.auth, provider);
    } catch (error) {
      const code = errorCode(error);
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(this.auth, provider);
        return;
      }
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
      throw error;
    }
  }

  async signInMock(): Promise<void> {
    throw new Error("모의 로그인은 모의 모드에서만 됩니다.");
  }

  async signOut(): Promise<void> {
    this.user = null;
    await signOut(this.auth);
  }

  async loadBasics() {
    const [roomsSnap, daysSnap, apSnap, ignoreSnap, configSnap] = await Promise.all([
      getDocs(collection(this.db, "rooms")),
      getDocs(collection(this.db, "examDays")),
      getDocs(collection(this.db, "knownAps")),
      getDocs(collection(this.db, "ignoreRules")),
      getDoc(doc(this.db, "config", "analysis")),
    ]);
    let allowed: AllowedUser[] = [];
    if (this.user?.role === "admin") {
      const snap = await getDocs(collection(this.db, "allowedUsers"));
      allowed = snap.docs.map((item) => allowedFrom(item.id, item.data()));
    }
    const threshold = configSnap.exists() ? Number(configSnap.data().signalThresholdDbm) : DEFAULT_THRESHOLD_DBM;
    return {
      rooms: roomsSnap.docs.map((item) => roomFrom(item.id, item.data())).sort((a, b) => a.order - b.order),
      days: daysSnap.docs.map((item) => dayFrom(item.id, item.data())),
      knownAps: apSnap.docs.map((item) => apFrom(item.id, item.data())),
      ignoreRules: ignoreSnap.docs.map((item) => ignoreFrom(item.id, item.data())),
      threshold: Number.isFinite(threshold) ? threshold : DEFAULT_THRESHOLD_DBM,
      allowed,
    };
  }

  async saveRooms(rooms: Room[]): Promise<void> {
    const existing = await getDocs(collection(this.db, "rooms"));
    const batch = writeBatch(this.db);
    const keep = new Set(rooms.map((room) => room.id));
    existing.forEach((item) => {
      if (!keep.has(item.id)) batch.delete(item.ref);
    });
    for (const room of rooms) {
      batch.set(doc(this.db, "rooms", room.id), { name: room.name, order: room.order, active: room.active });
    }
    await batch.commit();
  }

  async saveDay(day: ExamDay): Promise<void> {
    await setDoc(doc(this.db, "examDays", day.date), {
      date: day.date,
      title: day.title,
      kind: day.kind,
      slots: day.slots,
      na: day.na,
      updatedAt: Timestamp.fromDate(new Date()),
      updatedBy: this.requireUser().email,
    });
  }

  async deleteDay(date: string): Promise<void> {
    await deleteDoc(doc(this.db, "examDays", date));
  }

  async listShots(day: string): Promise<Shot[]> {
    const snap = await getDocs(query(collection(this.db, "screenshots"), where("day", "==", day)));
    return snap.docs.map((item) => shotFrom(item.id, item.data()));
  }

  async listStarred(): Promise<Shot[]> {
    const snap = await getDocs(query(collection(this.db, "screenshots"), where("starred", "==", true)));
    return snap.docs.map((item) => shotFrom(item.id, item.data()));
  }

  async saveShot(shot: Shot): Promise<void> {
    await setDoc(doc(this.db, "screenshots", shot.id), shotToDoc(shot, true));
  }

  async updateShot(id: string, patch: Partial<Shot>): Promise<void> {
    await updateDoc(doc(this.db, "screenshots", id), patchToDoc(patch));
  }

  async deleteShot(shot: Shot): Promise<void> {
    if (shot.storagePath) {
      try {
        await deleteObject(ref(this.storage, shot.storagePath));
      } catch {
        // 파일이 이미 없어도 기록은 지웁니다.
      }
    }
    await deleteDoc(doc(this.db, "screenshots", shot.id));
  }

  async listComments(shotId: string): Promise<Comment[]> {
    const snap = await getDocs(collection(this.db, "screenshots", shotId, "comments"));
    return snap.docs.map((item) => ({
      id: item.id,
      shotId,
      text: String(item.data().text ?? ""),
      authorEmail: String(item.data().authorEmail ?? ""),
      authorName: String(item.data().authorName ?? ""),
      createdAt: iso(item.data().createdAt),
    }));
  }

  async addComment(comment: Comment): Promise<void> {
    await setDoc(doc(this.db, "screenshots", comment.shotId, "comments", comment.id), {
      text: comment.text,
      authorEmail: comment.authorEmail,
      authorName: comment.authorName,
      createdAt: Timestamp.fromDate(new Date()),
    });
  }

  async deleteComment(shotId: string, commentId: string): Promise<void> {
    await deleteDoc(doc(this.db, "screenshots", shotId, "comments", commentId));
  }

  async upsertAllowed(user: AllowedUser): Promise<void> {
    const ref = doc(this.db, "allowedUsers", user.email);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { role: user.role, displayName: user.displayName.slice(0, 40) });
      return;
    }
    await setDoc(ref, {
      email: user.email,
      role: user.role,
      displayName: user.displayName.slice(0, 40),
      addedBy: this.requireUser().email,
      addedAt: Timestamp.fromDate(new Date()),
    });
  }

  async removeAllowed(email: string): Promise<void> {
    await deleteDoc(doc(this.db, "allowedUsers", email));
  }

  async saveKnownAp(ap: KnownAp): Promise<void> {
    await setDoc(doc(this.db, "knownAps", ap.id), { ssid: ap.ssid, bssid: ap.bssid, note: ap.note });
  }

  async deleteKnownAp(id: string): Promise<void> {
    await deleteDoc(doc(this.db, "knownAps", id));
  }

  async saveIgnoreRule(rule: IgnoreRule): Promise<void> {
    const existing = await getDoc(doc(this.db, "ignoreRules", rule.id));
    await setDoc(doc(this.db, "ignoreRules", rule.id), {
      scope: rule.scope,
      roomId: rule.scope === "school" ? "" : rule.roomId,
      match: rule.match,
      value: rule.value,
      note: rule.note,
      addedBy: existing.exists() ? String(existing.data().addedBy ?? rule.addedBy) : this.requireUser().email,
    });
  }

  async deleteIgnoreRule(id: string): Promise<void> {
    await deleteDoc(doc(this.db, "ignoreRules", id));
  }

  async saveThreshold(value: number): Promise<void> {
    await setDoc(doc(this.db, "config", "analysis"), { signalThresholdDbm: Math.round(value) });
  }

  async uploadImage(day: string, id: string, blob: Blob): Promise<{ storagePath: string; imageUrl: string }> {
    const storagePath = `screenshots/${day}/${id}.jpg`;
    const fileRef = ref(this.storage, storagePath);
    await uploadBytes(fileRef, blob, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(fileRef);
    return { storagePath, imageUrl };
  }

  async imageBlob(shot: Shot): Promise<Blob | null> {
    if (!shot.imageUrl) return null;
    const response = await fetch(shot.imageUrl);
    if (!response.ok) return null;
    return response.blob();
  }

  private async resolveUser(
    user: User | null,
    ticket: number,
    onSession: (user: SessionUser | null, denied: string | null) => void,
  ): Promise<void> {
    if (!user) {
      if (ticket !== this.generation) return;
      onSession(null, this.denied);
      this.denied = null;
      return;
    }
    const email = user.email?.toLowerCase() ?? "";
    if (!email || !user.emailVerified) {
      this.denied = "이메일 확인이 된 구글 계정만 쓸 수 있습니다.";
      await signOut(this.auth);
      return;
    }
    const bootstrap = (BOOTSTRAP_ADMINS as readonly string[]).includes(email);
    const snap = await getDoc(doc(this.db, "allowedUsers", email));
    if (!snap.exists() && !bootstrap) {
      this.denied = `${email} 계정은 등록되어 있지 않습니다. 관리자에게 추가를 요청하세요.`;
      await signOut(this.auth);
      return;
    }
    if (bootstrap) {
      await this.ensureAdmins(email, user.displayName || "관리자");
      await this.ensureScaffold();
    }
    const role = bootstrap || snap.data()?.role === "admin" ? "admin" : "teacher";
    this.user = { uid: user.uid, email, name: user.displayName || "사용자", role };
    if (ticket !== this.generation) return;
    onSession(this.user, null);
  }

  private async ensureAdmins(email: string, name: string): Promise<void> {
    for (const admin of BOOTSTRAP_ADMINS) {
      const ref = doc(this.db, "allowedUsers", admin);
      const snap = await getDoc(ref);
      if (snap.exists()) continue;
      await setDoc(ref, {
        email: admin,
        role: "admin",
        displayName: admin === email ? name.slice(0, 40) : "관리자",
        addedBy: email,
        addedAt: Timestamp.fromDate(new Date()),
      });
    }
  }

  private async ensureScaffold(): Promise<void> {
    const rooms = await getDocs(collection(this.db, "rooms"));
    if (rooms.empty) {
      const batch = writeBatch(this.db);
      for (const room of defaultRooms()) {
        batch.set(doc(this.db, "rooms", room.id), { name: room.name, order: room.order, active: room.active });
      }
      await batch.commit();
    }
    const configRef = doc(this.db, "config", "analysis");
    if (!(await getDoc(configRef)).exists()) {
      await setDoc(configRef, { signalThresholdDbm: DEFAULT_THRESHOLD_DBM });
    }
  }

  private requireUser(): SessionUser {
    if (!this.user) throw new Error("로그인이 필요합니다.");
    return this.user;
  }
}

function shotToDoc(shot: Shot, creating: boolean): DocumentData {
  return {
    day: shot.day,
    roomId: shot.roomId,
    slotId: shot.slotId,
    fileName: shot.fileName.slice(0, 179),
    contentType: "image/jpeg",
    byteSize: shot.byteSize,
    width: shot.width,
    height: shot.height,
    imageUrl: shot.imageUrl,
    storagePath: shot.storagePath,
    capturedAt: Timestamp.fromDate(new Date(shot.capturedAt)),
    captureSource: shot.captureSource,
    captureNote: shot.captureNote.slice(0, 299),
    starred: creating ? false : shot.starred,
    analysisStatus: creating ? "pending" : shot.analysisStatus,
    status: creating ? "미분석" : shot.status,
    statusSource: creating ? "none" : shot.statusSource,
    opinion: creating ? "" : shot.opinion.slice(0, 3999),
    aiNote: creating ? "" : shot.aiNote.slice(0, 3999),
    flags: creating ? [] : shot.flags.slice(0, 20),
    networks: creating ? [] : shot.networks.slice(0, 80).map(networkToDoc),
    coveredBands: creating ? [] : normalizeBands(shot.coveredBands ?? []),
    uploadedBy: shot.uploadedBy,
    uploadedByName: shot.uploadedByName.slice(0, 40),
    uploadedAt: Timestamp.fromDate(new Date()),
    analyzedAt: null,
  };
}

function patchToDoc(patch: Partial<Shot>): DocumentData {
  const data: DocumentData = {};
  if (patch.day != null) data.day = patch.day;
  if (patch.roomId != null) data.roomId = patch.roomId;
  if (patch.slotId != null) data.slotId = patch.slotId;
  if (patch.capturedAt != null) data.capturedAt = Timestamp.fromDate(new Date(patch.capturedAt));
  if (patch.captureSource != null) data.captureSource = patch.captureSource;
  if (patch.captureNote != null) data.captureNote = patch.captureNote.slice(0, 299);
  if (patch.starred != null) data.starred = patch.starred;
  if (patch.analysisStatus != null) data.analysisStatus = patch.analysisStatus;
  if (patch.status != null) data.status = patch.status;
  if (patch.statusSource != null) data.statusSource = patch.statusSource;
  if (patch.opinion != null) data.opinion = patch.opinion.slice(0, 3999);
  if (patch.aiNote != null) data.aiNote = patch.aiNote.slice(0, 3999);
  if (patch.flags != null) data.flags = patch.flags.slice(0, 20);
  if (patch.networks != null) data.networks = patch.networks.slice(0, 80).map(networkToDoc);
  if (patch.coveredBands != null) data.coveredBands = normalizeBands(patch.coveredBands);
  if (patch.analyzedAt != null) data.analyzedAt = patch.analyzedAt ? Timestamp.fromDate(new Date(patch.analyzedAt)) : null;
  return data;
}

function networkToDoc(network: Network) {
  return {
    ssid: network.ssid.slice(0, 64),
    bssid: network.bssid.slice(0, 20),
    band: network.band === "2.4" || network.band === "5" || network.band === "6" ? network.band : "",
    channel: network.channel ?? -1,
    signalDbm: network.signalDbm ?? -999,
    hidden: Boolean(network.hidden),
  };
}

function shotFrom(id: string, data: DocumentData): Shot {
  return {
    id,
    day: String(data.day ?? ""),
    roomId: String(data.roomId ?? ""),
    slotId: String(data.slotId ?? ""),
    fileName: String(data.fileName ?? ""),
    contentType: String(data.contentType ?? "image/jpeg"),
    byteSize: Number(data.byteSize ?? 0),
    width: Number(data.width ?? 0),
    height: Number(data.height ?? 0),
    imageUrl: String(data.imageUrl ?? ""),
    storagePath: String(data.storagePath ?? ""),
    capturedAt: iso(data.capturedAt),
    captureSource: data.captureSource ?? "manual",
    captureNote: String(data.captureNote ?? ""),
    starred: Boolean(data.starred),
    analysisStatus: data.analysisStatus ?? "pending",
    status: data.status ?? "미분석",
    statusSource: data.statusSource ?? "none",
    opinion: String(data.opinion ?? ""),
    aiNote: String(data.aiNote ?? ""),
    flags: Array.isArray(data.flags) ? data.flags.map(String) : [],
    networks: Array.isArray(data.networks) ? data.networks.map(networkFrom) : [],
    coveredBands: Array.isArray(data.coveredBands) ? normalizeBands(data.coveredBands.map(String)) : undefined,
    uploadedBy: String(data.uploadedBy ?? ""),
    uploadedByName: String(data.uploadedByName ?? ""),
    uploadedAt: iso(data.uploadedAt),
    analyzedAt: iso(data.analyzedAt),
  };
}

function networkFrom(value: DocumentData): Network {
  const signal = Number(value.signalDbm);
  const channel = Number(value.channel);
  return {
    ssid: String(value.ssid ?? ""),
    bssid: String(value.bssid ?? ""),
    band: (value.band === "2.4" || value.band === "5" || value.band === "6" ? value.band : "") as Band,
    channel: Number.isFinite(channel) && channel >= 0 ? channel : null,
    signalDbm: Number.isFinite(signal) && signal !== -999 ? signal : null,
    hidden: Boolean(value.hidden),
  };
}

function roomFrom(id: string, data: DocumentData): Room {
  return { id, name: String(data.name ?? id), order: Number(data.order ?? 0), active: data.active !== false };
}

function dayFrom(id: string, data: DocumentData): ExamDay {
  const slots = Array.isArray(data.slots) ? data.slots.map(slotFrom).filter((item) => item != null) : [];
  return {
    date: id,
    title: String(data.title ?? ""),
    kind: data.kind === "test" ? "test" : "real",
    slots,
    na: Array.isArray(data.na) ? data.na.map(String) : [],
    updatedAt: iso(data.updatedAt),
    updatedBy: String(data.updatedBy ?? ""),
  };
}

function slotFrom(value: DocumentData): Slot | null {
  if (!value || typeof value !== "object") return null;
  const id = String(value.id ?? "");
  const name = String(value.name ?? "");
  if (!id || !name) return null;
  return {
    id,
    name,
    start: String(value.start ?? "00:00"),
    end: String(value.end ?? "00:00"),
    kind: value.kind === "baseline" ? "baseline" : "period",
  };
}

function apFrom(id: string, data: DocumentData): KnownAp {
  return { id, ssid: String(data.ssid ?? ""), bssid: String(data.bssid ?? ""), note: String(data.note ?? "") };
}

function ignoreFrom(id: string, data: DocumentData): IgnoreRule {
  return {
    id,
    scope: data.scope === "school" ? "school" : "room",
    roomId: String(data.roomId ?? ""),
    match: data.match === "bssid" || data.match === "contains" || data.match === "prefix" ? data.match : "ssid",
    value: String(data.value ?? ""),
    note: String(data.note ?? ""),
    addedBy: String(data.addedBy ?? ""),
  };
}

function allowedFrom(id: string, data: DocumentData): AllowedUser {
  return {
    email: id,
    role: data.role === "admin" ? "admin" : "teacher",
    displayName: String(data.displayName ?? ""),
    addedBy: String(data.addedBy ?? ""),
    addedAt: iso(data.addedAt),
  };
}

function iso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return typeof value === "string" ? value : "";
}

function errorCode(error: unknown): string {
  return typeof error === "object" && error && "code" in error ? String(error.code) : "";
}
