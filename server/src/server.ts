/**
 * 웃으며 화내기 — 온라인 순위 서버 (Agent8 GameServer)
 *
 * 기획: 수정내역_김세영.md 「6. 종합 순위 시스템 기획 및 화면 시안」, ranking-collection.html
 * 화면·흐름: 김세영 Verse8 순위표 버전(verse8.io/H6T8e7G)과 같은 함수 이름·응답 모양으로 다시 만듦
 *   (그 버전의 서버 코드는 받지 못해서 점수 계산·저장 방식은 여기서 새로 정함)
 *
 * - 순위표는 장소(office·team·shop) × 난이도(0 하·1 중·2 상) × 기간(이번 주·역대)마다 따로 있음
 * - 한 순위표에 플레이어당 기록 1개 (아이템 id = 계정). 더 좋은 기록일 때만 바꿈
 * - 종합 점수(0~1000) = 평균 타수 70% + 정확도 20% + 피버타임 정답률 5% + 눈 피하지 마 성공 5%
 *   평균 타수는 분당 SPEED_FULL타에서 만점. 정확도 90% 미만 기록은 90% 이상 기록 뒤에 줄 섬
 * - 점수·평균 타수는 클라이언트가 보낸 값을 쓰지 않고 여기서 계산함
 *   (대결 시작 때 beginRankedRun으로 서버 시각을 남기고, 클리어 때 입력 시간이 그보다 길면 거절)
 * - Verse8 로그인한 플레이어만 기록·닉네임을 저장할 수 있음 (게스트는 LOGIN_REQUIRED)
 * - 점수 규칙을 바꾸면 src/game/rankingRules.ts도 똑같이 바꿔야 함 (tests/ranking.test.ts가 비교)
 *
 * Globals: $global, $sender, $lock. 모든 메서드는 누구나 부를 수 있는 공개 API라서
 * 계정은 항상 $sender.account로만 정하고, 입력값은 모두 검사함. 다른 사람의 계정 id는 응답에 넣지 않음.
 */

