/*
 * Accordeur : le diapason à l'envers. Il écoute au lieu de chanter.
 */
/* global Tone */
import { master, unlock, rawContext, sampleRate, now } from '../audio.js';
import { nearestNote, parseNote, midiToFreq, noteName, solfegeName, centsBetween, fmtCents, fmtHz, freqToMidi } from '../music.js';
import { yin, rms } from '../pitch.js';
import { onFrame, setupCanvas, cssVar, Scope } from '../scope.js';

const $ = (id) => document.getElementById(id);

const INSTRUMENTS = {
  chromatique: { label: 'Chromatique', strings: [] },
  guitare: { label: 'Guitare (standard)', strings: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  dropd: { label: 'Guitare (drop D)', strings: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  basse: { label: 'Basse 4 cordes', strings: ['E1', 'A1', 'D2', 'G2'], fMin: 35 },
  ukulele: { label: 'Ukulélé', strings: ['G4', 'C4', 'E4', 'A4'] },
  violon: { label: 'Violon', strings: ['G3', 'D4', 'A4', 'E5'] },
  violoncelle: { label: 'Violoncelle', strings: ['C2', 'G2', 'D3', 'A3'], fMin: 50 },
};

let instrument = localStorage.getItem('jutone.tuner.instr') || 'chromatique';
let lockedString = null; // midi de la corde choisie à la main
let stream = null;
let analyser = null;
let buf = new Float32Array(4096);
let frame = 0;

let recent = []; // dernières estimations (filtre médian)
let shownCents = 0;
let current = null; // { freq, midi, cents }
let lastHeard = 0;
let inTuneSince = 0;
const history = new Array(360).fill(null);
const tunedStrings = new Set();

let refSynth = null;

/* ---------- micro ---------- */

async function start() {
  if (stream) return stopMic();
  await unlock();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (err) {
    $('tu-status').textContent = 'Micro refusé ou indisponible (' + err.name + ')';
    return;
  }
  const ctx = rawContext();
  const src = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  buf = new Float32Array(analyser.fftSize);
  src.connect(analyser);
  $('tu-start').textContent = '■ Couper le micro';
  $('tu-start').classList.remove('primary');
  $('tu-status').textContent = 'Joue une note…';
}

function stopMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  analyser = null;
  current = null;
  buf.fill(0);
  $('tu-start').textContent = '🎤 Activer le micro';
  $('tu-start').classList.add('primary');
  $('tu-status').textContent = 'Micro inactif';
  $('tu-gauge').classList.add('idle');
}

/* ---------- analyse ---------- */

function targetFor(freq) {
  const strings = INSTRUMENTS[instrument].strings.map(parseNote);
  if (!strings.length) return nearestNote(freq).midi;
  if (lockedString !== null) return lockedString;
  const m = freqToMidi(freq);
  return strings.reduce((best, s) => (Math.abs(s - m) < Math.abs(best - m) ? s : best), strings[0]);
}

function analyse() {
  if (!analyser) return;
  analyser.getFloatTimeDomainData(buf);
  const level = rms(buf);
  $('tu-level').style.width = Math.min(100, level * 600) + '%';

  if (level < 0.006) return;
  const fMin = INSTRUMENTS[instrument].fMin ?? 60;
  const r = yin(buf, sampleRate(), { fMin });
  if (!r || r.clarity < 0.85) return;

  recent.push(r.freq);
  if (recent.length > 5) recent.shift();
  const freq = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
  // si la note change franchement, on repart de zéro (pas de médiane « collante »)
  if (Math.abs(centsBetween(freq, r.freq)) > 80) recent = [r.freq];

  const midi = targetFor(freq);
  const cents = centsBetween(midiToFreq(midi), freq);
  current = { freq, midi, cents };
  lastHeard = performance.now();
}

function render() {
  if (++frame % 2 === 0) analyse(); // ~30 analyses / s
  const fresh = current && performance.now() - lastHeard < 400;
  const gauge = $('tu-gauge');
  gauge.classList.toggle('idle', !fresh);

  if (fresh) {
    const c = Math.max(-50, Math.min(50, current.cents));
    shownCents += (c - shownCents) * 0.3;
    const ok = Math.abs(current.cents) < 5;
    gauge.classList.toggle('in-tune', ok);
    $('tu-gauge').closest('.card').classList.toggle('in-tune', ok);
    $('tu-note').textContent = noteName(current.midi);
    $('tu-solfege').textContent = solfegeName(current.midi);
    $('tu-freq').textContent = fmtHz(current.freq) + ' Hz';
    $('tu-cents').textContent = fmtCents(current.cents) + ' ¢';

    let status;
    if (ok) {
      inTuneSince ||= performance.now();
      status = 'Juste ✓';
      if (performance.now() - inTuneSince > 900 && INSTRUMENTS[instrument].strings.length) {
        tunedStrings.add(current.midi);
        renderStrings();
      }
    } else {
      inTuneSince = 0;
      status = current.cents < 0 ? 'Trop bas : resserre ↑' : 'Trop haut : détends ↓';
    }
    $('tu-status').textContent = status;
    history.push(current.cents);
  } else {
    shownCents *= 0.92;
    inTuneSince = 0;
    gauge.closest('.card').classList.remove('in-tune');
    gauge.classList.remove('in-tune');
    if (stream) $('tu-status').textContent = 'Joue une note…';
    history.push(null);
  }
  history.shift();
  $('tu-strings').querySelectorAll('button').forEach((b) => {
    const m = Number(b.dataset.midi);
    b.classList.toggle('active', lockedString === m || (lockedString === null && fresh && current.midi === m));
  });
  $('tu-needle').style.transform = `rotate(${(shownCents / 50) * 80}deg)`;
  drawHistory();
}

/* ---------- historique ---------- */

let hist;
function drawHistory() {
  const { w, h } = hist.fit();
  const ctx = hist.ctx;
  ctx.clearRect(0, 0, w, h);
  const y = (c) => h / 2 - (Math.max(-50, Math.min(50, c)) / 50) * (h / 2 - 8);

  ctx.fillStyle = cssVar('--good') + '22';
  ctx.fillRect(0, y(5), w, y(-5) - y(5));
  ctx.strokeStyle = cssVar('--grid');
  ctx.beginPath();
  for (const c of [-25, 25]) { ctx.moveTo(0, y(c)); ctx.lineTo(w, y(c)); }
  ctx.stroke();
  ctx.fillStyle = cssVar('--muted');
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillText('+50 ¢', 6, 12);
  ctx.fillText('−50 ¢', 6, h - 4);

  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  let drawing = false;
  ctx.beginPath();
  history.forEach((c, i) => {
    const x = (i / (history.length - 1)) * w;
    if (c === null) { drawing = false; return; }
    drawing ? ctx.lineTo(x, y(c)) : ctx.moveTo(x, y(c));
    drawing = true;
  });
  ctx.strokeStyle = cssVar('--accent');
  ctx.stroke();
}

/* ---------- cordes ---------- */

function renderStrings() {
  const box = $('tu-strings');
  const strings = INSTRUMENTS[instrument].strings;
  box.innerHTML = '';
  strings.forEach((s) => {
    const midi = parseNote(s);
    const b = document.createElement('button');
    b.textContent = s;
    b.dataset.midi = midi;
    b.title = solfegeName(midi) + ' · cliquer pour viser cette corde et l\'entendre';
    b.classList.toggle('active', lockedString === midi || (lockedString === null && current?.midi === midi));
    b.classList.toggle('done', tunedStrings.has(midi));
    b.addEventListener('click', () => {
      lockedString = lockedString === midi ? null : midi;
      renderStrings();
      if (lockedString !== null) playRef(midi);
    });
    box.appendChild(b);
  });
}

function playRef(midi = current?.midi ?? lockedString ?? 69) {
  if (!refSynth) {
    refSynth = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.01, decay: 2.5, sustain: 0, release: 0.5 },
      volume: -6,
    }).connect(master);
  }
  unlock().then(() => refSynth.triggerAttackRelease(midiToFreq(midi), 2.5, now()));
}

