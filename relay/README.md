# Cat Music relay (server) — setup for full songs and video lookup without a VPN

The **relay** is the Cat Music server (`server/index.js`). The app only needs its base URL. With a
relay set, the phone asks the relay for:

| Endpoint | What it does |
| --- | --- |
| `/api/playback` | Finds the best full-length audio for a track (free SoundCloud HLS/progressive stream, SoundCloud widget, or tells the app to use the 30-second preview) |
| `/api/sc/stream/:id`, `/api/sc/proxy` | Relays the free (non-DRM) SoundCloud HLS playlist and segments |
| `/api/video` | YouTube lookup for the music video |
| `/api/artists/:id`, `/api/albums/:id`, `/api/search/entities` | Artist / album / search entities |
| `/api/lyrics`, `/api/radio`, `/api/mix`, `/api/trends`, `/api/moods` | Optional extras |

No audio is stored on the relay. DRM-protected uploads are never decrypted: those tracks play full
length through SoundCloud's own player, otherwise the 30-second preview plays.

## How to set the relay in the app

- **Default**: since 1.0.6 the app ships with `https://repo-two-tawny-61.vercel.app` as both the
  relay and the server address, so nothing has to be typed. Change it in
  **Settings → About → Relay address / Server address** (and Save).
- **Server address** in the same screen is still used for catalog search, accounts and lyrics.
  When *Relay address* is empty, the *Server address* is used as the relay too.
- **Baked in at build time** (so the user does not need to type it):
  - Web single file: `CAT_RELAY_URL=https://your-relay.example.com npm run build:single`
  - Android: `gradle -p android assembleRelease -PCAT_RELAY_URL=https://your-relay.example.com`
    (the GitHub **Android APK** workflow has the `server_url` input, which is baked as the server
    address and also used as the relay when no separate relay is set)
  - URL parameters for testing: `cat-music.html?api=https://your-relay.example.com` or
    `?relay=https://your-relay.example.com`

When the relay is unreachable the app does not go silent: it falls back to the next provider
(30-second preview, or the SoundCloud widget), and video shows a message with the reason.

## Where to run a relay for free (no VPS)

The relay is a normal Node 18+ Express server. You need an HTTPS address that **Iranian mobile
networks can reach**. `*.vercel.app` and `*.workers.dev` are often blocked or answer 403 to Iranian
IPs, so prefer a free host with a **custom domain** (for example a domain on Cloudflare, pointed at
Vercel or at a Cloudflare Worker that forwards to your relay).

1. **Vercel (free plan, sign in with e-mail/GitHub)** — this repo already has `vercel.json` and
   `api/index.js`, so importing the repository in Vercel deploys the server under `/api/*`.
   After deploy, open `https://<project>.vercel.app/api/health` → `{"ok":true,...}`.
   Then add your custom domain in Vercel → Settings → Domains and use that domain as the relay.
2. **Cloudflare Workers (free plan, sign in with e-mail)** — create a Worker on your own domain
   and forward `/api/*` to the Vercel deployment (or any running relay). Keep the `Host` and query
   string; do not cache `/api/sc/stream/*`.
3. **Any Node host** (Render, Railway, Fly, a home server with a tunnel) — `npm ci && npm start`.
   Requirements: `PORT` env (default 3000), outbound HTTPS to iTunes, Deezer, SoundCloud and
   YouTube, `DATA_DIR` writable (default `./data`), optional Postgres via `DATABASE_URL`.

Health check: `GET /api/health` returns `{ ok: true, name: "Cat Music", version: 4 }`.

## Cache note

Artist/album/search responses are cached for 5–60 minutes. If you change something on the relay,
give it a few minutes or use a new browser session before you judge the result on the phone.
