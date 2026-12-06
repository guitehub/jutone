/*
 * Théorie musicale : notes, fréquences, cents, intervalles, accords.
 * Tout dépend du La de référence (A4), réglable globalement.
 */

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const SOLFEGE = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];

/* ---------- La de référence (partagé par tous les modules) ---------- */

const store = globalThis.localStorage; // absent sous Node (tests)
let a4 = Number(store?.getItem('jutone.a4')) || 440;
const a4Listeners = new Set();

export const getA4 = () => a4;

export function setA4(value) {
  const v = Math.min(480, Math.max(380, Number(value) || 440));
  if (v === a4) return;
  a4 = v;
  store?.setItem('jutone.a4', String(v));
  a4Listeners.forEach((fn) => fn(v));
}

export function onA4Change(fn) {
  a4Listeners.add(fn);
  return () => a4Listeners.delete(fn);
}

/* ---------- conversions ---------- */

export const midiToFreq = (midi) => a4 * 2 ** ((midi - 69) / 12);
export const freqToMidi = (freq) => 69 + 12 * Math.log2(freq / a4);
export const centsBetween = (f1, f2) => 1200 * Math.log2(f2 / f1);

export const pitchClass = (midi) => ((Math.round(midi) % 12) + 12) % 12;
export const octaveOf = (midi) => Math.floor(Math.round(midi) / 12) - 1;

/** "A4" (notation scientifique, utilisée par l'anglais et les logiciels) */
export const noteName = (midi) => NOTE_NAMES[pitchClass(midi)] + octaveOf(midi);
/** "La3" (notation française : l'octave est décalée de 1, le La 440 est un La3) */
export const solfegeName = (midi) => SOLFEGE[pitchClass(midi)] + (octaveOf(midi) - 1);

/** Note la plus proche d'une fréquence, et l'écart en cents. */
export function nearestNote(freq) {
  const exact = freqToMidi(freq);
  const midi = Math.round(exact);
  return {
    midi,
    cents: (exact - midi) * 100,
    target: midiToFreq(midi),
    name: noteName(midi),
    solfege: solfegeName(midi),
    pc: pitchClass(midi),
  };
}

/** Parse "A4", "c#3", "Sol3"... → midi, ou null */
export function parseNote(text) {
  const m = /^\s*([a-g])\s*([#♯b♭]?)\s*(-?\d)\s*$/i.exec(text);
  if (!m) return null;
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()];
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + acc;
}

/* ---------- intervalles ---------- */

// demi-tons, nom, rapport « juste » (intonation naturelle) correspondant
export const INTERVALS = [
  { semis: 0, name: 'Unisson', short: 'U', ratio: [1, 1] },
  { semis: 1, name: 'Seconde mineure', short: '2m', ratio: [16, 15] },
  { semis: 2, name: 'Seconde majeure', short: '2M', ratio: [9, 8] },
  { semis: 3, name: 'Tierce mineure', short: '3m', ratio: [6, 5] },
  { semis: 4, name: 'Tierce majeure', short: '3M', ratio: [5, 4] },
  { semis: 5, name: 'Quarte juste', short: '4J', ratio: [4, 3] },
  { semis: 6, name: 'Triton', short: 'T', ratio: [45, 32] },
  { semis: 7, name: 'Quinte juste', short: '5J', ratio: [3, 2] },
  { semis: 8, name: 'Sixte mineure', short: '6m', ratio: [8, 5] },
  { semis: 9, name: 'Sixte majeure', short: '6M', ratio: [5, 3] },
  { semis: 10, name: 'Septième mineure', short: '7m', ratio: [16, 9] },
  { semis: 11, name: 'Septième majeure', short: '7M', ratio: [15, 8] },
  { semis: 12, name: 'Octave', short: '8', ratio: [2, 1] },
];

/* ---------- accords ---------- */

const CHORDS = [
  { name: '', label: 'majeur', iv: [0, 4, 7] },
  { name: 'm', label: 'mineur', iv: [0, 3, 7] },
  { name: 'dim', label: 'diminué', iv: [0, 3, 6] },
  { name: 'aug', label: 'augmenté', iv: [0, 4, 8] },
  { name: 'sus2', label: 'sus2', iv: [0, 2, 7] },
  { name: 'sus4', label: 'sus4', iv: [0, 5, 7] },
  { name: '5', label: 'power chord', iv: [0, 7] },
  { name: '7', label: 'septième de dominante', iv: [0, 4, 7, 10] },
  { name: 'maj7', label: 'septième majeure', iv: [0, 4, 7, 11] },
  { name: 'm7', label: 'mineur septième', iv: [0, 3, 7, 10] },
  { name: 'mMaj7', label: 'mineur septième majeure', iv: [0, 3, 7, 11] },
  { name: 'm7♭5', label: 'demi-diminué', iv: [0, 3, 6, 10] },
  { name: 'dim7', label: 'septième diminuée', iv: [0, 3, 6, 9] },
  { name: '6', label: 'sixte', iv: [0, 4, 7, 9] },
  { name: 'm6', label: 'mineur sixte', iv: [0, 3, 7, 9] },
  { name: 'add9', label: 'add9', iv: [0, 2, 4, 7] },
  { name: '9', label: 'neuvième', iv: [0, 2, 4, 7, 10] },
  { name: 'maj9', label: 'neuvième majeure', iv: [0, 2, 4, 7, 11] },
  { name: 'm9', label: 'mineur neuvième', iv: [0, 2, 3, 7, 10] },
];

/**
 * Reconnaît un accord à partir de notes MIDI.
 * Retourne { symbol, label } ou null. Gère les renversements (C/E).
 */
export function detectChord(midis) {
  if (midis.length === 0) return null;
  const sorted = [...midis].sort((a, b) => a - b);
  const bass = pitchClass(sorted[0]);
  const pcs = [...new Set(sorted.map(pitchClass))];

  if (sorted.length === 2) {
    const semis = sorted[1] - sorted[0];
    const iv = INTERVALS[semis % 12 === 0 ? 12 : semis % 12];
    const compound = semis > 12 ? ' (redoublée)' : '';
    return { symbol: iv.short, label: iv.name.toLowerCase() + compound };
  }
  if (pcs.length === 1) {
    return { symbol: NOTE_NAMES[bass], label: sorted.length > 1 ? 'octaves' : 'note seule' };
  }

  let best = null;
  for (let root = 0; root < 12; root++) {
    const rel = pcs.map((pc) => (pc - root + 12) % 12).sort((a, b) => a - b);
    for (const c of CHORDS) {
      if (c.iv.length !== rel.length) continue;
      if (!c.iv.every((v, i) => v === rel[i])) continue;
      // préférer l'interprétation dont la fondamentale est à la basse
      const score = (root === bass ? 2 : 0) + (c.iv.length <= 4 ? 1 : 0);
      if (!best || score > best.score) best = { root, chord: c, score };
    }
  }
  if (!best) return { symbol: '?', label: pcs.map((p) => NOTE_NAMES[p]).join(' · ') };
  const slash = best.root !== bass ? '/' + NOTE_NAMES[bass] : '';
  return {
    symbol: NOTE_NAMES[best.root] + best.chord.name + slash,
    label: `${SOLFEGE[best.root]} ${best.chord.label}${slash ? ' (renversé)' : ''}`,
  };
}

export const CHORD_TYPES = CHORDS;

/* ---------- utilitaires ---------- */

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const fmtHz = (f) => (f >= 1000 ? f.toFixed(1) : f.toFixed(2));
export const fmtCents = (c) => (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(1);
