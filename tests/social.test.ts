import {test} from "node:test";
import assert from "node:assert/strict";
import {replyReward, startingSocial} from "../src/game/social.ts";
const rules = {socialMax:100, socialStareWin:10};
for (const n of [1,3,4,5]) {
  test("social score for " + n + " rounds", () => {
    const start = startingSocial(rules.socialMax);
    assert.equal(start, 50);
    const gains = Array.from({length:n}, (_,i)=>replyReward(rules,n,i));
    const afterReplies = gains.reduce((v,g)=>v+g,start);
    assert.equal(afterReplies,90);
    assert.equal(afterReplies + rules.socialStareWin,100);
    assert.ok(gains.every(g=>Number.isInteger(g) && g>0));
  });
}
