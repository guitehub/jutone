/*
 * Moteur audio commun : bus master (volume + limiteur pour protéger les oreilles),
 * analyseurs pour la visualisation, déverrouillage du contexte, presets de synthés.
 */
/* global Tone */

// Latence faible : on joue en direct, pas besoin du « lookAhead » de 100 ms par défaut.
Tone.getContext().lookAhead = 0.01;

const limiter = new Tone.Limiter(-1).toDestination();
export const master = new Tone.Volume(Number(localStorage.getItem('jutone.vol') ?? -12)).connect(limiter);

export const waveform = new Tone.Waveform(2048);
export const fft = new Tone.FFT(8192);
master.connect(waveform);
master.connect(fft);

export function setMasterDb(db) {
  master.volume.rampTo(db, 0.05);
  master.mute = db <= -60;
  localStorage.setItem('jutone.vol', String(db));
}

/* Le navigateur exige un geste utilisateur avant de produire du son
   (en 2020 : Tone.context.resume() dans le bouton play). */
let unlocked = false;
export async function unlock() {
  if (unlocked && Tone.getContext().state === 'running') return;
  await Tone.start();
  unlocked = true;
  document.documentElement.classList.add('audio-on');
}
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, unlock, { capture: true }));

export const now = () => Tone.now();
export const sampleRate = () => Tone.getContext().sampleRate;
export const rawContext = () => Tone.getContext().rawContext;

/* ---------- presets de synthés polyphoniques ---------- */

export const PRESETS = {
  diapason: {
    label: 'Diapason',
    make: () =>
      new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.004, decay: 3.5, sustain: 0.0, release: 1.2 },
        volume: -4,
      }),
  },
  piano: {
    label: 'Piano électrique',
    make: () =>
      new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3,
        modulationIndex: 7,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.003, decay: 1.6, sustain: 0.15, release: 1.1 },
        modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0.1, release: 0.6 },
        volume: -10,
      }),
  },
  orgue: {
    label: 'Orgue',
    make: () =>
      new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'custom', partials: [1, 0.8, 0.6, 0, 0.35, 0, 0, 0.25] },
        envelope: { attack: 0.01, decay: 0.1, sustain: 0.9, release: 0.08 },
        volume: -14,
      }),
  },
  chiptune: {
    label: 'Chiptune',
    make: () =>
      new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: 0.25 },
        envelope: { attack: 0.001, decay: 0.2, sustain: 0.4, release: 0.05 },
        volume: -18,
      }),
  },
  nappe: {
    label: 'Nappe',
    make: () =>
      new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 28 },
        envelope: { attack: 0.6, decay: 0.5, sustain: 0.8, release: 2.2 },
        volume: -20,
      }),
  },
};
