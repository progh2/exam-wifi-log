import type { FirebaseApp } from "firebase/app";
import { FirebaseAi, MockAi, OffAi, type AiClient } from "../services/ai";
import { AnthropicClient } from "../services/anthropic-client";
import { analyzeSavedShots } from "../services/ai-batch";
import { AiFailure, classifyAiError } from "../services/ai-errors";
import { readResponse } from "../services/ai-http";
import { buildAnthropicModelRequest, buildOpenAiModelRequest, modelIdsFromList, sortModels } from "../services/ai-request";
import { OpenAiClient } from "../services/openai-client";
import {
  activeKey,
  activeModel,
  clearAiKeys,
  loadAiSettings,
  saveAiSettings,
  setupNotice,
  type AiProvider,
} from "../services/ai-settings";
import type { Repository } from "../services/repository";
import { assignSlot, chooseUploadSlot } from "../lib/assign-slot";
import { bandsFromRead, captureBands, effectiveBands, isRequiredBand, normalizeBands, restoreBands } from "../lib/bands";
import { applyStatusBar, detectCaptureTime } from "../lib/capture-time";
import { compressForAi, compressImage } from "../lib/compress";
import { defaultSlots, naKey, suggestedSchoolIgnores } from "../lib/defaults";
import { decorateAll, evaluateShot } from "../lib/heuristics";
import { pickInitialDate, visibleDays } from "../lib/cells";
import { applyDraft, emptySlot, validateDay } from "../lib/timetable";
import { seoulYmd } from "../lib/time";
import type { ExamDay, IgnoreRule, Shot, ShotStatus } from "../types";
import { parseHash } from "./route";
import type { AppState, QueueItem } from "./state";
import { renderApp } from "./view";

const LAST_ROOM = "exam-wifi-log-room";

export class Controller {
  private root: HTMLElement;
  private files = new Map<string, Blob>();
  private toastTimer = 0;
  private state: AppState;
  private mockAi = new MockAi();
  private firebaseAi: FirebaseAi | null = null;

  constructor(private repo: Repository, private firebaseApp: FirebaseApp | null) {
    const root = document.querySelector<HTMLElement>("#app");
    if (!root) throw new Error("앱 영역을 찾지 못했습니다.");
    this.root = root;
    this.state = {
      mode: repo.mode,
      user: null,
      denied: null,
      toast: null,
      undoIgnoreId: null,
      loading: false,
      busy: false,
      route: "dashboard",
      date: null,
      roomId: null,
      slotId: null,
      dayFilter: "real",
      boardFilter: "all",
      starredScope: "real",
      rooms: [],
      days: [],
      shots: [],
      starred: [],
      knownAps: [],
      ignoreRules: [],
      threshold: -70,
      allowed: [],
      comments: {},
      queue: [],
      ignoreDraftKey: null,
      editor: null,
      parseNotes: "",
      ignoreRoomId: "",
      decor: new Map(),
      ai: loadAiSettings(localStorage),
      aiModels: [],
      aiModelError: null,
    };
  }

  private client(): AiClient {
    const settings = this.state.ai;
    if (!setupNotice(this.state.mode, settings) && settings.provider === "openai") {
      return new OpenAiClient(activeKey(settings), activeModel(settings));
    }
    if (!setupNotice(this.state.mode, settings) && settings.provider === "anthropic") {
      return new AnthropicClient(activeKey(settings), activeModel(settings));
    }
    if (!setupNotice(this.state.mode, settings) && settings.provider === "gemini" && this.firebaseApp) {
      this.firebaseAi ??= new FirebaseAi(this.firebaseApp);
      return this.firebaseAi;
    }
    if (this.state.mode === "mock" && settings.provider === "off") return this.mockAi;
    return new OffAi();
  }

  start(): void {
    this.readHash();
    this.root.addEventListener("click", (event) => void this.onClick(event));
    this.root.addEventListener("change", (event) => void this.onChange(event));
    this.root.addEventListener("submit", (event) => void this.onSubmit(event));
    window.addEventListener("hashchange", () => {
      const previous = this.state.date;
      const previousRoute = this.state.route;
      this.readHash();
      void this.afterHash(previous, previousRoute);
    });
    this.repo.init((user, denied) => {
      void this.onSession(user, denied);
    });
  }

  private readHash(): void {
    const route = parseHash(location.hash);
    this.state.route = route.route;
    if (route.date) this.state.date = route.date;
    this.state.roomId = route.roomId ?? null;
    this.state.slotId = route.slotId ?? null;
  }

  private async onSession(user: AppState["user"], denied: string | null): Promise<void> {
    this.state.user = user;
    this.state.denied = denied;
    if (!user) {
      this.render();
      return;
    }
    await this.loadAll();
  }

  private async loadAll(): Promise<void> {
    this.state.loading = true;
    this.render();
    try {
      const basics = await this.repo.loadBasics();
      this.state.rooms = basics.rooms;
      this.state.days = basics.days;
      this.state.knownAps = basics.knownAps;
      this.state.ignoreRules = basics.ignoreRules;
      this.state.threshold = basics.threshold;
      this.state.allowed = basics.allowed;
      if (!this.state.ignoreRoomId) this.state.ignoreRoomId = basics.rooms[0]?.id ?? "";
      if (!this.state.date) this.state.date = pickInitialDate(basics.days, this.state.dayFilter, seoulYmd());
      await this.loadDay();
      this.state.starred = await this.repo.listStarred();
      this.refreshDecor();
      await this.persistDecor(this.state.shots);
      this.syncEditor(true);
      if (this.state.route === "cell") await this.loadCellComments();
    } catch (error) {
      this.setToast(message(error));
    } finally {
      this.state.loading = false;
      this.render();
    }
  }

