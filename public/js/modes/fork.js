/*
 * Diapason : la version 2020, en grand.
 * Un oscillateur, mais sans clic (fondu), avec glissando, timbres, harmoniques,
 * et enfin le TODO de l'époque : « highlight le bouton de note ».
 */
/* global Tone */
import { master, waveform, fft, sampleRate, now } from '../audio.js';
import {
  midiToFreq, nearestNote, parseNote, NOTE_NAMES, SOLFEGE, clamp, fmtHz, fmtCents, onA4Change,
} from '../music.js';
import { Scope } from '../scope.js';

const $ = (id) => document.getElementById(id);
const F_MIN = 20;
const F_MAX = 2000;

let osc, gain;
let freq = 261.63;
let playing = false;
let octave = 4;
let wave = 'sine';
const partials = [1, 0, 0.5, 0, 0.3, 0, 0.2, 0];

const posToFreq = (p) => F_MIN * (F_MAX / F_MIN) ** (p / 1000);
const freqToPos = (f) => (1000 * Math.log(f / F_MIN)) / Math.log(F_MAX / F_MIN);

function ensureNodes() {
  if (osc) return;
  gain = new Tone.Gain(0).connect(master);
  osc = new Tone.Oscillator({ frequency: freq, type: wave }).connect(gain);
  if (wave === 'custom') osc.partials = partials;
  osc.start();
}

/* ---------- lecture ---------- */

export function play() {
  ensureNodes();
  gain.gain.cancelScheduledValues(now());
  gain.gain.rampTo(0.5, 0.03); // fondu d'entrée : plus de « clic » (le TODO fadeOut de 2020)
  playing = true;
  $('fork-play').setAttribute('aria-pressed', 'true');
}

export function stop() {
  if (!gain) return;
  gain.gain.cancelScheduledValues(now());
  gain.gain.rampTo(0, 0.12);
  playing = false;
  $('fork-play').setAttribute('aria-pressed', 'false');
}

const toggle = () => (playing ? stop() : play());

/* ---------- fréquence ---------- */

export function setFreq(f, { glide = $('fork-glide').checked } = {}) {
  if (!Number.isFinite(f)) return;
  freq = clamp(f, F_MIN, F_MAX);
  if (osc) osc.frequency.rampTo(freq, glide ? Number($('fork-glide-time').value) : 0.015);
  render();
}

const nudge = (cents) => setFreq(freq * 2 ** (cents / 1200));

let lastNote = null; // note affichée avant un changement de La

function render() {
  const n = nearestNote(freq);
  lastNote = n;
  const inTune = Math.abs(n.cents) < 2;
  $('fork-freq').textContent = fmtHz(freq);
  $('fork-note').textContent = n.name;
  $('fork-solfege').textContent = n.solfege;
  $('fork-cents').textContent = fmtCents(n.cents) + ' ¢';
  $('fork-cents').classList.toggle('in-tune', inTune);
  const needle = $('fork-needle');
  needle.style.left = 50 + n.cents + '%';
  needle.classList.toggle('in-tune', inTune);

  const range = $('fork-range');
  if (document.activeElement !== range) range.value = freqToPos(freq);
  const input = $('fork-input');
  if (document.activeElement !== input) input.value = freq.toFixed(2);

  $('fork-notes').querySelectorAll('button').forEach((b) => {
    const midi = Number(b.dataset.midi);
    b.classList.toggle('active', midi === n.midi && inTune);
    b.classList.toggle('near', midi === n.midi && !inTune);
  });
  $('fork-rip').hidden = freq <= 1000;
}

/* ---------- boutons de notes ---------- */

function buildNotes() {
  const box = $('fork-notes');
  box.innerHTML = '';
  for (let i = 0; i <= 12; i++) {
    const midi = (octave + 1) * 12 + i;
    const b = document.createElement('button');
    b.dataset.midi = midi;
    b.className = NOTE_NAMES[i % 12].includes('♯') ? 'sharp' : '';
    b.innerHTML = `${NOTE_NAMES[i % 12]}${i === 12 ? octave + 1 : ''}<small>${SOLFEGE[i % 12]}</small>`;
    b.addEventListener('click', () => {
      setFreq(midiToFreq(midi));
      if (!playing) play();
    });
    box.appendChild(b);
  }
  $('fork-oct').textContent = octave;
  render();
}

/* ---------- harmoniques (tirettes façon orgue) ---------- */

