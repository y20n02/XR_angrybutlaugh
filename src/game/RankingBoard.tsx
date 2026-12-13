/* [추가 12/13] 종합 순위표 — 김세영 Verse8 순위표 버전(verse8.io/H6T8e7G)의 화면·문구·조작을 옮겨 옴
   (그 버전의 소스 파일은 받지 못해서, 배포된 게임 화면과 같게 다시 작성)
   - useRanking: 대결 시작 때 서버에 시작을 알리고(beginRankedRun), 클리어 때 기록을 올림(submitRankedClear). 순위표 창 열기·닫기
   - RankingSummary: STAGE CLEAR 결과 6칸 아래 '이번 주 N위 / M명 · 개인 최고 기록 갱신/유지 · 순위표 보기'
   - RankingBoard: 상황(회사·학교·카페) · 난이도(하·중·상) · 기간(이번 주·역대)을 골라 보는 순위표 창
     타이틀 '순위표'와 결과 화면 '순위표 보기'에서 열림. ESC로 닫고, 창이 열려 있는 동안 다른 화면은 키 입력을 받지 않음
   - 닉네임은 순위표 창에서 정함. 정하지 않으면 '유저-XXXX'로 올라가고, Verse8 로그인한 플레이어만 저장할 수 있음 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Text from "../locales/ko.json";
import { EnterKey, EscKey } from "./KeyIcons";
import { beginRankedRun, errorHas, getMyRankProfile, getTypingLeaderboard, rankingServer, setMyRankNickname, submitRankedClear } from "./ranking";
import { cleanNickname, type ClearStats, type Leaderboard, type Period, type RankProfile } from "./rankingRules";
import "./ranking.css";

const L = Text.leaderboard;
const SCENARIO_IDS = ["office", "team", "shop"];

/* 순위표 위치·크기 조절 (김세영 버전 값). Verse8 편집기의 DebugPanel에서만 보이고 배포 파일에는 안 들어감. 기본값은 ranking.css */
if (import.meta.env.DEV) {
  const px = (value: number, min: number, max: number, cssVar: string, label: string) => ({ value, min, max, step: 1, cssVar, unit: "px", label });
  (window as any).DebugPanel?.define({
    rankingUi: {
      _label: "종합 순위표 화면",
      openX: px(0, -80, 80, "--rank-open-x", "결과 순위 버튼 가로 위치"),
      openY: px(0, -60, 60, "--rank-open-y", "결과 순위 버튼 세로 위치"),
      openW: px(185, 140, 280, "--rank-open-w", "결과 순위 버튼 너비"),
      openH: px(44, 34, 68, "--rank-open-h", "결과 순위 버튼 높이"),
      boardX: px(0, -100, 100, "--rank-board-x", "순위 팝업 가로 위치"),
      boardY: px(0, -80, 80, "--rank-board-y", "순위 팝업 세로 위치"),
      boardW: px(820, 620, 1120, "--rank-board-w", "순위 팝업 너비"),
      boardH: px(650, 420, 680, "--rank-board-h", "순위 팝업 높이"),
      filterX: px(0, -30, 30, "--rank-filter-x", "상황·난이도 필터 가로 위치"),
      filterY: px(0, -20, 20, "--rank-filter-y", "상황·난이도 필터 세로 위치"),
      filterW: px(52, 34, 90, "--rank-filter-w", "상황 필터 버튼 너비"),
      filterH: px(34, 28, 52, "--rank-filter-h", "상황 필터 버튼 높이"),
      periodX: px(0, -30, 30, "--rank-period-x", "기간 탭 가로 위치"),
      periodY: px(0, -20, 20, "--rank-period-y", "기간 탭 세로 위치"),
      periodW: px(76, 54, 120, "--rank-period-w", "기간 탭 너비"),
      periodH: px(34, 28, 52, "--rank-period-h", "기간 탭 높이"),
      backX: px(0, -50, 50, "--rank-back-x", "결과 복귀 버튼 가로 위치"),
      backY: px(0, -30, 30, "--rank-back-y", "결과 복귀 버튼 세로 위치"),
      backW: px(210, 160, 320, "--rank-back-w", "결과 복귀 버튼 너비"),
      backH: px(42, 32, 64, "--rank-back-h", "결과 복귀 버튼 높이"),
    },
    rankingAdvanced: {
      _label: "고급 순위표 조작부",
      nicknameX: px(0, -30, 30, "--rank-name-x", "닉네임 입력칸 가로 위치"),
      nicknameY: px(0, -20, 20, "--rank-name-y", "닉네임 입력칸 세로 위치"),
      nicknameW: px(190, 120, 280, "--rank-name-w", "닉네임 입력칸 너비"),
      nicknameH: px(34, 28, 52, "--rank-name-h", "닉네임 입력칸 높이"),
      nicknameSaveX: px(0, -30, 30, "--rank-name-save-x", "닉네임 저장 버튼 가로 위치"),
      nicknameSaveY: px(0, -20, 20, "--rank-name-save-y", "닉네임 저장 버튼 세로 위치"),
      nicknameSaveW: px(72, 56, 120, "--rank-name-save-w", "닉네임 저장 버튼 너비"),
      nicknameSaveH: px(34, 28, 52, "--rank-name-save-h", "닉네임 저장 버튼 높이"),
    },
  });
}

