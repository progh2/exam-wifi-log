# 시험장 무선망 점검

고사 아침에 교실마다 찍는 무선랜 분석 화면을 **교실 × 교시**로 모아 두는 정적 웹앱입니다. 화면 읽기는 교사 본인의 API 키로 하고, 기본값은 사용 안 함입니다. 화면은 한국어이고, 시각은 모두 한국 시간(Asia/Seoul)입니다.

배포는 [GitHub Pages](https://progh2.github.io/exam-wifi-log/)이고, 로그인·저장·파일·화면 읽기는 Firebase를 씁니다. 서버는 없습니다.

## 지금 되는 것

- 구글 로그인. 허용 목록에 있는 계정만 열람·추가. 관리자는 계정을 넣거나 뺄 수 있습니다.
- 씨앗 관리자: `ham@e-mirim.hs.kr`, `progh2@gmail.com`. 둘은 규칙에 고정되어 있어 목록에서 빠지거나 교사로 내려가지 않습니다.
- 교실 기본값 1-1~1-6, 2-1~2-6, 별도 실(처음 이름 교사실, AICE랩실처럼 바꿀 수 있음).
- 고사일 추가·삭제, 실전 / 테스트 표시. 테스트는 실전 목록과 기본 보고서에서 빠지고 배지가 붙습니다.
- 시간표: 아침 사전점검과 교시, 교실별 해당없음. 직접 입력하거나 시간표 사진·PDF를 읽어 초안을 만든 뒤 저장합니다.
- 스크린샷 여러 장. 찍은 시각은 EXIF, 삼성 파일 이름(`Screenshot_YYYYMMDD_HHMMSS`), 파일 수정 시각 순으로 읽고, 분석 때 상태줄 시계로 보완합니다. 큰 사진은 올리기 전에 줄입니다.
- 화면에서 SSID, BSSID, 대역, 채널, 신호(dBm)를 읽어 저장하고, 한국어 의견과 정상 / 확인 필요 / 의심 기기를 붙입니다. 저장값은 기존과 같고, 화면에 설명을 붙입니다. 교사가 판정을 바꿀 수 있습니다.
- 교실×교시마다 2.4·5·6GHz를 모두 찍었는지 확인하고, 빠진 대역은 ‘6G 안 찍음’처럼 노란 표시로 남깁니다. 화면 탭만 보여도 그 대역을 찍은 것으로 보며, 스크린샷마다 대역 표시를 고칠 수 있습니다.
- 신호 기준(기본 -70 dBm). 더 약한 신호는 아래로 내리고 판정에서 뺍니다. -40 dBm 이상으로 매우 세고 등록 AP가 아니면 의심입니다.
- 무시 목록은 두 층입니다.
  - **이 교실만**: 그 교실의 에어컨·공기청정기 Wi-Fi Direct.
  - **학교 전체**: 신림 고시촌 쪽 ipTIME처럼 모든 교실에 보이는 이웃 공유기.
  - 화면 표에서 범위를 고릅니다. 기본은 이 교실만입니다.
  - 교실 전용으로 무시한 기기가 **다른 교실에서 기준 세기 이상**으로 보이면 다시 표시합니다. 학교 전체 규칙은 어느 교실에서나 빼 둡니다.
- 등록 AP는 BSSID가 같아야 등록 AP입니다. 이름만 같고 주소가 다르면 의심 기기입니다.
- 하루 기록 인쇄는 A4 가로 한 장입니다. 교실×교시 표, 짧은 요약, 서명란만 나갑니다. 대역이 빠지면 칸에 그 이름이 남습니다.
- 현황판, 별표와 메모, 인쇄용 하루 기록(브라우저 인쇄 → PDF).
- 분석이 실패하면 카드에 한국어 이유와 다시 분석을 보여 줍니다. 사진은 분석과 상관없이 남습니다.

판정 문장은 읽어 온 목록과 기준값으로 다시 계산합니다. 모델 출력은 조언이고, 화면 메모로만 남습니다.

## 모의 모드

`src/config.ts`의 `apiKey`가 `YOUR_`로 시작하면 Firebase 없이 이 브라우저에만 예시 데이터가 저장됩니다. 예시 인물은 홍길동입니다.

```bash
npm install
npm test
npm run dev
```

주소는 `http://localhost:5173/exam-wifi-log/` 입니다. 휴대전화 폭(접힘 약 360px, 펼침 약 768px 이상)으로 보면 됩니다.

- **홍길동 관리자로 들어가기**: 설정까지 다 볼 수 있습니다.
- **교사 권한으로 보기**: 교실·계정·등록 AP·신호 기준은 잠깁니다. 무시 목록은 점검 중에 바로 넣도록 교사도 고칠 수 있습니다.
- 올리기 화면의 **예시 화면으로 올려 보기**는 파일 이름에서 시각을 읽고, 모의 분석으로 핫스팟·이웃 공유기·약한 신호를 구분합니다.
- 시간표의 **초안 만들기**는 파일을 고르지 않아도 모의 초안을 넣습니다.
- 설정의 **예시 데이터로 되돌리기**는 이 브라우저의 모의 기록을 지웁니다.

예시 고사일은 2026-12-08(실전)과 2026-12-03(테스트)입니다. 1-1의 `[AC]1-1`은 그 교실에서만 무시되고, 2-2에서 -38 dBm으로 보이면 의심 기기로 올라갑니다.

## AI 분석 (본인 API 키)

설정 → **AI 분석 설정**에서 OpenAI(ChatGPT) 또는 Anthropic(Claude)을 고릅니다. 키와 고른 모델은 이 브라우저의 localStorage에만 있습니다. Firestore, Storage, 로그, 다른 교사에게는 보내지 않습니다.

키 발급:

- OpenAI: [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
- Anthropic: [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys)

비용은 그 계정의 모델 단가대로 **본인에게** 청구됩니다. 스크린샷 한 장마다 짧은 이미지 요청입니다. 학교 Firebase 요금으로는 나가지 않습니다. Firebase AI(Gemini)는 설정에서 골랐을 때만 학교 프로젝트 할당량을 씁니다. 기본값은 사용 안 함입니다.

키를 저장하면 그 키로 쓸 수 있는 모델 목록을 받아 드롭다운에 보여 줍니다. 이미지 입력이 되는 모델이 위에 옵니다. 목록을 못 받으면 모델 이름을 직접 적습니다.

키가 없으면 AI를 호출하지 않습니다. 사진 저장과 대역을 손으로 표시하는 것은 그대로 됩니다. 여러 장은 한 장씩 보내고, 호출 제한(429)이면 잠시 기다렸다가 다시 시도합니다. 그래도 막히면 카드에 ‘나중에 분석’으로 남고 다시 분석을 누를 수 있습니다.

공용 컴퓨터에서는 설정의 **키 지우기**를 누르세요.

## Firebase 연결

서비스 계정 키는 넣지 마세요. 웹 구성의 `apiKey`만 `src/config.ts`에 둡니다. 이 값은 페이지에 공개됩니다.

1. [Firebase 콘솔](https://console.firebase.google.com/)에서 프로젝트를 만듭니다. Firestore·Storage는 **asia-northeast3(서울)** 을 권합니다.
2. 웹 앱을 추가하고, SDK 구성의 `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`를 `src/config.ts`의 `firebaseConfig`에 붙여 넣습니다.
3. **Authentication → Sign-in method → Google** 을 켭니다.
4. **Authentication → Settings → Authorized domains** 에 `progh2.github.io`를 추가합니다. `localhost`는 기본으로 있습니다.
5. **Firestore Database** 를 만듭니다. 네이티브 모드입니다.
6. **Storage** 를 만듭니다.
7. Firebase AI Logic(Gemini)은 선택입니다. 설정에서 Gemini를 고를 계획이면 프로젝트 디렉터리에서 `npx -y firebase-tools@latest init ailogic` 을 실행하거나, 콘솔에서 Gemini Developer API를 사용하도록 설정합니다. 모델 이름은 `src/config.ts`의 `aiModel`(`gemini-flash-latest`)입니다. 기본 분석 경로는 이 모델이 아니라 본인 API 키입니다.
8. `.firebaserc`의 `your-project-id`를 실제 프로젝트 ID로 바꿉니다.
9. 규칙을 배포합니다.

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use --add
npx -y firebase-tools@latest deploy --only firestore:rules,storage
```

10. App Check를 켜는 것을 권합니다. AI를 앱 체크 없이 두면, 페이지에 들어 있는 웹 구성으로 할당량을 쓸 수 있습니다. reCAPTCHA Enterprise 사이트 키를 `src/config.ts`의 `appCheckSiteKey`에 넣고, 콘솔에서 App Check를 모니터링 다음 강제 순으로 켜세요. 키가 비어 있으면 App Check를 초기화하지 않습니다.
11. 첫 로그인으로 `ham@e-mirim.hs.kr` 또는 `progh2@gmail.com`이 들어오면 두 관리자 문서, 기본 교실, 신호 기준(-70 dBm)이 만들어집니다. 고사일과 스크린샷은 자동으로 넣지 않습니다.
12. 설정에서 학교 AP의 SSID와 BSSID를 등록하고, 이웃 공유기 패턴은 **이웃 공유기 예시 넣기**로 학교 전체 목록에 넣을 수 있습니다. 에어컨·공기청정기 이름은 교실 화면에서 **이 교실만**으로 넣으세요.

Storage 규칙이 허용 목록을 Firestore에서 확인합니다. 이 교차 규칙은 **Blaze** 요금제가 필요합니다. AI 할당량도 사용량이 늘면 Blaze가 필요합니다. Spark에서 Storage 규칙 배포가 실패하면 요금제를 올리세요.

GitHub에 올린 뒤 Pages를 켭니다.

1. 저장소 Settings → Pages → Build and deployment → Source를 **GitHub Actions**로 둡니다.
2. `main`에 푸시하면 `.github/workflows/pages.yml`이 테스트, 빌드, 배포를 합니다.
3. 사이트 주소는 `https://progh2.github.io/exam-wifi-log/` 입니다. Vite `base`가 `/exam-wifi-log/` 입니다.

규칙을 고친 뒤에는 `firebase deploy --only firestore:rules,storage`를 다시 실행해야 서버에 반영됩니다. 페이지 배포만으로는 규칙이 바뀌지 않습니다.

## 보안 규칙이 막는 것

- 로그인하지 않았거나, 이메일이 확인되지 않았거나, 허용 목록(또는 두 씨앗 관리자)에 없으면 읽기·쓰기가 거절됩니다.
- 허용 목록·교실·등록 AP·신호 기준은 관리자만 바꿉니다. 교사 문서는 본인 것만 읽을 수 있고, 목록 전체는 관리자만 봅니다.
- 스크린샷은 올린 사람 이메일과 시각, 저장 경로를 나중에 바꿀 수 없습니다. 만들 때는 미분석 상태만 허용하고, 분석 결과는 이어서 고칩니다. 대역 표시는 없어도 되고, 있으면 2.4, 5, 6만 최대 세 개입니다. 처음 올릴 때 넣으면 빈 목록이어야 합니다.
- 무시 규칙은 `학교 전체`(교실 id 없음) 또는 `이 교실만`(교실 id 필수)만 저장됩니다.
- Storage는 `screenshots/날짜/uuid.jpg`, JPEG, 5MB 미만만 올리고, 덮어쓰기는 막습니다.

허용된 교사는 분석 결과를 직접 기록합니다. AI가 브라우저에서 돌기 때문에, 허용된 사람이 판정 글을 고치는 것까지 규칙이 막지는 않습니다. 계정 허용 목록이 그 경계입니다.

## 개발

```bash
npm test   # 시각, 교시 배정, 무시 범위, 신호 기준, 대역 점검
npm run build
npm run preview
```

## 아직 없는 것

- HEIC는 브라우저가 JPEG로 줄이지 못하면 올리지 않습니다.
- 상태줄 시계는 모델을 연결한 뒤에만 읽고, EXIF나 파일 이름이 있으면 그 시각을 유지합니다.
- 인쇄는 브라우저 인쇄입니다. 서버 PDF는 없습니다.
- 테스트 날짜를 연 보고서에는 테스트 도장이 찍히고, 다른 실전 날짜 보고서에는 테스트 기록이 섞이지 않습니다.
- 무시 패턴은 이름 일치, MAC 일치, 포함, 접두만 됩니다.
- 오프라인 대기열은 없습니다. 모의 모드만 이 브라우저에 남습니다.
- App Check 사이트 키를 넣기 전에는 AI 할당량이 웹 구성에 기대어 있습니다.
