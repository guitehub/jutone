// Détection de hauteur YIN sur des signaux synthétiques : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yin, rms } from '../public/js/pitch.js';

const SR = 48000;
const N = 4096;

/** Somme d'harmoniques (amplitudes données) + bruit, déterministe. */
function signal(f, harmonics, noise = 0) {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1;
  const b = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let v = 0;
    harmonics.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * f * (k + 1) * i) / SR + k)));
    b[i] = 0.3 * v + noise * rnd();
  }
  return b;
}

const cases = [
  ['Mi grave de basse', 41.2, [1, 0.8, 0.5, 0.3], 35],
  ['Mi grave de guitare', 82.41, [0.6, 1, 0.7, 0.4, 0.3], 60],
  ['La 440, sinus pur', 440, [1], 60],
  ['La 440, timbre riche', 440, [1, 0.6, 0.4, 0.3, 0.2], 60],
  ['Mi aigu de violon', 659.25, [1, 0.7, 0.5, 0.4], 60],
  ['fondamentale plus faible que l\'harmonique 2', 196, [0.2, 1, 0.8, 0.5], 60],
];

for (const [name, f, h, fMin] of cases) {
  test(`YIN à moins d'un cent : ${name} (${f} Hz)`, () => {
    const r = yin(signal(f, h, 0.02), SR, { fMin });
    assert.ok(r, 'aucune hauteur trouvée');
    const cents = 1200 * Math.log2(r.freq / f);
    assert.ok(Math.abs(cents) < 1, `écart ${cents.toFixed(2)} cents`);
    assert.ok(r.clarity > 0.85);
  });
}

test('le silence ne donne aucune hauteur', () => {
  const silence = new Float32Array(N);
  assert.equal(yin(silence, SR), null);
  assert.equal(rms(silence), 0);
});
