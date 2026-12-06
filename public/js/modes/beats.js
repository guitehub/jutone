/*
 * Battements : deux diapasons presque d'accord, et la physique qui va avec.
 */
/* global Tone */
import { master, now } from '../audio.js';
import { INTERVALS, midiToFreq, noteName, solfegeName, fmtCents, onA4Change } from '../music.js';
import { onFrame, setupCanvas, cssVar } from '../scope.js';

const $ = (id) => document.getElementById(id);

// timbre « riche » : sans harmoniques, deux sinus à la quinte ne battent pas
const RICH = [1, 0.55, 0.4, 0.28, 0.2, 0.14, 0.1, 0.07];

let nodes = null;
let playing = false;
let tuning = 'equal';
let state = null;
let phase = 0; // phase accumulée du battement
let lastT = 0;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

function compute() {
  const base = Number($('bt-base').value);
  const iv = INTERVALS[Number($('bt-interval').value)];
  const detune = Number($('bt-detune').value);
  const [p0, q0] = iv.ratio;
  const g = gcd(p0, q0);
  const p = p0 / g;
  const q = q0 / g;
  const f1 = midiToFreq(base);
  const ideal = tuning === 'equal' ? f1 * 2 ** (iv.semis / 12) : (f1 * p) / q;
  const f2 = ideal * 2 ** (detune / 1200);
  const beat = Math.abs(q * f2 - p * f1);
  const devCents = 1200 * Math.log2(f2 / ((f1 * p) / q));
  return { base, iv, p, q, f1, f2, beat, devCents, detune };
}

function ensureNodes() {
  if (nodes) return;
  const mk = (pan) => {
    const g = new Tone.Gain(0).connect(master);
    const panner = new Tone.Panner(pan).connect(g);
    const osc = new Tone.Oscillator({ frequency: 220, type: 'sine' }).connect(panner).start();
    return { osc, panner, g };
  };
  nodes = [mk(0), mk(0)];
}

function apply() {
  state = compute();
  const { iv, p, q, f1, f2, beat, devCents, detune } = state;

  if (nodes) {
    const unison = iv.semis === 0;
    nodes.forEach(({ osc }, i) => {
      if (unison) { if (osc.type !== 'sine') osc.type = 'sine'; } else if (osc.type !== 'custom') osc.partials = RICH;
      osc.frequency.rampTo(i ? f2 : f1, 0.05);
    });
    const bin = $('bt-binaural').checked;
    nodes[0].panner.pan.rampTo(bin ? -1 : 0, 0.1);
    nodes[1].panner.pan.rampTo(bin ? 1 : 0, 0.1);
  }

  $('bt-detune-label').textContent = fmtCents(detune) + ' ¢';
  $('bt-f1').textContent = `${f1.toFixed(2)} Hz · ${noteName(state.base)}`;
  $('bt-f2').textContent = `${f2.toFixed(2)} Hz · ${noteName(state.base + iv.semis)}`;
  $('bt-beat').textContent = beat < 0.005 ? 'aucun' : beat.toFixed(2) + ' /s';
  $('bt-dev').textContent = fmtCents(devCents) + ' ¢';
  $('bt-caption').textContent = iv.semis === 0
    ? 'unisson : le volume ondule à |f₂ − f₁|'
    : `harmoniques qui se rencontrent : ${q}×f₂ ≈ ${p}×f₁ ≈ ${(p * f1).toFixed(1)} Hz`;
}

function toggle() {
  ensureNodes();
  playing = !playing;
  apply();
  phase = 0;
  const t = now();
  nodes.forEach(({ g, osc }) => {
    g.gain.cancelScheduledValues(t);
    if (playing) osc.restart(t); // redémarrés ensemble, donc en phase : le dessin colle au son
    g.gain.rampTo(playing ? 0.32 : 0, playing ? 0.05 : 0.15);
  });
  $('bt-play').setAttribute('aria-pressed', playing);
  $('bt-play').textContent = playing ? '■ Arrêter' : '▶ Écouter';
}

/* ---------- dessin ---------- */

let cv;
function draw(t) {
  const dt = lastT ? (t - lastT) / 1000 : 0;
  lastT = t;
  if (!state) return;
  phase += Math.PI * state.beat * dt;

  const { w, h } = cv.fit();
  const ctx = cv.ctx;
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  const amp = mid - 10;
  const win = 2; // secondes affichées, « maintenant » à droite
  const env = (x) => Math.abs(Math.cos(phase - Math.PI * state.beat * win * (1 - x / w)));

  ctx.strokeStyle = cssVar('--grid');
  ctx.beginPath();
  for (let s = 0; s <= 4; s++) {
    const x = Math.round((s / 4) * w) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  ctx.stroke();
  ctx.fillStyle = cssVar('--muted');
  ctx.font = '10px ui-monospace, monospace';
  ['−2 s', '−1.5', '−1', '−0.5', 'maintenant'].forEach((l, i) => ctx.fillText(l, Math.min(w - 64, (i / 4) * w + 4), h - 4));

  // « fausse » onde porteuse dense, modulée par l'enveloppe exacte
  const accent = cssVar('--accent');
  ctx.strokeStyle = accent + (playing ? 'aa' : '44');
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < w; x += 2) {
    const e = env(x) * amp * (x % 4 === 0 ? 1 : -1);
    ctx.moveTo(x, mid);
    ctx.lineTo(x, mid - e);
  }
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  for (const sign of [1, -1]) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const y = mid - sign * env(x) * amp;
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  const e = playing ? env(w) : 0;
  const pulse = $('bt-pulse');
  pulse.style.opacity = 0.15 + 0.85 * e;
  pulse.style.transform = `scale(${0.6 + 0.4 * e})`;
}

/* ---------- init ---------- */

function init() {
  const base = $('bt-base');
  for (let m = 45; m <= 72; m++) base.add(new Option(`${noteName(m)} · ${solfegeName(m)}`, m));
  base.value = 57;
  const ivSel = $('bt-interval');
  INTERVALS.forEach((iv, i) => ivSel.add(new Option(`${iv.name} (${iv.ratio[0]}/${iv.ratio[1]})`, i)));
  $('bt-detune').value = 8;

  ['bt-base', 'bt-interval', 'bt-binaural'].forEach((id) => $(id).addEventListener('change', apply));
  $('bt-detune').addEventListener('input', apply);
  $('bt-detune').addEventListener('dblclick', (e) => { e.target.value = 0; apply(); });
  $('bt-tuning').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    tuning = b.dataset.tuning;
    $('bt-tuning').querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === b));
    apply();
  });
  $('bt-play').addEventListener('click', toggle);
  onA4Change(apply);

  cv = setupCanvas($('bt-canvas'));
  onFrame($('bt-canvas'), draw);
  apply();
}

export default {
  init,
  deactivate() { if (playing) toggle(); },
  keydown(e) { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); toggle(); } },
};
