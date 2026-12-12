import test from 'node:test';
import assert from 'node:assert/strict';
import { liveAccuracy, toKeys, withJosa } from '../src/game/hangul.ts';

test('toKeys spells syllables in keystroke order', () => {
  assert.equal(toKeys('과'), 'ㄱㅗㅏ');
  assert.equal(toKeys('닭'), 'ㄷㅏㄹㄱ');
  assert.equal(toKeys('ㅘ'), 'ㅗㅏ');
});

test('live accuracy drops on a typo and recovers when fixed', () => {
  const target = '내가 조사했는데';
  assert.equal(liveAccuracy('', target), 0);
  assert.equal(liveAccuracy('내가 조', target), 100);
  assert.equal(liveAccuracy('내가 주', target), 75);
  assert.equal(liveAccuracy('내가 주사', target), 80);
  assert.equal(liveAccuracy('내가 조사', target), 100);
});

test('the syllable being composed counts as correct while it is still on track', () => {
  assert.equal(liveAccuracy('ㄱ', '각'), 100);
  assert.equal(liveAccuracy('가', '각'), 100);
  assert.equal(liveAccuracy('거', '각'), 0);
  assert.equal(liveAccuracy('갑', '가방'), 100);
  assert.equal(liveAccuracy('고', '과'), 100);
  assert.equal(liveAccuracy('가방이', '가방'), 67);
});

test('withJosa picks the particle by final consonant', () => {
  assert.equal(withJosa('팀플 생존왕', '이', '가'), '팀플 생존왕이');
  assert.equal(withJosa('최고의 회사원', '이', '가'), '최고의 회사원이');
  assert.equal(withJosa('바리스타', '이', '가'), '바리스타가');
});
