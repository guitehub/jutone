/*
 * Ambiances : table de mixage de sons d'ambiance 100 % synthétisés.
 * Aucun fichier audio : bruits colorés filtrés, LFO, synthés FM et à membrane,
 * événements aléatoires sur le Transport, bus de réverbération, EQ3, mètres.
 */
/* global Tone */
import { master, unlock, now, fft, sampleRate } from '../audio.js';
import { midiToFreq, onA4Change } from '../music.js';
import { onFrame, Spectrogram } from '../scope.js';

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const transport = () => Tone.getTransport();

const shared = { key: 2 }; // tonalité commune du bourdon et des carillons (classe de hauteur)

/** Un synthé monophonique refuse deux départs au même instant : on garantit des temps croissants. */
function monoClock() {
  let last = 0;
  return (t) => (last = Math.max(t, last + 0.002));
}

function flash() {
  const el = $('flash');
  el.classList.remove('go');
  void el.offsetWidth; // relance l'animation
  el.classList.add('go');
}

/* ================================================================ couches */

const LAYERS = [
  {
    id: 'noise', icon: '🌫️', name: 'Bruit', hint: 'blanc, rose ou brun : le grand classique', vol: -16, send: null,
    params: [
      { id: 'color', label: 'Couleur', choices: [['white', 'blanc'], ['pink', 'rose'], ['brown', 'brun']], value: 'pink' },
      { id: 'soft', label: 'Douceur', min: 0, max: 1, step: 0.01, value: 0.25 },
    ],
    build(out) {
      const hz = (v) => 18000 * (250 / 18000) ** v;
      const lp = new Tone.Filter({ type: 'lowpass', frequency: 12000, rolloff: -12 }).connect(out);
      const noise = new Tone.Noise('pink').connect(lp);
      return {
        sources: [noise],
        set: { color: (v) => (noise.type = v), soft: (v) => lp.frequency.rampTo(hz(v), 0.3) },
      };
    },
  },
  {
    id: 'rain', icon: '🌧️', name: 'Pluie', hint: 'bruit rose filtré + gouttes (MembraneSynth)', vol: -12, send: -18,
    params: [{ id: 'intensity', label: 'Intensité', min: 0, max: 1, step: 0.01, value: 0.5 }],
    build(out) {
      const lp = new Tone.Filter(6000, 'lowpass');
      const hp = new Tone.Filter(350, 'highpass');
      const g = new Tone.Gain(0.5);
      const noise = new Tone.Noise('pink');
      noise.chain(lp, hp, g, out);

      const drops = [0, 1, 2].map(() => {
        const pan = new Tone.Panner(0).connect(out);
        const s = new Tone.MembraneSynth({
          pitchDecay: 0.012, octaves: 2.5, oscillator: { type: 'sine' },
          envelope: { attack: 0.001, decay: 0.045, sustain: 0, release: 0.01 }, volume: -20,
        }).connect(pan);
        return { s, pan, at: monoClock() };
      });
      let i = 0;
      const loop = new Tone.Loop((time) => {
        const d = drops[i++ % drops.length];
        const t = d.at(time);
        d.pan.pan.setValueAtTime(rand(-0.9, 0.9), t);
        d.s.triggerAttackRelease(rand(700, 2600), 0.03, t, rand(0.05, 0.5));
      }, 0.03);
      loop.humanize = 0.012;
      return {
        sources: [noise], loops: [loop],
        set: {
          intensity: (v) => {
            g.gain.rampTo(0.25 + 0.75 * v, 0.5);
            lp.frequency.rampTo(2200 + 7000 * v, 0.5);
            loop.probability = 0.04 + 0.5 * v;
          },
        },
      };
    },
  },
  {
    id: 'waves', icon: '🌊', name: 'Vagues', hint: 'bruit brun, filtre et volume portés par des LFO', vol: -10, send: -14,
    params: [{ id: 'period', label: 'Houle', min: 5, max: 18, step: 0.5, value: 9, fmt: (v) => v.toFixed(1) + ' s' }],
    build(out) {
      const lp = new Tone.Filter({ type: 'lowpass', frequency: 600, rolloff: -24 });
      const swell = new Tone.Gain(0.5);
      const drift = new Tone.Gain(1).connect(out);
      const brown = new Tone.Noise('brown');
      brown.chain(lp, swell, drift);
      const foamHp = new Tone.Filter(2500, 'highpass');
      const foam = new Tone.Gain(0);
      const pink = new Tone.Noise('pink');
      pink.chain(foamHp, foam, drift);

      const lfoF = new Tone.LFO({ frequency: 0.1, min: 220, max: 1700 }).connect(lp.frequency);
      const lfoA = new Tone.LFO({ frequency: 0.1, min: 0.05, max: 1 }).connect(swell.gain);
      const lfoFoam = new Tone.LFO({ frequency: 0.1, min: 0, max: 0.28, phase: 40 }).connect(foam.gain);
      const lfoD = new Tone.LFO({ frequency: 0.037, min: 0.5, max: 1 }).connect(drift.gain); // une vague sur trois plus forte
      return {
        sources: [brown, pink, lfoF, lfoA, lfoFoam, lfoD],
        set: {
          period: (v) => {
            [lfoF, lfoA, lfoFoam].forEach((l) => l.frequency.rampTo(1 / v, 1));
            lfoD.frequency.rampTo(1 / (v * 2.7), 1);
          },
        },
      };
    },
  },
  {
    id: 'wind', icon: '🍃', name: 'Vent', hint: 'passe-bande en marche aléatoire + AutoPanner', vol: -14, send: -20,
    params: [{ id: 'force', label: 'Force', min: 0, max: 1, step: 0.01, value: 0.4 }],
    build(out) {
      const pan = new Tone.AutoPanner({ frequency: 0.07, depth: 0.7 }).connect(out);
      const bp = new Tone.Filter({ type: 'bandpass', frequency: 500, Q: 2.5 });
      const whistle = new Tone.Filter({ type: 'bandpass', frequency: 1200, Q: 16 });
      const g = new Tone.Gain(0.5);
      const wg = new Tone.Gain(0);
      const noise = new Tone.Noise('pink');
      noise.connect(bp);
      noise.connect(whistle);
      bp.chain(g, pan);
      whistle.chain(wg, pan);
      let force = 0.4;
      const loop = new Tone.Loop((time) => {
        const base = 250 + 900 * force;
        bp.frequency.rampTo(base * rand(0.6, 1.7), 2.4, time);
        whistle.frequency.rampTo(base * rand(1.8, 3.2), 2.4, time);
        g.gain.rampTo(rand(0.25, 1) * (0.35 + 0.65 * force), 2.4, time);
        wg.gain.rampTo(rand(0, 0.3) * force, 2.4, time);
      }, 2.2);
      return { sources: [noise, pan], loops: [loop], set: { force: (v) => (force = v) } };
    },
  },
  {
    id: 'fire', icon: '🔥', name: 'Feu de bois', hint: 'grondement brun + crépitements (NoiseSynth)', vol: -10, send: -22,
    params: [{ id: 'crackle', label: 'Crépitement', min: 0, max: 1, step: 0.01, value: 0.5 }],
    build(out) {
      const rumbleLp = new Tone.Filter(200, 'lowpass');
      const rumbleG = new Tone.Gain(0.6);
      const rumble = new Tone.Noise('brown');
      rumble.chain(rumbleLp, rumbleG, out);
      const flicker = new Tone.LFO({ frequency: 0.23, min: 0.3, max: 0.85 }).connect(rumbleG.gain);

      const pan = new Tone.Panner(0).connect(out);
      const hp = new Tone.Filter(1800, 'highpass').connect(pan);
      const crack = new Tone.NoiseSynth({
        noise: { type: 'white' }, envelope: { attack: 0.0005, decay: 0.01, sustain: 0, release: 0.005 }, volume: -8,
      }).connect(hp);
      const popBp = new Tone.Filter({ type: 'bandpass', frequency: 900, Q: 1.4 }).connect(pan);
      const pop = new Tone.NoiseSynth({
        noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.07, sustain: 0, release: 0.02 }, volume: -2,
      }).connect(popBp);
      const crackAt = monoClock();
      const popAt = monoClock();
      let density = 0.5;
      const loop = new Tone.Loop((time) => {
        if (Math.random() < 0.02 + 0.3 * density) {
          const n = Math.random() < 0.3 ? Math.floor(rand(2, 5)) : 1; // parfois une rafale
          for (let k = 0; k < n; k++) {
            const t = crackAt(time + k * rand(0.008, 0.04));
            crack.envelope.decay = rand(0.003, 0.02);
            pan.pan.setValueAtTime(rand(-0.6, 0.6), t);
            crack.triggerAttackRelease(0.005, t, rand(0.15, 1));
          }
        }
        if (Math.random() < 0.004 + 0.02 * density) pop.triggerAttackRelease(0.03, popAt(time + 0.05), rand(0.4, 1));
      }, 0.045);
      return { sources: [rumble, flicker], loops: [loop], set: { crackle: (v) => (density = v) } };
    },
  },
  {
    id: 'storm', icon: '⛈️', name: 'Orage', hint: 'éclair, puis tonnerre filtré qui roule au loin', vol: -8, send: -6,
    params: [{ id: 'freq', label: 'Fréquence', min: 0, max: 1, step: 0.01, value: 0.3 }],
    actions: [{ id: 'strike', label: '⚡ Éclair !' }],
    build(out) {
      const lp = new Tone.Filter({ type: 'lowpass', frequency: 800, rolloff: -24 }).connect(out);
      const thunder = new Tone.NoiseSynth({
        noise: { type: 'brown' }, envelope: { attack: 0.2, decay: 5, sustain: 0, release: 0.5 }, volume: 4,
      }).connect(lp);
      const crackLp = new Tone.Filter(3500, 'lowpass').connect(out);
      const crack = new Tone.NoiseSynth({
        noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.5, sustain: 0, release: 0.2 }, volume: -4,
      }).connect(crackLp);
      let freq = 0.3;
      let busyUntil = 0;
      const strike = (time, close = Math.random() < 0.35) => {
        if (time < busyUntil) return;
        Tone.getDraw().schedule(flash, time);
        const t = time + (close ? 0.03 : rand(0.8, 3.5)); // la lumière arrive avant le son
        const attack = close ? 0.02 : rand(0.15, 0.6);
        const decay = rand(3.5, 8);
        busyUntil = t + attack + decay * 0.6;
        if (close) crack.triggerAttackRelease(0.5, t - 0.02, rand(0.6, 1));
        thunder.envelope.attack = attack;
        thunder.envelope.decay = decay;
        lp.frequency.cancelScheduledValues(t);
        lp.frequency.setValueAtTime(close ? 2500 : rand(450, 1100), t);
        lp.frequency.exponentialRampToValueAtTime(90, t + decay);
        thunder.triggerAttackRelease(attack + decay, t, rand(0.6, 1));
      };
      const loop = new Tone.Loop((time) => {
        if (Math.random() < 0.004 + 0.06 * freq) strike(time);
      }, 1);
      return { loops: [loop], set: { freq: (v) => (freq = v) }, actions: { strike: () => strike(now() + 0.05, true) } };
    },
  },
  {
    id: 'crickets', icon: '🦗', name: 'Grillons', hint: 'trois grillons et, parfois, un hibou', vol: -18, send: -14,
    params: [
      { id: 'density', label: 'Grillons', min: 0, max: 1, step: 0.01, value: 0.7 },
      { id: 'owl', label: 'Hibou', choices: [['on', 'oui'], ['off', 'non']], value: 'on' },
    ],
    build(out) {
      const crickets = [
        { f: 4400, pan: -0.6, every: 0.83 },
        { f: 4750, pan: 0.5, every: 0.97 },
        { f: 4100, pan: 0.05, every: 1.13 },
      ].map((c) => {
        const pan = new Tone.Panner(c.pan).connect(out);
        const env = new Tone.AmplitudeEnvelope({ attack: 0.004, decay: 0.01, sustain: 0.7, release: 0.012 }).connect(pan);
        const osc = new Tone.Oscillator(c.f, 'sine').connect(env);
        return { ...c, osc, env };
      });
      let density = 0.7;
      let owlOn = true;
      const loops = crickets.map((c, k) => new Tone.Loop((time) => {
        if (density < [0.02, 0.4, 0.7][k] || Math.random() < 0.15) return;
        const pulses = Math.random() < 0.3 ? 4 : 3;
        for (let i = 0; i < pulses; i++) c.env.triggerAttackRelease(0.016, time + i * 0.042, rand(0.6, 1));
      }, c.every));

      const owlPan = new Tone.Panner(-0.5).connect(out);
      const owl = new Tone.Synth({
        oscillator: { type: 'sine' }, envelope: { attack: 0.06, decay: 0.1, sustain: 0.8, release: 0.2 }, volume: -8,
      }).connect(new Tone.Filter(900, 'lowpass').connect(owlPan));
      const owlLoop = new Tone.Loop((time) => {
        if (!owlOn || Math.random() > 0.06) return;
        owlPan.pan.setValueAtTime(rand(-0.8, 0.8), time);
        [[0, 392, 0.45], [0.9, 380, 0.16], [1.12, 375, 0.16], [1.34, 360, 0.55]] // « hou… hou-hou-houuu »
          .forEach(([dt, f, d]) => owl.triggerAttackRelease(f, d, time + dt));
      }, 3);
      return {
        sources: crickets.map((c) => c.osc),
        loops: [...loops, owlLoop],
        set: { density: (v) => (density = v), owl: (v) => (owlOn = v === 'on') },
      };
    },
  },
  {
    id: 'drone', icon: '🎵', name: 'Bourdon', hint: 'FatOscillators désaccordés dans un AutoFilter', vol: -20, send: -6,
    params: [
      { id: 'key', label: 'Note', choices: [['0', 'Do'], ['2', 'Ré'], ['4', 'Mi'], ['5', 'Fa'], ['7', 'Sol'], ['9', 'La']], value: '2' },
      { id: 'harm', label: 'Couleur', choices: [['quinte', 'quinte'], ['majeur', 'majeur'], ['mineur', 'mineur']], value: 'quinte' },
      { id: 'bright', label: 'Brillance', min: 0, max: 1, step: 0.01, value: 0.3 },
    ],
    build(out) {
      const filt = new Tone.AutoFilter({
        frequency: 0.05, depth: 0.8, baseFrequency: 150, octaves: 3,
        filter: { type: 'lowpass', rolloff: -24, Q: 2 },
      }).connect(out);
      const voices = [0, 1, 2, 3].map(() => new Tone.FatOscillator({ type: 'sawtooth', count: 3, spread: 24, volume: -14 }).connect(filt));
      let harm = 'quinte';
      const tune = (glide = 0.8) => {
        const iv = { quinte: [0, 7, 12, 19], majeur: [0, 7, 12, 16], mineur: [0, 7, 12, 15] }[harm];
        voices.forEach((v, i) => v.frequency.rampTo(midiToFreq(36 + shared.key + iv[i]), glide));
      };
      onA4Change(() => tune(0.3));
      return {
        sources: [...voices, filt],
        set: {
          key: (v) => { shared.key = Number(v); tune(); },
          harm: (v) => { harm = v; tune(); },
          bright: (v) => { filt.baseFrequency = 80 + 500 * v; filt.octaves = 1.5 + 3 * v; },
        },
      };
    },
  },
  {
    id: 'chimes', icon: '🎐', name: 'Carillons', hint: 'cloches FM pentatoniques, dans la note du bourdon', vol: -16, send: -8,
    params: [{ id: 'density', label: 'Vent', min: 0, max: 1, step: 0.01, value: 0.25 }],
    build(out) {
      const delay = new Tone.PingPongDelay({ delayTime: 0.37, feedback: 0.3, wet: 0.25 }).connect(out);
      const bells = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 5.1, modulationIndex: 9,
        oscillator: { type: 'sine' }, modulation: { type: 'sine' },
        envelope: { attack: 0.001, decay: 4, sustain: 0, release: 4 },
        modulationEnvelope: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.5 },
        volume: -16,
      }).connect(delay);
      bells.maxPolyphony = 16;
      const scale = [0, 2, 4, 7, 9];
      const note = () => 72 + shared.key + pick([0, 12]) + pick(scale);
      let density = 0.25;
      const loop = new Tone.Loop((time) => {
        if (Math.random() > 0.015 + 0.18 * density) return;
        const n = Math.random() < 0.2 ? Math.floor(rand(3, 7)) : 1; // une rafale fait sonner plusieurs tubes
        let t = time;
        for (let k = 0; k < n; k++) {
          bells.triggerAttackRelease(midiToFreq(note()), 3, t, rand(0.1, 0.5));
          t += rand(0.07, 0.16);
        }
      }, 0.2);
      return { loops: [loop], set: { density: (v) => (density = v) } };
    },
  },
  {
    id: 'binaural', icon: '🎧', name: 'Battements binauraux', hint: 'un diapason par oreille : casque obligatoire', vol: -26, send: null,
    params: [
      { id: 'carrier', label: 'Porteuse', min: 80, max: 400, step: 1, value: 200, fmt: (v) => v + ' Hz' },
      { id: 'wave', label: 'Écart', choices: [['2', 'δ 2'], ['6', 'θ 6'], ['10', 'α 10'], ['18', 'β 18'], ['40', 'γ 40']], value: '10' },
    ],
    build(out) {
      const l = new Tone.Panner(-1).connect(out);
      const r = new Tone.Panner(1).connect(out);
      const ol = new Tone.Oscillator(200, 'sine').connect(l);
      const or = new Tone.Oscillator(200, 'sine').connect(r);
      let carrier = 200;
      let beat = 10;
      const tune = () => {
        ol.frequency.rampTo(carrier - beat / 2, 0.5);
        or.frequency.rampTo(carrier + beat / 2, 0.5);
      };
      return {
        sources: [ol, or],
        set: { carrier: (v) => { carrier = v; tune(); }, wave: (v) => { beat = Number(v); tune(); } },
      };
    },
  },
];

