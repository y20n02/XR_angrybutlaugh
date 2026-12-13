import test from "node:test";
import assert from "node:assert/strict";
import { judgeReply, replyAccuracy, curseMental } from "../src/game/reply.ts";
import text from "../src/locales/ko.json" with { type: "json" };

test("all scripted answers and spacing variants", () => {
  for (const scenario of Object.values(text.scenarios)) for (const level of scenario.levels)
    for (const {target} of level.rounds) {
      const exact = judgeReply(target, target);
      assert.equal(exact.style, null);
      assert.equal(exact.matching, exact.length);
      const typed = target.replace(/\s/g, "") + " ";
      const result = judgeReply(target, typed);
      assert.equal(result.style, "spacing");
      assert.equal(result.errors, 0);
      assert.equal(result.matching, result.length * 0.9);
      assert.equal(replyAccuracy(typed, target), 90);
    }
});
test("only sentence-final variants qualify", () => {
  for (const [target, typed] of [["남은 아니지! 근데 니가 나는 아니잖아?!","남은 아니지! 근데 니가 나는 아니자나?!"],["과장님이시잖아요!","과장님이시자나요!"],["그거죠!","그거죵!"]]) {
    assert.equal(judgeReply(target, typed).style, "ending");
    assert.equal(replyAccuracy(typed, target), 90);
  }
  assert.equal(judgeReply("잖아 지금", "자나 지금").style, null);
  assert.equal(judgeReply("나는 아니잖아?!", "너는 아니자나?!").style, null);
  assert.equal(judgeReply("나는 아니잖아?!", "나는아니잖아?").errors, 0);
  assert.equal(judgeReply("나는 아니잖아?!", "너는아니잖아?!").errors, 1);
  assert.equal(replyAccuracy("나는아니", "나는 아니잖아?!"),100);
});
test("curse takes ten mental points without going below zero", () => {
  assert.equal(curseMental(100),90);
  assert.equal(curseMental(5),0);
});
test("punctuation does not shift letters or stack penalties", () => {
  const target = "아니, 그건 아니잖아?!";
  for (const typed of ["아니 그건 아니잖아","아니, 그건 아니잖아!?","아니그건아니잖아...","아니! 그건 아니잖아?!"]) {
    const result = judgeReply(target, typed);
    assert.equal(result.style, "punctuation");
    assert.equal(result.errors, 0);
    assert.equal(result.matching, result.length * 0.9);
    assert.equal(replyAccuracy(typed, target), 90);
  }
  assert.equal(replyAccuracy(target, target), 100);
  assert.equal(replyAccuracy("아니 그건",target),100);
  assert.equal(replyAccuracy("아니그건아니자나",target),90);
  assert.equal(judgeReply(target,"아니 그건 아니잖니").errors,1);
  assert.equal(judgeReply(target,"!?").matching,0);
});
test("Yeonjae targets support exact, punctuation, and ending judgments", async () => {
  const { containsProfanity } = await import("../src/game/reply.ts");
  for (const scenario of Object.values(text.scenarios)) for (const level of scenario.levels)
    for (const {target} of level.rounds) {
      assert.equal(containsProfanity(target), false, target);
      assert.equal(replyAccuracy(target, target), 100);
      assert.equal(replyAccuracy(target + "!?", target), 90);
    }
  const target = text.scenarios.office.levels[0].rounds[1].target;
  const typed = target.replace(/잖아(?=[!?]*$)/, "자나").replaceAll(" ", "") + "!?";
  assert.equal(judgeReply(target, typed).style, "ending");
  assert.equal(replyAccuracy(typed, target), 90);
  for (const word of ["ㅗ", "ㅅ ㅂ", "씨!발", "꺼져"]) assert.equal(containsProfanity(word), true);
  for (const lines of Object.values(text.ui.replyReactions)) assert.equal(new Set(lines).size,5);
});
test("unfinished replies must match the beginning, with a real ending missing", () => {
  const full = "그럼 지난번에 보내주신 지시 메일 같이 확인해 볼까요?";
  const partial = "그럼 지난번에 보내주신 지시 메일 같이 확인?";
  assert.equal(judgeReply(full, partial).unfinished, true);
  assert.equal(judgeReply(full, "그럼지난번에…").unfinished, true);
  assert.equal(judgeReply(full, "그럼 지난번에 보내주신 지시 메일 같이 확인해 볼").unfinished, true);
  for (const other of ["", "그럼", "그럼 지시메일", "그럼 잔번에", full, full.slice(0,-2), full.slice(0,-1), "아무말"]) {
    assert.equal(judgeReply(full, other).unfinished, false);
  }
  assert.equal(judgeReply("아니잖아?", "아니자나").style, "ending");
  assert.equal(judgeReply("아니잖아?", "아니자나").unfinished, false);
});

for (const [stage, scenario] of Object.entries(text.scenarios)) {
  for (const [level, { rounds }] of scenario.levels.entries()) {
    test(`unfinished replies across all ${stage} level ${level+1} targets`, () => {
      for (const { target } of rounds) {
        const letters = Array.from(target.replace(/[\s\p{P}]/gu, ""));
        assert.ok(letters.length >= 5, target);
        for (let i = 3; i <= letters.length - 2; i++) {
          const prefix = letters.slice(0, i).join("");
          for (const reply of [prefix, prefix + "?", prefix + "…"]) {
            assert.equal(judgeReply(target, reply).unfinished, true, target + " / " + reply);
          }
          assert.equal(judgeReply(target, "X" + prefix.slice(1)).unfinished, false);
        }
        assert.equal(judgeReply(target, letters.slice(0,-1).join("")).unfinished, false);
        assert.equal(judgeReply(target, target).unfinished, false);
      }
    });
  }
}
