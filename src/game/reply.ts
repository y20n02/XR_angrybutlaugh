import { liveAccuracy } from "./hangul.ts";

const endings = [
  ["잖아요", "자나요"], ["잖아", "자나"], ["거든요", "거든여"],
  ["거든", "거등"], ["거든", "거덩"], ["하세요", "하세여"],
  ["세요", "세여"], ["죠", "죵"], ["죠", "져"], ["죠", "지요"],
  ["게요", "게여"], ["예요", "에요"], ["요", "여"], ["요", "용"],
  ["요", "욤"], ["할게", "할께"], ["야지", "야징"], ["자", "쟈"],
];

const compact = (s: string) => s.replace(/[\s\p{P}]/gu, "");
const styleAccuracy = 0.9;

// Match content first so punctuation never shifts later character positions.
export function judgeReply(target: string, typed: string) {
  const expected = compact(target);
  const actual = compact(typed);
  const chars = Array.from(expected);
  const entered = Array.from(actual);
  const length = chars.length;
  let style: "spacing" | "punctuation" | "ending" | null = null;
  if (expected === actual) {
    if (target !== typed) {
      style = target.replace(/\s/gu, "") === typed.replace(/\s/gu, "") ? "spacing" : "punctuation";
    }
  } else {
    if (endings.some(([from, to]) => expected.endsWith(from) &&
      actual === expected.slice(0, -from.length) + to)) style = "ending";
  }
  const errors = style ? 0 : Math.max(length, entered.length)
    - chars.filter((char, i) => char === entered[i]).length;
  const matching = style ? length * styleAccuracy : Math.max(0, length - errors);
  // A missing final character stays within the regular typo rules.
  const unfinished = !style && entered.length >= 3 && length - entered.length >= 2
    && expected.startsWith(actual);
  return { style, errors, matching, length, unfinished };
}

export function replyAccuracy(typed: string, target: string) {
  if (!compact(typed)) return 0;
  if (judgeReply(target, typed).style) return styleAccuracy * 100;
  return liveAccuracy(compact(typed), compact(target));
}

export function curseMental(mental: number) {
  return Math.max(0, mental - 10);
}

const PROFANITY = [
  "ㅗ",
  "씨발", "시발", "씨팔", "시팔", "씨바", "시바", "씨벌", "시벌", "씹팔", "쉬발", "ㅆㅂ", "ㅅㅂ",
  "병신", "븅신", "빙신", "병쉰", "ㅂㅅ", "개새끼", "개새꺄", "개색기", "개새기", "개쉐끼", "ㄱㅅㄲ",
  "좆", "존나", "졸라", "존내", "존니", "ㅈㄴ", "지랄", "지럴", "ㅈㄹ", "꺼져", "닥쳐", "닥치고",
  "엿먹어", "염병", "미친놈", "미친년", "미친새끼", "개같네", "개소리", "개자식",
];

export function containsProfanity(input: string) {
  const compact = input.normalize("NFC").replace(/[\s\p{P}\p{S}\p{Cf}]+/gu, "");
  return PROFANITY.some((word) => compact.includes(word));
}