const SCENES = [
  { icon: '🏔️', name: 'Pluie au chalet', mix: { rain: [-10, { intensity: 0.55 }], fire: [-8, { crackle: 0.55 }], storm: [-12, { freq: 0.15 }], wind: [-24, { force: 0.3 }] } },
  { icon: '🌊', name: 'Bord de mer', mix: { waves: [-6, { period: 9 }], wind: [-20, { force: 0.35 }], chimes: [-28, { density: 0.1 }] } },
  { icon: '🌙', name: "Nuit d'été", mix: { crickets: [-16, { density: 0.75, owl: 'on' }], wind: [-26, { force: 0.15 }], noise: [-32, { color: 'brown', soft: 0.6 }] } },
  { icon: '🧠', name: 'Concentration', mix: { noise: [-14, { color: 'brown', soft: 0.45 }], rain: [-22, { intensity: 0.3 }] } },
  { icon: '😴', name: 'Sommeil', mix: { noise: [-18, { color: 'pink', soft: 0.7 }], waves: [-14, { period: 14 }] } },
  { icon: '⛈️', name: 'Tempête', mix: { rain: [-6, { intensity: 0.95 }], storm: [-4, { freq: 0.85 }], wind: [-10, { force: 0.9 }] } },
  { icon: '⛩️', name: 'Temple zen', mix: { drone: [-20, { key: '2', harm: 'quinte', bright: 0.3 }], chimes: [-14, { density: 0.35 }], wind: [-26, { force: 0.2 }] } },
];

