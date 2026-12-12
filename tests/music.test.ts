import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, compileDrums, compileMelody, frequencyOf, isDrumVoice, midiOf, tokens } from '../src/game/music/tracks.ts';

test('note names map to the right pitches', () => {
  assert.equal(midiOf('A4'), 69);
  assert.equal(midiOf('C4'), 60);
  assert.equal(midiOf('F#4'), 66);
  assert.equal(midiOf('Bb3'), 58);
  assert.equal(midiOf('H2'), null);
  assert.equal(Math.round(frequencyOf(69)), 440);
});

test('holds extend the previous note and rests end it', () => {
  const events = compileMelody('C4 - - . E4+G4 - | . C5');
  assert.equal(events.length, 8);
  assert.equal(events[0]?.length, 3);
  assert.equal(events[3], null);
  assert.equal(events[4]?.length, 2);
  assert.equal(events[4]?.frequencies.length, 2);
  assert.equal(events[6], null);
  assert.equal(events[7]?.length, 1);
  assert.throws(() => compileMelody('C4 X9'));
  assert.deepEqual(compileDrums('k+h . s'), [['k', 'h'], null, ['s']]);
  assert.throws(() => compileDrums('k z'));
});

test('every track parses and every voice is whole bars that loop together', () => {
  for (const [id, track] of Object.entries(TRACKS)) {
    assert.ok(track.bpm >= 60 && track.bpm <= 200, `${id} tempo`);
    const lengths = track.voices.map((voice) => {
      const length = tokens(isDrumVoice(voice) ? voice.drums : voice.notes).length;
      if (isDrumVoice(voice)) compileDrums(voice.drums); else compileMelody(voice.notes);
      assert.equal(length % 16, 0, `${id}: a voice is ${length} steps, not whole 16-step bars`);
      assert.ok(voice.volume > 0 && voice.volume <= (isDrumVoice(voice) ? 0.6 : 0.35), `${id}: voice volume ${voice.volume}`);
      return length;
    });
    const longest = Math.max(...lengths);
    for (const length of lengths) assert.equal(longest % length, 0, `${id}: ${length}-step voice does not divide the ${longest}-step loop`);
  }
});
