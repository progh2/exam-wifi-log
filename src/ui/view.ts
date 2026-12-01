import { cellBandCheck, effectiveBands, missingBandText, REQUIRED_BANDS } from "../lib/bands";
import { activeKey, activeModel, setupNotice } from "../services/ai-settings";
import type { DecoratedShot } from "../lib/heuristics";
import { isNa } from "../lib/defaults";
import { cellSummary, visibleDays } from "../lib/cells";
import { formatDateTime, formatDayHeading } from "../lib/time";
import type { ExamDay, IgnoreRule, Room, Shot, ShotStatus } from "../types";
import { esc, safeUrl, signalWidth } from "./html";
import { icon, icons } from "./icons";
import { BOARD_FILTERS, DAY_FILTERS, LEGEND, statusHelp, statusLabel } from "./labels";
import { href, type RouteName } from "./route";
import type { AppState, QueueItem } from "./state";

const NAV: [RouteName, string, keyof typeof icons][] = [
  ["dashboard", "현황", "dashboard"],
  ["upload", "올리기", "upload"],
  ["timetable", "시간표", "timetable"],
  ["starred", "별표", "starred"],
  ["settings", "설정", "settings"],
];

const MATCH_LABEL = { ssid: "이름 일치", bssid: "MAC 일치", contains: "이름에 포함", prefix: "이름으로 시작" };

export function renderApp(state: AppState): string {
  if (!state.user) return renderLogin(state);
  const page = renderPage(state);
  return `
    <div class="shell">
      <header class="topbar">
        <div class="bar-top">
          <a class="brand" href="${href("dashboard", state.date)}">시험장 무선망</a>
          <div class="account">
            <span>${esc(state.user.name)}</span>
            <button class="text" data-action="sign-out" aria-label="로그아웃">${icon(icons.out, 16)}<span>로그아웃</span></button>
          </div>
        </div>
        <nav class="nav">
          ${NAV.map(([route, label, name]) => `<a href="${href(route, state.date, route === "upload" ? state.roomId ?? undefined : undefined, route === "upload" ? state.slotId ?? undefined : undefined)}" aria-current="${currentNav(state.route, route) ? "page" : "false"}">${icon(icons[name])}<span>${label}</span></a>`).join("")}
        </nav>
      </header>
      ${state.mode === "mock" ? `<div class="banner">모의 모드입니다. 예시 이름은 홍길동이고, 화면 속 무선랜은 샘플입니다. 이 브라우저에만 저장됩니다.</div>` : ""}
      ${state.toast ? `<div class="toast">${esc(state.toast)}${state.undoIgnoreId ? `<button class="btn" data-action="undo-ignore">되돌리기</button>` : ""}</div>` : ""}
      <main class="wrap">${state.loading ? `<p class="muted">불러오는 중</p>` : page}</main>
    </div>`;
}

function currentNav(route: RouteName, item: RouteName): boolean {
  if (item === "dashboard") return route === "dashboard" || route === "cell" || route === "report";
  return route === item;
}

function renderLogin(state: AppState): string {
  const mock = state.mode === "mock";
  return `
    <main class="wrap">
      <section class="panel" style="max-width:400px;margin:48px auto 0">
        <h1>시험장 무선망</h1>
        <p class="muted">아침 사전점검과 교시 중 점검에서 찍은 무선랜 화면을 교실과 교시로 모읍니다.</p>
        ${state.denied ? `<p>${esc(state.denied)}</p>` : ""}
        ${mock
          ? `<div class="row">
              <button class="btn primary" data-action="sign-in">홍길동으로 들어가기</button>
              <button class="btn" data-action="sign-in-teacher">교사 권한으로 보기</button>
            </div>
            <p class="small">Firebase를 연결하기 전 모의 입장입니다.</p>`
          : `<button class="btn primary" data-action="sign-in">구글 계정으로 로그인</button>
            <p class="small">미리 등록된 계정만 열 수 있습니다.</p>`}
      </section>
    </main>`;
}

function renderPage(state: AppState): string {
  if (state.route === "settings") return renderSettings(state);
  if (state.route === "starred") return renderStarred(state);
  if (state.route === "upload") return renderUpload(state);
  if (state.route === "timetable") return renderTimetable(state);
  if (state.route === "report") return renderReport(state);
  if (state.route === "cell") return renderCell(state);
  return renderDashboard(state);
}

function dayBar(state: AppState): string {
  const days = stepperDays(state);
  const index = days.findIndex((day) => day.date === state.date);
  const day = state.days.find((item) => item.date === state.date);
  return `
    <div class="dayhead">
      <button class="btn quiet" data-action="shift-day" data-dir="-1" aria-label="이전 날짜" ${index <= 0 ? "disabled" : ""}>${icon(icons.prev)}</button>
      <div>
        <h1>${day ? esc(formatDayHeading(day.date)) : "날짜 없음"}</h1>
        <p class="small">${day ? `${esc(day.title)} · ${day.kind === "test" ? "테스트" : "실전 고사"}` : "고사일을 추가하세요."}</p>
      </div>
      <button class="btn quiet" data-action="shift-day" data-dir="1" aria-label="다음 날짜" ${index < 0 || index >= days.length - 1 ? "disabled" : ""}>${icon(icons.next)}</button>
    </div>
    <div class="filters">
      ${DAY_FILTERS.map((filter) => `<button class="btn ${state.dayFilter === filter.id ? "on" : ""}" data-action="set-filter" data-filter="${filter.id}" title="${esc(filter.help)}">${filter.label}</button>`).join("")}
      ${day ? `<button class="btn" data-action="set-kind" data-kind="${day.kind === "test" ? "real" : "test"}">${day.kind === "test" ? "실전 고사로 바꾸기" : "테스트로 표시"}</button>` : ""}
    </div>`;
}

