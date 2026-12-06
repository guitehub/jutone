/*
 * Oreille : entraînement auditif (intervalles, accords, notes absolues avec La de référence).
 */
import { master, PRESETS, now, unlock } from '../audio.js';
import { INTERVALS, CHORD_TYPES, NOTE_NAMES, SOLFEGE, midiToFreq } from '../music.js';

const $ = (id) => document.getElementById(id);

const SETS = {
  interval: { easy: [3, 4, 5, 7, 12], hard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  chord: { easy: ['', 'm'], hard: ['', 'm', 'dim', 'aug', 'sus4', '7', 'maj7', 'm7'] },
  note: { easy: [0, 2, 4, 5, 7, 9, 11], hard: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

let mode = 'interval';
let level = 'easy';
let synth = null;
let q = null; // question en cours
let score = 0;
let total = 0;
let streak = 0;
let best = Number(localStorage.getItem('jutone.ear.best') || 0);
let nextTimer = null;

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function ensureSynth() {
  if (!synth) {
    synth = PRESETS.piano.make();
    synth.connect(master);
  }
}

function chordLabel(name) {
  const c = CHORD_TYPES.find((x) => x.name === name);
  return c.label.charAt(0).toUpperCase() + c.label.slice(1);
}

/* ---------- questions ---------- */

function makeQuestion() {
  const set = SETS[mode][level];
  if (mode === 'interval') {
    const semis = rand(set);
    const root = randInt(50, 67);
    return {
      notes: [root, root + semis],
      answer: semis,
      choices: set.map((s) => ({ value: s, label: INTERVALS[s].name })),
      prompt: 'Quel intervalle ?',
      reveal: INTERVALS[semis].name,
    };
  }
  if (mode === 'chord') {
    const name = rand(set);
    const root = randInt(48, 62);
    const iv = CHORD_TYPES.find((c) => c.name === name).iv;
    return {
      notes: iv.map((i) => root + i),
      answer: name,
      choices: set.map((n) => ({ value: n, label: chordLabel(n) })),
      prompt: 'Quel type d\'accord ?',
      reveal: `${NOTE_NAMES[root % 12]}${name} (${chordLabel(name).toLowerCase()})`,
    };
  }
  const pc = rand(set);
  return {
    notes: [60 + pc],
    reference: 69,
    answer: pc,
    choices: set.map((p) => ({ value: p, label: `${SOLFEGE[p]} · ${NOTE_NAMES[p]}` })),
    prompt: 'Écoute le La, puis : quelle note ?',
    reveal: `${SOLFEGE[pc]} (${NOTE_NAMES[pc]})`,
  };
}

async function playQuestion() {
  if (!q) return;
  await unlock();
  ensureSynth();
  synth.releaseAll();
  let t = now() + 0.05;
  const hit = (midis, dur) => synth.triggerAttackRelease(midis.map(midiToFreq), dur, t, 0.75);

  if (q.reference !== undefined) {
    hit([q.reference], 0.8);
    t += 1.1;
    hit(q.notes, 1.2);
  } else if (mode === 'interval') {
    hit([q.notes[0]], 0.6);
    t += 0.7;
    hit([q.notes[1]], 0.6);
    t += 0.8;
    hit(q.notes, 1.4);
  } else {
    q.notes.forEach((n) => { hit([n], 0.35); t += 0.22; });
    t += 0.25;
    hit(q.notes, 1.6);
  }
}

function newQuestion() {
  clearTimeout(nextTimer);
  q = makeQuestion();
  q.answered = false;
  $('ear-prompt').textContent = q.prompt;
  $('ear-feedback').textContent = '';
  $('ear-feedback').className = 'ear-feedback';
  $('ear-replay').disabled = false;
  const box = $('ear-answers');
  box.innerHTML = '';
  q.choices.forEach((c, i) => {
    const b = document.createElement('button');
    b.textContent = c.label;
    b.title = `Raccourci : ${i + 1 < 10 ? i + 1 : ''}`;
    b.addEventListener('click', () => answer(c.value, b));
    box.appendChild(b);
  });
  playQuestion();
}

function answer(value, btn) {
  if (!q || q.answered) return;
  q.answered = true;
  total++;
  const ok = value === q.answer;
  const fb = $('ear-feedback');
  if (ok) {
    score++;
    streak++;
    if (streak > best) { best = streak; localStorage.setItem('jutone.ear.best', best); }
    btn.classList.add('right');
    fb.textContent = rand(['Bravo !', 'Exact !', 'Oreille absolue en vue 👂', 'Parfait.', 'Yes !']) + ' · ' + q.reveal;
    fb.className = 'ear-feedback right';
    nextTimer = setTimeout(newQuestion, 1400);
  } else {
    streak = 0;
    btn.classList.add('wrong');
    const right = [...$('ear-answers').children][q.choices.findIndex((c) => c.value === q.answer)];
    right?.classList.add('right');
    fb.textContent = `Non : c'était ${q.reveal}. Réécoute, puis « Nouvelle question ».`;
    fb.className = 'ear-feedback wrong';
  }
  renderScore();
}

function renderScore() {
  $('ear-score').textContent = score;
  $('ear-total').textContent = total;
  $('ear-streak').textContent = streak;
  $('ear-best').textContent = best;
}

function segment(id, cb) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === b));
    cb(b);
  });
}

function init() {
  segment('ear-mode', (b) => { mode = b.dataset.mode; newQuestion(); });
  segment('ear-level', (b) => { level = b.dataset.level; newQuestion(); });
  $('ear-new').addEventListener('click', newQuestion);
  $('ear-replay').addEventListener('click', playQuestion);
  renderScore();
}

export default {
  init,
  deactivate() { clearTimeout(nextTimer); synth?.releaseAll(); },
  keydown(e) {
    if (e.repeat) return;
    if ((e.key === 'Enter' && !e.target.closest('button')) || e.key === 'n') newQuestion();
    else if (e.key === 'r') playQuestion();
    else if (/^[1-9]$/.test(e.key)) $('ear-answers').children[Number(e.key) - 1]?.click();
  },
};
