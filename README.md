# Cat Music | کت میوزیک

A no-login music player with a Spotify-style look: search, 30-second previews, trending, moods, remixes, radio, synced lyrics, YouTube music videos, SoundCloud and Spotify links, playlists, local files, offline cache, optional accounts, PWA install — all in Persian (RTL) and English (LTR).

## Live

- Play now (phone or computer, no install, no server): <https://mazodimobinhost-creator.github.io/cat-mus/>
- Android app (APK): <https://github.com/mazodimobinhost-creator/cat-mus/releases/download/v1.0.6/cat-music-v1.0.6.apk>
- Source code and the single-file build: <https://github.com/mazodimobinhost-creator/cat-mus>

The live site is the single-file `cat-music.html` (published as `docs/index.html` on GitHub Pages). It has a default relay baked in (`https://repo-two-tawny-61.vercel.app`), so search, full audio, artist pages and remixes work without typing any address; the relay can be changed in Settings → Server. Without internet, search, playlists, likes, history, local files, themes and both languages still work.

## Android app (APK)

**What is new in 1.0.6**

- Now Playing cleanup: dark toned background with a strong scrim, sharp framed cover (the visualizer sits behind the cover), one heart in the title row, seek bar with elapsed/total times, centered transport row (shuffle, previous, big play/pause, next, repeat), and a plain icon+label action row (Queue, Remixes, Music video). The fake "Devices Available" row, the stray volume slider and the duplicate heart are gone. Lyrics, Radio, Mute and Video/Audio are in the top overflow menu. The full-screen canvas is now opt-in in Settings → Canvas.
- Artists and songs cover unknown artists too: when an artist is not in the bundled catalog or on iTunes/Deezer, the relay builds the artist page from SoundCloud users and uploads (all tracks of that artist). Remixes come from iTunes, Deezer, YouTube and SoundCloud. Search finds SoundCloud artists and their tracks, so unknown Iranian rappers and remixes get an artist page and playable tracks. Tested: رضا پیشرو, Reza Pishro, هیچکس, امیر تتلو, ریمیکس, Kelavi_Beats, Saren Babaei, Kambalad.
- Bundled catalog expanded to 131 artists / 166 albums / 430 tracks: Iranian rappers (Reza Pishro, Hichkas, Zedbazi, Bahram, Yas, Sijal, Shapur, Tohi, Erfan, Yasin, Amir Tataloo, Fadaei, Quf, Hoodadk4sh, Ali Sorena, Putak, Sohrab MJ, Alireza JJ, Mehrad Hidden, Rap Farsi), Iranian pop, remix artists (Remix Taha), foreign rappers (2Pac, Biggie, 50 Cent, Snoop Dogg, Dr. Dre, Jay-Z, Nas, Lil Wayne, Nicki Minaj, Future, J. Cole, Juice WRLD, XXXTentacion, Central Cee, Cardi B, Megan Thee Stallion, Doja Cat, 21 Savage, Lil Baby, Pop Smoke, Playboi Carti) and pop/DJ/remix artists (Lady Gaga, Katy Perry, Miley Cyrus, Justin Timberlake, Shawn Mendes, Camila Cabello, Olivia Rodrigo, Sabrina Carpenter, SZA, David Guetta, Calvin Harris, Marshmello, Alan Walker, Avicii, Kygo, The Chainsmokers, DJ Snake, Martin Garrix, Tiësto, Major Lazer, Skrillex, Zedd) with Persian and English names.
- The relay `https://repo-two-tawny-61.vercel.app` is baked in as both the default relay and the default server address for the single-file web build and the APK; it is still overridable in Settings → Server or at build time with `CAT_RELAY_URL`.

**What was new in 1.0.2**

