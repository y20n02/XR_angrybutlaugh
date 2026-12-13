/**
 * 온라인 순위 서버 테스트 (실행: 프로젝트 폴더에서 npx -y @agent8/gameserver-node test)
 * 테스트끼리 서로 영향을 주지 않게 테스트마다 다른 장소·난이도 순위표와 다른 계정을 씀
 * 테스트 서버는 이전 connect 값을 이어 쓰므로 isGuest를 항상 적어 줌
 * 입력 시간은 3초(서버가 대결 시작부터 잰 시간 안)로 두고, 평균 타수 = 유효 타수 × 20
 */

const TYPING_MS = 3000;
const stats = (overrides: Record<string, unknown> = {}) => {
  const { cpm = 300, ...rest } = overrides as { cpm?: number } & Record<string, unknown>;
  return { scenario: "office", difficulty: 0, validStrokes: Math.round((cpm as number) * TYPING_MS / 60000), typingMs: TYPING_MS, accuracy: 95, feverHits: 8, feverTotal: 10, stareWon: true, ...rest };
};

/** 대결 시작 → 클리어 기록 올리기 */
async function clear(server: any, overrides: Record<string, unknown> = {}) {
  const run = stats(overrides);
  const { attemptId } = await server.beginRankedRun(run.scenario, run.difficulty);
  return server.submitRankedClear(attemptId, run);
}

async function errorOf(promise: Promise<unknown>): Promise<string> {
  try { await promise; return ""; } catch (error: any) { return String(error?.message ?? error); }
}

describe("닉네임", () => {
  test("처음엔 기본 이름이고, 정하면 정리된 값이 저장된다", async (server) => {
    server.connect({ account: "nick-a", isGuest: false });
    const before = await server.getMyRankProfile();
    expect(before.isCustom).toBe(false);
    expect(before.canSave).toBe(true);
    expect(before.nickname).toMatch(/^[0-9A-Z]{4}$/);
    const saved = await server.setMyRankNickname("  칼퇴\n 요정  ");
    expect(saved.nickname).toBe("칼퇴 요정");
    const after = await server.getMyRankProfile();
    expect(after).toEqual({ nickname: "칼퇴 요정", isCustom: true, canSave: true });
  });

  test("1자·13자 이상·특수문자는 거절한다", async (server) => {
    server.connect({ account: "nick-b", isGuest: false });
    expect(await errorOf(server.setMyRankNickname("가"))).toContain("INVALID_NICKNAME");
    expect(await errorOf(server.setMyRankNickname("가나다라마바사아자차카타파"))).toContain("INVALID_NICKNAME");
    expect(await errorOf(server.setMyRankNickname("<b>hi</b>"))).toContain("INVALID_NICKNAME");
    expect(await errorOf(server.setMyRankNickname(42))).toContain("INVALID_NICKNAME");
  });
});

describe("로그인", () => {
  test("게스트는 순위표를 볼 수 있지만 닉네임·기록은 저장할 수 없다", async (server) => {
    server.connect({ account: "guest-a", isGuest: true });
    expect((await server.getMyRankProfile()).canSave).toBe(false);
    expect(await errorOf(server.setMyRankNickname("손님"))).toContain("LOGIN_REQUIRED");
    expect(await errorOf(clear(server, { scenario: "team", difficulty: 0 }))).toContain("LOGIN_REQUIRED");
    const view = await server.getTypingLeaderboard("team", 0, "all");
    expect(view.rows).toHaveLength(0);
  });
});

describe("기록 올리기", () => {
  test("대결 시작 번호가 없거나 다르거나 다시 쓰면 거절한다", async (server) => {
    server.connect({ account: "attempt-a", isGuest: false });
    expect(await errorOf(server.submitRankedClear("nope", stats()))).toContain("INVALID_ATTEMPT");
    const { attemptId } = await server.beginRankedRun("office", 0);
    expect(await errorOf(server.submitRankedClear("other", stats()))).toContain("INVALID_ATTEMPT");
    const second = await server.beginRankedRun("office", 0);
    await server.submitRankedClear(second.attemptId, stats());
    expect(await errorOf(server.submitRankedClear(second.attemptId, stats()))).toContain("INVALID_ATTEMPT");
    expect(attemptId === second.attemptId).toBe(false); /* 테스트 도구의 .not은 스택이 넘쳐서 직접 비교 */
  });

  test("시작한 장소·난이도와 다른 기록은 거절한다", async (server) => {
    server.connect({ account: "attempt-b", isGuest: false });
    const { attemptId } = await server.beginRankedRun("office", 0);
    expect(await errorOf(server.submitRankedClear(attemptId, stats({ difficulty: 2 })))).toContain("INVALID_ATTEMPT");
  });

  test("대결 시간보다 긴 입력 시간, 말이 안 되는 값은 거절한다", async (server) => {
    server.connect({ account: "submit-a", isGuest: false });
    expect(await errorOf(clear(server, { typingMs: 60000 }))).toContain("INVALID_RUN");
    expect(await errorOf(clear(server, { accuracy: 120 }))).toContain("INVALID_RUN");
    expect(await errorOf(clear(server, { feverHits: 11 }))).toContain("INVALID_RUN");
    expect(await errorOf(clear(server, { validStrokes: 100 }))).toContain("INVALID_RUN"); /* 분당 2000타 */
    expect(await errorOf(clear(server, { stareWon: "yes" }))).toContain("INVALID_RUN");
    expect(await errorOf(server.beginRankedRun("home", 0))).toContain("INVALID_SCENARIO");
  });

  test("평균 타수와 점수는 서버가 계산한다 (300타·95%·피버 8/10·성공 → 630점)", async (server) => {
    server.connect({ account: "submit-b", isGuest: false });
    const result = await clear(server, { scenario: "office", difficulty: 1, score: 1000 });
    expect(result.status).toBe("saved");
    expect(result.averageWpm).toBe(300);
    expect(result.score).toBe(630);
    expect(result.weeklyRank).toBe(1);
    expect(result.participants).toBe(1);
  });

  test("더 낮은 기록은 최고 기록을 바꾸지 않는다", async (server) => {
    server.connect({ account: "submit-c", isGuest: false });
    const board = { scenario: "team", difficulty: 1 };
    await clear(server, { ...board, cpm: 500 });
    const worse = await clear(server, { ...board, cpm: 200 });
    expect(worse.status).toBe("unchanged");
    expect(worse.previousScore).toBe(worse.bestScore);
    const better = await clear(server, { ...board, cpm: 600 });
    expect(better.status).toBe("saved");
    expect(better.bestScore).toBeGreaterThan(worse.bestScore);
  });
});

