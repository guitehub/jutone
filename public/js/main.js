/*
 * Jutone v2 — point d'entrée : onglets, réglages globaux, chargement des modules.
 */
import { getA4, setA4, onA4Change } from './music.js';
import { master, setMasterDb } from './audio.js';
import fork from './modes/fork.js';
import keys from './modes/keys.js';
import tuner from './modes/tuner.js';
import beats from './modes/beats.js';
import ear from './modes/ear.js';
import ambiance from './modes/ambiance.js';

const modes = { diapason: fork, clavier: keys, accordeur: tuner, battements: beats, oreille: ear, ambiances: ambiance };
Object.values(modes).forEach((m) => m.init?.());

/* ---------- réglages globaux ---------- */

const a4Input = document.getElementById('a4');
a4Input.value = getA4();
a4Input.addEventListener('change', () => setA4(a4Input.value));
onA4Change((v) => (a4Input.value = v));

const vol = document.getElementById('master-vol');
vol.value = master.volume.value;
vol.addEventListener('input', () => setMasterDb(Number(vol.value)));

/* ---------- onglets (hash) ---------- */

let current = null;
function route() {
  const id = location.hash.slice(1);
  const name = id in modes ? id : 'diapason';
  if (name === current) return;
  if (current) modes[current].deactivate?.();
  document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== name));
  document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-selected', a.hash === '#' + name));
  current = name;
  modes[name].activate?.();
}
window.addEventListener('hashchange', route);
route();

/* Les raccourcis clavier ne vont qu'au module visible. */
const typing = (e) => e.target.closest('input[type=text], input[type=number], select, textarea');
for (const type of ['keydown', 'keyup']) {
  window.addEventListener(type, (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    modes[current]?.[type]?.(e);
  });
}