function stepperDays(state: AppState): ExamDay[] {
  const visible = visibleDays(state.days, state.dayFilter);
  if (state.date && !visible.some((day) => day.date === state.date)) {
    const extra = state.days.find((day) => day.date === state.date);
    if (extra) return visibleDays([...visible, extra], "all");
  }
  return visible;
}

function renderDashboard(state: AppState): string {
  const day = state.days.find((item) => item.date === state.date);
  if (!day) {
    return `${dayBar(state)}
      <div class="empty">
        <h2>고사일이 없습니다</h2>
        <p class="muted">시험 날짜를 추가하면 교실별 점검 현황이 나타납니다.</p>
      </div>
      ${addDayForm()}`;
  }
  const rooms = activeRooms(state);
  const counts = countCells(state, day, rooms);
  return `
    ${dayBar(state)}
    ${day.kind === "test" ? `<p class="small">테스트 기록입니다. 실전 목록과 기본 보고서에서 빠집니다.</p>` : ""}
    <section class="panel">
      <div class="spread">
        <h2>교실과 교시</h2>
        <a class="btn" href="${href("report", day.date)}">${icon(icons.print)}<span>${day.kind === "test" ? "테스트 기록" : "기록 인쇄"}</span></a>
      </div>
      <p class="small">의심 기기 ${counts.suspect} · 확인 필요 ${counts.caution} · 정상 ${counts.ok} · 점검 안 함 ${counts.missing} · 해당 없음 ${counts.na} · 대역 빠짐 ${counts.gaps}</p>
      <div class="filters">
        ${BOARD_FILTERS.map((filter) => `<button class="btn ${state.boardFilter === filter.id ? "on" : ""}" data-action="set-board" data-board="${filter.id}" title="${esc(filter.help)}">${filter.label}</button>`).join("")}
      </div>
      <ul class="legend">
        ${LEGEND.map((item) => `<li><i class="swatch ${item.klass}"></i><div><strong>${item.name}</strong><br><span>${item.help}</span></div></li>`).join("")}
      </ul>
      <p class="scroll-hint small">좁은 화면에서는 표를 옆으로 넘기세요.</p>
      <div class="matrix-wrap">
        <table class="matrix">
          <caption class="small">실별 교시 점검 현황</caption>
          <thead><tr><th>실</th>${day.slots.map((slot) => `<th>${esc(shortSlot(slot.name))}</th>`).join("")}</tr></thead>
          <tbody>
            ${rooms.map((room) => `<tr><th scope="row">${esc(room.name)}</th>${day.slots.map((slot) => cellHtml(state, day, room, slot.id)).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
    </section>
    <details class="panel">
      <summary>날짜 추가</summary>
      ${addDayForm(false)}
    </details>`;
}

function cellHtml(state: AppState, day: ExamDay, room: Room, slotId: string): string {
  const shots = state.shots.filter((shot) => shot.roomId === room.id && shot.slotId === slotId);
  const summary = cellSummary({
    na: isNa(day.na, room.id, slotId),
    shots: shots.map((shot) => ({ status: state.decor.get(shot.id)?.status ?? shot.status, starred: shot.starred })),
  });
  const label = summary.kind === "na" ? "해당 없음" : summary.kind === "missing" ? "점검 안 함" : statusLabel(summary.status);
  const gap = gapText(shots);
  const help = gap || (summary.kind === "na" ? "이 교실은 이 교시에 시험이 없습니다" : summary.kind === "missing" ? "이 교시 스크린샷이 없습니다" : statusHelp(summary.status ?? "미분석"));
  const klass = summary.kind === "done" ? statusClass(summary.status) : summary.kind === "missing" ? "miss" : summary.kind;
  const show = state.boardFilter === "all"
    || (state.boardFilter === "missing" && summary.kind === "missing")
    || (state.boardFilter === "suspect" && summary.status === "의심")
    || (state.boardFilter === "caution" && summary.status === "주의")
    || (state.boardFilter === "bands" && gap !== "");
  const star = summary.starred ? `<span class="star">${icon(icons.star, 12, { fill: "currentColor" })}</span>` : "";
  return `<td><a class="cell ${klass} ${gap ? "has-gap" : ""} ${show ? "" : "dim"}" title="${esc(help)}" href="${href("cell", day.date, room.id, slotId)}"><span>${label}</span>${gap ? `<small class="band-gap">${esc(gap)}</small>` : ""}${star}${summary.count > 1 ? `<small>${summary.count}장</small>` : ""}</a></td>`;
}

function aiNoticeHtml(state: AppState): string {
  const notice = setupNotice(state.mode, state.ai);
  if (!notice) return "";
  return `<p class="analysis-error">${esc(notice)} <a href="${href("settings", state.date)}">설정으로 가기</a></p>`;
}

function renderCell(state: AppState): string {
  const day = state.days.find((item) => item.date === state.date);
  const room = state.rooms.find((item) => item.id === state.roomId);
  const slot = day?.slots.find((item) => item.id === state.slotId);
  if (!day || !room || !slot) return `<p>이 칸을 찾을 수 없습니다. <a href="${href("dashboard", state.date)}">현황으로</a></p>`;
  const shots = state.shots.filter((shot) => shot.roomId === room.id && shot.slotId === slot.id);
  const na = isNa(day.na, room.id, slot.id);
  return `
    <p class="small"><a href="${href("dashboard", day.date)}">현황</a></p>
    <div class="spread">
      <h1>${esc(room.name)} · ${esc(slot.name)}</h1>
      <a class="btn" href="${href("upload", day.date, room.id, slot.id)}">스크린샷 올리기</a>
    </div>
    <p class="small">${esc(formatDayHeading(day.date))} · ${day.kind === "test" ? "테스트" : "실전 고사"} · ${esc(slot.start)}–${esc(slot.end)}</p>
    ${aiNoticeHtml(state)}
    <button class="btn" data-action="toggle-na" data-room="${esc(room.id)}" data-slot="${esc(slot.id)}">${na ? "해당 없음 해제" : "이 칸을 해당 없음으로"}</button>
    ${shots.length === 0 ? `<div class="empty"><h2>${na ? "해당 없음" : "점검 안 함"}</h2><p class="muted">${na ? "이 교실은 이 교시에 시험이 없습니다." : "이 교시 스크린샷이 없습니다."}</p>${na ? "" : `<a class="btn primary" href="${href("upload", day.date, room.id, slot.id)}">스크린샷 올리기</a>`}</div>` : `${bandSummary(shots)}${shots.map((shot) => shotCard(state, shot, room.name)).join("")}`}`;
}

function bandSummary(shots: Shot[]): string {
  const check = cellBandCheck(shots);
  const pills = REQUIRED_BANDS.map((band) => {
    const on = check.covered.includes(band);
    const name = band === "2.4" ? "2.4" : band;
    return `<span class="btn band-pill ${on ? "on" : "off"}">${on ? `✓ ${name}` : name}</span>`;
  }).join("");
  const text = missingBandText(check.missing);
  return `
    <section class="panel band-summary">
      <h2>대역 점검</h2>
      <p class="small">2.4·5·6GHz를 모두 찍었는지 이 칸의 화면을 합쳐 봅니다. 한 장이 여러 대역을 채워도 됩니다.</p>
      <div class="band-row" aria-label="이 칸의 대역">${pills}</div>
      ${text ? `<p class="band-gap">${esc(text)}</p>` : `<p class="small">세 대역을 모두 찍었습니다.</p>`}
    </section>`;
}

function shotBandToggles(shot: Shot): string {
  const covered = effectiveBands(shot);
  const buttons = REQUIRED_BANDS.map((band) => {
    const on = covered.includes(band);
    const name = band === "2.4" ? "2.4" : band;
    return `<button type="button" class="btn band-pill ${on ? "on" : "off"}" aria-pressed="${on ? "true" : "false"}" data-action="toggle-band" data-id="${esc(shot.id)}" data-band="${band}">${on ? `✓ ${name} 있음` : `${name} 없음`}</button>`;
  }).join("");
  return `
    <div class="band-edit">
      <p class="small">이 화면의 대역. 자동 판정이 틀리면 눌러 고치세요.</p>
      <div class="band-row">${buttons}</div>
    </div>`;
}

function shotCard(state: AppState, shot: Shot, roomName: string): string {
  const view = state.decor.get(shot.id);
  const status = view?.status ?? shot.status;
  const rows = view?.rows ?? [];
  const primary = rows.filter((row) => row.tier === "primary");
  const weak = rows.filter((row) => row.tier === "weak");
  const ignored = rows.filter((row) => row.tier === "ignored");
  return `
    <article class="card shot wide">
      <div>
        <img src="${safeUrl(shot.imageUrl)}" alt="${esc(shot.fileName)} 미리보기" />
        <p class="small muted">${esc(shot.fileName)}</p>
      </div>
      <div>
        <div class="meta spread">
          <strong title="${esc(statusHelp(status))}">${esc(statusLabel(status))}</strong>
          <button class="btn" data-action="star" data-id="${esc(shot.id)}">${icon(icons.star, 16, shot.starred ? { fill: "currentColor" } : {})}<span>${shot.starred ? "별표 해제" : "별표"}</span></button>
        </div>
        <p class="small">${esc(formatDateTime(shot.capturedAt))} · ${esc(sourceLabel(shot.captureSource))}<br>${esc(shot.captureNote)}</p>
        ${shot.statusSource === "teacher" ? `<p class="small">직접 고친 판정은 ${esc(statusLabel(shot.status))}입니다. 아래 문장은 목록으로 다시 계산한 의견입니다.</p>` : ""}
        ${shot.analysisStatus === "error"
          ? `<p class="analysis-error">${esc(shot.opinion || "분석을 마치지 못했습니다. 다시 분석해 주세요.")}</p>`
          : `<div class="opinion">${esc(view?.opinion || shot.opinion || "아직 분석하지 않았습니다.")}</div>`}
        ${shot.aiNote ? `<p class="small">화면 메모: ${esc(shot.aiNote)}</p>` : ""}
        <div class="row">
          ${(["정상", "주의", "의심"] as ShotStatus[]).map((item) => `<button class="btn ${status === item ? "on" : ""}" title="${esc(statusHelp(item))}" data-action="set-status" data-id="${esc(shot.id)}" data-status="${item}">${statusLabel(item)}</button>`).join("")}
          <button class="btn" data-action="analyze" data-id="${esc(shot.id)}" ${state.busy ? "disabled" : ""}>다시 분석</button>
          <button class="btn" data-action="delete-shot" data-id="${esc(shot.id)}">삭제</button>
        </div>
        ${shotBandToggles(shot)}
        ${shot.analysisStatus === "done" ? networkTable(state, shot, roomName, primary, "기준 이상") : ""}
        ${weak.length ? `<details><summary>약한 신호 ${weak.length}개</summary>${networkTable(state, shot, roomName, weak, "")}</details>` : ""}
        ${ignored.length ? `<details><summary>무시한 신호 ${ignored.length}개</summary>${networkTable(state, shot, roomName, ignored, "")}</details>` : ""}
        ${renderComments(state, shot.id)}
      </div>
    </article>`;
}

function networkTable(state: AppState, shot: Shot, roomName: string, rows: DecoratedShot["rows"], title: string): string {
  if (rows.length === 0 && title) return `<p class="small">기준 이상인 신호가 없습니다.</p>`;
  if (rows.length === 0) return "";
  return `
    ${title ? `<h3>${title}</h3>` : ""}
    <table class="net">
      <thead><tr><th>이름</th><th>신호</th><th></th></tr></thead>
      <tbody>
        ${rows.map((row, index) => {
          const key = `${shot.id}:${row.ssid}:${row.bssid}:${index}`;
          const open = state.ignoreDraftKey === key;
          return `<tr class="${row.tier} ${row.level}">
            <td>
              <strong>${esc(row.ssid || (row.hidden ? "(숨은 이름)" : "(이름 없음)"))}</strong>
              <div class="small muted">${esc(row.bssid || "MAC 없음")} · ${row.band ? `${esc(row.band)}GHz` : "대역 불명"}${row.channel != null ? ` · ${row.channel}ch` : ""}</div>
              <div class="labels">${row.labels.map((label) => `<span class="tag ${row.level === "suspect" ? "bad" : row.level === "caution" ? "warn" : ""}">${esc(label)}</span>`).join("")}</div>
            </td>
            <td>${row.signalDbm == null ? "불명" : `${row.signalDbm} dBm`}<br><span class="meter"><span style="width:${signalWidth(row.signalDbm)}%"></span></span></td>
            <td>${row.tier === "ignored"
              ? `<button class="text-btn" data-action="delete-ignore" data-id="${esc(row.ignoreRuleId)}">해제</button>`
              : `<button class="btn" data-action="ignore-open" data-key="${esc(key)}" data-shot="${esc(shot.id)}" data-ssid="${esc(row.ssid)}" data-bssid="${esc(row.bssid)}">무시</button>`}
            </td>
          </tr>
          ${open ? `<tr><td colspan="3">${ignoreForm(roomName, row.ssid, row.bssid)}</td></tr>` : ""}`;
        }).join("")}
      </tbody>
    </table>`;
}

function ignoreForm(roomName: string, ssid: string, bssid: string): string {
  const value = ssid || bssid;
  const match = ssid ? "ssid" : "bssid";
  return `
    <form class="ignore-box" data-form="ignore-shot">
      <p><strong>무시 범위</strong></p>
      <label><input type="radio" name="scope" value="room" checked> 이 교실만 (${esc(roomName)})</label><br>
      <label><input type="radio" name="scope" value="school"> 학교 전체</label>
      <label class="stack">맞추는 방법
        <select name="match">
          <option value="ssid" ${match === "ssid" ? "selected" : ""}>이 이름만</option>
          <option value="bssid" ${match === "bssid" ? "selected" : ""}>이 MAC만</option>
          <option value="contains">이름에 포함</option>
          <option value="prefix">이름으로 시작</option>
        </select>
      </label>
      <label class="stack">값 <input name="value" value="${esc(value)}" required></label>
      <label class="stack">메모 <input name="note" placeholder="예: 에어컨, 공기청정기"></label>
      <div class="row">
        <button class="btn primary" type="submit">무시 목록에 넣기</button>
        <button class="btn" type="button" data-action="ignore-cancel">취소</button>
      </div>
      <p class="small muted">다른 교실에서 기준 세기 이상으로 다시 보이면, 교실 전용 무시는 적용되지 않고 표시됩니다.</p>
    </form>`;
}

function renderComments(state: AppState, shotId: string): string {
  const comments = state.comments[shotId] ?? [];
  return `
    <div class="comment">
      <h3>메모</h3>
      ${comments.map((comment) => `<div class="comment"><p>${esc(comment.text)}</p><p class="small muted">${esc(comment.authorName)} · ${esc(formatDateTime(comment.createdAt))}${state.user && (state.user.role === "admin" || state.user.email === comment.authorEmail) ? ` <button class="text-btn" data-action="delete-comment" data-shot="${esc(shotId)}" data-id="${esc(comment.id)}">삭제</button>` : ""}</p></div>`).join("") || `<p class="small muted">메모가 없습니다.</p>`}
      <form data-form="comment" data-shot="${esc(shotId)}">
        <label class="stack">짧은 메모 <input name="text" maxlength="500" required placeholder="복도 쪽을 다시 확인"></label>
        <button class="btn" type="submit">남기기</button>
      </form>
    </div>`;
}

function renderUpload(state: AppState): string {
  const day = state.days.find((item) => item.date === state.date);
  const rooms = activeRooms(state);
  return `
    ${dayBar(state)}
    <section class="card">
      <h2>스크린샷 올리기</h2>
      ${aiNoticeHtml(state)}
      <p>여러 장을 고르면 파일 이름, EXIF, 파일 시각 순으로 찍은 시각을 읽고 교시를 맞춥니다. 큰 사진은 올리기 전에 줄입니다. 사진은 분석이 실패해도 남습니다.</p>
      <label class="file">스크린샷 고르기<input id="shot-files" type="file" accept="image/*" multiple></label>
      ${state.mode === "mock" ? `<p><button class="btn" data-action="sample-shot">예시 화면으로 올려 보기</button></p>` : ""}
    </section>
    ${state.queue.map((item) => queueCard(state, item, rooms, day)).join("")}
    ${state.queue.length ? `<button class="btn primary block" data-action="upload-queue" ${state.busy ? "disabled" : ""}>${state.busy ? "올리는 중…" : `${state.queue.length}장 기록에 올리기`}</button>` : ""}`;
}

function queueCard(state: AppState, item: QueueItem, rooms: Room[], day: ExamDay | undefined): string {
  const slots = day?.slots ?? [];
  return `
    <article class="card queue-item">
      <img class="thumb" src="${safeUrl(item.previewUrl)}" alt="">
      <p><strong>${esc(item.name)}</strong><br><span class="small">${esc(formatDateTime(item.capturedAt))} · ${esc(item.captureNote)}</span></p>
      <label class="stack">날짜
        <select data-action="queue-day" data-id="${esc(item.id)}">
          ${state.days.map((option) => `<option value="${esc(option.date)}" ${option.date === item.day ? "selected" : ""}>${esc(option.date)} ${option.kind === "test" ? "테스트" : "실전"} ${esc(option.title)}</option>`).join("")}
        </select>
      </label>
      <label class="stack">교실
        <select data-action="queue-room" data-id="${esc(item.id)}">
          ${rooms.map((room) => `<option value="${esc(room.id)}" ${room.id === item.roomId ? "selected" : ""}>${esc(room.name)}</option>`).join("")}
        </select>
      </label>
      <label class="stack">교시
        <select data-action="queue-slot" data-id="${esc(item.id)}">
          ${slots.map((slot) => `<option value="${esc(slot.id)}" ${slot.id === item.slotId ? "selected" : ""}>${esc(slot.name)} ${esc(slot.start)}–${esc(slot.end)}</option>`).join("")}
        </select>
      </label>
      <button class="btn" data-action="queue-remove" data-id="${esc(item.id)}">빼기</button>
    </article>`;
}

function renderTimetable(state: AppState): string {
  const editor = state.editor;
  return `
    ${dayBar(state)}
    <section class="card">
      <h2>고사일</h2>
      <div class="list">
        ${visibleDays(state.days, "all").map((day) => `<article><div><a href="${href("timetable", day.date)}"><strong>${esc(formatDayHeading(day.date))}</strong> ${esc(day.title)}</a><div><span class="badge ${day.kind}">${day.kind === "test" ? "테스트" : "실전"}</span></div></div>${state.date === day.date ? `<button class="btn bad" data-action="delete-day">목록에서 빼기</button>` : ""}</article>`).join("") || `<p>등록된 고사일이 없습니다.</p>`}
      </div>
      ${addDayForm()}
    </section>
    ${editor ? renderEditor(state, editor) : `<section class="card"><p>위에서 날짜를 고르거나 추가하세요.</p></section>`}`;
}

function renderEditor(state: AppState, editor: ExamDay): string {
  const rooms = activeRooms(state);
  return `
    <section class="card">
      <h2>시간표 수정</h2>
      <label class="stack">이름 <input data-action="editor-title" value="${esc(editor.title)}"></label>
      <label class="stack">구분
        <select data-action="editor-kind">
          <option value="real" ${editor.kind === "real" ? "selected" : ""}>실전</option>
          <option value="test" ${editor.kind === "test" ? "selected" : ""}>테스트</option>
        </select>
      </label>
      ${editor.slots.map((slot) => `
        <div class="row">
          <input data-action="slot-name" data-id="${esc(slot.id)}" value="${esc(slot.name)}" aria-label="교시 이름">
          <input data-action="slot-start" data-id="${esc(slot.id)}" value="${esc(slot.start)}" aria-label="시작">
          <input data-action="slot-end" data-id="${esc(slot.id)}" value="${esc(slot.end)}" aria-label="끝">
          <select data-action="slot-kind" data-id="${esc(slot.id)}">
            <option value="baseline" ${slot.kind === "baseline" ? "selected" : ""}>사전점검</option>
            <option value="period" ${slot.kind === "period" ? "selected" : ""}>교시</option>
          </select>
          <button class="btn" data-action="delete-slot" data-id="${esc(slot.id)}">삭제</button>
        </div>`).join("")}
      <p><button class="btn" data-action="add-slot">교시 추가</button></p>
      <h3>해당 없음</h3>
      <p class="small muted">공강이거나 일찍 끝나는 교실만 체크하세요.</p>
      <div class="matrix-wrap">
        <table class="matrix">
          <thead><tr><th>실</th>${editor.slots.map((slot) => `<th>${esc(shortSlot(slot.name))}</th>`).join("")}</tr></thead>
          <tbody>
            ${rooms.map((room) => `<tr><th>${esc(room.name)}</th>${editor.slots.map((slot) => `<td><input type="checkbox" data-action="editor-na" data-room="${esc(room.id)}" data-slot="${esc(slot.id)}" ${isNa(editor.na, room.id, slot.id) ? "checked" : ""} aria-label="${esc(room.name)} ${esc(slot.name)} 해당 없음"></td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
      <p><button class="btn primary" data-action="save-day">시간표 저장</button></p>
    </section>
    <section class="card">
      <h2>시간표 사진으로 초안</h2>
      <p>이미지나 PDF를 올리면 초안을 만듭니다. 저장 전에 고칠 수 있습니다.</p>
      <label class="file">시간표 고르기<input id="timetable-file" type="file" accept="image/*,application/pdf"></label>
      <p><button class="btn" data-action="parse-timetable" ${state.busy ? "disabled" : ""}>초안 만들기</button></p>
      ${state.parseNotes ? `<div class="opinion">${esc(state.parseNotes)}</div>` : ""}
    </section>`;
}

function renderStarred(state: AppState): string {
  const days = new Map(state.days.map((day) => [day.date, day]));
  const shots = state.starred.filter((shot) => {
    const kind = days.get(shot.day)?.kind ?? "real";
    return state.starredScope === "all" || kind !== "test";
  });
  return `
    <section class="card">
      <div class="spread"><h2>별표 모아보기</h2>
        <button class="btn" data-action="starred-scope">${state.starredScope === "all" ? "테스트 숨기기" : "테스트 포함"}</button>
      </div>
      <p class="small muted">실전 별표가 기본입니다. 테스트 날짜는 따로 봅니다.</p>
      ${shots.map((shot) => {
        const room = state.rooms.find((item) => item.id === shot.roomId);
        const day = days.get(shot.day);
        const slot = day?.slots.find((item) => item.id === shot.slotId);
        const status = state.decor.get(shot.id)?.status ?? shot.status;
        return `<article class="rule">
          <div><a href="${href("cell", shot.day, shot.roomId, shot.slotId)}"><strong>${esc(room?.name ?? shot.roomId)} · ${esc(slot?.name ?? shot.slotId)}</strong></a>
          <div class="small">${esc(formatDayHeading(shot.day))} ${day?.kind === "test" ? "테스트" : "실전"} · ${esc(statusLabel(status))} · ${esc(formatDateTime(shot.capturedAt))}</div></div>
          <button class="btn" data-action="star" data-id="${esc(shot.id)}">해제</button>
        </article>`;
      }).join("") || `<p>별표한 화면이 없습니다.</p>`}
    </section>`;
}

function renderAiSettings(state: AppState): string {
  const provider = state.ai.provider;
  const personal = provider === "openai" || provider === "anthropic";
  const savedKey = personal && activeKey(state.ai);
  const model = activeModel(state.ai);
  const vision = state.aiModels.filter((item) => item.vision);
  const other = state.aiModels.filter((item) => !item.vision);
  const known = new Set(state.aiModels.map((item) => item.id));
  return `
    <section class="card">
      <h2>AI 분석 설정</h2>
      <p>분석 비용은 본인 계정으로 나갑니다. 학교 Firebase 결제로는 나가지 않습니다. API 키는 이 브라우저에만 저장됩니다. 서버나 다른 교사에게 보내지 않습니다. 공용 컴퓨터에서는 키 지우기를 누르세요.</p>
      <p class="small"><strong>이 브라우저에만 저장됨</strong></p>
      <label class="stack">제공자
        <select data-action="ai-provider" aria-label="AI 제공자">
          <option value="off" ${provider === "off" ? "selected" : ""}>${state.mode === "mock" ? "사용 안 함 (모의 분석)" : "사용 안 함"}</option>
          <option value="openai" ${provider === "openai" ? "selected" : ""}>OpenAI (ChatGPT)</option>
          <option value="anthropic" ${provider === "anthropic" ? "selected" : ""}>Anthropic (Claude)</option>
          ${state.mode === "firebase" ? `<option value="gemini" ${provider === "gemini" ? "selected" : ""}>Firebase AI (Gemini)</option>` : ""}
        </select>
      </label>
      ${provider === "off" ? `<p class="small muted">AI를 호출하지 않습니다. 스크린샷 저장과 대역 수동 표시는 그대로 됩니다.</p>` : ""}
      ${provider === "gemini" ? `<p class="small">학교 Firebase의 Gemini를 사용합니다. 개인 API 키는 쓰지 않습니다. 기본값은 사용 안 함입니다.</p>` : ""}
      ${personal ? `
        <label class="stack">API 키
          <input id="ai-key" type="password" autocomplete="off" spellcheck="false" placeholder="${provider === "anthropic" ? "sk-ant-…" : "sk-…"}" aria-label="API 키">
        </label>
        ${savedKey ? `<p>키가 이 브라우저에 있습니다. 바꾸려면 새 키를 적고 저장하세요.</p>` : ""}
        <div class="row">
          <button class="btn primary" type="button" data-action="ai-save-key">키 저장</button>
          <button class="btn" type="button" data-action="ai-clear-key">키 지우기</button>
          <button class="btn" type="button" data-action="ai-reload-models">모델 목록 불러오기</button>
        </div>
        ${state.aiModelError ? `<p class="analysis-error">${esc(state.aiModelError)}</p><label class="stack">모델 이름<input data-action="ai-model-text" value="${esc(model)}" placeholder="gpt-4o 또는 claude-sonnet" aria-label="모델 이름"></label>` : state.aiModels.length ? `
          <label class="stack">모델
            <select data-action="ai-model" aria-label="모델">
              <option value="">모델을 고르세요</option>
              ${vision.length ? `<optgroup label="이미지 입력">${vision.map((item) => `<option value="${esc(item.id)}" ${item.id === model ? "selected" : ""}>${esc(item.id)}</option>`).join("")}</optgroup>` : ""}
              ${other.length ? `<optgroup label="그 외">${other.map((item) => `<option value="${esc(item.id)}" ${item.id === model ? "selected" : ""}>${esc(item.id)}</option>`).join("")}</optgroup>` : ""}
              ${model && !known.has(model) ? `<option value="${esc(model)}" selected>${esc(model)}</option>` : ""}
            </select>
          </label>` : `<p class="small muted">키를 저장하면 그 키로 쓸 수 있는 모델 목록을 불러옵니다. 이미지 입력이 되는 모델이 위에 옵니다.</p>`}
      ` : `<p><button class="btn" type="button" data-action="ai-clear-key">키 지우기</button></p>`}
    </section>`;
}

function renderSettings(state: AppState): string {
  const admin = state.user?.role === "admin";
  const rooms = [...state.rooms].sort((a, b) => a.order - b.order);
  const school = state.ignoreRules.filter((rule) => rule.scope === "school");
  const roomId = state.ignoreRoomId || rooms[0]?.id || "";
  const roomRules = state.ignoreRules.filter((rule) => rule.scope === "room" && rule.roomId === roomId);
  return `
    ${renderAiSettings(state)}
    <section class="card">
      <h2>신호 기준</h2>
      <p class="small">이 값보다 약한 신호는 아래로 내리고 판정에서 뺍니다. -40은 -80보다 강합니다. 다른 교실 전용 기기는 이 기준 이상으로 다른 교실에 보이면 다시 표시합니다. -40dBm 이상으로 매우 세고 등록 AP가 아니면 의심 기기입니다.</p>
      ${admin ? `<div class="row"><input id="threshold" type="number" min="-120" max="-20" value="${state.threshold}"><button class="btn primary" data-action="save-threshold">기준 저장</button></div>` : `<p>현재 ${state.threshold} dBm. 관리자만 바꿉니다.</p>`}
    </section>
    <section class="card">
      <h2>무시 목록</h2>
      <p class="small">학교 전체는 이웃 ipTIME처럼 모든 교실에서 뺍니다. 이 교실만은 그 교실의 에어컨·공기청정기처럼 그 교실에서만 뺍니다.</p>
      <h3>학교 전체</h3>
      ${ruleList(school, rooms)}
      <h3>교실별</h3>
      <label class="stack">교실
        <select data-action="ignore-room">
          ${rooms.map((room) => `<option value="${esc(room.id)}" ${room.id === roomId ? "selected" : ""}>${esc(room.name)} (${state.ignoreRules.filter((rule) => rule.scope === "room" && rule.roomId === room.id).length})</option>`).join("")}
        </select>
      </label>
      ${ruleList(roomRules, rooms)}
      <form data-form="ignore-new">
        <p><strong>규칙 추가</strong></p>
        <label><input type="radio" name="scope" value="room" checked> 이 교실만</label>
        <label><input type="radio" name="scope" value="school"> 학교 전체</label>
        <label class="stack">방법
          <select name="match">${Object.entries(MATCH_LABEL).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select>
        </label>
        <label class="stack">값 <input name="value" required placeholder="iptime 또는 [AC]1-1"></label>
        <label class="stack">메모 <input name="note" placeholder="이웃 공유기"></label>
        <button class="btn primary" type="submit">추가</button>
      </form>
      <p><button class="btn" data-action="suggest-ignore">이웃 공유기 예시 넣기</button></p>
    </section>
    ${admin ? renderAdmin(state, rooms) : `<section class="card"><p>교실 목록, 등록 AP, 허용 계정은 관리자만 바꿉니다.</p></section>`}
    ${state.mode === "mock" ? `<p><button class="btn" data-action="reset-mock">예시 데이터로 되돌리기</button></p>` : ""}`;
}

function ruleList(rules: IgnoreRule[], rooms: Room[]): string {
  if (rules.length === 0) return `<p class="small muted">없습니다.</p>`;
  return rules.map((rule) => {
    const room = rooms.find((item) => item.id === rule.roomId);
    return `<article class="rule"><div><strong>${esc(rule.value)}</strong><div class="small">${MATCH_LABEL[rule.match]} · ${rule.scope === "school" ? "학교 전체" : esc(room?.name || rule.roomId)}${rule.note ? ` · ${esc(rule.note)}` : ""}</div></div><button class="btn" data-action="delete-ignore" data-id="${esc(rule.id)}">삭제</button></article>`;
  }).join("");
}

function renderAdmin(state: AppState, rooms: Room[]): string {
  return `
    <section class="card">
      <h2>교실</h2>
      <p class="small muted">1-1부터 2-6, 그리고 별도 실이 있습니다. 별도 실 이름은 교사실이나 AICE랩실처럼 바꿀 수 있습니다.</p>
      ${rooms.map((room) => `
        <div class="row">
          <input data-action="room-name" data-id="${esc(room.id)}" value="${esc(room.name)}" aria-label="교실 이름">
          <button class="btn" data-action="room-up" data-id="${esc(room.id)}">위</button>
          <button class="btn" data-action="room-down" data-id="${esc(room.id)}">아래</button>
          <button class="btn" data-action="room-delete" data-id="${esc(room.id)}">삭제</button>
        </div>`).join("")}
      <div class="row">
        <button class="btn" data-action="room-add">교실 추가</button>
        <button class="btn primary" data-action="rooms-save">교실 저장</button>
      </div>
    </section>
    <section class="card">
      <h2>학교 AP</h2>
      <p class="small">BSSID가 보이면 주소가 같은 것만 등록 AP로 봅니다. 이름만 같고 주소가 다르면 의심 기기입니다.</p>
      ${state.knownAps.map((ap) => `<article class="rule"><div><strong>${esc(ap.ssid)}</strong><div class="small">${esc(ap.bssid)} ${esc(ap.note)}</div></div><button class="btn" data-action="delete-ap" data-id="${esc(ap.id)}">삭제</button></article>`).join("")}
      <form data-form="ap">
        <label class="stack">SSID <input name="ssid" required></label>
        <label class="stack">BSSID <input name="bssid" placeholder="AA:BB:CC:DD:EE:FF"></label>
        <label class="stack">메모 <input name="note"></label>
        <button class="btn primary" type="submit">AP 추가</button>
      </form>
    </section>
    <section class="card">
      <h2>허용 계정</h2>
      <p class="small">구글 로그인 뒤 이 목록에 있는 계정만 기록을 보거나 추가합니다. 처음 두 관리자 계정은 목록에서 빼지 않습니다.</p>
      ${state.allowed.map((user) => `<article class="rule"><div><strong>${esc(user.displayName || user.email)}</strong><div class="small">${esc(user.email)} · ${user.role === "admin" ? "관리자" : "교사"}</div></div>${user.email === "ham@e-mirim.hs.kr" || user.email === "progh2@gmail.com" ? "" : `<button class="btn" data-action="remove-allowed" data-email="${esc(user.email)}">빼기</button>`}</article>`).join("")}
      <form data-form="allowed">
        <label class="stack">이메일 <input name="email" type="email" required placeholder="teacher@example.com"></label>
        <label class="stack">권한
          <select name="role"><option value="teacher">교사</option><option value="admin">관리자</option></select>
        </label>
        <button class="btn primary" type="submit">계정 추가</button>
      </form>
    </section>`;
}

function renderReport(state: AppState): string {
  const day = state.days.find((item) => item.date === state.date);
  if (!day) return `<div class="empty"><h2>인쇄할 고사일이 없습니다</h2><p class="muted">현황에서 날짜를 고르세요.</p></div>`;
  const rooms = activeRooms(state);
  const counts = countCells(state, day, rooms);
  const flagged = state.shots.filter((shot) => {
    const status = state.decor.get(shot.id)?.status ?? shot.status;
    return status === "의심" || status === "주의";
  }).slice(0, 6);
  const hidden = Math.max(0, state.shots.filter((shot) => {
    const status = state.decor.get(shot.id)?.status ?? shot.status;
    return status === "의심" || status === "주의";
  }).length - flagged.length);
  return `
    <div class="spread no-print">
      <a class="btn quiet" href="${href("dashboard", day.date)}">현황</a>
      <button class="btn primary" data-action="print">${icon(icons.print)}<span>인쇄</span></button>
    </div>
    <article class="print-sheet">
      <h1>시험장 무선망 점검 기록</h1>
      <p class="lead">${esc(formatDayHeading(day.date))} · ${esc(day.title)} · ${day.kind === "test" ? "테스트. 실전 보고서에 넣지 않습니다." : "실전 고사"}</p>
      <p class="sum">의심 기기 ${counts.suspect} · 확인 필요 ${counts.caution} · 정상 ${counts.ok} · 점검 안 함 ${counts.missing} · 해당 없음 ${counts.na} · 대역 빠짐 ${counts.gaps} · 기준 ${state.threshold} dBm · ${esc(state.user?.name ?? "")} · ${esc(formatDateTime(new Date().toISOString()))}</p>
      <table>
        <thead><tr><th>실</th>${day.slots.map((slot) => `<th>${esc(shortSlot(slot.name))}</th>`).join("")}</tr></thead>
        <tbody>
          ${rooms.map((room) => `<tr><th>${esc(room.name)}</th>${day.slots.map((slot) => {
            const shots = state.shots.filter((shot) => shot.roomId === room.id && shot.slotId === slot.id);
            const summary = cellSummary({ na: isNa(day.na, room.id, slot.id), shots: shots.map((shot) => ({ status: state.decor.get(shot.id)?.status ?? shot.status, starred: false })) });
            const text = summary.kind === "na" ? "해당 없음" : summary.kind === "missing" ? "점검 안 함" : statusLabel(summary.status);
            const gap = gapText(shots);
            const klass = summary.status === "의심" ? "bad" : summary.status === "주의" ? "warn" : "";
            return `<td class="${klass}${gap ? " has-gap" : ""}">${esc(text)}${gap ? `<div class="band-gap">${esc(gap)}</div>` : ""}</td>`;
          }).join("")}</tr>`).join("")}
        </tbody>
      </table>
      <h2>살펴볼 칸</h2>
      ${flagged.length === 0 ? `<p class="sum">의심 기기나 확인 필요가 없습니다.</p>` : `<ul>${flagged.map((shot) => {
        const room = rooms.find((item) => item.id === shot.roomId);
        const slot = day.slots.find((item) => item.id === shot.slotId);
        const status = state.decor.get(shot.id)?.status ?? shot.status;
        const name = state.decor.get(shot.id)?.rows.find((row) => row.tier === "primary" && row.level !== "ok");
        const what = name ? (name.ssid || "숨은 이름") : "";
        return `<li>${esc(room?.name)} ${esc(slot?.name)} · ${esc(statusLabel(status))}${what ? ` · ${esc(what)}` : ""}</li>`;
      }).join("")}${hidden ? `<li>외 ${hidden}건은 화면에서 확인</li>` : ""}</ul>`}
      <div class="sign">
        <span>점검자 <b>____</b></span>
        <span>확인 <b>____</b></span>
        <span>서명 <b>____</b></span>
      </div>
    </article>`;
}

function addDayForm(boxed = true): string {
  return `
    <form data-form="add-day" class="${boxed ? "panel" : ""}">
      <h3>날짜 추가</h3>
      <label class="stack">날짜 <input name="date" type="date" required></label>
      <label class="stack">이름 <input name="title" required placeholder="기말고사"></label>
      <label><input type="radio" name="kind" value="real" checked> 실전</label>
      <label><input type="radio" name="kind" value="test"> 테스트</label>
      <p><button class="btn primary" type="submit">추가</button></p>
    </form>`;
}

function activeRooms(state: AppState): Room[] {
  return state.rooms.filter((room) => room.active).sort((a, b) => a.order - b.order);
}

function countCells(state: AppState, day: ExamDay, rooms: Room[]) {
  const counts = { missing: 0, suspect: 0, caution: 0, ok: 0, na: 0, gaps: 0 };
  for (const room of rooms) {
    for (const slot of day.slots) {
      const shots = state.shots.filter((shot) => shot.roomId === room.id && shot.slotId === slot.id);
      const summary = cellSummary({
        na: isNa(day.na, room.id, slot.id),
        shots: shots.map((shot) => ({ status: state.decor.get(shot.id)?.status ?? shot.status, starred: shot.starred })),
      });
      if (gapText(shots)) counts.gaps += 1;
      if (summary.kind === "na") counts.na += 1;
      else if (summary.kind === "missing") counts.missing += 1;
      else if (summary.status === "의심") counts.suspect += 1;
      else if (summary.status === "주의") counts.caution += 1;
      else if (summary.status === "정상") counts.ok += 1;
    }
  }
  return counts;
}

function gapText(shots: Shot[]): string {
  return missingBandText(cellBandCheck(shots).missing);
}

function statusClass(status: ShotStatus | null): string {
  if (status === "의심") return "bad";
  if (status === "주의") return "warn";
  if (status === "정상") return "ok";
  if (status === "미분석") return "pending";
  return "";
}

function sourceLabel(source: string): string {
  const labels: Record<string, string> = {
    exif: "EXIF",
    filename: "파일 이름",
    statusbar: "상태줄",
    lastModified: "파일 수정 시각",
    manual: "직접 입력",
  };
  return labels[source] ?? source;
}

function shortSlot(name: string): string {
  if (name.includes("사전")) return "사전";
  return name.replace("교시", "");
}