function buildDrawbars() {
  const box = $('fork-drawbars');
  box.innerHTML = '';
  partials.forEach((v, i) => {
    const el = document.createElement('div');
    el.className = 'drawbar';
    el.innerHTML = `<div class="bar" role="slider" aria-label="Harmonique ${i + 1}" tabindex="0"><div class="fill"></div></div><span>${i + 1}</span>`;
    const bar = el.querySelector('.bar');
    const fill = el.querySelector('.fill');
    const show = () => (fill.style.height = partials[i] * 100 + '%');
    const set = (e) => {
      const r = bar.getBoundingClientRect();
      partials[i] = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      if (i === 0 && partials.every((p) => p === 0)) partials[0] = 0.01;
      show();
      if (osc) osc.partials = partials;
    };
    bar.addEventListener('pointerdown', (e) => {
      bar.setPointerCapture(e.pointerId);
      set(e);
    });
    bar.addEventListener('pointermove', (e) => bar.hasPointerCapture(e.pointerId) && set(e));
    bar.addEventListener('keydown', (e) => {
      const d = { ArrowUp: 0.05, ArrowDown: -0.05 }[e.key];
      if (!d) return;
      e.preventDefault();
      partials[i] = clamp(partials[i] + d, 0, 1);
      show();
      if (osc) osc.partials = partials;
    });
    show();
    box.appendChild(el);
  });
}

function setWave(w) {
  wave = w;
  $('fork-wave').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.dataset.wave === w));
  $('fork-drawbars').hidden = w !== 'custom';
  if (!osc) return;
  if (w === 'custom') osc.partials = partials;
  else osc.type = w;
}

/* ---------- init ---------- */

function init() {
  buildNotes();
  buildDrawbars();

  $('fork-play').addEventListener('click', toggle);

  const range = $('fork-range');
  range.addEventListener('input', () => setFreq(posToFreq(Number(range.value)), { glide: false }));
  $('fork-input').addEventListener('change', (e) => setFreq(Number(e.target.value)));
  $('fork-note-input').addEventListener('change', (e) => {
    const midi = parseNote(e.target.value);
    e.target.classList.toggle('invalid', midi === null);
    if (midi !== null) setFreq(midiToFreq(midi));
  });

  $('fork-glide-time').addEventListener('input', (e) => {
    $('fork-glide-label').textContent = Number(e.target.value).toFixed(2) + ' s';
  });

  $('fork-nudges').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('snap' in b.dataset) setFreq(nearestNote(freq).target);
    else nudge(Number(b.dataset.cents));
  });

  $('fork-oct-down').addEventListener('click', () => { octave = Math.max(1, octave - 1); buildNotes(); });
  $('fork-oct-up').addEventListener('click', () => { octave = Math.min(6, octave + 1); buildNotes(); });

  $('fork-wave').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setWave(b.dataset.wave);
  });

  // glisser verticalement / molette sur l'affichage = réglage fin
  const ro = $('fork-readout');
  let lastY = null;
  ro.addEventListener('pointerdown', (e) => {
    ro.setPointerCapture(e.pointerId);
    lastY = e.clientY;
  });
  ro.addEventListener('pointermove', (e) => {
    if (lastY === null) return;
    nudge((lastY - e.clientY) * (e.shiftKey ? 0.5 : 4));
    lastY = e.clientY;
  });
  ro.addEventListener('pointerup', () => (lastY = null));
  ro.addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = e.deltaY || e.deltaX;
    nudge(-Math.sign(d) * (e.shiftKey ? 1 : 10));
  }, { passive: false });
  ro.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 10, ArrowDown: -10, PageUp: 100, PageDown: -100 }[e.key];
    if (d) { e.preventDefault(); nudge(e.shiftKey ? Math.sign(d) : d); }
  });

  // si le La de référence change et qu'on est sur une note, la note suit
  onA4Change(() => {
    if (Math.abs(lastNote.cents) < 1) setFreq(midiToFreq(lastNote.midi), { glide: true });
    else render();
  });

  const scope = new Scope($('fork-scope'), {
    wave: () => waveform.getValue(),
    spectrum: () => fft.getValue(),
    sampleRate,
    freq: () => (playing ? freq : null),
  });
  $('fork-scope-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    scope.mode = b.dataset.mode;
    $('fork-scope-mode').querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === b));
  });

  setFreq(midiToFreq(60), { glide: false });
}

export default {
  init,
  deactivate: stop,
  keydown(e) {
    if (e.code === 'Space' && !e.repeat) { e.preventDefault(); toggle(); }
  },
};
