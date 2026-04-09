# PaperLens – How to Build the APK in Android Studio

## Prerequisites
- Android Studio (latest version)
- Java JDK 17+
- Android SDK (API 22 or higher)

---

## Step 1 — Deploy the Web App

Because PaperLens has an AI backend (question extraction, similarity analysis, OpenAI),
the APK connects to the live server rather than running everything on the phone.

1. Publish the app on Replit (click the Deploy button)
2. Copy the URL you get — it looks like:
   `https://paperlens.yourname.replit.app`

---

## Step 2 — Update the Server URL

Open `capacitor.config.ts` in the `artifacts/questioniq/` folder and replace:

```
url: "https://YOUR_DEPLOYED_URL.replit.app",
```

with your actual URL, e.g.:

```
url: "https://paperlens.johnsmith.replit.app",
```

---

## Step 3 — Open in Android Studio

1. Launch Android Studio
2. Click **Open** (not "New Project")
3. Navigate to this `android/` folder and open it
4. Wait for Gradle sync to finish (first time takes a few minutes)

---

## Step 4 — Build the APK

### For testing (debug APK — easiest):
**Build → Build Bundle(s)/APK(s) → Build APK(s)**

The APK file will be at:
`app/build/outputs/apk/debug/app-debug.apk`

### For release (signed APK — for distribution):
**Build → Generate Signed Bundle/APK → APK**
- Create a new keystore (or use existing)
- Choose Release build variant
- Click Finish

---

## Step 5 — Install on Your Phone

**Via USB:**
1. Enable Developer Options on your Android phone
2. Enable USB Debugging
3. Connect phone via USB
4. Click the Run ▶ button in Android Studio

**Manual install:**
1. Copy the `app-debug.apk` to your phone
2. Open it from the file manager
3. Allow "Install from unknown sources" if asked

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Gradle sync fails | File → Invalidate Caches → Restart |
| App shows blank white screen | Make sure the deployed URL is correct in `capacitor.config.ts` |
| App shows "connection error" | Check that the server is running (deployed app is live) |
| Build fails with Java error | Make sure JDK 17 is selected in File → Project Structure → SDK Location |

---

## App Details

| Property | Value |
|----------|-------|
| App Name | PaperLens |
| App ID | com.paperlens.app |
| Min Android | 5.0 (API 22) |
| Target Android | 14 (API 34) |