export const SCENARIOS = ["office", "team", "shop"];
export const LEVELS = [0, 1, 2];
export const PERIODS = ["week", "all"];
export const SPEED_FULL = 600;
export const ACCURACY_GROUP = 90;
const GROUP_BONUS = 10000;
const MAX_CPM = 1500;
const MAX_STROKES = 20000;
const MAX_FEVER = 50;
const TOP_LIMIT = 10;
const TOP_WITH_ME = 3;
const TIME_SLACK_MS = 3000;
const ATTEMPT_MAX_MS = 2 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Run = { scenario: string; level: number; averageWpm: number; accuracy: number; feverHits: number; feverTotal: number; stareWon: boolean };
type Entry = Run & { account: string; nickname: string; nicknameIsDefault: boolean; score: number; rankKey: number; updatedAt: number; __id?: string };
type Clear = { scenario: string; level: number; validStrokes: number; typingMs: number; accuracy: number; feverHits: number; feverTotal: number; stareWon: boolean };
type Attempt = { id: string; scenario: string; level: number; startedAt: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 종합 점수 0~1000 */
export function rankScore(run: Pick<Run, "averageWpm" | "accuracy" | "feverHits" | "feverTotal" | "stareWon">): number {
  const speed = clamp(run.averageWpm, 0, SPEED_FULL) / SPEED_FULL;
  const accuracy = clamp(run.accuracy, 0, 100) / 100;
  const fever = run.feverTotal > 0 ? clamp(run.feverHits, 0, run.feverTotal) / run.feverTotal : 0;
  const stare = run.stareWon ? 1 : 0;
  return Math.round(1000 * (0.7 * speed + 0.2 * accuracy + 0.05 * fever + 0.05 * stare));
}

/** 정렬 기준: 정확도 90% 이상 기록이 항상 앞에 오도록 큰 값을 더함 */
export function rankKeyOf(score: number, accuracy: number): number {
  return score + (accuracy >= ACCURACY_GROUP ? GROUP_BONUS : 0);
}

/** 분당 타수 (유효 타수 ÷ 입력 시간) */
export function strokesPerMinute(strokes: number, milliseconds: number): number {
  return milliseconds > 0 ? Math.round(strokes * 60000 / milliseconds) : 0;
}

/** 한국 시간 기준 ISO 주 (월요일 시작). 예: "2026w50" */
export function weekKeyOf(now: number): string {
  const kst = new Date(now + KST_OFFSET_MS);
  const day = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday); /* 그 주의 목요일이 속한 해가 ISO 연도 */
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${day.getUTCFullYear()}w${String(week).padStart(2, "0")}`;
}

export function boardIdOf(scenario: string, level: number, period: string, now: number): string {
  return period === "week" ? `rank-${scenario}-${level}-${weekKeyOf(now)}` : `rank-${scenario}-${level}`;
}

/** 닉네임 정리: 공백 하나로, 한글·영문·숫자와 _ . - 공백만 2~12자. 안 되면 null */
export function cleanNickname(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  return /^[\p{L}\p{N}_. -]{2,12}$/u.test(name) ? name : null;
}

/** 닉네임을 정하지 않은 플레이어의 기본 이름 (화면에는 "유저-" + 이 값). 계정 id를 그대로 보여 주지 않음 */
export function defaultNicknameOf(account: string): string {
  let hash = 2166136261;
  for (let i = 0; i < account.length; i += 1) hash = Math.imul(hash ^ account.charCodeAt(i), 16777619) >>> 0;
  return hash.toString(36).toUpperCase().padStart(4, "0").slice(-4);
}

function validBoard(scenario: unknown, level: unknown, period: unknown) {
  if (typeof scenario !== "string" || !SCENARIOS.includes(scenario)) throw new Error("INVALID_SCENARIO");
  if (typeof level !== "number" || !LEVELS.includes(level)) throw new Error("INVALID_LEVEL");
  if (typeof period !== "string" || !PERIODS.includes(period)) throw new Error("INVALID_PERIOD");
}

function isCount(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function isRate(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

export function validClear(input: unknown): Clear {
  const clear = (input ?? {}) as Record<string, unknown>;
  validBoard(clear.scenario, clear.difficulty, "all");
  const { validStrokes, typingMs, accuracy, feverHits, feverTotal, stareWon } = clear;
  if (!isCount(validStrokes, MAX_STROKES) || !isRate(typingMs, ATTEMPT_MAX_MS) || !isRate(accuracy, 100)) throw new Error("INVALID_RUN");
  if (!isCount(feverTotal, MAX_FEVER) || !isCount(feverHits, feverTotal)) throw new Error("INVALID_RUN");
  if (typeof stareWon !== "boolean") throw new Error("INVALID_RUN");
  return { scenario: clear.scenario as string, level: clear.difficulty as number, validStrokes, typingMs, accuracy: Math.round(accuracy), feverHits, feverTotal, stareWon };
}

function requireLogin() {
  if ($sender.isGuest) throw new Error("LOGIN_REQUIRED");
}

/* ---- 순위표 읽기 (계정·정렬 필드 하나씩만 써서 복합 색인이 필요 없게) ---- */

async function entryOf(board: string, account: string): Promise<Entry | null> {
  const [entry] = await $global.getCollectionItems<Entry>(board, { filters: [{ field: "account", operator: "==", value: account }] });
  return entry ?? null;
}

/** 이 기록보다 앞선 기록 수 + 1 (같은 점수는 같은 순위) */
async function rankOf(board: string, rankKey: number): Promise<number> {
  return (await $global.countCollectionItems(board, { filters: [{ field: "rankKey", operator: ">", value: rankKey }] })) + 1;
}

/** 순위표 전체 인원. 방금 쓴 내 기록은 몇 초 동안 세어지지 않을 수 있어서 나를 빼고 센 뒤 더함 */
async function totalOf(board: string, account: string, hasEntry: boolean): Promise<number> {
  const others = await $global.countCollectionItems(board, { filters: [{ field: "account", operator: "!=", value: account }] });
  return others + (hasEntry ? 1 : 0);
}

async function neighbor(board: string, rankKey: number, side: "above" | "below"): Promise<Entry | null> {
  const [entry] = await $global.getCollectionItems<Entry>(board, {
    filters: [{ field: "rankKey", operator: side === "above" ? ">" : "<", value: rankKey }],
    orderBy: [{ field: "rankKey", direction: side === "above" ? "asc" : "desc" }],
    limit: 1,
  });
  return entry ?? null;
}

/** 순위표 한 줄. 계정 id는 보내지 않고, 보는 사람 본인 기록인지만 isMine으로 알려 줌 */
function rowOf(entry: Entry, rank: number, viewer: string, gapBefore = false) {
  const { nickname, nicknameIsDefault, averageWpm, accuracy, feverHits, feverTotal, stareWon, score } = entry;
  return { rank, nickname, nicknameIsDefault, averageWpm, accuracy, feverHits, feverTotal, stareWon, score, isMine: entry.account === viewer, gapBefore };
}

async function myNickname(): Promise<{ nickname: string; isCustom: boolean }> {
  const state = await $global.getMyState();
  const custom = cleanNickname(state.rankNickname);
  return { nickname: custom ?? defaultNicknameOf($sender.account), isCustom: !!custom };
}

export class Server {
  /** 순위표에 쓰는 내 닉네임. 정하지 않았으면 기본 이름, canSave는 로그인 여부 */
  async getMyRankProfile() {
    const { nickname, isCustom } = await myNickname();
    return { nickname, isCustom, canSave: !$sender.isGuest };
  }

  /** 닉네임 정하기·바꾸기. 이미 올라간 내 기록(역대 + 이번 주)의 닉네임도 같이 바꿈 */
  async setMyRankNickname(value: unknown) {
    requireLogin();
    const nickname = cleanNickname(value);
    if (!nickname) throw new Error("INVALID_NICKNAME");
    await $global.updateMyState({ rankNickname: nickname });
    const now = Date.now();
    const boards = SCENARIOS.flatMap((scenario) => LEVELS.flatMap((level) => PERIODS.map((period) => boardIdOf(scenario, level, period, now))));
    await Promise.all(boards.map(async (board) => {
      const entry = await entryOf(board, $sender.account);
      if (entry?.__id) await $global.updateCollectionItem(board, { __id: entry.__id, nickname, nicknameIsDefault: false });
    }));
    return { nickname };
  }

  /** 대결 시작: 서버 시각을 남겨 두고, 클리어 때 이 번호로 기록을 올림 */
  async beginRankedRun(scenario: unknown, difficulty: unknown) {
    validBoard(scenario, difficulty, "all");
    const attempt: Attempt = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, scenario: scenario as string, level: difficulty as number, startedAt: Date.now() };
    await $global.updateMyState({ rankAttempt: attempt });
    return { attemptId: attempt.id };
  }

  /** 스테이지 클리어 기록 올리기. 이번 주·역대 순위표에서 내 최고 기록보다 좋을 때만 바꿈 */
  async submitRankedClear(attemptId: unknown, input: unknown) {
    requireLogin();
    const account = $sender.account;
    const state = await $global.getMyState();
    const attempt = state.rankAttempt as Attempt | null | undefined;
    if (!attempt || typeof attemptId !== "string" || attempt.id !== attemptId) throw new Error("INVALID_ATTEMPT");
    await $global.updateMyState({ rankAttempt: null }); /* 한 번만 쓸 수 있음 */
    const clear = validClear(input);
    const now = Date.now();
    const elapsed = now - attempt.startedAt;
    if (clear.scenario !== attempt.scenario || clear.level !== attempt.level) throw new Error("INVALID_ATTEMPT");
    if (elapsed > ATTEMPT_MAX_MS || clear.typingMs > elapsed + TIME_SLACK_MS) throw new Error("INVALID_RUN");
    const averageWpm = strokesPerMinute(clear.validStrokes, clear.typingMs);
    if (averageWpm > MAX_CPM) throw new Error("INVALID_RUN");

    const run: Run = { scenario: clear.scenario, level: clear.level, averageWpm, accuracy: clear.accuracy, feverHits: clear.feverHits, feverTotal: clear.feverTotal, stareWon: clear.stareWon };
    const score = rankScore(run);
    const rankKey = rankKeyOf(score, run.accuracy);
    const { nickname, isCustom } = await myNickname();
    const record: Entry = { ...run, account, nickname, nicknameIsDefault: !isCustom, score, rankKey, updatedAt: now };

    const [week, all] = await Promise.all(PERIODS.map(async (period) => {
      const board = boardIdOf(run.scenario, run.level, period, now);
      /* 같은 계정의 동시 제출이 둘 다 비교를 통과하지 않도록 잠금 */
      const saved = await $lock(`${board}:${account}`, async () => {
        const previous = await entryOf(board, account);
        if (previous && previous.rankKey >= rankKey) return { improved: false, previous, best: previous };
        await $global.addCollectionItem(board, record, { id: account });
        return { improved: true, previous, best: record };
      });
      const [rank, participants] = await Promise.all([rankOf(board, saved.best.rankKey), totalOf(board, account, true)]);
      return { improved: saved.improved, previousScore: saved.previous ? saved.previous.score : null, bestScore: saved.best.score, rank, participants };
    }));
    return {
      status: all.improved ? "saved" : "unchanged",
      score,
      averageWpm,
      bestScore: all.bestScore,
      previousScore: all.previousScore,
      weeklyRank: week.rank,
      participants: week.participants,
      allRank: all.rank,
      allParticipants: all.participants,
    };
  }

  /** 순위표: 위 10명. 내가 10위 밖이면 위 3명 + 내 앞뒤 기록 */
  async getTypingLeaderboard(scenario: unknown, difficulty: unknown, period: unknown) {
    validBoard(scenario, difficulty, period);
    const now = Date.now();
    const board = boardIdOf(scenario as string, difficulty as number, period as string, now);
    const account = $sender.account;
    const [top, mine] = await Promise.all([
      $global.getCollectionItems<Entry>(board, { orderBy: [{ field: "rankKey", direction: "desc" }], limit: TOP_LIMIT }),
      entryOf(board, account),
    ]);
    const participants = await totalOf(board, account, !!mine);
    /* 같은 점수는 같은 순위 */
    const topRanks = top.map((entry, index) => {
      let first = index;
      while (first > 0 && top[first - 1].rankKey === entry.rankKey) first -= 1;
      return first + 1;
    });
    let rows = top.map((entry, index) => rowOf(entry, topRanks[index], account));
    let myRank: number | null = null;
    let speedDelta: number | null = null;
    if (mine) {
      myRank = await rankOf(board, mine.rankKey);
      const [above, below] = await Promise.all([neighbor(board, mine.rankKey, "above"), neighbor(board, mine.rankKey, "below")]);
      if (above) speedDelta = above.averageWpm - mine.averageWpm;
      if (!top.some((entry) => entry.account === account)) {
        const shown = rows.slice(0, TOP_WITH_ME);
        const aroundEntries = [above, mine, below].filter((entry): entry is Entry => !!entry && !top.slice(0, TOP_WITH_ME).some((row) => row.account === entry.account));
        const aroundRows = await Promise.all(aroundEntries.map(async (entry, index) => rowOf(entry, entry === mine ? myRank! : await rankOf(board, entry.rankKey), account, index === 0)));
        rows = [...shown, ...aroundRows];
      }
    }
    return { scenario, difficulty, period, week: weekKeyOf(now), rows, myRank, participants, speedDelta };
  }
}