/* ================================================================ moteur */

const L = Object.fromEntries(LAYERS.map((def) => [def.id, {
  def,
  on: false,
  running: false,
  vol: def.vol,
  params: Object.fromEntries(def.params.map((p) => [p.id, p.value])),
}]));

let bus = null;
let eq = null;
let paused = true;
let evolveTimer = null;
let sleepTimer = null;
let currentScene = null;

function ensureBus() {
  if (bus) return;
  eq = new Tone.EQ3(0, 0, 0).connect(master);
  bus = new Tone.Gain(paused ? 0 : 1).connect(eq);
  const reverb = new Tone.Reverb({ decay: 6, preDelay: 0.04, wet: 1 }).connect(bus);
  new Tone.Channel().connect(reverb).receive('amb-rev'); // bus d'envoi partagé (Channel.send / receive)
  applyGlobals();
}

function ensureLayer(s) {
  if (s.inst) return;
  ensureBus();
  s.channel = new Tone.Channel({ volume: s.vol }).connect(bus);
  if (s.def.send !== null) s.channel.send('amb-rev', s.def.send);
  s.meter = new Tone.Meter({ normalRange: true, smoothing: 0.85 });
  s.channel.connect(s.meter);
  s.evo = new Tone.Gain(1).connect(s.channel);
  s.fader = new Tone.Gain(0).connect(s.evo);
  s.inst = { sources: [], loops: [], set: {}, actions: {}, ...s.def.build(s.fader) };
  Object.entries(s.params).forEach(([k, v]) => s.inst.set[k]?.(v));
}