- Search results are filtered to real matches (matching artist or title). "See all" shows the full list and "More full tracks from SoundCloud" adds SoundCloud results.
- Artist pages: tap any artist name (search results, cards, Now Playing) to open that artist's own track list, most popular first (`/api/artist`).
- Mini player stays fixed above the tab bar on every screen and never scrolls away.
- Shuffle toggle in Now Playing and the player bar; a "Remixes" sheet opens from the current track and from every track menu and plays versions in place.
- Gear button in the Home and Library headers, the top bar and the mobile tab bar (Settings) plus a Profile tab; Settings keeps its four tabs and every toggle works.
- Smoother motion: cover art expands into Now Playing, animated equalizer on the playing row, like pop, page transitions, skeletons. Mobile track menu is a bottom sheet above the mini player.
- Full-length SoundCloud tracks: the server matches each catalog track to a public SoundCloud upload by title + artist + duration (`/api/sc/match`, `/api/sc/search`) and plays it in the app through the official SoundCloud widget (SoundCloud's own player; nothing is downloaded to disk). If there is no match, or no server, the 30-second preview plays with its badge. SoundCloud's API sends no CORS header, so this lookup needs the Cat Music server; in the single-file APK it works after a server address is set in Settings.
- Same release signature: 1.0.2 installs over 1.0.1.

- Download: <https://github.com/mazodimobinhost-creator/cat-mus/releases/latest/download/cat-music-v1.0.2.apk>
- Release page: <https://github.com/mazodimobinhost-creator/cat-mus/releases>
- Install: open the download link in the phone browser, download the file, open it, and allow "install unknown apps" for the browser when Android asks. Then open **Cat Music** from the app list.

The Android app is a small native shell in `android/` (plain Android `WebView`, no extra framework):

- It bundles `cat-music.html` inside the APK (`assets/cat-music.html`, served locally through `WebViewAssetLoader`) so the same single-file player opens at once with no server and no internet at first paint, with both languages and the dark Persian RTL UI. Search and previews still need the internet (iTunes API).
- App name "Cat Music"; launcher icon is `public/icons/icon-192.png`; the notification icon is a vector cat.
- Audio keeps playing with the screen off or the app in the background: audio runs in the WebView, and while a song plays a foreground service (`PlaybackService`) holds a partial wake lock and shows a simple ongoing notification with the song title and artist (tap it to return to the app).
- The "add local file" button works: `onShowFileChooser` opens the Android document picker for audio files (multiple selection).
- Hardware back closes the top sheet or dialog first, then steps back in the app's own history, and only exits from the start screen (press back twice). No address bar, no browser chrome; the status and navigation bars use the app's `#121212` background. External links open in the system browser.
- Release APK signed with one fixed release keystore (`android/keystore/catmusic-release.jks`, alias `catmusic`) so every new version installs over the old one as an update. `minSdk 24` (Android 7.0), `targetSdk 35` (Android 15). The keystore is kept in the repo on purpose (public, with its password in `android/app/build.gradle`) so GitHub Actions can sign every release the same way; do not use it for Play Store publishing.
- Built by GitHub Actions: `.github/workflows/android.yml` runs on `workflow_dispatch` and on `v*` tags, rebuilds `cat-music.html`, copies it and the icon into `android/`, builds with Gradle 8.9 + Android Gradle Plugin 8.7.3, uploads the APK as a build artifact and attaches `cat-music-<tag>.apk` to the GitHub Release for the tag. Details: `android/README.md`.

## Run

```bash
npm install
npm run dev        # build the client and start the server on http://localhost:3000
npm run build      # build the hosted client into dist/
npm run start      # start the Express server (serves dist/ + /api)
npm run scan       # refresh the "new releases" cache once
npm run build:single   # build the one-file app: ./cat-music.html
```

Server: Node + Express 4 (`server/`), state in `data/*.json` (users, caches). Client: React 18 + Vite in `src/`.

## What changed in the third pass

- **Spotify-style skin (default dark theme).** `#121212` page, `#181818` / `#282828` surfaces, 1px hairlines, Spotify green `#1DB954` (`#1ed760` on hover) for primary actions and play buttons. Left sidebar (Home / Search / Your Library; mirrored on the right in Persian) with a green active state, top bar with back / forward, language switch, settings and a profile chip, rows of rounded album-art cards that lift on hover, section headings with "Show all", and a Spotify-like bottom bar: cover, title + artist, heart, green circular play/pause, thin seek bar that turns green on hover, radio, video, queue, device and volume. Mobile: mini player above a bottom nav (Home / Search / Your Library) and a full-screen now-playing sheet. Page headers use a soft gradient derived from the current song/collection colour. The cat stays in the logo, the app icon, the fallback cover and a few small places. The other themes (light, midnight, neon, sunset, ocean) and 9 accents are still in Settings; the default is the dark theme with the green accent.
- **Fonts.** Figtree for Latin text (geometric, round, tight tracking on headings) and Vazirmatn for Persian. Both are bundled with the app (no CDN).
- **Persian + English.** A language switcher in the top bar and in Settings (فارسی / English) changes every string and flips `dir` (`rtl` / `ltr`). The choice is saved in `localStorage` and in account settings. All strings live in `src/lib/i18n.js`; components use `t('key')`. API errors are localized through error codes.
- **Single-file build.** `npm run build:single` writes `cat-music.html` (about 1.7 MB): CSS, JS and fonts are inlined, icons and the manifest are data URIs. External requests happen only when you play something (iTunes previews, YouTube/SoundCloud if configured).
- **New files:** `src/lib/i18n.js`, `vite.single.config.js`, `scripts/build-single.mjs`, `cat-music.html`, screenshots in `shots/`.

## Languages

- Switcher: top bar (`English` / `فارسی` button) and Settings → Language.
- Stored in `catmusic.settings.v1` (`lang`) and synced to the account (`settings.lang`, whitelisted in `server/auth.js`).
- Direction and `lang` are applied to `<html>` before the first paint (`src/main.jsx`).
- To add a string: add the key to both `FA` and `EN` in `src/lib/i18n.js`.

## Single-file build for a phone (`cat-music.html`)

1. Run `npm run build:single` (or use the file already in the repo root).
2. Copy `cat-music.html` to the phone and open it in the browser (Chrome/Safari). No server, no install needed.
3. In the app, the banner and the sidebar note say you are in the no-server mode.

### Works from a plain file (no server)

| Feature | How |
| --- | --- |
| Open UI, themes, accents, language (fa/en), RTL/LTR | All bundled |
| Search songs | Direct `itunes.apple.com/search` (CORS-enabled) |
| 30-second previews | Direct iTunes preview URLs (no proxy) |
| Remixes tab | iTunes searches with remix terms (no Deezer/YouTube) |
| Playlists, likes, history, follow, stats, queue, radio toggle UI | `localStorage` (radio auto-extend needs the server) |
| Local audio files (mp3/m4a/wav/ogg) | IndexedDB in the browser |
| Lyrics panel, video button | Hidden in no-server mode |

### Needs the Cat Music server

| Feature | Why |
| --- | --- |
| Trending (Deezer / iTunes / YouTube / Iran) | `/api/trends` |
| Moods, "Made for you" mix, radio auto-extend | `/api/moods`, `/api/mix`, `/api/radio` |
| Full remixes (Deezer + YouTube sources) | `/api/remixes` |
| New releases scan | `/api/new-releases` |
| Lyrics + Persian translation | `/api/lyrics` (LRCLIB) |
| Link paste (YouTube, SoundCloud, Deezer, Spotify, Apple Music, pages) | `/api/resolve-link` |
| In-app music video (YouTube) and SoundCloud widget | `/api/video`, `/api/resolve-link` (the video button opens a YouTube search instead) |
| Accounts, sync, offline cache | `/api/auth/*`, `/api/audio` |
| Higher-quality (256 kbps) previews via the audio proxy | `/api/audio` |

To use the single file **with** a server: open Settings → "Server address (optional)" and enter the server origin (for example `https://music.example.com`), or add `?api=https://music.example.com` to the file URL. The file then calls that server for the features above (the server must allow CORS for that origin; accounts need cookies on that origin). Leave it empty for no-server mode.

`data/users.json`, `data/trends.json`, `data/moods.json`, `data/lyrics-cache.json`, `data/video-cache.json` and `data/new-releases.json` are runtime caches/data; `data/users.json` is ignored by git.

## Project layout

```
src/
  main.jsx            entry: fonts, theme + language before first paint, service worker (hosted only)
  App.jsx             shell: sidebar, top bar (back/forward, language, settings, profile), views, overlays, toasts
  styles.css          Spotify-style skin + themes + responsive rules (logical properties for RTL)
  lib/
    store.jsx         player engine (audio, YouTube, SoundCloud), queue, likes, playlists, settings, sync, radio, sleep, alarm
    i18n.js           fa/en dictionary, number/date helpers, genre chips, suggestions
    api.js            server API, single-file/no-server mode, direct iTunes fallback
    themes.js         themes + accents
    idb.js            offline audio cache + local files (IndexedDB)
    utils.js          time/number formatting, hash colour for page gradients
  components/         PlayerBar, NowPlaying, QueueList, LyricsPanel, TrackRow, TrackCard, SettingsModal, AccountModal, ...
  views/              Home, Search, Library, PlaylistView, CollectionView
server/
  index.js            Express routes + static dist + SPA fallback
  auth.js, links.js, catalog.js, youtube.js, trends.js, moods.js, mix.js, lyrics.js, newReleases.js
public/               manifest, service worker, icons
scripts/build-single.mjs, vite.single.config.js
cat-music.html        generated single-file app
shots/                screenshots of the main screens
android/              Android WebView shell (MainActivity, PlaybackService, manifest, resources)
docs/index.html       copy of cat-music.html served by GitHub Pages
.github/workflows/    android.yml (APK build + release)
```

## API (summary)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | health check |
| GET | `/api/search?q=` | iTunes + Deezer search |
| GET | `/api/remixes?q=` | remixes from iTunes, Deezer, YouTube |
| GET | `/api/new-releases` | cached new releases |
| GET | `/api/trends` | trending by source (deezer, itunes, youtube, iran) |
| GET | `/api/moods` | 4 mood playlists |
| POST | `/api/mix` | made-for-you mix from seeds |
| POST | `/api/radio` | similar tracks for the queue |
| GET | `/api/artist-new?artist=` | new releases for one artist |
| GET | `/api/lyrics?artist=&title=&duration=` | synced lyrics + Persian translation |
| POST | `/api/resolve-link` | YouTube / SoundCloud / Deezer / Spotify / Apple Music / page → playable track |
| GET | `/api/video`, POST `/api/videos/check` | YouTube music video search |
| GET | `/api/audio?url=` | audio proxy (allow-listed hosts, Range) |
| POST/GET/PUT | `/api/auth/register, login, logout, me, merge, sync` | optional accounts (bcrypt) |

## Notes and limits

- Local files are kept in the browser's IndexedDB. If the browser blocks storage (private window, some `file://` modes on iPhone), the app still opens and plays the file for that session, and shows a warning that it will not be kept after the page closes.
- Previews are the legal 30-second catalog previews; no DRM or paid content is bypassed. Music videos play through YouTube's official embed and SoundCloud through its official widget, when YouTube/SoundCloud allow embedding in the current environment.
- The alarm and sleep timer only run while the app (or the installed PWA) is open.
- Accounts use a cookie session; the single-file build served from a phone has no accounts (no server), and the app says so.
- No email/password reset for accounts: keep the password safe.
- The service worker (PWA install, offline shell) exists only in the hosted build, not in `cat-music.html`.
- The Android APK is built in GitHub Actions. The APK was checked to exist and be signed; the app itself was not run on a physical phone in this environment, so background playback with the screen off, the notification, the system file picker and the hardware back button still need a check on a real device. The notification has no play/pause buttons (tap it to open the app). The APK is signed with the project's fixed release keystore (`android/keystore/catmusic-release.jks`), fine for sideloading and for in-place updates; for a Play Store upload create your own private key. Accounts and the server-only features (trending, moods, mixes, lyrics, links, in-app video) are not available in the app unless a server address is set in Settings.
- `file://` pages and static hosting differ in one detail: browsers block cookies for `file://`, so accounts and the audio proxy are the only parts that really need a server origin. Everything listed under "works from a plain file" was verified over a static server without `/api` (the same conditions as a plain file).

## v1.0.3 (entity catalog + full-audio engine + Spotify-iOS redesign)

New on top of 1.0.2 (all existing features kept):

- **Search rebuilt** with tabs **All / Songs / Artists / Albums / Playlists**. Results are separate entity types: artists and albums carry persistent IDs (`dz:artist:…`, `it:artist:…`, `dz:album:…`, `it:album:…`). Artist pages are only created from real provider artists, never from an arbitrary text string.
- **Artist profile** is an entity page: avatar, name, biography when Wikipedia has one, popular tracks, albums, singles and collaborations. **Album details** is a new page: cover, title, artist, type + release date, + / download / shuffle / play, track list with durations.
- **Audio catalog**: metadata availability is no longer mixed with audio availability. `GET /api/playback?title=&artist=&duration=` returns one audio asset per track in priority order:
  1. **Own audio engine (full length)**: a free, non-encrypted SoundCloud HLS/progressive stream relayed by the server (`/api/sc/stream/:id` + `/api/sc/proxy`) and played by the app's own `<audio>` element through `hls.js` (Media Source Extensions). EQ, visualizer, queue, mini player, progress and MediaSession all apply.
  2. **SoundCloud widget (full length)**: label uploads that only expose DRM-encrypted HLS (Widevine/FairPlay) are never decrypted or bypassed; they play full length in SoundCloud's own embedded player as a fallback.
  3. **30-second preview**: when no SoundCloud upload matches, the legal iTunes/Deezer preview plays and the "30s preview" badge is shown.
  Every audio asset has source, kind (full/preview), duration, quality, availability, license and playback URL. Real test results: **Googoosh – Hamseda (Medley)** and **Mohsen Yeganeh – Behet Ghol Midam** resolve to own-engine full HLS; **Eminem – Mockingbird / Lose Yourself / Without Me** (official uploads) are DRM-only on SoundCloud, so they play full length through the SoundCloud widget; catalog entries whose SoundCloud match is an unrelated artist fall back to the 30s preview.
- **Database migration** `server/migrations/001_entities.sql` (non-destructive `CREATE TABLE IF NOT EXISTS`): `artists`, `albums`, `tracks`, `track_artists`, `playlists`, `users`, `audio_assets`, `catalog_entities`. `server/migrations.js` applies it once when `DATABASE_URL` is set; without a database a JSON file (`data/catalog-store.json`) keeps the saved entities. Existing user data and localStorage are untouched (localStorage stays a cache).
- **Server module map**: `server/providers/{itunes,deezer,soundcloud,licensed-audio}.js`, `server/artists.js`, `server/albums.js`, `server/search.js`, `server/playback.js`, `server/catalogStore.js`; new routes `/api/search/entities`, `/api/artists/:id`, `/api/albums/:id`, `/api/playback`, `/api/sc/stream/:id`, `/api/sc/proxy`, `/api/sc/playback`.
- **Player fixes**: Now Playing header shows the track's own context (album / Now Playing), never the search label; progress + times are always LTR (elapsed left, total right) and the big button stays in sync with the real audio element; the follow button was removed from Now Playing; `navigator.mediaSession` metadata/handlers added for the web build.
- **Android media session**: `PlaybackService.java` now owns a framework `MediaSession` with title, artist, artwork (downloaded from the cover URL), play/pause/next/previous and a `MediaStyle` notification with prev / play-pause / next buttons. `MainActivity.java` forwards button presses to the web app (`window.__catMediaAction`) and reads state from `window.__catNow()` — the right track title and artist, for every engine (HTML audio, hls.js, SoundCloud widget, YouTube).
- **Spotify-iOS redesign** (`src/styles-v103.css`): Splash (black, green logo, tagline), "Welcome back" login sheet, Home (greeting, avatar, All/Music/Podcasts chips, Discover Weekly gradient card, Recently played squares, Browse all tiles), Search (big field, 2-column category tiles, Browse grid), Library (Your Library, search + plus, filter chips, 56px rows), Artist, Album, Playlist header, Now Playing (full-bleed cover gradient, centered art, title + artist, heart, thin progress, shuffle / prev / white round pause / next / repeat, Full Lyrics pill, Devices Available line), Queue (Now Playing in green, 44px covers, artist - album line, three-dot menus, Clear Queue pill), Settings list rows with chevrons (Account, Premium, Data Saver toggle, Playback, Notifications toggle, Privacy & Social, About). Persian/English and RTL still work.
- Version 1.0.3 (versionCode 4), APK signed with the same fixed keystore, so it installs over 1.0.2.

API additions in 1.0.3:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/search/entities?q=` | categorized search: tracks, artists, albums, playlists |
| GET | `/api/artists/:id` | artist profile entity (ID or name) |
| GET | `/api/albums/:id` | album entity + track listing |
| GET | `/api/playback?title=&artist=&duration=` | best audio asset (own-engine stream / widget / preview) |
| GET | `/api/sc/stream/:id`, `/api/sc/proxy?u=` | relayed SoundCloud HLS playlist and segments (allow-listed hosts) |

---

## v1.0.4 — Android fixes, MediaSession, local tags, Canvas, relay, bilingual names

- **Android build fixed:** removed the invalid `onTogglePlayback()` override from `PlaybackService.java`
  (it belongs to `MediaSessionCompat`, not the framework `MediaSession.Callback`); the workflow now
  runs `set -o pipefail` in the gradle step, so a failed compile fails the build.
- **Lock screen / notification:** the foreground service owns a framework `MediaSession` with track
  title, artist, cover art and prev / play-pause / next / stop actions. Notification permission is
  asked again when playback starts; a running service is updated with `startService` (allowed in the
  background). Stop clears playback and the notification.
- **Local files:** new `src/lib/tags.js` reads ID3v1, ID3v2.2/2.3/2.4, MP4/M4A `ilst`, OGG/Opus and
  FLAC Vorbis comments, including embedded cover art. Junk tags (`Unknown`, numeric IDs, phone style
  `1757337196 Name`) are ignored and the file name `Artist - Title` is used instead. Artist and album
  pages built from local files work with no server (and `server/artists.js` no longer matches an
  unrelated provider artist for names it does not really know).
- **Canvas:** `src/components/Canvas.jsx` plays a real short clip when a track has `canvasUrl`;
  otherwise the cover slowly zooms / pans over an animated gradient sampled from the cover colours.
  Paused with the music, respects reduced motion. Toggle in Settings → Canvas.
- **Relay:** relay base in Settings → About → Relay address (`?relay=` and `CAT_RELAY_URL` /
  `-PCAT_RELAY_URL` at build time). Audio playback, streams, audio proxy and video lookup use it;
  when it is down the player falls back to the next provider and video shows the reason.
  Setup guide: `relay/README.md`.
- **Video:** video lookup uses the relay; a blocked or unreachable video now shows a clear message
  with the reason instead of a dead player.
- **Bilingual names:** artist profiles carry an alternate-script name from Wikipedia interlanguage
  links (`nameAlt`, e.g. Eminem → امینم) and the UI shows it under the primary name; tracks with
  `artistAlt` / `titleAlt` show the second line too. No local transliteration or guessing.
- Version 1.0.4 (versionCode 5), same fixed release keystore, installs over 1.0.2 / 1.0.3.

---

## v1.0.5 — complete search and catalog, web parity

- **Search rewritten (server `server/search.js` + client `serverlessEntities`):** iTunes, Deezer,
  SoundCloud and the bundled catalog are queried in parallel, for the typed text and for its known
  alternate-script name (`محسن یگانه` ↔ `Mohsen Yeganeh`, `امینم` ↔ `Eminem`). Results are merged and
  de-duplicated by artist / album / title+artist, exact matches come first, and only real matches are
  kept (an artist appears only when its name really is the searched name; tracks only by a matched
  artist or by title). An empty search shows the "nothing found" state. Every response is cached in
  localStorage (`catmusic.cache.v3:*`) so a second open is instant; server searches also save artist
  and album entities to the persistent catalog store (`catalog_entities` / `data/catalog-store.json`).
- **Bundled seed catalog:** `src/lib/seedCatalog.js` (generated by `scripts/gen-seed-catalog.mjs`,
  `npm run gen:seed`) holds 61 common Persian and international artists, 95 albums and 218 tracks with
  Persian + English names. It is shared by the server and the browser, so artists resolve on the
  phone and on the web before any relay is set up. Seed tracks without a stored preview resolve a
  30-second preview from iTunes by their Latin title/artist (`previewForTrack`).
- **Artist pages (`server/artists.js`):** find an artist by seed id, provider id, name or alias in
  either script; build the profile from the merged catalog (seed + Deezer + iTunes + SoundCloud):
  popular tracks, all tracks, albums, singles, collaborations, biography and the other-script name.
  Profiles are cached in memory, on disk/Postgres (`profile:<name>`) and in the browser.
- **Album pages:** `seed:album:…` ids are served by the server and by the no-server build; local
  files still build album pages with no server.
- **Web parity:** hosted web app and single-file build share the same code; `docs/index.html` and
  `cat-music.html` are identical; both are published in the same pass. Only the Android
  notification / lock-screen controls are phone-only.
- Version 1.0.5 (versionCode 6), same fixed release keystore.
