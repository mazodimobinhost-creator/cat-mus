// Audio provider abstraction. Metadata availability is NOT audio availability.
// Providers:
//   - 'soundcloud-own-engine' (full): free non-encrypted SoundCloud HLS/progressive stream relayed by
//     our server and played by the app's own audio engine (EQ, visualizer, queue, MediaSession).
//   - 'soundcloud-widget' (full): DRM-only SoundCloud uploads played by SoundCloud's own embedded player.
//   - 'preview' (30s): iTunes/Deezer preview clips (metadata catalog).
//   - 'local' (full): user-imported files on the device.
// Each audio asset: source, kind (full|preview), duration, quality, availability, license, playbackUrl.
import { scMatch, resolveStream, playableTranscodings, fromSc } from './soundcloud.js';
import { clientId } from './soundcloud.js';

const API = 'https://api-v2.soundcloud.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Resolve the best audio asset for a track {title, artist, duration, preview}.
 * Returns { mode: 'hls' | 'progressive' | 'widget' | 'preview', ...asset, widgetUrl? }.
 */
export async function resolveAudio({ title, artist, duration, preview }) {
  const t = String(title || '').trim();
  const a = String(artist || '').trim();
  const dur = Number(duration) || 0;
  let sc = { match: null, widget: null };
  if (t) sc = await scMatch({ title: t, artist: a, duration: dur });
  if (sc.match) {
    let info = null;
    try {
      info = await resolveStream(sc.match.scId);
    } catch (e) {
      info = null;
    }
    if (info) {
      const isHls = info.kind === 'hls';
      return {
        mode: isHls ? 'hls' : 'progressive',
        source: 'soundcloud',
        kind: 'full',
        full: true,
        duration: info.duration || sc.match.duration || dur,
        quality: info.preset || 'aac',
        availability: 'available',
        license: info.license || 'SoundCloud upload license',
        playbackUrl: isHls ? `/api/sc/stream/${sc.match.scId}` : `/api/sc/proxy?u=${encodeURIComponent(info.url)}`,
        scId: sc.match.scId,
        scUrl: sc.match.scUrl,
        title: sc.match.title,
        artist: sc.match.artist,
        artwork: sc.match.artwork,
      };
    }
  }
  if (sc.widget) {
    return {
      mode: 'widget',
      source: 'soundcloud',
      kind: 'full',
      full: true,
      duration: sc.widget.duration || dur,
      quality: 'high',
      availability: 'available',
      license: 'DRM (SoundCloud player only)',
      playbackUrl: sc.widget.scUrl,
      widgetUrl: sc.widget.scUrl,
      scId: sc.widget.scId,
      scUrl: sc.widget.scUrl,
      title: sc.widget.title,
      artist: sc.widget.artist,
      artwork: sc.widget.artwork,
    };
  }
  return {
    mode: 'preview',
    source: 'preview',
    kind: 'preview',
    full: false,
    duration: preview ? 30 : 0,
    quality: 'standard',
    availability: preview ? 'available' : 'unavailable',
    license: '30-second preview (iTunes/Deezer catalog)',
    playbackUrl: preview || '',
    title: t,
    artist: a,
  };
}

/** Resolve a SoundCloud track id into a free stream (or report DRM/none). Used by /api/sc/stream. */
export async function resolveScStream(trackId) {
  return resolveStream(trackId);
}

/**
 * Build an audio asset for a SoundCloud search result (used by /api/playback when the client
 * already has a SoundCloud track id, e.g. from the Sounds tab).
 */
export async function soundcloudTrackAudio(scId) {
  const id = String(scId || '').replace(/^sc-/, '');
  try {
    const info = await resolveStream(id);
    return {
      mode: info.kind === 'progressive' ? 'progressive' : 'hls',
      source: 'soundcloud',
      kind: 'full',
      full: true,
      duration: info.duration,
      quality: info.preset || 'aac',
      availability: 'available',
      license: info.license,
      playbackUrl: info.url,
      scId: id,
      scUrl: info.scUrl,
      title: info.title,
      artist: info.artist,
      artwork: info.artwork,
    };
  } catch (e) {
    if (e.code === 'drm_only') {
      const raw = await fetch(`${API}/tracks/${id}?client_id=${await clientId()}`, { headers: { 'User-Agent': UA, Origin: 'https://soundcloud.com' } })
        .then((r) => r.json())
        .catch(() => null);
      const tr = raw ? fromSc(raw, { playable: false }) : null;
      if (tr) {
        return {
          mode: 'widget',
          source: 'soundcloud',
          kind: 'full',
          full: true,
          duration: tr.duration,
          quality: 'high',
          availability: 'available',
          license: 'DRM (SoundCloud player only)',
          playbackUrl: tr.scUrl,
          widgetUrl: tr.scUrl,
          scId: id,
          scUrl: tr.scUrl,
          title: tr.title,
          artist: tr.artist,
          artwork: tr.artwork,
        };
      }
    }
    return null;
  }
}