function startLayer(s, fade = 1.5) {
  ensureLayer(s);
  clearTimeout(s.stopTimer);
  const t = now();
  if (!s.running) {
    s.inst.sources.forEach((src) => src.start(t));
    s.inst.loops.forEach((l) => l.start());
    s.running = true;
  }
  if (transport().state !== 'started') transport().start();
  s.fader.gain.cancelScheduledValues(t);
  s.fader.gain.rampTo(1, fade);
}

function stopLayer(s, fade = 1.2) {
  if (!s.running) return;
  s.fader.gain.cancelScheduledValues(now());
  s.fader.gain.rampTo(0, fade);
  clearTimeout(s.stopTimer);
  s.stopTimer = setTimeout(() => {
    s.inst.sources.forEach((src) => src.stop());
    s.inst.loops.forEach((l) => l.stop());
    s.running = false;
  }, fade * 1000 + 200);
}

async function playAll() {
  await unlock();
  ensureBus();
  if (!LAYERS.some((d) => L[d.id].on)) return applyScene(0);
  paused = false;
  LAYERS.forEach((d) => L[d.id].on && startLayer(L[d.id]));
  bus.gain.cancelScheduledValues(now());
  bus.gain.rampTo(1, 1);
  renderMaster();
}

function pauseAll() {
  paused = true;
  if (bus) {
    bus.gain.cancelScheduledValues(now());
    bus.gain.rampTo(0, 0.8);
  }
  LAYERS.forEach((d) => stopLayer(L[d.id], 0.8));
  setTimeout(() => paused && transport().pause(), 1100);
  renderMaster();
}

