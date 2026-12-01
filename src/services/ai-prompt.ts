export function wifiPrompt(context: { threshold: number; knownSummary: string; ignoreSummary: string }): string {
  return [
    "고등학교 시험 감독용 와이파이 분석 앱 스크린샷입니다.",
    "보이는 AP만 추출하세요. 추측으로 행을 만들지 마세요.",
    "상태 표시줄 시계가 보이면 statusBarTime을 HH:mm로, 없으면 빈 문자열로 적으세요.",
    "band는 2.4, 5, 6 중 보이면 적고, 대역을 모르면 unknown입니다. 빈 문자열은 쓰지 마세요.",
    "coveredBands에는 이 스크린샷이 찍은 대역을 넣으세요. 화면 상단이나 탭의 대역 표시(2.4G, 5G, 6G, 2.4GHz, 5GHz, 6GHz)와, 목록에 실제로 나온 대역을 모두 포함합니다.",
    "채널 그래프처럼 한 대역만 보이는 화면이면 그 대역만, 목록처럼 한 장에 여러 대역이 보이면 보이는 대역을 모두 적으세요.",
    "네트워크가 하나도 없어도 탭이나 제목으로 대역이 보이면 그 값을 coveredBands에 적으세요. 보이지 않으면 추측하지 말고 빼세요. 값은 2.4, 5, 6만 사용합니다.",
    "bssid가 없으면 빈 문자열, band를 모르면 unknown, channel을 모르면 -1, signalDbm을 모르면 -999입니다. 신호는 음수 dBm입니다.",
    "숨은 네트워크면 hidden을 true로, ssid는 빈 문자열로 두세요.",
    "opinion은 화면에 실제로 보이는 사실만 한국어 두세 문장으로 적으세요.",
    `판정에 쓰는 신호 기준은 ${context.threshold}dBm 이상입니다. 이보다 약한 항목도 목록에는 넣되, opinion에서는 빼세요.`,
    context.knownSummary ? `학교 등록 AP: ${context.knownSummary}` : "",
    context.ignoreSummary ? `무시 목록: ${context.ignoreSummary}` : "",
  ].filter(Boolean).join("\n");
}

export function timetablePrompt(): string {
  return [
    "고등학교 시험 시간표 이미지나 PDF입니다.",
    "아침 사전점검이 있으면 kind는 baseline, 교시면 period입니다.",
    "start와 end는 24시간 HH:mm, Asia/Seoul입니다.",
    "시험이 없는 실과 교시(공강, 조기 종료, 미실시)는 na에 room과 slot 이름으로 넣으세요.",
    "불명확하면 비워 두고 notes에 한국어로 적으세요.",
    "title은 시간표 제목입니다. 없으면 빈 문자열입니다.",
  ].join("\n");
}