export type Submission = { status: "offline" | "pending" | "login" | "saved" | "unchanged" | "error"; rank?: number; count?: number };
export type BoardFilter = { scenario: string; difficulty: number };

export function useRanking() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<BoardFilter>({ scenario: "office", difficulty: 0 });
  const [backLabel, setBackLabel] = useState(L.back);
  const [submission, setSubmission] = useState<Submission>({ status: "offline" });
  const attempt = useRef<Promise<string | null> | null>(null);

  /** 대결 시작: 서버에 시작 시각을 남김 (연결이 안 되면 이번 판은 기록만 못 올림) */
  const beginRun = useCallback((scenario: string, difficulty: number) => {
    setSubmission({ status: "pending" });
    attempt.current = beginRankedRun(scenario, difficulty).then((result) => result.attemptId, () => null);
  }, []);

  /** 스테이지 클리어: 기록 올리기 → 결과 화면의 순위 줄에 표시 */
  const submitClear = useCallback((stats: ClearStats) => {
    const pending = attempt.current;
    attempt.current = null;
    if (!pending) { setSubmission({ status: "offline" }); return; }
    setSubmission({ status: "pending" });
    pending
      .then((attemptId) => {
        if (!attemptId) return null;
        return submitRankedClear(attemptId, stats).then(
          (result): Submission => ({ status: result.status, rank: result.weeklyRank, count: result.participants }),
          (error): Submission => ({ status: errorHas(error, "LOGIN_REQUIRED") ? "login" : errorHas(error, "OFFLINE") ? "offline" : "error" }),
        );
      })
      .then((next) => setSubmission(next ?? { status: "offline" }));
  }, []);

  const openBoard = useCallback((scenario: string, difficulty: number, back: string = L.back) => {
    setFilter({ scenario, difficulty });
    setBackLabel(back);
    setOpen(true);
  }, []);
  const closeBoard = useCallback(() => setOpen(false), []);

  return { open, filter, backLabel, submission, beginRun, submitClear, openBoard, closeBoard };
}

export function RankingSummary({ submission, onOpen }: { submission: Submission; onOpen: () => void }) {
  const { status, rank, count } = submission;
  const rankText = (status === "saved" || status === "unchanged") && rank && count
    ? L.rankSummary.replace("{rank}", String(rank)).replace("{count}", String(count))
    : L.noRank;
  const bestText = status === "saved" ? L.bestUpdated
    : status === "unchanged" ? L.bestKept
      : status === "pending" ? L.bestPending
        : status === "login" ? L.loginRequired
          : status === "error" ? L.unranked
            : L.bestUnavailable;
  return (
    <div className="ranking-summary" data-ui>
      <span className="ranking-summary-rank">{rankText}</span>
      <span className="ranking-summary-best">{bestText}</span>
      {/* [수정 12/13] 결과 화면에서 Enter = 랭킹 보기 (Space는 다음으로) → 버튼에 Enter 키 표시 */}
      <button className="ranking-pixel-button ranking-open-button" onClick={onOpen}>{L.view} <EnterKey className="ranking-open-key" /></button>
    </div>
  );
}

