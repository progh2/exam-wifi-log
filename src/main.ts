import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { appCheckSiteKey, firebaseConfig, isFirebaseConfigured } from "./config";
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
  new Controller(new FirebaseRepository(app), app).start();
} else {
  new Controller(new MockRepository(), null).start();
}
