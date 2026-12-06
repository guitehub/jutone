// Théorie musicale : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  midiToFreq, freqToMidi, nearestNote, noteName, solfegeName, parseNote, detectChord, setA4, getA4,
} from '../public/js/music.js';

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('notes ↔ fréquences au La 440', () => {
  close(midiToFreq(69), 440);
  close(midiToFreq(60), 261.63);
  close(midiToFreq(40), 82.41);
  close(freqToMidi(880), 81);
});

test('note la plus proche et écart en cents', () => {
  const n = nearestNote(445);
  assert.equal(n.name, 'A4');
  close(n.cents, 19.56, 0.05);
  assert.equal(nearestNote(255).name, 'C4');
  assert.ok(nearestNote(255).cents < 0);
});

test('notation scientifique et française', () => {
  assert.equal(noteName(69), 'A4');
  assert.equal(solfegeName(69), 'La3');
  assert.equal(noteName(61), 'C♯4');
  assert.equal(solfegeName(60), 'Do3');
});

test('lecture des noms de notes', () => {
  assert.equal(parseNote('A4'), 69);
  assert.equal(parseNote('c#3'), 49);
  assert.equal(parseNote('Bb2'), 46);
  assert.equal(parseNote('E♭5'), 75);
  assert.equal(parseNote('H4'), null);
  assert.equal(parseNote(''), null);
});

test('reconnaissance des accords', () => {
  assert.equal(detectChord([60, 64, 67]).symbol, 'C');
  assert.equal(detectChord([57, 60, 64]).symbol, 'Am');
  assert.equal(detectChord([64, 67, 72]).symbol, 'C/E');
  assert.equal(detectChord([57, 60, 64, 67]).symbol, 'Am7');
  assert.equal(detectChord([55, 59, 62, 65]).symbol, 'G7');
  assert.equal(detectChord([60, 63, 66]).symbol, 'Cdim');
  assert.equal(detectChord([60, 67]).symbol, '5J');
  assert.equal(detectChord([60, 72]).symbol, '8');
  assert.equal(detectChord([]), null);
});

test('le La de référence retend tout', () => {
  const before = getA4();
  setA4(432);
  close(midiToFreq(69), 432);
  close(midiToFreq(81), 864);
  setA4(9999); // borné
  assert.equal(getA4(), 480);
  setA4(before);
  close(midiToFreq(69), before);
});
