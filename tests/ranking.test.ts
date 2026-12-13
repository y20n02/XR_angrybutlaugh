import test from "node:test";
import assert from "node:assert/strict";
import * as client from "../src/game/rankingRules.ts";
import * as server from "../server/src/server.ts";
import { keyStrokes } from "../src/game/hangul.ts";

/* [추가 12/13] 순위 규칙은 서버(server/src/server.ts)와 화면(src/game/rankingRules.ts)에 두 벌 있음 → 똑같은지 확인 */

const runs = [
  { averageWpm: 300, accuracy: 95, feverHits: 8, feverTotal: 10, stareWon: true },
  { averageWpm: 0, accuracy: 0, feverHits: 0, feverTotal: 0, stareWon: false },
  { averageWpm: 900, accuracy: 100, feverHits: 10, feverTotal: 10, stareWon: true },
  { averageWpm: 451, accuracy: 89, feverHits: 3, feverTotal: 7, stareWon: false },
];

test("종합 점수와 정렬 기준이 서버와 같다", () => {
  for (const run of runs) {
    assert.equal(client.rankScore(run), server.rankScore(run));
    assert.equal(client.rankKeyOf(client.rankScore(run), run.accuracy), server.rankKeyOf(server.rankScore(run), run.accuracy));
  }
  assert.equal(client.rankScore(runs[0]), 630); /* 0.7×0.5 + 0.2×0.95 + 0.05×0.8 + 0.05 */
  assert.equal(client.rankScore(runs[2]), 1000); /* 분당 600타 넘으면 속도 만점 */
  assert.equal(client.SPEED_FULL, server.SPEED_FULL);
  assert.equal(client.ACCURACY_GROUP, server.ACCURACY_GROUP);
});

test("정확도 90% 미만은 점수가 높아도 90% 이상 뒤에 선다", () => {
  const sloppy = client.rankKeyOf(980, 89);
  const careful = client.rankKeyOf(400, 90);
  assert.ok(careful > sloppy);
});

test("주 단위(한국 시간, 월요일 시작)가 서버와 같다", () => {
  const sundayNight = Date.UTC(2026, 11, 13, 14, 59); /* 12/13(일) 23:59 KST */
  const mondayMorning = Date.UTC(2026, 11, 13, 15, 0); /* 12/14(월) 00:00 KST */
  assert.equal(client.weekKeyOf(sundayNight), "2026w50");
  assert.equal(client.weekKeyOf(mondayMorning), "2026w51");
  for (const now of [sundayNight, mondayMorning, Date.UTC(2027, 0, 1), Date.UTC(2026, 0, 1)]) {
    assert.equal(client.weekKeyOf(now), server.weekKeyOf(now));
  }
});

test("닉네임 규칙(2~12자, 한글·영문·숫자·_ . - 공백)이 서버와 같다", () => {
  const samples = ["  칼퇴\n 요정  ", "가", "가나다라마바사아자차카타", "가나다라마바사아자차카타파", "<b>", "abc_.-1", "zero​width", 42, ""];
  for (const sample of samples) assert.equal(client.cleanNickname(sample), server.cleanNickname(sample), String(sample));
  assert.equal(client.cleanNickname("  칼퇴\n 요정  "), "칼퇴 요정");
  assert.equal(client.cleanNickname("가"), null);
  assert.equal(client.cleanNickname("zero​width"), null);
});

test("평균 타수 = 두벌식 타수 ÷ 입력 시간", () => {
  assert.equal(keyStrokes("과"), 3);
  assert.equal(keyStrokes("닭"), 4);
  assert.equal(keyStrokes("안녕하세요!"), 13);
  assert.equal(client.strokesPerMinute(150, 30000), 300);
  assert.equal(client.strokesPerMinute(150, 0), 0);
  assert.equal(client.strokesPerMinute(150, 30000), server.strokesPerMinute(150, 30000));
});

test("기본 닉네임은 계정 id를 그대로 보여 주지 않는다", () => {
  const name = server.defaultNicknameOf("0x0000000000000000000000000000000000c0ffee");
  assert.match(name, /^[0-9A-Z]{4}$/);
  assert.equal(name, server.defaultNicknameOf("0x0000000000000000000000000000000000c0ffee"));
  assert.notEqual(name, server.defaultNicknameOf("someone-else"));
});
