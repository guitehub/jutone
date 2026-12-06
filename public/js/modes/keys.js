/*
 * Clavier : synthé polyphonique jouable à la souris, au doigt (multi-touch, glissando)
 * ou au clavier d'ordinateur, avec reconnaissance d'accords et mini-enregistreur.
 */
/* global Tone */
import { master, PRESETS, now } from '../audio.js';
import { midiToFreq, noteName, detectChord, NOTE_NAMES } from '../music.js';

const $ = (id) => document.getElementById(id);

// décalage en demi-tons par touche physique (event.code : indépendant de la disposition)
const KEYMAP = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9,
  KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18,
};
const AZERTY = { KeyA: 'Q', KeyW: 'Z', Semicolon: 'M', Quote: 'Ù', BracketRight: '$' };
const QWERTY = { Semicolon: ';', Quote: "'", BracketRight: ']' };
let labels = {}; // code → caractère affiché

let synth = null;
let reverb = null;
let octave = 3;
let sustain = false;
let presetName = localStorage.getItem('jutone.kb.preset') || 'piano';

const sounding = new Map(); // midi → fréquence jouée (pour relâcher la bonne même si le La change)
const held = new Set(); // touches physiquement enfoncées
const sustained = new Set(); // relâchées mais tenues par la pédale
const pointerNotes = new Map(); // pointerId → midi
const keyNotes = new Map(); // event.code → midi (l'octave peut changer pendant qu'on tient la touche)

let recording = false;
let recStart = 0;
let take = [];
let replayTimers = [];

/* ---------- son ---------- */

function ensureAudio() {
  if (synth) return;
  reverb = new Tone.Reverb({ decay: 3.2, preDelay: 0.02, wet: Number($('kb-reverb').value) }).connect(master);
  loadPreset(presetName);
}

function loadPreset(name) {
  presetName = name;
  localStorage.setItem('jutone.kb.preset', name);
  if (!reverb) return;
  if (synth) { synth.releaseAll(); synth.dispose(); }
  synth = PRESETS[name].make();
  synth.maxPolyphony = 24;
  synth.connect(reverb);
  sounding.clear();
}

function noteOn(midi, velocity = 0.8, fromReplay = false) {
  ensureAudio();
  if (sounding.has(midi)) synth.triggerRelease(sounding.get(midi), now());
  const f = midiToFreq(midi);
  synth.triggerAttack(f, now(), velocity);
  sounding.set(midi, f);
  held.add(midi);
  sustained.delete(midi);
  if (recording && !fromReplay) take.push({ t: performance.now() - recStart, on: true, midi, velocity });
  renderNotes();
}

function noteOff(midi, fromReplay = false) {
  held.delete(midi);
  if (recording && !fromReplay) take.push({ t: performance.now() - recStart, on: false, midi });
  if (sustain) sustained.add(midi);
  else release(midi);
  renderNotes();
}

function release(midi) {
  if (!sounding.has(midi)) return;
  synth.triggerRelease(sounding.get(midi), now());
  sounding.delete(midi);
}

function setSustain(on) {
  sustain = on;
  $('kb-sustain').setAttribute('aria-pressed', on);
  if (!on) {
    sustained.forEach((m) => !held.has(m) && release(m));
    sustained.clear();
    renderNotes();
  }
}

/* ---------- affichage ---------- */

function renderNotes() {
  const active = [...new Set([...held, ...sustained])].sort((a, b) => a - b);
  document.querySelectorAll('#piano .key').forEach((k) => k.classList.toggle('down', held.has(Number(k.dataset.midi))));
  const chord = detectChord(active);
  $('kb-chord').textContent = chord ? chord.symbol : '—';
  $('kb-chord-label').textContent = chord ? chord.label : "Joue plusieurs notes : l'accord s'affiche ici.";
  $('kb-notes').textContent = active.map(noteName).join('  ');
}

function buildPiano() {
  const piano = $('piano');
  piano.innerHTML = '';
  const base = (octave + 1) * 12;
  const whites = [];
  for (let i = 0; i <= 24; i++) if (!NOTE_NAMES[i % 12].includes('♯')) whites.push(i);
  const ww = 100 / whites.length;
  const codeFor = Object.fromEntries(Object.entries(KEYMAP).map(([c, o]) => [o, c]));

  let wi = 0;
  for (let i = 0; i <= 24; i++) {
    const midi = base + i;
    const black = NOTE_NAMES[i % 12].includes('♯');
    const k = document.createElement('div');
    k.className = 'key ' + (black ? 'black' : 'white');
    k.dataset.midi = midi;
    const code = codeFor[i];
    const isC = i % 12 === 0;
    k.innerHTML = `${code ? `<kbd>${labels[code] ?? ''}</kbd>` : ''}${isC ? `<span class="lbl">${noteName(midi)}</span>` : ''}`;
    if (black) {
      k.style.left = `calc(${wi * ww}% - ${ww * 0.32}%)`;
      k.style.width = ww * 0.64 + '%';
    } else wi++;
    piano.appendChild(k);
  }
  $('kb-oct').textContent = octave;
  renderNotes();
}

function changeOctave(d) {
  octave = Math.min(6, Math.max(1, octave + d));
  buildPiano();
}

/* ---------- pointeur (souris, doigts, glissando) ---------- */

function keyAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest('.key');
  return el && el.parentElement === $('piano') ? el : null;
}

function velocityFor(el, y) {
  const r = el.getBoundingClientRect();
  return 0.35 + 0.65 * Math.min(1, Math.max(0, (y - r.top) / r.height)); // plus bas = plus fort
}

function bindPointer() {
  const piano = $('piano');
  piano.addEventListener('pointerdown', (e) => {
    const k = keyAt(e.clientX, e.clientY);
    if (!k) return;
    piano.setPointerCapture(e.pointerId);
    const midi = Number(k.dataset.midi);
    pointerNotes.set(e.pointerId, midi);
    noteOn(midi, velocityFor(k, e.clientY));
  });
  piano.addEventListener('pointermove', (e) => {
    if (!pointerNotes.has(e.pointerId)) return;
    const k = keyAt(e.clientX, e.clientY);
    const prev = pointerNotes.get(e.pointerId);
    const midi = k ? Number(k.dataset.midi) : null;
    if (midi === prev) return;
    if (prev !== null) noteOff(prev);
    if (midi !== null) noteOn(midi, velocityFor(k, e.clientY));
    pointerNotes.set(e.pointerId, midi);
  });
  const end = (e) => {
    if (!pointerNotes.has(e.pointerId)) return;
    const midi = pointerNotes.get(e.pointerId);
    pointerNotes.delete(e.pointerId);
    if (midi !== null) noteOff(midi);
  };
  piano.addEventListener('pointerup', end);
  piano.addEventListener('pointercancel', end);
}

/* ---------- enregistreur ---------- */

function stopReplay() {
  replayTimers.forEach(clearTimeout);
  replayTimers = [];
  [...held].forEach((m) => noteOff(m, true));
}

function toggleRec() {
  stopReplay();
  recording = !recording;
  $('kb-rec').setAttribute('aria-pressed', recording);
  $('kb-rec').textContent = recording ? '■ Stop' : '● Enregistrer';
  if (recording) {
    take = [];
    recStart = performance.now();
  } else {
    [...held].forEach((m) => take.push({ t: performance.now() - recStart, on: false, midi: m }));
    $('kb-replay').disabled = take.length === 0;
  }
}

function replay() {
  if (recording) toggleRec();
  stopReplay();
  ensureAudio();
  const first = take[0]?.t ?? 0;
  take.forEach((ev) => {
    replayTimers.push(setTimeout(() => (ev.on ? noteOn(ev.midi, ev.velocity, true) : noteOff(ev.midi, true)), ev.t - first));
  });
}

/* ---------- disposition du clavier ---------- */

async function detectLayout() {
  const fallback = (navigator.language || '').startsWith('fr') ? AZERTY : QWERTY;
  try {
    const map = await navigator.keyboard?.getLayoutMap?.();
    if (map?.size) {
      labels = Object.fromEntries(Object.keys(KEYMAP).map((c) => [c, (map.get(c) || fallback[c] || c.replace('Key', '')).toUpperCase()]));
      return;
    }
  } catch { /* pas d'API Keyboard (Firefox, Safari) */ }
  labels = Object.fromEntries(Object.keys(KEYMAP).map((c) => [c, fallback[c] ?? c.replace('Key', '')]));
}

function renderHint() {
  const w = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'];
  const b = ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU', 'KeyO', 'KeyP'];
  $('kb-hint-white').textContent = w.map((c) => labels[c]).join(' ');
  $('kb-hint-black').textContent = b.map((c) => labels[c]).join(' ');
}

/* ---------- init ---------- */

async function init() {
  const sel = $('kb-preset');
  sel.innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('');
  sel.value = presetName;
  sel.addEventListener('change', () => { ensureAudio(); loadPreset(sel.value); });
  $('kb-reverb').addEventListener('input', (e) => reverb && reverb.wet.rampTo(Number(e.target.value), 0.1));
  $('kb-oct-down').addEventListener('click', () => changeOctave(-1));
  $('kb-oct-up').addEventListener('click', () => changeOctave(1));
  $('kb-sustain').addEventListener('click', () => setSustain(!sustain));
  $('kb-rec').addEventListener('click', toggleRec);
  $('kb-replay').addEventListener('click', replay);
  bindPointer();
  buildPiano();
  await detectLayout();
  buildPiano();
  renderHint();
}

export default {
  init,
  deactivate() {
    stopReplay();
    if (recording) toggleRec();
    setSustain(false);
    keyNotes.clear();
    [...held].forEach((m) => noteOff(m));
  },
  keydown(e) {
    if (e.repeat) { if (e.code in KEYMAP || e.code === 'Space') e.preventDefault(); return; }
    if (e.code === 'ArrowLeft') return changeOctave(-1);
    if (e.code === 'ArrowRight') return changeOctave(1);
    if (e.code === 'Space') { e.preventDefault(); return setSustain(true); }
    if (e.code in KEYMAP) {
      e.preventDefault();
      const midi = (octave + 1) * 12 + KEYMAP[e.code];
      keyNotes.set(e.code, midi);
      noteOn(midi);
    }
  },
  keyup(e) {
    if (e.code === 'Space') return setSustain(false);
    if (keyNotes.has(e.code)) {
      noteOff(keyNotes.get(e.code));
      keyNotes.delete(e.code);
    }
  },
};
