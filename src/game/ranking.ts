/* [추가 12/13] 온라인 순위 서버 연결 (Verse8 게임 서버, server/src/server.ts)
   - 순위가 필요할 때(대결 시작·클리어·순위표)만 서버에 연결함. 연결이 안 되면 게임은 그대로 진행
   - npm run dev에서는 Verse8 '미리보기' 서버에 연결함. 주소 뒤에 ?rankmock을 붙이면 가짜 순위로 화면 확인 (개발용)
     ?rankmock=guest 는 로그인하지 않은 플레이어 흉내 */
import type { ClearResult, ClearStats, Leaderboard, Period, RankProfile } from "./rankingRules";

type Remote = { remoteFunction: (name: string, args?: unknown[]) => Promise<any> };

const CONNECT_TIMEOUT_MS = 8000;
const RETRY_AFTER_MS = 30000;

let connecting: Promise<Remote | null> | null = null;
let failedAt = 0;

async function connectRemote(): Promise<Remote | null> {
  if (import.meta.env.DEV) {
    const mock = new URLSearchParams(window.location.search).get("rankmock");
    if (mock !== null) {
      const { createMockRanking } = await import("./rankingMock");
      return createMockRanking({ guest: mock === "guest" });
    }
  }
  /* 연결 부분만 필요할 때 불러옴. "@agent8/gameserver" 전체를 불러오면 SDK가 창이 포커스될 때마다
     게임 서버에 저절로 연결을 시도해서(순위를 안 쓰는 화면에서도) 일부러 연결 클래스만 가져옴 */
  const { GameServer } = await import("@agent8/gameserver/dist/src/server/GameServer");
  const server = GameServer.getInstance();
  let timer = 0;
  try {
    const connected = await Promise.race([
      server.connect().then((ok) => ok, () => false),
      new Promise<boolean>((resolve) => { timer = window.setTimeout(() => resolve(false), CONNECT_TIMEOUT_MS); }),
    ]);
    if (connected) return server;
  } finally {
    window.clearTimeout(timer);
  }
  /* 연결 실패: 계속 다시 연결하려고 하지 않게 끊음 */
  void server.disconnect().catch(() => undefined);
  return null;
}

/** 서버에 연결 (한 번 성공하면 재사용, 실패하면 잠시 뒤 다시 시도) */
export function rankingServer(): Promise<Remote | null> {
  if (!connecting) {
    if (Date.now() - failedAt < RETRY_AFTER_MS) return Promise.resolve(null);
    connecting = connectRemote().catch(() => null).then((remote) => {
      if (!remote) { connecting = null; failedAt = Date.now(); }
      return remote;
    });
  }
  return connecting;
}

async function call<T>(name: string, args: unknown[] = []): Promise<T> {
  const remote = await rankingServer();
  if (!remote) throw new Error("OFFLINE");
  return remote.remoteFunction(name, args) as Promise<T>;
}

export const getMyRankProfile = () => call<RankProfile>("getMyRankProfile");
export const setMyRankNickname = (nickname: string) => call<{ nickname: string }>("setMyRankNickname", [nickname]);
export const beginRankedRun = (scenario: string, difficulty: number) => call<{ attemptId: string }>("beginRankedRun", [scenario, difficulty]);
export const submitRankedClear = (attemptId: string, stats: ClearStats) => call<ClearResult>("submitRankedClear", [attemptId, stats]);
export const getTypingLeaderboard = (scenario: string, difficulty: number, period: Period) => call<Leaderboard>("getTypingLeaderboard", [scenario, difficulty, period]);

/** 서버 오류 메시지에 이 코드가 들어 있는지 */
export function errorHas(error: unknown, code: string): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(code);
}