function setOn(id, on) {
  const s = L[id];
  s.on = on;
  currentScene = null;
  if (on) paused ? playAll() : startLayer(s);
  else stopLayer(s);
  renderStrip(id);
  renderMaster();
  save();
}

function setParam(id, pid, v) {
  const s = L[id];
  s.params[pid] = v;
  s.inst?.set[pid]?.(v);
  renderStrip(id);
  save();
}

function setVol(id, db) {
  const s = L[id];
  s.vol = db;
  s.channel?.volume.rampTo(db, 0.1);
  save();
}

/* ---------- scènes, hasard, sauvegarde ---------- */

function applyMix(mix) {
  LAYERS.forEach(({ id }) => {
    const m = mix[id];
    const s = L[id];
    if (m) {
      const [vol, params] = m;
      setVol(id, vol);
      Object.entries(params).forEach(([k, v]) => setParam(id, k, v));
    }
    s.on = Boolean(m);
    if (!paused) (s.on ? startLayer(s, 2.5) : stopLayer(s, 2.5));
    renderStrip(id);
  });
  if (paused) playAll();
  renderMaster();
  save();
}

function applyScene(i) {
  applyMix(SCENES[i].mix);
  currentScene = i;
  renderMaster();
}

function surprise() {
  const pool = LAYERS.filter((d) => d.id !== 'binaural').map((d) => d.id);
  const chosen = pool.sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 3));
  const mix = {};
  chosen.forEach((id) => {
    const params = {};
    L[id].def.params.forEach((p) => {
      params[p.id] = p.choices ? pick(p.choices)[0] : +(p.min + Math.random() * (p.max - p.min)).toFixed(2);
    });
    mix[id] = [Math.round(rand(-26, -8)), params];
  });
  applyMix(mix);
}

