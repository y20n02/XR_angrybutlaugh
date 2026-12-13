/* [추가 12/13] 온라인 순위 규칙과 주고받는 값 모양 (기획: 수정내역_김세영.md 6번, 화면: 김세영 Verse8 순위표 버전)
   - 점수 계산은 서버(server/src/server.ts)가 함. 여기 있는 식은 서버와 똑같아야 함 (tests/ranking.test.ts가 비교)
   - 종합 점수(0~1000) = 평균 타수 70% + 정확도 20% + 피버타임 정답률 5% + 눈 피하지 마 성공 5%
   - 평균 타수는 분당 SPEED_FULL타에서 만점, 정확도 90% 미만 기록은 90% 이상 기록 뒤에 줄 섬 */

export const SPEED_FULL = 600;
export const ACCURACY_GROUP = 90;
const GROUP_BONUS = 10000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Period = "week" | "all";
/** 클리어 때 서버에 보내는 값 (점수·평균 타수는 서버가 계산) */
export type ClearStats = { scenario: string; difficulty: number; validStrokes: number; typingMs: number; accuracy: number; feverHits: number; feverTotal: number; stareWon: boolean };
export type ClearResult = { status: "saved" | "unchanged"; score: number; averageWpm: number; bestScore: number; previousScore: number | null; weeklyRank: number; participants: number; allRank: number; allParticipants: number };
/** 순위표 한 줄. 서버는 다른 사람 계정 id를 보내지 않고, 내 기록인지만 isMine으로 알려 줌 */
export type RankRow = { rank: number; nickname: string; nicknameIsDefault: boolean; averageWpm: number; accuracy: number; feverHits: number; feverTotal: number; stareWon: boolean; score: number; isMine: boolean; gapBefore: boolean };
export type Leaderboard = { scenario: string; difficulty: number; period: Period; week: string; rows: RankRow[]; myRank: number | null; participants: number; speedDelta: number | null };
export type RankProfile = { nickname: string; isCustom: boolean; canSave: boolean };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function rankScore(run: { averageWpm: number; accuracy: number; feverHits: number; feverTotal: number; stareWon: boolean }): number {
  const speed = clamp(run.averageWpm, 0, SPEED_FULL) / SPEED_FULL;
  const accuracy = clamp(run.accuracy, 0, 100) / 100;
  const fever = run.feverTotal > 0 ? clamp(run.feverHits, 0, run.feverTotal) / run.feverTotal : 0;
  const stare = run.stareWon ? 1 : 0;
  return Math.round(1000 * (0.7 * speed + 0.2 * accuracy + 0.05 * fever + 0.05 * stare));
}

export function rankKeyOf(score: number, accuracy: number): number {
  return score + (accuracy >= ACCURACY_GROUP ? GROUP_BONUS : 0);
}

/** 분당 타수 (유효 타수 ÷ 입력 시간) — 결과 화면 '평균 타이핑 속도'와 순위표 '평균 타수' */
export function strokesPerMinute(strokes: number, milliseconds: number): number {
  return milliseconds > 0 ? Math.round(strokes * 60000 / milliseconds) : 0;
}

/** 한국 시간 기준 ISO 주 (월요일 시작). 예: "2026w50" */
export function weekKeyOf(now: number): string {
  const kst = new Date(now + KST_OFFSET_MS);
  const day = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${day.getUTCFullYear()}w${String(week).padStart(2, "0")}`;
}

/** 닉네임 정리: 공백 하나로, 한글·영문·숫자와 _ . - 공백만 2~12자. 안 되면 null (김세영 버전 규칙) */
export function cleanNickname(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  return /^[\p{L}\p{N}_. -]{2,12}$/u.test(name) ? name : null;
}