/* ---------- init ---------- */

function init() {
  const sel = $('tu-instrument');
  sel.innerHTML = Object.entries(INSTRUMENTS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = instrument;
  sel.addEventListener('change', () => {
    instrument = sel.value;
    localStorage.setItem('jutone.tuner.instr', instrument);
    lockedString = null;
    tunedStrings.clear();
    renderStrings();
  });
  $('tu-start').addEventListener('click', start);
  $('tu-ref').addEventListener('click', () => playRef());

  // graduations de la jauge
  const ticks = $('tu-ticks');
  for (let c = -50; c <= 50; c += 5) {
    const a = ((c / 50) * 80 - 90) * (Math.PI / 180);
    const major = c % 25 === 0;
    const r1 = 100;
    const r2 = major ? 88 : 94;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', 150 + r1 * Math.cos(a));
    line.setAttribute('y1', 160 + r1 * Math.sin(a));
    line.setAttribute('x2', 150 + r2 * Math.cos(a));
    line.setAttribute('y2', 160 + r2 * Math.sin(a));
    line.setAttribute('class', 'tick' + (major ? ' major' : ''));
    ticks.appendChild(line);
    if (major) {
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', 150 + 76 * Math.cos(a));
      t.setAttribute('y', 164 + 76 * Math.sin(a));
      t.textContent = c > 0 ? '+' + c : c;
      ticks.appendChild(t);
    }
  }
  $('tu-gauge').classList.add('idle');

  hist = setupCanvas($('tu-history'));
  new Scope($('tu-scope'), { wave: () => buf, spectrum: () => buf, sampleRate, freq: () => current?.freq });
  onFrame($('tu-gauge'), render);
  renderStrings();
}

export default { init, deactivate: stopMic };
