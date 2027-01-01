import React, { useEffect, useMemo, useRef, useState } from 'react';

/** Pick a small set of colours from a cover image (16x16 sample). Falls back to a dark palette. */
function paletteFromImage(src) {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 16;
          c.height = 16;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          let r = 0;
          let g = 0;
          let b = 0;
          let n = 0;
          let br = 0;
          let bg = 0;
          let bb = 0;
          let bn = 0;
          for (let i = 0; i < data.length; i += 4) {
            const pr = data[i];
            const pg = data[i + 1];
            const pb = data[i + 2];
            if (data[i + 3] < 40) continue;
            const lum = pr * 0.3 + pg * 0.59 + pb * 0.11;
            if (lum > 120) {
              br += pr;
              bg += pg;
              bb += pb;
              bn++;
            } else {
              r += pr;
              g += pg;
              b += pb;
              n++;
            }
          }
          if (!n) {
            n = 1;
            r = 40;
            g = 40;
            b = 40;
          }
          const dark = [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
          const light = bn ? [Math.round(br / bn), Math.round(bg / bn), Math.round(bb / bn)] : [dark[0] + 60, dark[1] + 60, dark[2] + 60];
          resolve({ dark, light });
        } catch {
          resolve(null); // canvas tainted by a cross-origin cover: use the fallback palette
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    } catch {
      resolve(null);
    }
  });
}

function hashPalette(seed) {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return { dark: [28, 22, 32], light: hslToRgb(hue, 62, 46) };
}
function hslToRgb(h, s, l) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round((l / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))) * 255);
  };
  return [f(0), f(8), f(4)];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/**
 * Spotify-Canvas-style full-screen loop for Now Playing.
 * - A real short clip plays when the track has one (track.canvasUrl, silent, looped, 9:16 cover).
 * - Otherwise: slow zoom / pan over the cover with a dark animated gradient taken from the cover colours.
 * Light on battery: only the cover image is drawn (no WebGL, no extra network); animations pause when the
 * music is paused or the screen is hidden, and respect prefers-reduced-motion.
 */
export default function Canvas({ track, playing, enabled = true }) {
  const art = (track && (track.scArtwork || track.artwork)) || '';
  const [pal, setPal] = useState(null);
  const [clipFailed, setClipFailed] = useState(false);
  const videoRef = useRef(null);
  const hasClip = !!(track && track.canvasUrl) && !clipFailed;
  const seed = `${track?.artist || ''}|${track?.title || ''}`;

  useEffect(() => {
    let alive = true;
    setPal(null);
    setClipFailed(false);
    if (!enabled || !art) return undefined;
    paletteFromImage(art).then((p) => {
      if (alive && p) setPal(p);
    });
    return () => {
      alive = false;
    };
  }, [art, enabled, seed]);

  // Keep the clip light: play only while music plays; pause when the tab is hidden.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return undefined;
    const sync = () => {
      try {
        v.muted = true;
        if (playing && !document.hidden) v.play().catch(() => {});
        else v.pause();
      } catch {
        /* ignore */
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [playing, hasClip]);

  const style = useMemo(() => {
    if (hasClip) return null;
    const base = pal || hashPalette(seed);
    const c1 = base.light;
    const c2 = base.dark;
    return {
      '--cv-a': rgb(c1, 0.85),
      '--cv-b': rgb(c2, 1),
      '--cv-c': rgb(c1.map((x) => Math.round(x * 0.55)), 0.9),
    };
  }, [pal, seed, hasClip]);

  if (!enabled) return null;

  return (
    <div className={`canvas-loop ${playing ? 'is-playing' : 'is-paused'} ${hasClip ? 'has-clip' : ''}`} style={style || undefined} aria-hidden="true">
      {hasClip ? (
        <video
          ref={videoRef}
          className="canvas-video"
          src={track.canvasUrl}
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          onError={() => setClipFailed(true)}
        />
      ) : (
        <>
          <div className="canvas-grad" />
          {art ? <img key={art} className="canvas-cover" src={art} alt="" draggable="false" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
          <div className="canvas-shade" />
        </>
      )}
    </div>
  );
}