const globals = { vol: 0, low: 0, mid: 0, high: 0, evolve: false };

function applyGlobals() {
  if (!eq) return;
  eq.low.value = globals.low;
  eq.mid.value = globals.mid;
  eq.high.value = globals.high;
  eq.output.gain.rampTo(Tone.dbToGain(globals.vol), 0.1);
}

function snapshot() {
  return {
    layers: Object.fromEntries(LAYERS.map(({ id }) => [id, { on: L[id].on, vol: L[id].vol, p: L[id].params }])),
    g: globals,
  };
}

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem('jutone.amb', JSON.stringify(snapshot())), 300);
}

function restore(state) {
  if (!state?.layers) return;
  Object.entries(state.layers).forEach(([id, st]) => {
    const s = L[id];
    if (!s) return;
    s.on = Boolean(st.on);
    if (typeof st.vol === 'number') s.vol = Math.max(-40, Math.min(0, st.vol));
    s.def.params.forEach((p) => {
      const v = st.p?.[p.id];
      if (p.choices ? p.choices.some(([k]) => k === v) : typeof v === 'number') s.params[p.id] = v;
    });
  });
  Object.keys(globals).forEach((k) => {
    if (typeof state.g?.[k] === typeof globals[k]) globals[k] = state.g[k];
  });
}

