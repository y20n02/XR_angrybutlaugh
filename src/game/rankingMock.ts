/* [추가 12/13] 개발용 가짜 순위 서버: npm run dev에서 주소 뒤에 ?rankmock을 붙이면 사용 (배포 파일에는 안 들어감)
   server/src/server.ts와 같은 함수 이름·응답 모양을 흉내 내고, 순위표마다 예시 플레이어를 채워 둠
   ?rankmock=guest 는 로그인하지 않은 플레이어 (닉네임·기록 저장이 LOGIN_REQUIRED로 거절됨) */
import { cleanNickname, rankKeyOf, rankScore, strokesPerMinute, weekKeyOf, type ClearStats, type RankRow } from "./rankingRules";

const SAMPLE_NAMES = ["무소음키보드", "칼퇴요정", "침착한감자", "대리의품격", "정시퇴근", "타자왕", "말빨장인", "차분한곰", "반박러", "웃는얼굴", "할말은함", "존댓말장인", "커피수혈", "야근반대", "팀플생존자", "손님은왕", "진상퇴치", "평화주의자", "참을인", "한마디만"];

type Row = Omit<RankRow, "rank" | "isMine" | "gapBefore"> & { account: string; rankKey: number };

export function createMockRanking({ guest = false } = {}) {
  const me = "mock-me";
  let nickname: string | null = null;
  let attempt: { id: string; scenario: string; difficulty: number } | null = null;
  const boards = new Map<string, Row[]>();

  const boardOf = (scenario: string, difficulty: number, period: string) => {
    const id = period === "week" ? `${scenario}-${difficulty}-${weekKeyOf(Date.now())}` : `${scenario}-${difficulty}`;
    let rows = boards.get(id);
    if (!rows) {
      let seed = Array.from(id).reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) >>> 0;
      const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      rows = SAMPLE_NAMES.slice(0, period === "week" ? 12 : 20).map((name, index) => {
        const run = { averageWpm: Math.round(180 + random() * 380), accuracy: Math.round(82 + random() * 18), feverHits: Math.round(4 + random() * 6), feverTotal: 10, stareWon: random() > 0.25 };
        const score = rankScore(run);
        return { ...run, account: `mock-${index}`, nickname: index % 7 === 6 ? `${(index * 7919).toString(36).toUpperCase().slice(-4)}` : name, nicknameIsDefault: index % 7 === 6, score, rankKey: rankKeyOf(score, run.accuracy) };
      });
      boards.set(id, rows);
    }
    return rows;
  };
  const rankOf = (rows: Row[], rankKey: number) => rows.filter((row) => row.rankKey > rankKey).length + 1;
  const sorted = (rows: Row[]) => [...rows].sort((a, b) => b.rankKey - a.rankKey);
  /* 서버처럼 계정 id는 빼고 내 기록인지만 표시 */
  const view = (rows: Row[], { account, rankKey, ...row }: Row, gapBefore = false): RankRow => ({ ...row, rank: rankOf(rows, rankKey), isMine: account === me, gapBefore });
  const requireLogin = () => { if (guest) throw new Error("LOGIN_REQUIRED"); };

  const api: Record<string, (...args: any[]) => unknown> = {
    getMyRankProfile: () => ({ nickname: nickname ?? "M0CK", isCustom: !!nickname, canSave: !guest }),
    setMyRankNickname: (value: unknown) => {
      requireLogin();
      const clean = cleanNickname(value);
      if (!clean) throw new Error("INVALID_NICKNAME");
      nickname = clean;
      boards.forEach((rows) => rows.forEach((row) => { if (row.account === me) { row.nickname = clean; row.nicknameIsDefault = false; } }));
      return { nickname };
    },
    beginRankedRun: (scenario: string, difficulty: number) => {
      attempt = { id: `mock-${Date.now()}`, scenario, difficulty };
      return { attemptId: attempt.id };
    },
    submitRankedClear: (attemptId: string, clear: ClearStats) => {
      requireLogin();
      if (!attempt || attempt.id !== attemptId) throw new Error("INVALID_ATTEMPT");
      attempt = null;
      const averageWpm = strokesPerMinute(clear.validStrokes, clear.typingMs);
      const run = { averageWpm, accuracy: Math.round(clear.accuracy), feverHits: clear.feverHits, feverTotal: clear.feverTotal, stareWon: clear.stareWon };
      const score = rankScore(run);
      const record: Row = { ...run, account: me, nickname: nickname ?? "M0CK", nicknameIsDefault: !nickname, score, rankKey: rankKeyOf(score, run.accuracy) };
      const standing = (period: "week" | "all") => {
        const rows = boardOf(clear.scenario, clear.difficulty, period);
        const index = rows.findIndex((row) => row.account === me);
        const previous = index >= 0 ? rows[index] : null;
        const improved = !previous || previous.rankKey < record.rankKey;
        if (improved) { if (index >= 0) rows[index] = record; else rows.push(record); }
        const best = improved ? record : previous!;
        return { improved, previousScore: previous ? previous.score : null, bestScore: best.score, rank: rankOf(rows, best.rankKey), participants: rows.length };
      };
      const week = standing("week");
      const all = standing("all");
      return { status: all.improved ? "saved" : "unchanged", score, averageWpm, bestScore: all.bestScore, previousScore: all.previousScore, weeklyRank: week.rank, participants: week.participants, allRank: all.rank, allParticipants: all.participants };
    },
    getTypingLeaderboard: (scenario: string, difficulty: number, period: "week" | "all") => {
      const rows = boardOf(scenario, difficulty, period);
      const ranked = sorted(rows);
      const index = ranked.findIndex((row) => row.account === me);
      const mine = index >= 0 ? ranked[index] : null;
      const above = mine ? ranked.filter((row) => row.rankKey > mine.rankKey).pop() ?? null : null;
      const shown = index >= 10
        ? [...ranked.slice(0, 3).map((row) => view(rows, row)), ...ranked.slice(index - 1, index + 2).map((row, i) => view(rows, row, i === 0))]
        : ranked.slice(0, 10).map((row) => view(rows, row));
      return { scenario, difficulty, period, week: weekKeyOf(Date.now()), rows: shown, myRank: mine ? rankOf(rows, mine.rankKey) : null, participants: rows.length, speedDelta: mine && above ? above.averageWpm - mine.averageWpm : null };
    },
  };

  return {
    remoteFunction: async (name: string, args: unknown[] = []) => {
      await new Promise((resolve) => window.setTimeout(resolve, 250)); /* 서버처럼 살짝 기다림 */
      const fn = api[name];
      if (!fn) throw new Error(`UNKNOWN_FUNCTION ${name}`);
      return fn(...args);
    },
  };
}
