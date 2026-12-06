/*
 * Visualisation : oscilloscope (synchronisé sur le passage par zéro) et spectre
 * en échelle logarithmique avec repères d'octaves.
 */
import { midiToFreq, noteName } from './music.js';

/* ---------- boucle d'animation partagée ---------- */

const frameFns = new Set();
function tick(t) {
  frameFns.forEach((fn) => fn(t));
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/** Appelle fn à chaque frame tant que l'élément est visible à l'écran. */
export function onFrame(el, fn) {
  const wrapped = (t) => {
    if (el.offsetParent !== null) fn(t);
  };
  frameFns.add(wrapped);
  return () => frameFns.delete(wrapped);
}

/* ---------- canvas haute densité ---------- */

export function setupCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: r.width, h: r.height };
  };
  return { ctx, fit };
}

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ---------- Scope ---------- */

export class Scope {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} o
   * @param {() => Float32Array} o.wave       échantillons temporels (-1..1)
   * @param {() => Float32Array} o.spectrum   magnitudes en dB
   * @param {() => number} o.sampleRate
   * @param {() => number|null} [o.freq]      fréquence courante (zoom + repère)
   */
  constructor(canvas, o) {
    this.o = o;
    this.mode = 'wave';
    const { ctx, fit } = setupCanvas(canvas);
    this.ctx = ctx;
    this.fit = fit;
    onFrame(canvas, () => this.draw());
  }

  draw() {
    const { w, h } = this.fit();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    if (this.mode === 'wave') this.drawWave(ctx, w, h);
    else this.drawSpectrum(ctx, w, h);
  }

  drawWave(ctx, w, h) {
    const data = this.o.wave();
    const n = data.length;
    const mid = h / 2;

    ctx.strokeStyle = cssVar('--grid');
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const x = Math.round((w * i) / 8) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.moveTo(0, Math.round(mid) + 0.5);
    ctx.lineTo(w, Math.round(mid) + 0.5);
    ctx.stroke();

    // trigger : premier front montant, pour une image stable
    let start = 0;
    for (let i = 1; i < n / 2; i++) {
      if (data[i - 1] < 0 && data[i] >= 0) {
        start = i;
        break;
      }
    }
    const f = this.o.freq?.();
    let span = n - start;
    if (f) span = Math.min(span, Math.max(48, Math.round((3 * this.o.sampleRate()) / f)));
    else span = Math.min(span, 1024);

    let peak = 0;
    for (let i = 0; i < span; i++) peak = Math.max(peak, Math.abs(data[start + i]));
    const gain = peak > 0.001 ? Math.min(40, 0.85 / peak) : 1; // auto-gain d'affichage

    ctx.strokeStyle = cssVar('--accent');
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.shadowColor = cssVar('--accent');
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = 0; i < span; i++) {
      const x = (i / (span - 1)) * w;
      const y = mid - data[start + i] * gain * mid;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  drawSpectrum(ctx, w, h) {
    const db = this.o.spectrum();
    const sr = this.o.sampleRate();
    const binHz = sr / 2 / db.length;
    const fMin = 30;
    const fMax = 8000;
    const lMin = Math.log(fMin);
    const lRange = Math.log(fMax) - lMin;
    const xOf = (f) => ((Math.log(f) - lMin) / lRange) * w;
    const dbMin = -110;
    const dbMax = -10;
    const yOf = (v) => h - ((Math.max(dbMin, Math.min(dbMax, v)) - dbMin) / (dbMax - dbMin)) * (h - 14);

    // repères : chaque Do
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = cssVar('--muted');
    ctx.strokeStyle = cssVar('--grid');
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let midi = 24; midi <= 108; midi += 12) {
      const x = Math.round(xOf(midiToFreq(midi))) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.fillText(noteName(midi), x + 3, 11);
    }
    ctx.stroke();

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, cssVar('--accent'));
    grad.addColorStop(1, 'transparent');

    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x++) {
      const f0 = Math.exp(lMin + (x / w) * lRange);
      const f1 = Math.exp(lMin + ((x + 1) / w) * lRange);
      const b0 = Math.floor(f0 / binHz);
      const b1 = Math.max(b0, Math.floor(f1 / binHz));
      let v = -Infinity;
      for (let b = b0; b <= b1 && b < db.length; b++) v = Math.max(v, db[b]);
      ctx.lineTo(x, yOf(v));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = cssVar('--accent');
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const f = this.o.freq?.();
    if (f && f > fMin && f < fMax) {
      const x = xOf(f);
      ctx.strokeStyle = cssVar('--good');
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x, 14);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

/* ---------- spectrogramme défilant ---------- */

const STOPS = [[10, 12, 16], [40, 28, 14], [120, 78, 30], [232, 182, 92], [255, 243, 214]];
const LUT = new Uint8ClampedArray(256 * 3);
for (let i = 0; i < 256; i++) {
  const t = (i / 255) * (STOPS.length - 1);
  const k = Math.min(STOPS.length - 2, Math.floor(t));
  const f = t - k;
  for (let c = 0; c < 3; c++) LUT[i * 3 + c] = STOPS[k][c] + (STOPS[k + 1][c] - STOPS[k][c]) * f;
}

export class Spectrogram {
  /** @param {() => Float32Array} spectrum magnitudes dB · @param {() => number} sampleRate */
  constructor(canvas, spectrum, sampleRate, { fMin = 30, fMax = 16000, dbMin = -105, dbMax = -25 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    Object.assign(this, { spectrum, sampleRate, fMin, fMax, dbMin, dbMax });
    onFrame(canvas, () => this.draw());
  }

  draw() {
    const c = this.canvas;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(r.width * dpr);
    const H = Math.round(r.height * dpr);
    const ctx = this.ctx;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      ctx.fillStyle = '#0a0c10';
      ctx.fillRect(0, 0, W, H);
    }
    const step = Math.max(1, Math.round(dpr * 1.5));
    const labelW = Math.round(34 * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(c, labelW + step, 0, W - labelW - step, H, labelW, 0, W - labelW - step, H);

    const db = this.spectrum();
    const binHz = this.sampleRate() / 2 / db.length;
    const lMin = Math.log(this.fMin);
    const lRange = Math.log(this.fMax) - lMin;
    const img = ctx.createImageData(step, H);
    for (let y = 0; y < H; y++) {
      const f0 = Math.exp(lMin + (1 - (y + 1) / H) * lRange);
      const f1 = Math.exp(lMin + (1 - y / H) * lRange);
      let v = -Infinity;
      for (let b = Math.floor(f0 / binHz); b <= Math.floor(f1 / binHz) && b < db.length; b++) v = Math.max(v, db[b]);
      const n = Math.max(0, Math.min(1, (v - this.dbMin) / (this.dbMax - this.dbMin)));
      const li = Math.round(n * 255) * 3;
      for (let x = 0; x < step; x++) {
        const o = (y * step + x) * 4;
        img.data[o] = LUT[li];
        img.data[o + 1] = LUT[li + 1];
        img.data[o + 2] = LUT[li + 2];
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, W - step, 0);

    // échelle des fréquences
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, labelW, H);
    ctx.fillStyle = cssVar('--muted');
    ctx.font = `${10 * dpr}px ui-monospace, monospace`;
    for (const f of [50, 100, 250, 500, 1000, 2500, 5000, 10000]) {
      const y = (1 - (Math.log(f) - lMin) / lRange) * H;
      ctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), 3 * dpr, y + 3 * dpr);
    }
  }
}