  private async afterHash(previousDate: string | null, previousRoute: AppState["route"]): Promise<void> {
    if (!this.state.user) {
      this.render();
      return;
    }
    if (this.state.date !== previousDate) await this.loadDay();
    if (this.state.route === "timetable" && (previousRoute !== "timetable" || previousDate !== this.state.date)) this.syncEditor(true);
    if (this.state.route === "cell") await this.loadCellComments();
    if (this.state.route === "starred") this.state.starred = await this.repo.listStarred();
    if (this.state.route === "settings" && activeKey(this.state.ai) && this.state.aiModels.length === 0 && !this.state.aiModelError) {
      await this.refreshModels();
    }
    this.refreshDecor();
    this.render();
  }

  private async loadDay(): Promise<void> {
    if (!this.state.date) {
      this.state.shots = [];
      return;
    }
    this.state.shots = await this.repo.listShots(this.state.date);
    this.refreshDecor();
  }

  private refreshDecor(): void {
    const shots = this.state.route === "starred" ? this.state.starred : this.state.shots;
    const extra = this.state.route === "starred" ? shots : [...shots, ...this.state.starred];
    this.state.decor = decorateAll({
      shots: extra,
      days: this.state.days,
      rooms: this.state.rooms,
      knownAps: this.state.knownAps,
      ignoreRules: this.state.ignoreRules,
      thresholdDbm: this.state.threshold,
    });
  }

  private async persistDecor(shots: Shot[]): Promise<void> {
    for (const shot of shots) {
      const view = this.state.decor.get(shot.id);
      if (!view || shot.analysisStatus !== "done") continue;
      const status = shot.statusSource === "teacher" ? shot.status : view.liveStatus;
      if (status === shot.status && view.opinion === shot.opinion && JSON.stringify(view.flags) === JSON.stringify(shot.flags)) continue;
      shot.status = status;
      shot.opinion = view.opinion;
      shot.flags = view.flags;
      await this.repo.updateShot(shot.id, { status, opinion: view.opinion, flags: view.flags });
    }
  }

  private syncEditor(force: boolean): void {
    if (!force && this.state.editor?.date === this.state.date) return;
    const day = this.state.days.find((item) => item.date === this.state.date);
    this.state.editor = day ? structuredClone(day) : null;
    this.state.parseNotes = "";
  }

  private async onClick(event: Event): Promise<void> {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    try {
      if (action === "sign-in") await this.repo.signIn();
      else if (action === "sign-in-teacher") await this.repo.signInMock("teacher");
      else if (action === "sign-out") await this.repo.signOut();
      else if (action === "set-filter") this.setFilter(target.dataset.filter as AppState["dayFilter"]);
      else if (action === "set-board") {
        this.state.boardFilter = target.dataset.board as AppState["boardFilter"];
        this.render();
      } else if (action === "shift-day") this.shiftDay(Number(target.dataset.dir));
      else if (action === "set-kind") await this.setKind(target.dataset.kind === "test" ? "test" : "real");
      else if (action === "star") await this.toggleStar(target.dataset.id || "");
      else if (action === "set-status") await this.setStatus(target.dataset.id || "", target.dataset.status as ShotStatus);
      else if (action === "toggle-band") await this.toggleBand(target.dataset.id || "", target.dataset.band || "");
      else if (action === "analyze") await this.reanalyze(target.dataset.id || "");
      else if (action === "delete-shot") await this.deleteShot(target.dataset.id || "");
      else if (action === "toggle-na") await this.toggleNa(target.dataset.room || "", target.dataset.slot || "");
      else if (action === "ignore-open") {
        this.state.ignoreDraftKey = target.dataset.key || null;
        this.render();
      } else if (action === "ignore-cancel") {
        this.state.ignoreDraftKey = null;
        this.render();
      } else if (action === "delete-ignore") await this.removeIgnore(target.dataset.id || "");
      else if (action === "undo-ignore") await this.removeIgnore(this.state.undoIgnoreId || "");
      else if (action === "suggest-ignore") await this.suggestIgnore();
      else if (action === "save-threshold") await this.saveThreshold();
      else if (action === "delete-day") await this.deleteDay();
      else if (action === "add-slot") this.addSlot();
      else if (action === "delete-slot") this.deleteSlot(target.dataset.id || "");
      else if (action === "save-day") await this.saveEditor();
      else if (action === "parse-timetable") await this.parseTimetable();
      else if (action === "queue-remove") this.removeQueue(target.dataset.id || "");
      else if (action === "upload-queue") await this.uploadQueue();
      else if (action === "sample-shot") await this.addSample();
      else if (action === "delete-comment") await this.deleteComment(target.dataset.shot || "", target.dataset.id || "");
      else if (action === "room-add") this.addRoom();
      else if (action === "room-delete") this.deleteRoom(target.dataset.id || "");
      else if (action === "room-up" || action === "room-down") this.moveRoom(target.dataset.id || "", action === "room-up" ? -1 : 1);
      else if (action === "rooms-save") await this.saveRooms();
      else if (action === "delete-ap") await this.deleteAp(target.dataset.id || "");
      else if (action === "remove-allowed") await this.removeAllowed(target.dataset.email || "");
      else if (action === "starred-scope") {
        this.state.starredScope = this.state.starredScope === "all" ? "real" : "all";
        this.render();
      } else if (action === "print") window.print();
      else if (action === "ai-save-key") await this.saveAiKey();
      else if (action === "ai-clear-key") this.clearAiKey();
      else if (action === "ai-reload-models") {
        await this.refreshModels();
        this.render();
      }
      else if (action === "reset-mock") {
        localStorage.removeItem("exam-wifi-log-mock-v1");
        location.reload();
      }
    } catch (error) {
      this.state.busy = false;
      this.setToast(message(error));
      this.render();
    }
  }

