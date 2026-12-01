export type Role = "admin" | "teacher";

export type SessionUser = {
  uid: string;
  email: string;
  name: string;
  role: Role;
};

export type Room = {
  id: string;
  name: string;
  order: number;
  active: boolean;
};

export type SlotKind = "baseline" | "period";

export type Slot = {
  id: string;
  name: string;
  start: string;
  end: string;
  kind: SlotKind;
};

export type DayKind = "real" | "test";

export type ExamDay = {
  date: string;
  title: string;
  kind: DayKind;
  slots: Slot[];
  /** "roomId|slotId" */
  na: string[];
  updatedAt: string;
  updatedBy: string;
};

export type Band = "2.4" | "5" | "6" | "";

export type Network = {
  ssid: string;
  bssid: string;
  band: Band;
  channel: number | null;
  signalDbm: number | null;
  hidden: boolean;
};

export type KnownAp = {
  id: string;
  ssid: string;
  bssid: string;
  note: string;
};

export type IgnoreMatch = "ssid" | "bssid" | "contains" | "prefix";
export type IgnoreScope = "room" | "school";

export type IgnoreRule = {
  id: string;
  scope: IgnoreScope;
  /** scope가 room일 때만 교실 id. school이면 빈 문자열. */
  roomId: string;
  match: IgnoreMatch;
  value: string;
  note: string;
  addedBy: string;
};

export type CaptureSource = "exif" | "filename" | "statusbar" | "lastModified" | "manual";

export type ShotStatus = "미분석" | "정상" | "주의" | "의심";

export type Shot = {
  id: string;
  day: string;
  roomId: string;
  slotId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  imageUrl: string;
  storagePath: string;
  capturedAt: string;
  captureSource: CaptureSource;
  captureNote: string;
  starred: boolean;
  analysisStatus: "pending" | "done" | "error";
  status: ShotStatus;
  statusSource: "ai" | "teacher" | "none";
  opinion: string;
  aiNote: string;
  flags: string[];
  networks: Network[];
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  analyzedAt: string;
};

export type Comment = {
  id: string;
  shotId: string;
  text: string;
  authorEmail: string;
  authorName: string;
  createdAt: string;
};

export type AllowedUser = {
  email: string;
  role: Role;
  displayName: string;
  addedBy: string;
  addedAt: string;
};

export type TimetableDraft = {
  title: string;
  slots: Slot[];
  naByRoomName: { roomName: string; slotName: string }[];
  notes: string;
};

export type WifiRead = {
  networks: Network[];
  opinion: string;
  statusBarTime: string;
};