const b64 = {
  enc: (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))),
};

async function share() {
  const url = `${location.origin}${location.pathname}?mix=${b64.enc(snapshot())}#ambiances`;
  const btn = $('amb-share');
  try {
    await navigator.clipboard.writeText(url);
    btn.textContent = '✓ Lien copié';
  } catch {
    prompt('Copie ce lien :', url);
  }
  setTimeout(() => (btn.textContent = '🔗 Partager'), 2000);
}

/* ---------- évolution lente & minuteur ---------- */

function setEvolve(on) {
  globals.evolve = on;
  $('amb-evolve').setAttribute('aria-pressed', on);
  clearInterval(evolveTimer);
  const step = () => LAYERS.forEach(({ id }) => {
    const s = L[id];
    if (s.evo) s.evo.gain.rampTo(on ? rand(0.45, 1) : 1, on ? 6 : 2);
  });
  step();
  if (on) evolveTimer = setInterval(step, 6000);
  save();
}

function setSleep(minutes) {
  clearInterval(sleepTimer);
  $('amb-countdown').textContent = '';
  if (bus && !paused) { bus.gain.cancelScheduledValues(now()); bus.gain.rampTo(1, 1); }
  if (!minutes) return;
  const end = Date.now() + minutes * 60000;
  let fading = false;
  sleepTimer = setInterval(() => {
    const left = Math.max(0, end - Date.now());
    const m = Math.floor(left / 60000);
    const sec = Math.floor((left % 60000) / 1000);
    $('amb-countdown').textContent = `${m}:${String(sec).padStart(2, '0')}`;
    if (left <= 60000 && !fading && bus) {
      fading = true;
      bus.gain.cancelScheduledValues(now());
      bus.gain.rampTo(0, left / 1000); // on s'endort en douceur
    }
    if (left === 0) {
      clearInterval(sleepTimer);
      pauseAll();
      $('amb-timer').value = '0';
      $('amb-countdown').textContent = 'bonne nuit';
    }
  }, 1000);
}

/* ================================================================ interface */

function paramControl(id, p) {
  const wrap = document.createElement('div');
  wrap.className = 'param';
  if (p.choices) {
    wrap.innerHTML = `<span>${p.label}</span><div class="seg small">${p.choices
      .map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>`;
    wrap.querySelector('.seg').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) setParam(id, p.id, b.dataset.v);
    });
  } else {
    wrap.innerHTML = `<span>${p.label} <b class="pval mono"></b></span><input type="range" min="${p.min}" max="${p.max}" step="${p.step}" aria-label="${p.label}">`;
    wrap.querySelector('input').addEventListener('input', (e) => setParam(id, p.id, Number(e.target.value)));
  }
  wrap.dataset.pid = p.id;
  return wrap;
}

function buildMixer() {
  const mixer = $('amb-mixer');
  LAYERS.forEach((def) => {
    const el = document.createElement('div');
    el.className = 'strip';
    el.dataset.id = def.id;
    el.innerHTML = `
      <div class="strip-head">
        <span class="strip-icon" aria-hidden="true">${def.icon}</span>
        <div class="strip-title"><b>${def.name}</b><small title="${def.hint}">${def.hint}</small></div>
        <button class="power" aria-pressed="false" aria-label="Activer ${def.name}"></button>
      </div>
      <div class="strip-body">
        <div class="param"><span>Volume</span><input type="range" class="vol" min="-40" max="0" step="1" aria-label="Volume ${def.name}"></div>
      </div>
      <div class="meter"><span></span></div>`;
    const body = el.querySelector('.strip-body');
    def.params.forEach((p) => body.appendChild(paramControl(def.id, p)));
    (def.actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.className = 'action';
      b.textContent = a.label;
      b.addEventListener('click', async () => {
        if (!L[def.id].on || paused) setOn(def.id, true);
        await unlock();
        ensureLayer(L[def.id]);
        L[def.id].inst.actions[a.id]?.();
      });
      body.appendChild(b);
    });
    el.querySelector('.power').addEventListener('click', () => setOn(def.id, !L[def.id].on));
    el.querySelector('.vol').addEventListener('input', (e) => setVol(def.id, Number(e.target.value)));
    mixer.appendChild(el);
    renderStrip(def.id);
  });
}