  private async onChange(event: Event): Promise<void> {
    const target = event.target as HTMLInputElement;
    if (target.id === "shot-files" && target.files) {
      const files = [...target.files];
      target.value = "";
      await this.ingest(files);
      return;
    }
    const action = target.dataset.action;
    if (action === "queue-room" || action === "queue-slot" || action === "queue-day") {
      const item = this.state.queue.find((entry) => entry.id === target.dataset.id);
      if (!item) return;
      if (action === "queue-room") {
        item.roomId = target.value;
        localStorage.setItem(LAST_ROOM, target.value);
      }
      if (action === "queue-slot") {
        item.slotId = target.value;
        item.lockSlot = true;
      }
      if (action === "queue-room") item.lockSlot = true;
      if (action === "queue-day") item.day = target.value;
      return;
    }
    if (action === "ignore-room") {
      this.state.ignoreRoomId = target.value;
      this.render();
      return;
    }
    if (action === "ai-provider") {
      const provider = target.value as AiProvider;
      if (provider === "gemini" && this.state.mode !== "firebase") return;
      if (provider === "off" || provider === "openai" || provider === "anthropic" || provider === "gemini") {
        this.state.ai.provider = provider;
        saveAiSettings(this.state.ai, localStorage);
        this.state.aiModels = [];
        this.state.aiModelError = null;
        this.render();
        if (activeKey(this.state.ai)) {
          await this.refreshModels();
          this.render();
        }
      }
      return;
    }
    if (action === "ai-model" || action === "ai-model-text") {
      const model = target.value.trim();
      if (this.state.ai.provider === "openai") this.state.ai.openaiModel = model;
      if (this.state.ai.provider === "anthropic") this.state.ai.anthropicModel = model;
      saveAiSettings(this.state.ai, localStorage);
      return;
    }
    const editor = this.state.editor;
    if (!editor) return;
    if (action === "editor-title") editor.title = target.value;
    if (action === "editor-kind") editor.kind = target.value === "test" ? "test" : "real";
    if (action === "slot-name" || action === "slot-start" || action === "slot-end" || action === "slot-kind") {
      const slot = editor.slots.find((item) => item.id === target.dataset.id);
      if (!slot) return;
      if (action === "slot-name") slot.name = target.value;
      if (action === "slot-start") slot.start = target.value;
      if (action === "slot-end") slot.end = target.value;
      if (action === "slot-kind") slot.kind = target.value === "baseline" ? "baseline" : "period";
    }
    if (action === "editor-na") {
      const key = naKey(target.dataset.room || "", target.dataset.slot || "");
      editor.na = target.checked ? [...new Set([...editor.na, key])] : editor.na.filter((item) => item !== key);
    }
    if (action === "room-name") {
      const room = this.state.rooms.find((item) => item.id === target.dataset.id);
      if (room) room.name = target.value.trim() || room.name;
    }
  }

  private async onSubmit(event: Event): Promise<void> {
    const form = event.target as HTMLFormElement;
    const kind = form.dataset.form;
    if (!kind) return;
    event.preventDefault();
    const data = new FormData(form);
    try {
      if (kind === "ignore-shot") await this.addIgnoreFromShot(data);
      else if (kind === "ignore-new") await this.addIgnoreFromSettings(data);
      else if (kind === "comment") await this.addComment(form.dataset.shot || "", String(data.get("text") || ""));
      else if (kind === "add-day") await this.addDay(String(data.get("date") || ""), String(data.get("title") || ""), data.get("kind") === "test" ? "test" : "real");
      else if (kind === "ap") await this.addAp(String(data.get("ssid") || ""), String(data.get("bssid") || ""), String(data.get("note") || ""));
      else if (kind === "allowed") await this.addAllowed(String(data.get("email") || ""), data.get("role") === "admin" ? "admin" : "teacher");
      form.reset();
    } catch (error) {
      this.setToast(message(error));
      this.render();
    }
  }