export function RankingBoard({ open, initial, backLabel = L.back, onClose }: { open: boolean; initial: BoardFilter; backLabel?: string; onClose: () => void }) {
  const [scenario, setScenario] = useState(initial.scenario);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [period, setPeriod] = useState<Period>("week");
  const [online, setOnline] = useState<boolean | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [profile, setProfile] = useState<RankProfile | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  /* 열려 있는 동안: ESC로 닫기, Tab은 창 안에서만 돌기, 다른 키는 뒤 화면(타이틀 메뉴·결과 화면)에 넘기지 않음 */
  useEffect(() => {
    if (!open) { restoreFocus.current?.focus(); restoreFocus.current = null; return; }
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      else if (event.key === "Tab") {
        const items = panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)");
        if (!items?.length) event.preventDefault();
        else if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === panel.current)) { event.preventDefault(); items[items.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
      }
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  /* 열 때마다 연 곳(결과 화면의 장소·난이도, 타이틀의 현재 장소)으로 맞추고 이번 주부터 보여 줌 */
  useEffect(() => {
    if (!open) return;
    setScenario(initial.scenario);
    setDifficulty(initial.difficulty);
    setPeriod("week");
    setBoard(null);
    setFailed(false);
  }, [open, initial.scenario, initial.difficulty]);

  /* 서버 연결 확인 + 내 닉네임 */
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setOnline(null);
    setProfile(null);
    setDraft("");
    setMessage("");
    rankingServer().then((remote) => {
      if (!alive) return;
      setOnline(!!remote);
      if (!remote) { setMessage(L.nicknameOffline); return; }
      getMyRankProfile().then(
        (result) => { if (alive) { setProfile(result); setDraft(result.isCustom ? result.nickname : ""); } },
        () => { if (alive) setMessage(L.nicknameLoadError); },
      );
    });
    return () => { alive = false; };
  }, [open]);

  /* 순위표 불러오기 (필터를 바꾸거나 닉네임을 저장하면 다시) */
  useEffect(() => {
    if (!open || !online) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    getTypingLeaderboard(scenario, difficulty, period)
      .then((data) => { if (alive) setBoard(data); }, () => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, online, scenario, difficulty, period, version]);

  const saveNickname = (event: FormEvent) => {
    event.preventDefault();
    const name = cleanNickname(draft);
    if (!name) { setMessage(L.nicknameInvalid); return; }
    if (!online) { setMessage(L.nicknameOffline); return; }
    setSaving(true);
    setMessage("");
    setMyRankNickname(name)
      .then((result) => {
        setProfile({ nickname: result.nickname, isCustom: true, canSave: true });
        setDraft(result.nickname);
        setMessage(L.nicknameSaved);
        setVersion((value) => value + 1);
      })
      .catch((error) => setMessage(errorHas(error, "LOGIN_REQUIRED") ? L.nicknameLogin : errorHas(error, "INVALID_NICKNAME") ? L.nicknameInvalid : L.nicknameSaveError))
      .finally(() => setSaving(false));
  };

  if (!open) return null;
  const rows = board?.rows ?? [];
  const status = online === false ? L.offline : online === null || loading ? L.loading : failed ? L.loadError : rows.length === 0 ? L.empty : "";
  const nicknameNote = message || (profile && !profile.canSave ? L.nicknameLogin : "");
  const scope = period === "week" ? L.periodWeek : L.periodAll;
  const gapText = !board ? L.noData
    : board.myRank === null ? L.noRank
      : board.speedDelta === null ? L.noGap
        : board.speedDelta > 0 ? L.strokes.replace("{value}", String(board.speedDelta))
          : L.speedAhead;

  return (
    <div className="ranking-overlay" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
      <section ref={panel} tabIndex={-1} className="ranking-board pixel-panel" role="dialog" aria-modal="true" aria-labelledby="ranking-title" data-ui>
        <header className="ranking-header">
          <h2 id="ranking-title">{L.title}</h2>
          <div className="ranking-filters" aria-label={L.filterLabel}>
            {L.scenarios.map((label, index) => {
              const id = SCENARIO_IDS[index];
              return <button key={id} className={`ranking-pixel-button${scenario === id ? " is-selected" : ""}`} aria-pressed={scenario === id} onClick={() => setScenario(id)}>{label}</button>;
            })}
            {Text.ui.difficultyShort.map((label, index) => (
              <button key={label} className={`ranking-pixel-button ranking-level${difficulty === index ? " is-selected" : ""}`} aria-pressed={difficulty === index} onClick={() => setDifficulty(index)}>{label}</button>
            ))}
          </div>
          <div className="ranking-periods" role="tablist" aria-label={L.title}>
            {([{ value: "week", label: L.periodWeek }, { value: "all", label: L.periodAll }] as const).map((item) => (
              <button key={item.value} role="tab" aria-selected={period === item.value} className={`ranking-pixel-button${period === item.value ? " is-selected" : ""}`} onClick={() => setPeriod(item.value)}>{item.label}</button>
            ))}
          </div>
        </header>

        <div className="ranking-nickname-bar">
          <div className="ranking-nickname-current">
            <b>{L.nickname}</b>
            <span>{profile ? `${profile.isCustom ? "" : L.nicknamePrefix}${profile.nickname}` : online === false ? L.noRank : L.nicknameProfileLoading}</span>
          </div>
          <form className="ranking-nickname-form" onSubmit={saveNickname}>
            <label className="ranking-sr-only" htmlFor="ranking-nickname-input">{L.nicknameInput}</label>
            <input id="ranking-nickname-input" autoComplete="nickname" maxLength={12} value={draft} onChange={(event) => { setDraft(event.target.value); setMessage(""); }} placeholder={L.nicknamePlaceholder} />
            <button className="ranking-pixel-button" disabled={!online || !profile || !profile.canSave || saving}>{saving ? L.nicknameSaving : L.nicknameSave}</button>
          </form>
          {nicknameNote && <span className="ranking-nickname-message" role="status">{nicknameNote}</span>}
        </div>

        <div className="ranking-table-scroll">
          <table className="ranking-table">
            <caption>{L.tableCaption}</caption>
            <thead>
              <tr>{[L.rank, L.nickname, L.speed, L.accuracy, L.fever, L.stare, L.score].map((label) => <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.flatMap((row, index) => {
                const line = (
                  <tr key={`${row.rank}-${row.nickname}-${index}`} className={`${row.rank <= 3 ? `ranking-place-${row.rank}` : ""}${row.isMine ? " is-mine" : ""}`}>
                    <td><b>{row.rank}</b></td>
                    <td>{row.nicknameIsDefault ? L.nicknamePrefix : ""}{row.nickname}</td>
                    <td>{row.averageWpm}</td>
                    <td>{row.accuracy}%</td>
                    <td>{row.feverHits}/{row.feverTotal}</td>
                    <td>{row.stareWon ? L.success : L.failure}</td>
                    <td>{L.points.replace("{value}", String(row.score))}</td>
                  </tr>
                );
                /* 위 3명과 내 앞뒤 기록 사이는 ··· 로 구분 */
                return row.gapBefore ? [<tr key={`gap-${index}`} className="ranking-gap"><td colSpan={7}>···</td></tr>, line] : [line];
              })}
            </tbody>
          </table>
          {status && <p className="ranking-message" role="status">{status}</p>}
        </div>

        <footer className="ranking-footer">
          <div>
            <b>{board?.myRank ? `${L.rank} ${board.myRank}` : board ? L.noRecord : L.noData}</b>
            <span>{board ? L.participantSummary.replace("{scope}", scope).replace("{rank}", String(board.myRank ?? L.noRank)).replace("{count}", String(board.participants)) : L.noData}</span>
          </div>
          <div>
            <b>{L.rankGap}</b>
            <span>{gapText}</span>
          </div>
          <button className="ranking-pixel-button ranking-back-button" onClick={onClose}>{backLabel} <EscKey /></button>
        </footer>
      </section>
    </div>
  );
}
