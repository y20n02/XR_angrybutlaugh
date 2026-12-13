# Answer evaluation server

Setup and Verse8 deployment details: [../docs/answer-evaluation.md](../docs/answer-evaluation.md).

This directory must run in a trusted server process, never in the browser bundle. Supply `AI_URL`, `AI_MODEL`, `AI_KEY` using the host's server-only secret environment. Do not use a `VITE_` prefix for secrets. No credentials are included.

# Ranking game server (Agent8 GameServer)

`src/server.ts` is the Verse8 game server that stores the online ranking (one best record per player, per place × difficulty, all-time and this week). It was scaffolded with `npx -y @agent8/gameserver-node init` and is built and deployed by Verse8 together with the game.

- Functions (same names as 김세영's Verse8 ranking build, verse8.io/H6T8e7G): `getMyRankProfile`, `setMyRankNickname`, `beginRankedRun(scenario, difficulty)`, `submitRankedClear(attemptId, stats)`, `getTypingLeaderboard(scenario, difficulty, period)`.
- The server computes the average keystrokes per minute and the score (speed 70%, accuracy 20%, fever 5%, stare 5%); records below 90% accuracy rank after the rest. The typing time sent at clear must fit inside the time since `beginRankedRun`.
- Only Verse8 logged-in players can save a nickname or a record (`$sender.isGuest` → `LOGIN_REQUIRED`). Other players' account ids are never returned.
- The score rules are duplicated in `src/game/rankingRules.ts`; `tests/ranking.test.ts` checks that both match.
- Local screen check without a server: `npm run dev`, then open `http://localhost:5173/?rankmock` (or `?rankmock=guest`).
- Tests: `npx -y @agent8/gameserver-node test` (run from the project root)
- The answer evaluation files above (`index.mjs`, `evaluator.mjs`) are separate and are not part of the game server build.