  private async ingest(files: File[]): Promise<void> {
    const rooms = this.state.rooms.filter((room) => room.active);
    const remembered = localStorage.getItem(LAST_ROOM);
    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        this.setToast("jpg나 png 화면을 고르세요.");
        continue;
      }
      const detected = await detectCaptureTime(file);
      const compressed = await compressImage(file);
      const captureDay = seoulYmd(detected.date);
      const day = this.state.days.find((item) => item.date === captureDay)?.date ?? this.state.date ?? captureDay;
      const plan = this.state.days.find((item) => item.date === day);
      const slots = plan?.slots ?? defaultSlots();
      const assigned = assignSlot(detected.date, slots);
      const selectedRoom = this.state.roomId && rooms.some((room) => room.id === this.state.roomId) ? this.state.roomId : "";
      const selectedSlot = chooseUploadSlot({ selectedSlotId: this.state.slotId, slots, timeSlotId: null });
      const fromCell = Boolean(selectedRoom && selectedSlot && this.state.slotId === selectedSlot);
      const note = fromCell
        ? `${detected.note} 연 칸에 넣습니다.`
        : day === captureDay ? `${detected.note} ${assigned?.note ?? ""}` : `${detected.note} 찍은 날짜가 고사일 목록에 없어 선택한 날짜에 넣습니다.`;
      const item: QueueItem = {
        id: crypto.randomUUID(),
        name: file.name,
        previewUrl: compressed.previewUrl,
        day,
        roomId: selectedRoom || (remembered && rooms.some((room) => room.id === remembered) ? remembered : rooms[0]?.id ?? ""),
        slotId: fromCell ? selectedSlot! : (chooseUploadSlot({ slots, timeSlotId: assigned?.slotId }) ?? "p1"),
        lockSlot: fromCell,
        capturedAt: detected.date.toISOString(),
        captureSource: detected.source,
        captureNote: note.trim(),
        width: compressed.width,
        height: compressed.height,
        byteSize: compressed.blob.size,
      };
      this.files.set(item.id, compressed.blob);
      this.state.queue.push(item);
    }
    this.render();
  }

  private async addSample(): Promise<void> {
    const day = this.state.date ?? seoulYmd();
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#161410";
    context.fillRect(0, 0, 360, 640);
    context.fillStyle = "#f4f1ea";
    context.font = "22px sans-serif";
    context.fillText("09:12", 20, 48);
    context.font = "20px sans-serif";
    ["Galaxy S24    -35", "SCHOOL-SECURE  -44", "iptime-201     -63", "distant-cafe   -92"].forEach((line, index) => {
      context.fillText(line, 20, 140 + index * 48);
    });
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("sample"))), "image/jpeg", 0.9);
    });
    const stamp = day.replaceAll("-", "");
    const file = new File([blob], `Screenshot_${stamp}_091200_Sample.jpg`, { type: "image/jpeg" });
    await this.ingest([file]);
  }

  private removeQueue(id: string): void {
    const item = this.state.queue.find((entry) => entry.id === id);
    if (item) URL.revokeObjectURL(item.previewUrl);
    this.files.delete(id);
    this.state.queue = this.state.queue.filter((entry) => entry.id !== id);
    this.render();
  }

  private async uploadQueue(): Promise<void> {
    if (!this.state.user || this.state.queue.length === 0) return;
    this.syncQueueFromDom(this.state.queue);
    this.state.busy = true;
    this.render();
    const queue = [...this.state.queue];
    const prepared: { shot: Shot; blob: Blob; keepSlot: boolean }[] = [];
    const result = await analyzeSavedShots(queue.length, {
      save: async (index) => {
        const item = queue[index];
        const blob = item ? this.files.get(item.id) : undefined;
        if (!item || !blob || !this.state.user) throw new Error("파일을 열지 못했습니다.");
        const id = crypto.randomUUID();
        const uploaded = await this.repo.uploadImage(item.day, id, blob);
        const shot: Shot = {
          id,
          day: item.day,
          roomId: item.roomId,
          slotId: item.slotId,
          fileName: item.name,
          contentType: "image/jpeg",
          byteSize: item.byteSize,
          width: item.width,
          height: item.height,
          imageUrl: uploaded.imageUrl,
          storagePath: uploaded.storagePath,
          capturedAt: item.capturedAt,
          captureSource: item.captureSource,
          captureNote: item.captureNote,
          starred: false,
          analysisStatus: "pending",
          status: "미분석",
          statusSource: "none",
          opinion: "",
          aiNote: "",
          flags: [],
          networks: [],
          coveredBands: [],
          uploadedBy: this.state.user.email,
          uploadedByName: this.state.user.name,
          uploadedAt: new Date().toISOString(),
          analyzedAt: "",
        };
        await this.repo.saveShot(shot);
        prepared[index] = { shot, blob, keepSlot: item.lockSlot };
      },
      analyze: async (index) => {
        const row = prepared[index];
        if (!row) return;
        await this.analyze(row.shot, row.blob, { keepSlot: row.keepSlot });
      },
      message: (error) => classifyAiError(error).message,
    });
    for (const item of queue) {
      URL.revokeObjectURL(item.previewUrl);
      this.files.delete(item.id);
    }
    this.state.queue = [];
    this.state.date = queue[0]?.day ?? this.state.date;
    await this.loadDay();
    await this.persistDecor(this.state.shots);
    this.state.busy = false;
    this.setToast(result.failed.length
      ? `${result.saved}장을 저장했습니다. 분석에 실패한 ${result.failed.length}장은 카드에 이유와 다시 분석을 적어 두었습니다.`
      : "올리고 분석을 마쳤습니다. 교시와 교실을 확인하세요.");
    if (this.state.date) location.hash = `#/d/${this.state.date}`;
    this.render();
  }

  private async reanalyze(id: string): Promise<void> {
    const shot = this.findShot(id);
    if (!shot) return;
    if (shot.statusSource === "teacher" && !window.confirm("직접 바꾼 판정을 분석 결과로 덮어씁니다. 대역 표시도 화면에서 다시 읽습니다.")) return;
    const blob = await this.repo.imageBlob(shot);
    if (!blob) {
      this.setToast("원본 화면을 열지 못했습니다.");
      this.render();
      return;
    }
    this.state.busy = true;
    this.render();
    shot.statusSource = "ai";
    try {
      await this.analyze(shot, blob);
    } catch (error) {
      this.setToast(classifyAiError(error).message);
    }
    this.state.busy = false;
    await this.loadDay();
    this.render();
  }

  private syncQueueFromDom(queue: QueueItem[]): void {
    for (const item of queue) {
      const slot = document.querySelector<HTMLSelectElement>(`select[data-action="queue-slot"][data-id="${item.id}"]`);
      const room = document.querySelector<HTMLSelectElement>(`select[data-action="queue-room"][data-id="${item.id}"]`);
      const day = document.querySelector<HTMLSelectElement>(`select[data-action="queue-day"][data-id="${item.id}"]`);
      if (slot?.value && slot.value !== item.slotId) item.lockSlot = true;
      if (slot?.value) item.slotId = slot.value;
      if (room?.value) item.roomId = room.value;
      if (day?.value) item.day = day.value;
    }
  }

  private async modelImage(blob: Blob): Promise<Blob> {
    try {
      return await compressForAi(blob);
    } catch {
      return blob;
    }
  }

  private async analyze(shot: Shot, blob: Blob, options?: { keepSlot?: boolean }): Promise<void> {
    const notice = setupNotice(this.state.mode, this.state.ai);
    const savedBands = captureBands(shot);
    const savedSlot = shot.slotId;
    if (notice) {
      await this.persistFailure(shot, new AiFailure(notice.includes("모델") ? "model" : "no-key", notice));
      throw new AiFailure(notice.includes("모델") ? "model" : "no-key", notice);
    }
    try {
      const read = await this.client().readWifi(await this.modelImage(blob), {
        threshold: this.state.threshold,
        knownSummary: [...new Set(this.state.knownAps.map((ap) => ap.ssid))].join(", "),
        ignoreSummary: this.state.ignoreRules.slice(0, 30).map((rule) => `${rule.scope}:${rule.value}`).join(", "),
      });
      const applied = applyStatusBar({
        capturedAt: new Date(shot.capturedAt),
        source: shot.captureSource,
        statusBar: read.statusBarTime,
        examYmd: shot.day,
      });
      if (applied) {
        shot.capturedAt = applied.capturedAt.toISOString();
        shot.captureSource = applied.source;
        shot.captureNote = applied.note;
        if (!options?.keepSlot && applied.source === "statusbar") {
          const day = this.state.days.find((item) => item.date === shot.day);
          const assigned = day ? assignSlot(applied.capturedAt, day.slots) : null;
          if (assigned) shot.slotId = assigned.slotId;
        }
      }
      shot.networks = read.networks;
      shot.coveredBands = bandsFromRead(read.coveredBands, read.networks);
      shot.aiNote = read.opinion;
      shot.analysisStatus = "done";
      shot.analyzedAt = new Date().toISOString();
      shot.statusSource = "ai";
      const live = this.evaluateOne(shot);
      shot.status = live.status;
      shot.opinion = live.opinion;
      shot.flags = live.flags;
      await this.repo.updateShot(shot.id, {
        networks: shot.networks,
        coveredBands: shot.coveredBands,
        aiNote: shot.aiNote,
        analysisStatus: shot.analysisStatus,
        analyzedAt: shot.analyzedAt,
        statusSource: "ai",
        status: shot.status,
        opinion: shot.opinion,
        flags: shot.flags,
        capturedAt: shot.capturedAt,
        captureSource: shot.captureSource,
        captureNote: shot.captureNote,
        slotId: shot.slotId,
      });
    } catch (error) {
      restoreBands(shot, savedBands);
      shot.slotId = savedSlot;
      await this.persistFailure(shot, error);
      throw error;
    }
  }

  private async persistFailure(shot: Shot, error: unknown): Promise<void> {
    const opinion = classifyAiError(error).message;
    shot.analysisStatus = "error";
    shot.status = "미분석";
    shot.statusSource = "none";
    shot.opinion = opinion;
    await this.repo.updateShot(shot.id, {
      analysisStatus: "error",
      opinion,
      status: "미분석",
      statusSource: "none",
    });
  }

  private evaluateOne(shot: Shot) {
    const day = this.state.days.find((item) => item.date === shot.day);
    const baselineSlot = day?.slots.find((slot) => slot.kind === "baseline")?.id ?? "";
    const baseline = shot.slotId === baselineSlot
      ? []
      : this.state.shots.filter((item) => item.roomId === shot.roomId && item.slotId === baselineSlot && item.analysisStatus === "done").flatMap((item) => item.networks);
    return evaluateShot({
      networks: shot.networks,
      roomId: shot.roomId,
      baseline,
      missingBaseline: shot.slotId !== baselineSlot && baseline.length === 0,
      knownAps: this.state.knownAps,
      ignoreRules: this.state.ignoreRules,
      thresholdDbm: this.state.threshold,
      roomNames: Object.fromEntries(this.state.rooms.map((room) => [room.id, room.name])),
    });
  }

  private async addIgnoreFromShot(data: FormData): Promise<void> {
    const shot = this.state.shots.find((item) => item.roomId === this.state.roomId && item.slotId === this.state.slotId);
    const roomId = shot?.roomId || this.state.roomId || "";
    await this.saveIgnore({
      scope: data.get("scope") === "school" ? "school" : "room",
      roomId,
      match: String(data.get("match") || "ssid") as IgnoreRule["match"],
      value: String(data.get("value") || ""),
      note: String(data.get("note") || ""),
    });
    this.state.ignoreDraftKey = null;
  }

  private async addIgnoreFromSettings(data: FormData): Promise<void> {
    await this.saveIgnore({
      scope: data.get("scope") === "school" ? "school" : "room",
      roomId: this.state.ignoreRoomId,
      match: String(data.get("match") || "ssid") as IgnoreRule["match"],
      value: String(data.get("value") || ""),
      note: String(data.get("note") || ""),
    });
  }

  private async saveIgnore(input: { scope: "room" | "school"; roomId: string; match: IgnoreRule["match"]; value: string; note: string }): Promise<void> {
    if (!this.state.user) return;
    const value = input.value.trim();
    if (!value) {
      this.setToast("무시할 이름이나 주소를 적으세요.");
      this.render();
      return;
    }
    if (input.scope === "room" && !input.roomId) {
      this.setToast("교실을 고르세요.");
      this.render();
      return;
    }
    const rule: IgnoreRule = {
      id: crypto.randomUUID(),
      scope: input.scope,
      roomId: input.scope === "school" ? "" : input.roomId,
      match: input.match,
      value,
      note: input.note.trim(),
      addedBy: this.state.user.email,
    };
    await this.repo.saveIgnoreRule(rule);
    this.state.ignoreRules.push(rule);
    this.state.undoIgnoreId = rule.id;
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.setToast(input.scope === "school" ? "학교 전체 무시 목록에 넣었습니다." : "이 교실 무시 목록에 넣었습니다.");
    this.render();
  }

  private async removeIgnore(id: string): Promise<void> {
    if (!id) return;
    await this.repo.deleteIgnoreRule(id);
    this.state.ignoreRules = this.state.ignoreRules.filter((rule) => rule.id !== id);
    this.state.undoIgnoreId = null;
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.setToast("무시 목록에서 뺐습니다.");
    this.render();
  }

  private async suggestIgnore(): Promise<void> {
    if (!this.state.user) return;
    const existing = new Set(this.state.ignoreRules.filter((rule) => rule.scope === "school").map((rule) => `${rule.match}:${rule.value.toLowerCase()}`));
    for (const suggestion of suggestedSchoolIgnores(this.state.user.email)) {
      if (existing.has(`${suggestion.match}:${suggestion.value.toLowerCase()}`)) continue;
      const rule = { ...suggestion, id: crypto.randomUUID() };
      await this.repo.saveIgnoreRule(rule);
      this.state.ignoreRules.push(rule);
    }
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.setToast("이웃 공유기 예시를 학교 전체 목록에 넣었습니다. 가전은 교실마다 따로 넣으세요.");
    this.render();
  }

  private async saveThreshold(): Promise<void> {
    const input = document.querySelector<HTMLInputElement>("#threshold");
    const value = Number(input?.value);
    if (!Number.isInteger(value) || value < -120 || value > -20) {
      this.setToast("기준은 -120부터 -20 사이의 정수입니다.");
      this.render();
      return;
    }
    await this.repo.saveThreshold(value);
    this.state.threshold = value;
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.setToast(`신호 기준을 ${value} dBm으로 저장했습니다.`);
    this.render();
  }

  private async toggleStar(id: string): Promise<void> {
    const shot = this.findShot(id);
    if (!shot) return;
    shot.starred = !shot.starred;
    await this.repo.updateShot(id, { starred: shot.starred });
    this.state.starred = await this.repo.listStarred();
    this.refreshDecor();
    this.render();
  }

  private async toggleBand(id: string, band: string): Promise<void> {
    if (!isRequiredBand(band)) return;
    const shot = this.findShot(id);
    if (!shot) return;
    const current = effectiveBands(shot);
    const next = current.includes(band) ? current.filter((item) => item !== band) : [...current, band];
    shot.coveredBands = normalizeBands(next);
    const twin = this.state.starred.find((item) => item.id === id && item !== shot)
      ?? this.state.shots.find((item) => item.id === id && item !== shot);
    if (twin) twin.coveredBands = shot.coveredBands;
    await this.repo.updateShot(id, { coveredBands: shot.coveredBands });
    this.render();
  }

  private async setStatus(id: string, status: ShotStatus): Promise<void> {
    const shot = this.findShot(id);
    if (!shot || (status !== "정상" && status !== "주의" && status !== "의심")) return;
    shot.status = status;
    shot.statusSource = "teacher";
    await this.repo.updateShot(id, { status, statusSource: "teacher" });
    this.refreshDecor();
    this.render();
  }

  private async deleteShot(id: string): Promise<void> {
    const shot = this.findShot(id);
    if (!shot || !window.confirm("이 스크린샷 기록을 지울까요?")) return;
    await this.repo.deleteShot(shot);
    this.state.shots = this.state.shots.filter((item) => item.id !== id);
    this.state.starred = this.state.starred.filter((item) => item.id !== id);
    this.refreshDecor();
    this.render();
  }

  private async toggleNa(roomId: string, slotId: string): Promise<void> {
    const day = this.state.days.find((item) => item.date === this.state.date);
    if (!day) return;
    const key = naKey(roomId, slotId);
    day.na = day.na.includes(key) ? day.na.filter((item) => item !== key) : [...day.na, key];
    await this.repo.saveDay(day);
    if (this.state.editor?.date === day.date) this.state.editor = structuredClone(day);
    this.render();
  }

  private async addComment(shotId: string, text: string): Promise<void> {
    const body = text.trim();
    if (!body || !this.state.user) return;
    await this.repo.addComment({
      id: crypto.randomUUID(),
      shotId,
      text: body,
      authorEmail: this.state.user.email,
      authorName: this.state.user.name,
      createdAt: new Date().toISOString(),
    });
    this.state.comments[shotId] = await this.repo.listComments(shotId);
    this.render();
  }

  private async deleteComment(shotId: string, commentId: string): Promise<void> {
    await this.repo.deleteComment(shotId, commentId);
    this.state.comments[shotId] = (this.state.comments[shotId] ?? []).filter((item) => item.id !== commentId);
    this.render();
  }

  private async loadCellComments(): Promise<void> {
    const shots = this.state.shots.filter((shot) => shot.roomId === this.state.roomId && shot.slotId === this.state.slotId);
    for (const shot of shots) {
      this.state.comments[shot.id] = await this.repo.listComments(shot.id);
    }
  }

  private setFilter(filter: AppState["dayFilter"]): void {
    this.state.dayFilter = filter;
    const visible = visibleDays(this.state.days, filter);
    if (this.state.date && visible.some((day) => day.date === this.state.date)) {
      this.render();
      return;
    }
    const next = visible[0]?.date;
    if (next) location.hash = `#/d/${next}`;
    else this.render();
  }

  private shiftDay(dir: number): void {
    const days = visibleDays(this.state.days, this.state.dayFilter);
    const index = days.findIndex((day) => day.date === this.state.date);
    const next = days[index + dir];
    const keep = this.state.route === "upload" || this.state.route === "timetable" || this.state.route === "report";
    if (next) location.hash = `#/d/${next.date}${keep ? `/${this.state.route}` : ""}`;
  }

  private async setKind(kind: "real" | "test"): Promise<void> {
    const day = this.state.days.find((item) => item.date === this.state.date);
    if (!day) return;
    day.kind = kind;
    await this.repo.saveDay(day);
    if (this.state.editor?.date === day.date) this.state.editor.kind = kind;
    this.state.dayFilter = kind;
    this.setToast(kind === "test" ? "테스트로 표시했습니다. 실전 목록과 기본 보고서에서 빠집니다." : "실전 고사로 표시했습니다.");
    this.render();
  }

  private async addDay(date: string, title: string, kind: "real" | "test"): Promise<void> {
    if (this.state.days.some((day) => day.date === date)) {
      this.setToast("이미 있는 날짜입니다.");
      this.render();
      return;
    }
    const day: ExamDay = {
      date,
      title: title.trim(),
      kind,
      slots: defaultSlots(),
      na: [],
      updatedAt: new Date().toISOString(),
      updatedBy: this.state.user?.email ?? "",
    };
    const problem = validateDay(day);
    if (problem) {
      this.setToast(problem);
      this.render();
      return;
    }
    await this.repo.saveDay(day);
    this.state.days.push(day);
    this.state.dayFilter = kind === "test" ? "test" : "real";
    location.hash = `#/d/${date}/timetable`;
  }

  private async deleteDay(): Promise<void> {
    if (!this.state.date) return;
    const count = this.state.shots.length;
    if (!window.confirm(`이 날짜를 목록에서 뺄까요? 이미 올린 기록 ${count}건은 지우지 않습니다.`)) return;
    await this.repo.deleteDay(this.state.date);
    this.state.days = this.state.days.filter((day) => day.date !== this.state.date);
    const next = pickInitialDate(this.state.days, this.state.dayFilter, seoulYmd());
    location.hash = next ? `#/d/${next}/timetable` : "#/";
  }

  private addSlot(): void {
    if (!this.state.editor) return;
    this.state.editor.slots.push(emptySlot());
    this.render();
  }

  private deleteSlot(id: string): void {
    if (!this.state.editor) return;
    this.state.editor.slots = this.state.editor.slots.filter((slot) => slot.id !== id);
    this.state.editor.na = this.state.editor.na.filter((key) => !key.endsWith(`|${id}`));
    this.render();
  }

  private async saveEditor(): Promise<void> {
    if (!this.state.editor || !this.state.user) return;
    const problem = validateDay(this.state.editor);
    if (problem) {
      this.setToast(problem);
      this.render();
      return;
    }
    this.state.editor.updatedBy = this.state.user.email;
    await this.repo.saveDay(this.state.editor);
    const index = this.state.days.findIndex((day) => day.date === this.state.editor?.date);
    if (index >= 0) this.state.days[index] = structuredClone(this.state.editor);
    this.setToast("시간표를 저장했습니다.");
    this.render();
  }

  private async parseTimetable(): Promise<void> {
    if (!this.state.editor) {
      this.setToast("먼저 고사일을 고르세요.");
      this.render();
      return;
    }
    const input = document.querySelector<HTMLInputElement>("#timetable-file");
    const file = input?.files?.[0];
    const notice = setupNotice(this.state.mode, this.state.ai);
    if (notice) {
      this.setToast(notice);
      this.render();
      return;
    }
    const client = this.client();
    if (!file && client.mode !== "mock") {
      this.setToast("시간표 이미지나 PDF를 고르세요.");
      this.render();
      return;
    }
    this.state.busy = true;
    this.render();
    try {
      const blob = file ?? new Blob(["mock"], { type: "image/jpeg" });
      const draft = await client.readTimetable(blob, file?.type || "image/jpeg");
      this.state.editor = applyDraft(this.state.editor, draft, this.state.rooms);
      this.state.parseNotes = draft.notes || "초안을 넣었습니다. 확인한 뒤 저장하세요.";
    } catch (error) {
      this.setToast(classifyAiError(error).message);
    } finally {
      this.state.busy = false;
      this.render();
    }
  }

  private async saveAiKey(): Promise<void> {
    const input = document.querySelector<HTMLInputElement>("#ai-key");
    const typed = input?.value.trim() ?? "";
    if (this.state.ai.provider === "openai" && typed) this.state.ai.openaiKey = typed;
    if (this.state.ai.provider === "anthropic" && typed) this.state.ai.anthropicKey = typed;
    if (!activeKey(this.state.ai)) {
      this.setToast("AI 분석을 쓰려면 설정에서 본인 API 키를 넣으세요.");
      this.render();
      return;
    }
    saveAiSettings(this.state.ai, localStorage);
    await this.refreshModels();
    this.setToast(this.state.aiModelError ? this.state.aiModelError : "이 브라우저에 키를 저장했습니다. 모델을 고르세요.");
    this.render();
  }

  private clearAiKey(): void {
    this.state.ai = clearAiKeys(this.state.ai);
    saveAiSettings(this.state.ai, localStorage);
    this.state.aiModels = [];
    this.state.aiModelError = null;
    this.setToast("이 브라우저에서 API 키를 지웠습니다.");
    this.render();
  }

  private async refreshModels(): Promise<void> {
    const provider = this.state.ai.provider;
    const key = activeKey(this.state.ai);
    if ((provider !== "openai" && provider !== "anthropic") || !key) {
      this.state.aiModels = [];
      this.state.aiModelError = null;
      return;
    }
    const request = provider === "openai" ? buildOpenAiModelRequest(key) : buildAnthropicModelRequest(key);
    try {
      const response = await fetch(request.url, { headers: request.headers });
      const result = await readResponse(response);
      if (!result.ok) {
        this.state.aiModels = [];
        this.state.aiModelError = classifyAiError(result.error).message;
        return;
      }
      const models = sortModels(provider, modelIdsFromList(result.json));
      this.state.aiModels = models;
      this.state.aiModelError = models.length ? null : "모델 목록이 비어 있습니다. 모델 이름을 직접 적으세요.";
    } catch (error) {
      this.state.aiModels = [];
      this.state.aiModelError = classifyAiError(error).message;
    }
  }

  private addRoom(): void {
    this.state.rooms.push({ id: `r-${crypto.randomUUID().slice(0, 8)}`, name: "새 교실", order: this.state.rooms.length, active: true });
    this.render();
  }

  private deleteRoom(id: string): void {
    this.state.rooms = this.state.rooms.filter((room) => room.id !== id);
    this.render();
  }

  private moveRoom(id: string, dir: number): void {
    const rooms = [...this.state.rooms].sort((a, b) => a.order - b.order);
    const index = rooms.findIndex((room) => room.id === id);
    const swap = rooms[index + dir];
    if (!swap || index < 0) return;
    const order = rooms[index].order;
    rooms[index].order = swap.order;
    swap.order = order;
    this.state.rooms = rooms;
    this.render();
  }

  private async saveRooms(): Promise<void> {
    if (this.state.rooms.some((room) => !room.name.trim())) {
      this.setToast("교실 이름이 비어 있습니다.");
      this.render();
      return;
    }
    await this.repo.saveRooms(this.state.rooms);
    this.setToast("교실 목록을 저장했습니다.");
    this.render();
  }

  private async addAp(ssid: string, bssid: string, note: string): Promise<void> {
    const ap = { id: crypto.randomUUID(), ssid: ssid.trim(), bssid: bssid.trim(), note: note.trim() };
    if (!ap.ssid) return;
    await this.repo.saveKnownAp(ap);
    this.state.knownAps.push(ap);
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.render();
  }

  private async deleteAp(id: string): Promise<void> {
    await this.repo.deleteKnownAp(id);
    this.state.knownAps = this.state.knownAps.filter((ap) => ap.id !== id);
    this.refreshDecor();
    await this.persistDecor(this.state.shots);
    this.render();
  }

  private async addAllowed(email: string, role: "admin" | "teacher"): Promise<void> {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) {
      this.setToast("이메일 형식을 확인하세요.");
      this.render();
      return;
    }
    const user = {
      email: normalized,
      role,
      displayName: "사용자",
      addedBy: this.state.user?.email ?? "",
      addedAt: new Date().toISOString(),
    };
    await this.repo.upsertAllowed(user);
    const index = this.state.allowed.findIndex((item) => item.email === normalized);
    if (index >= 0) this.state.allowed[index] = user;
    else this.state.allowed.push(user);
    this.setToast("허용 계정에 추가했습니다.");
    this.render();
  }

  private async removeAllowed(email: string): Promise<void> {
    await this.repo.removeAllowed(email);
    this.state.allowed = this.state.allowed.filter((user) => user.email !== email);
    this.render();
  }

  private findShot(id: string): Shot | undefined {
    return this.state.shots.find((shot) => shot.id === id) ?? this.state.starred.find((shot) => shot.id === id);
  }

  private setToast(text: string): void {
    this.state.toast = text;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.state.toast = null;
      this.state.undoIgnoreId = null;
      this.render();
    }, this.state.undoIgnoreId ? 8000 : 4000);
  }

  private render(): void {
    this.root.innerHTML = renderApp(this.state);
  }
}

function message(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "처리하지 못했습니다.";
}