function renderStrip(id) {
  const s = L[id];
  const el = document.querySelector(`.strip[data-id="${id}"]`);
  if (!el) return;
  el.classList.toggle('on', s.on);
  el.querySelector('.power').setAttribute('aria-pressed', s.on);
  const vol = el.querySelector('.vol');
  if (document.activeElement !== vol) vol.value = s.vol;
  s.def.params.forEach((p) => {
    const w = el.querySelector(`.param[data-pid="${p.id}"]`);
    const v = s.params[p.id];
    if (p.choices) w.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === v));
    else {
      const input = w.querySelector('input');
      if (document.activeElement !== input) input.value = v;
      w.querySelector('.pval').textContent = p.fmt ? p.fmt(v) : '';
    }
  });
}

function renderMaster() {
  const live = !paused && LAYERS.some((d) => L[d.id].on);
  $('amb-play').setAttribute('aria-pressed', live);
  $('tab-amb').classList.toggle('live', live);
  $('amb-scenes').querySelectorAll('button').forEach((b, i) => b.classList.toggle('current', i === currentScene));
}

function init() {
  try {
    const fromUrl = new URLSearchParams(location.search).get('mix');
    restore(fromUrl ? b64.dec(fromUrl) : JSON.parse(localStorage.getItem('jutone.amb') || 'null'));
    if (fromUrl) history.replaceState(null, '', location.pathname + location.hash);
  } catch { /* état corrompu : on repart des valeurs par défaut */ }

  const scenes = $('amb-scenes');
  SCENES.forEach((sc, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<span aria-hidden="true">${sc.icon}</span>${sc.name}`;
    b.addEventListener('click', async () => { await unlock(); applyScene(i); });
    scenes.appendChild(b);
  });
  buildMixer();

  $('amb-play').addEventListener('click', () => (paused ? playAll() : pauseAll()));
  $('amb-random').addEventListener('click', async () => { await unlock(); currentScene = null; surprise(); });
  $('amb-share').addEventListener('click', share);
  $('amb-evolve').addEventListener('click', () => setEvolve(!globals.evolve));
  $('amb-timer').addEventListener('change', (e) => setSleep(Number(e.target.value)));

  for (const [key, id] of [['vol', 'amb-vol'], ['low', 'amb-eq-low'], ['mid', 'amb-eq-mid'], ['high', 'amb-eq-high']]) {
    const input = $(id);
    input.value = globals[key];
    input.addEventListener('input', () => { globals[key] = Number(input.value); applyGlobals(); save(); });
    input.addEventListener('dblclick', () => { input.value = globals[key] = 0; applyGlobals(); save(); });
  }
  $('amb-evolve').setAttribute('aria-pressed', globals.evolve);

  new Spectrogram($('amb-spectro'), () => fft.getValue(), sampleRate);

  onFrame($('amb-mixer'), () => {
    LAYERS.forEach(({ id }) => {
      const s = L[id];
      if (!s.meter) return;
      const v = Math.min(1, Number(s.meter.getValue()) * 3);
      const el = document.querySelector(`.strip[data-id="${id}"]`);
      el.style.setProperty('--lvl', v.toFixed(3));
      el.querySelector('.meter span').style.width = v * 100 + '%';
    });
  });
  renderMaster();
}

export default {
  init,
  activate() {
    if (globals.evolve && !evolveTimer) setEvolve(true);
  },
  keydown(e) {
    if (e.code === 'Space' && !e.repeat) { e.preventDefault(); paused ? playAll() : pauseAll(); }
  },
};
