import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../lib/store.jsx';
import { cls } from '../lib/utils.js';

/** Animated bar visualizer that reacts to the live audio (Web Audio analyser; gentle motion while paused). */
export default function Visualizer({ height = 54, className = '' }) {
  const { getAnalyser, state } = usePlayer();
  const ref = useRef(null);
  const playing = state.isPlaying && state.mode === 'audio';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const data = new Uint8Array(256);
    const t0 = performance.now();
    let raf = 0;
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cs = getComputedStyle(document.documentElement);
      const c1 = cs.getPropertyValue('--accent').trim() || '#ff8a3d';
      const c2 = cs.getPropertyValue('--accent2').trim() || '#ff4d8d';
      const analyser = getAnalyser();
      let live = false;
      if (analyser && playing) {
        analyser.getByteFrequencyData(data);
        const n = analyser.frequencyBinCount;
        for (let i = 0; i < n; i++) if (data[i] > 4) { live = true; break; }
      }
      const bars = Math.max(24, Math.min(64, Math.floor(w / 9)));
      const gap = 3;
      const bw = (w - gap * (bars - 1)) / bars;
      const t = (performance.now() - t0) / 1000;
      for (let i = 0; i < bars; i++) {
        let v;
        if (live && analyser) {
          const n = analyser.frequencyBinCount;
          const idx = Math.min(n - 1, Math.floor((i / bars) * n * 0.72));
          v = Math.pow(data[idx] / 255, 1.35);
          v = v * 0.92 + 0.05;
        } else {
          v = (Math.sin(t * 1.5 + i * 0.42) * 0.5 + 0.5) * 0.16 + 0.06;
        }
        const bh = Math.max(3, v * h);
        const x = i * (bw + gap);
        const y = h - bh;
        const g = ctx.createLinearGradient(0, h, 0, y);
        g.addColorStop(0, c1);
        g.addColorStop(1, c2);
        ctx.fillStyle = g;
        ctx.globalAlpha = live ? 0.95 : 0.55;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, bw, bh, Math.min(bw / 2, 4));
        else ctx.rect(x, y, bw, bh);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getAnalyser, playing]);

  return <canvas ref={ref} className={cls('viz', className)} style={{ height }} aria-hidden="true" />;
}
