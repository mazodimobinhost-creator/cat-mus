# Cat Music for Android

A thin native shell (plain Android `WebView`, no Capacitor/React Native) that opens the bundled single-file player `cat-music.html` inside the APK. The web app itself is not changed.

| | |
| --- | --- |
| App name | Cat Music |
| Package | `com.catmusic.app` |
| Version | 1.0.0 (versionCode 1) |
| minSdk / targetSdk | 24 (Android 7.0) / 35 (Android 15) |
| Signing | debug keystore (installs with "install unknown apps") |

## How it works

- `MainActivity` loads `https://appassets.androidplatform.net/assets/cat-music.html` through `WebViewAssetLoader`, so the bundled page gets a normal web origin (localStorage and IndexedDB work) and opens offline at first paint. Search and 30-second previews still use the internet (public iTunes API).
- `MainActivity` polls the page every 1.5 s for the player state (`audio` element + the player-bar title/artist). While a song plays, it starts `PlaybackService`: a foreground service (`mediaPlayback`) that holds a partial wake lock and shows an ongoing notification with the song title and artist (tap it to return to the app). Paused or finished: the service stops and the notification goes away.
- `onShowFileChooser` opens the Android document picker for `audio/*` (multiple selection), so the in-app "add local file" button works.
- Hardware back: closes the now-playing sheet, the queue drawer or an open dialog first, then uses the app's own back history (the top-bar back button), and exits only from the start screen (press back twice).
- No address bar or browser chrome; the status bar and navigation bar use the app's `#121212` background. External links (for example the YouTube search opened by the video button) open in the system browser.
- Launcher icon: `public/icons/icon-192.png` (copied to `res/mipmap-xxxhdpi/ic_launcher.png` at build time). Notification small icon: `res/drawable/ic_stat_cat.xml` (vector cat, same shape as `public/favicon.svg`).

## Build

The build runs in GitHub Actions (`.github/workflows/android.yml`): it rebuilds `cat-music.html` with `npm run build:single`, copies it and the icon into `android/`, creates a debug keystore, builds with Gradle 8.9 + Android Gradle Plugin 8.7.3 and attaches `cat-music-<tag>.apk` to the GitHub Release for a `v*` tag. `workflow_dispatch` builds the APK as a build artifact without a release.

Local build (needs JDK 17 and the Android SDK with platform 35):

```bash
npm run build:single
mkdir -p android/app/src/main/assets android/app/src/main/res/mipmap-xxxhdpi
cp cat-music.html android/app/src/main/assets/cat-music.html
cp public/icons/icon-192.png android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
mkdir -p ~/.android
keytool -genkeypair -keystore ~/.android/debug.keystore -storepass android -alias androiddebugkey -keypass android -dname "CN=Android Debug,O=Android,C=US" -keyalg RSA -keysize 2048 -validity 10000
gradle -p android assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

`cat-music.html` and the launcher PNG are not stored a second time in `android/`; the workflow copies them from the main project before the build.
