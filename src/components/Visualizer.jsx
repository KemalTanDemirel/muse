import React, { useEffect, useRef } from 'react';
import { useSettings } from '../context/SettingsContext';
import { usePlayer } from '../context/PlayerContext';

/**
 * Full-width ambient audio visualizer overlay.
 * Uses the Web Audio AnalyserNode exposed by PlayerContext (falls back to
 * captureStream when EQ is off). Purely decorative; pointer-events: none.
 */
export default function Visualizer() {
  const { settings } = useSettings();
  const { getAnalyser, isPlaying, currentTrack } = usePlayer();
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    if (!settings.visualizerEnabled) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const style = settings.visualizerStyle;
    let analyser = null;
    let freq = null;
    let wave = null;
    let lastTry = 0;
    let smoothed = new Float32Array(64);

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = 150;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const getAccent = () => {
      try {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim();
        return v || '#1ed760';
      } catch {
        return '#1ed760';
      }
    };

    const draw = (now) => {
      rafRef.current = requestAnimationFrame(draw);
      const w = window.innerWidth;
      const h = 150;
      ctx.clearRect(0, 0, w, h);

      if (!analyser && now - lastTry > 600) {
        lastTry = now;
        try {
          const a = getAnalyser?.();
          if (a && a.frequencyBinCount) {
            analyser = a;
            freq = new Uint8Array(analyser.frequencyBinCount);
            wave = new Uint8Array(analyser.fftSize);
          }
        } catch {}
      }

      const accent = getAccent();
      if (style === 'wave') {
        ctx.beginPath();
        if (analyser && wave) {
          analyser.getByteTimeDomainData(wave);
          const step = Math.max(1, Math.floor(wave.length / 256));
          for (let i = 0, x = 0; i < wave.length; i += step, x++) {
            const px = (x / (wave.length / step)) * w;
            const amp = (wave[i] - 128) / 128;
            const py = h * 0.5 + amp * h * 0.42;
            if (x === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        } else {
          ctx.moveTo(0, h * 0.5);
          ctx.lineTo(w, h * 0.5);
        }
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, 'rgba(30, 215, 96, 0.0)');
        grad.addColorStop(0.5, accent);
        grad.addColorStop(1, 'rgba(30, 215, 96, 0.0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.9;
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }

      const bars = 64;
      if (smoothed.length !== bars) smoothed = new Float32Array(bars);
      if (analyser && freq) analyser.getByteFrequencyData(freq);
      const gap = 3;
      const barWidth = Math.max(2, (w - gap * (bars - 1)) / bars);
      for (let i = 0; i < bars; i++) {
        let target = 0;
        if (analyser && freq) {
          // Skip the very lowest bins, spread log-ish over the useful range
          const start = Math.floor(Math.pow(i / bars, 1.7) * (freq.length * 0.72)) + 1;
          const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / bars, 1.7) * (freq.length * 0.72)) + 1);
          let sum = 0;
          let n = 0;
          for (let k = start; k < end && k < freq.length; k++) { sum += freq[k]; n++; }
          target = n ? (sum / n) / 255 : 0;
          if (!isPlayingRef.current) target *= 0.25;
        }
        smoothed[i] = smoothed[i] * 0.78 + target * 0.22;
        const bh = Math.max(2, smoothed[i] * h * 0.95);
        const x = i * (barWidth + gap);
        const grad = ctx.createLinearGradient(0, h, 0, h - bh);
        grad.addColorStop(0, 'rgba(30, 215, 96, 0.05)');
        grad.addColorStop(0.55, accent);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.85)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.85;
        const r = Math.min(barWidth / 2, 3);
        const y = h - bh;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, barWidth, bh, [r, r, 0, 0]);
        else ctx.rect(x, y, barWidth, bh);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [settings.visualizerEnabled, settings.visualizerStyle, getAnalyser, currentTrack?.id]);

  if (!settings.visualizerEnabled) return null;

  return (
    <div className="visualizer-overlay" aria-hidden="true">
      <canvas ref={canvasRef} className="visualizer-canvas" />
    </div>
  );
}
