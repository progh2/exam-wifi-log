import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { appCheckSiteKey, firebaseConfig, isFirebaseConfigured } from "./config";
import { FirebaseAi, MockAi } from "./services/ai";
import { FirebaseRepository } from "./services/firebase-repository";
import { MockRepository } from "./services/mock-repository";
import { Controller } from "./ui/controller";

if (isFirebaseConfigured()) {
  const app = initializeApp(firebaseConfig);
  if (appCheckSiteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  new Controller(new FirebaseRepository(app), new FirebaseAi(app)).start();
} else {
  new Controller(new MockRepository(), new MockAi()).start();
}
