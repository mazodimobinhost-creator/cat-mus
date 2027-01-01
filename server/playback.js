// Playback resolver: maps a catalog track to the best available AUDIO asset.
// Metadata availability is not audio availability: full-length is only reported when a real
// authorized source exists (free SoundCloud stream relayed to the app's engine, or SoundCloud's
// own DRM player). Otherwise the track falls back to a 30-second preview.
import { resolveAudio, resolveScStream, soundcloudTrackAudio } from './providers/licensed-audio.js';

export async function resolvePlayback({ title, artist, duration, preview }) {
  return resolveAudio({ title, artist, duration, preview });
}

export { resolveScStream, soundcloudTrackAudio };
