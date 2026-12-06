/*
 * Détection de fréquence fondamentale — algorithme YIN
 * (A. de Cheveigné & H. Kawahara, « YIN, a fundamental frequency estimator for speech and music », JASA 2002).
 */

let diff = new Float32Array(0);

/**
 * @param {Float32Array} buf  échantillons temporels
 * @param {number} sr         fréquence d'échantillonnage
 * @returns {{freq:number, clarity:number}|null}
 */
export function yin(buf, sr, { threshold = 0.12, fMin = 55, fMax = 1600 } = {}) {
  const tauMin = Math.max(2, Math.floor(sr / fMax));
  const tauMax = Math.min(Math.floor(sr / fMin), Math.floor(buf.length / 2));
  const w = buf.length - tauMax;
  if (diff.length < tauMax + 2) diff = new Float32Array(tauMax + 2);

  // 1-2. fonction de différence
  diff[0] = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < w; j++) {
      const d = buf[j] - buf[j + tau];
      s += d * d;
    }
    diff[tau] = s;
  }

  // 3. différence moyenne normalisée cumulée
  diff[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += diff[tau];
    diff[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }

  // 4. seuil absolu : premier creux sous le seuil
  let tau = -1;
  for (let t = tauMin; t < tauMax; t++) {
    if (diff[t] < threshold) {
      while (t + 1 < tauMax && diff[t + 1] < diff[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;

  // 5. interpolation parabolique pour une précision sous l'échantillon
  const a = diff[tau - 1];
  const b = diff[tau];
  const c = diff[tau + 1] ?? b;
  const denom = a + c - 2 * b;
  const better = denom !== 0 ? tau + (a - c) / (2 * denom) : tau;

  return { freq: sr / better, clarity: 1 - b };
}

export function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}
