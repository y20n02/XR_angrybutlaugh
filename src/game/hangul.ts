/* [추가 12/12] 실시간 정확도: 입력한 지점까지만 목표 문장과 비교
   - 완성된 글자는 그대로 비교 (맞으면 정답, 다르면 오타)
   - 마지막 글자(아직 치는 중일 수 있음)는 자판 입력 순서로 풀어서 비교:
     목표 글자를 치는 도중이면 정답으로, 이미 어긋났으면 바로 오타로 셈
     예) 목표 "각" ← "가" 정답 / "거" 오타,  목표 "가방" ← "갑" 정답 (받침 ㅂ이 다음 글자 '방'으로 넘어갈 수 있음) */

const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const JUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅗㅏ", "ㅗㅐ", "ㅗㅣ", "ㅛ", "ㅜ", "ㅜㅓ", "ㅜㅔ", "ㅜㅣ", "ㅠ", "ㅡ", "ㅡㅣ", "ㅣ"];
const JONG = ["", "ㄱ", "ㄲ", "ㄱㅅ", "ㄴ", "ㄴㅈ", "ㄴㅎ", "ㄷ", "ㄹ", "ㄹㄱ", "ㄹㅁ", "ㄹㅂ", "ㄹㅅ", "ㄹㅌ", "ㄹㅍ", "ㄹㅎ", "ㅁ", "ㅂ", "ㅂㅅ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
/* 낱자로 입력 중인 겹모음·겹받침 (예: 'ㅘ', 'ㄳ') */
const COMPAT: Record<string, string> = { "ㅘ": "ㅗㅏ", "ㅙ": "ㅗㅐ", "ㅚ": "ㅗㅣ", "ㅝ": "ㅜㅓ", "ㅞ": "ㅜㅔ", "ㅟ": "ㅜㅣ", "ㅢ": "ㅡㅣ", "ㄳ": "ㄱㅅ", "ㄵ": "ㄴㅈ", "ㄶ": "ㄴㅎ", "ㄺ": "ㄹㄱ", "ㄻ": "ㄹㅁ", "ㄼ": "ㄹㅂ", "ㄽ": "ㄹㅅ", "ㄾ": "ㄹㅌ", "ㄿ": "ㄹㅍ", "ㅀ": "ㄹㅎ", "ㅄ": "ㅂㅅ" };

/** 글자를 자판에서 누르는 순서대로 풀어 씀 ("과" → "ㄱㅗㅏ", "닭" → "ㄷㅏㄹㄱ") */
export function toKeys(text: string): string {
  let keys = "";
  for (const char of text) {
    const code = char.charCodeAt(0) - 0xac00;
    if (code >= 0 && code < 11172) {
      keys += CHO[Math.floor(code / 588)] + JUNG[Math.floor((code % 588) / 28)] + JONG[code % 28];
    } else {
      keys += COMPAT[char] ?? char;
    }
  }
  return keys;
}

/** [추가 12/13] 자판을 누르는 횟수 (두벌식 유효 타수). 예) "과" → 3, "닭" → 4 — 순위표 '평균 타수' */
export function keyStrokes(text: string): number {
  return Array.from(toKeys(text)).length;
}

/** 입력한 지점까지의 정확도(0~100). 아무것도 안 쳤으면 0 */
export function liveAccuracy(typed: string, target: string): number {
  const typedChars = Array.from(typed);
  const targetChars = Array.from(target);
  if (!typedChars.length) return 0;
  const last = typedChars.length - 1;
  let correct = 0;
  typedChars.forEach((char, index) => {
    if (index < last) { if (char === targetChars[index]) correct += 1; return; }
    /* 마지막 글자: 목표를 치는 도중이면 정답 */
    if (index < targetChars.length && toKeys(targetChars.slice(index).join("")).startsWith(toKeys(char))) correct += 1;
  });
  return Math.round((correct / typedChars.length) * 100);
}

/* [추가 12/12] 받침에 따라 조사 고르기: withJosa("팀플 생존왕", "이", "가") → "팀플 생존왕이" */
export function hasBatchim(word: string): boolean {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0;
}

export function withJosa(word: string, afterBatchim: string, afterVowel: string): string {
  return word + (hasBatchim(word) ? afterBatchim : afterVowel);
}
