/**
 * Firebase 웹 앱 구성.
 * 콘솔 > 프로젝트 설정 > 일반 > 내 앱 > SDK 설정 값을 이 파일에만 붙여 넣습니다.
 * apiKey는 클라이언트에 공개되는 값입니다. 서비스 계정 키(JSON)는 절대 넣지 마세요.
 * apiKey가 YOUR_ 로 시작하면 모의 모드로 동작합니다.
 */
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};

/** reCAPTCHA Enterprise 사이트 키. 비어 있으면 App Check를 켜지 않습니다. */
export const appCheckSiteKey = "";

/** Firebase AI Logic 모델. Remote Config로 바꿀 수 있게 한 곳에만 적습니다. */
export const aiModel = "gemini-flash-latest";

export const BOOTSTRAP_ADMINS = ["ham@e-mirim.hs.kr", "progh2@gmail.com"] as const;

export const DEFAULT_THRESHOLD_DBM = -70;
export const VERY_STRONG_DBM = -40;

export function isFirebaseConfigured(
  config: { apiKey?: string } = firebaseConfig,
): boolean {
  return Boolean(config.apiKey && !config.apiKey.startsWith("YOUR_"));
}