describe("순위표", () => {
  test("정확도 90% 미만은 점수가 높아도 90% 이상 뒤에 선다", async (server) => {
    const board = { scenario: "shop", difficulty: 2 };
    server.connect({ account: "rank-fast-but-sloppy", isGuest: false });
    await server.setMyRankNickname("빠른데엉성");
    await clear(server, { ...board, cpm: 600, accuracy: 85 });
    server.connect({ account: "rank-good", isGuest: false });
    await server.setMyRankNickname("정확");
    await clear(server, { ...board, cpm: 300, accuracy: 95 });
    server.connect({ account: "rank-best", isGuest: false });
    await server.setMyRankNickname("일등");
    await clear(server, { ...board, cpm: 500, accuracy: 99 });

    const view = await server.getTypingLeaderboard("shop", 2, "all");
    expect(view.participants).toBe(3);
    expect(view.rows.map((row: any) => row.nickname)).toEqual(["일등", "정확", "빠른데엉성"]);
    expect(view.rows.map((row: any) => row.rank)).toEqual([1, 2, 3]);
    expect(view.myRank).toBe(1);
    expect(view.speedDelta).toBeNull();

    server.connect({ account: "rank-good", isGuest: false });
    const mine = await server.getTypingLeaderboard("shop", 2, "all");
    expect(mine.myRank).toBe(2);
    expect(mine.speedDelta).toBe(200); /* 바로 위 '일등' 500타 - 내 300타 */
    expect(mine.rows.filter((row: any) => row.isMine).map((row: any) => row.nickname)).toEqual(["정확"]);
  });

  test("10위 밖이면 위 3명과 내 앞뒤 기록을 보여 준다", async (server) => {
    const board = { scenario: "office", difficulty: 2 };
    for (let i = 0; i < 12; i += 1) {
      server.connect({ account: `many-${i}` });
      await clear(server, { ...board, cpm: 600 - i * 20 });
    }
    const view = await server.getTypingLeaderboard("office", 2, "week");
    expect(view.myRank).toBe(12);
    expect(view.rows.map((row: any) => row.rank)).toEqual([1, 2, 3, 11, 12]);
    expect(view.rows[3].gapBefore).toBe(true);
    expect(view.rows[4].isMine).toBe(true);
    expect(view.speedDelta).toBe(20);
  });

  test("닉네임을 바꾸면 이미 올라간 기록의 이름도 바뀐다", async (server) => {
    server.connect({ account: "rename-a", isGuest: false });
    await clear(server, { scenario: "shop", difficulty: 0 });
    const before = await server.getTypingLeaderboard("shop", 0, "all");
    expect(before.rows[0].nicknameIsDefault).toBe(true);
    await server.setMyRankNickname("새이름");
    const view = await server.getTypingLeaderboard("shop", 0, "week");
    expect(view.rows[0].nickname).toBe("새이름");
    expect(view.rows[0].nicknameIsDefault).toBe(false);
  });

  test("다른 사람의 계정 id는 보내지 않는다", async (server) => {
    const board = { scenario: "team", difficulty: 2 };
    server.connect({ account: "secret-a", isGuest: false });
    await clear(server, { ...board, cpm: 500 });
    server.connect({ account: "secret-b", isGuest: false });
    const result = await clear(server, { ...board, cpm: 300 });
    expect(JSON.stringify(result).includes("secret-")).toBe(false);
    const view = await server.getTypingLeaderboard("team", 2, "all");
    expect(JSON.stringify(view).includes("secret-")).toBe(false);
    expect(view.rows.map((row: any) => row.isMine)).toEqual([false, true]);
  });

  test("기록이 없으면 내 순위는 비어 있다", async (server) => {
    server.connect({ account: "empty-a", isGuest: false });
    const view = await server.getTypingLeaderboard("shop", 1, "week");
    expect(view.myRank).toBeNull();
    expect(view.speedDelta).toBeNull();
    expect(view.rows).toHaveLength(0);
    expect(view.week).toMatch(/^\d{4}w\d{2}$/);
  });

  test("잘못된 순위표 요청은 거절한다", async (server) => {
    server.connect({ account: "bad-board", isGuest: false });
    expect(await errorOf(server.getTypingLeaderboard("office", 0, "month"))).toContain("INVALID_PERIOD");
    expect(await errorOf(server.getTypingLeaderboard("office", 5, "week"))).toContain("INVALID_LEVEL");
  });
});
