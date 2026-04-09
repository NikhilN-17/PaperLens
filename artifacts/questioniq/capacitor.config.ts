import { CapacitorConfig } from "@capacitor/cli";

/**
 * PaperLens – Capacitor Android Config
 *
 * HOW TO BUILD YOUR APK:
 * 1. Publish the web app (click Deploy in Replit)
 * 2. Replace YOUR_DEPLOYED_URL below with your .replit.app URL
 *    e.g. "https://paperlens.yourname.replit.app"
 * 3. Open the `android/` folder in Android Studio
 * 4. Build → Generate Signed Bundle/APK → APK
 */

const config: CapacitorConfig = {
  appId: "com.paperlens.app",
  appName: "PaperLens",
  webDir: "dist/public",

  // ── Server URL mode ──────────────────────────────────────────────────────
  // The app loads from your deployed server URL instead of embedding static
  // files. This means the backend (AI, uploads, analysis) works out of the box.
  //
  // IMPORTANT: Replace this URL with your actual deployed URL after publishing.
  server: {
    url: "https://YOUR_DEPLOYED_URL.replit.app",
    cleartext: false,
  },

  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },

  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: "#09090b",
      androidSplashResourceName: "splash",
      showSpinner: false,
    },
  },
};

export default config;
