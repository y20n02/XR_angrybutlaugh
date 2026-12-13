/* [추가 12/12] STAGE CLEAR 이후 보상 흐름
   ① clear    : 결과 화면 + 아래 가운데 Space 키가 눌리는 모양으로 깜빡임
   ② progress : (자격증을 새로 받지 않았을 때) 이 상황의 자격증 진척도 n / 3 + 한마디 → 맵으로 / 타이틀로
   ③ stamp    : (상 난이도를 처음 깼을 때) 화면 전체가 쾅! 흔들리며 [자격 인증!] 도장 + 훈장 수여 + "OO 달성!!"
                 세 자격증을 모두 모았으면 Space 키가 다시 나오고 ④로, 아니면 맵으로 / 타이틀로
   ④ master   : 사회생활 만렙 달성 — 현수막, 팡파르(빰빠라밤), 폭죽, 꽃가루 → 잠시 뒤 '홈으로' 버튼
   키: Space(또는 Enter)로 다음, ←→로 맵으로/타이틀로 선택. 연출 중에는 잠깐 입력을 막아 실수로 넘기지 않게 함 */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import Text from "../locales/ko.json";
import { Medal, PixelSprite, gridFromRows, outlined } from "./Medal";
import type { MedalKind } from "./Medal";
import { KeyHints, LeftRightKeys, SpaceKey } from "./KeyIcons";
import { withJosa } from "./hangul";
import "./rewards.css";

export type Reward = {
  scenario: MedalKind;
  prevProgress: number;                        /* 이번 판 전에 깬 난이도 수 (0~3) */
  progress: number;                            /* 이번 판 후 깬 난이도 수 (0~3) */
  newCert: boolean;                            /* 이번에 자격증을 처음 받음 */
  certificates: Record<MedalKind, boolean>;    /* 이번 판 후 자격증 보유 여부 */
};

type Step = "clear" | "progress" | "stamp" | "master";
const KINDS: MedalKind[] = ["office", "team", "shop"];
/* 단계마다 입력을 받기 시작하는 시점 (ms): 연출을 다 보기 전에 넘어가지 않게 */
const READY_MS: Record<Step, number> = { clear: 500, progress: 600, stamp: 1700, master: 3200 };
/* 빰-빠-라-밤! [시작 ms, 음 높이 Hz, 길이 초] — 같은 시점의 음은 화음 */
const FANFARE: [number, number, number][] = [
  [0, 523, 0.12], [140, 523, 0.12], [280, 523, 0.12], [420, 784, 0.55], [420, 523, 0.55],
  [1100, 659, 0.12], [1240, 784, 0.12], [1380, 1047, 0.8], [1380, 659, 0.8],
];
const CONFETTI_COLORS = ["#ffd84a", "#ff8ad8", "#6fd3ff", "#8be0b0", "#ff6b7a", "#f1edff", "#f09a4a"];
/* 꽃가루: 매번 같은 모양이 나오게 고정된 난수로 만듦 */
const CONFETTI = Array.from({ length: 72 }, (_, i) => {
  const rand = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { left: rand(1) * 100, delay: rand(2) * 2.4, duration: 2.6 + rand(3) * 2.2, size: 6 + Math.floor(rand(4) * 3) * 3, color: CONFETTI_COLORS[Math.floor(rand(5) * CONFETTI_COLORS.length)], sway: (rand(6) - 0.5) * 140 };
});
const FIREWORKS = [
  { left: 14, top: 30, delay: 0.5, color: "#ffd84a" }, { left: 86, top: 26, delay: 1.1, color: "#ff8ad8" },
  { left: 24, top: 70, delay: 1.7, color: "#6fd3ff" }, { left: 77, top: 68, delay: 2.3, color: "#8be0b0" },
];
/* 픽셀 나팔 (오른쪽을 향함. 오른쪽 나팔은 CSS로 좌우 뒤집음) */
const TRUMPET = outlined(gridFromRows([
  ".....l.l.l.......",
  ".....g.g.g.....lg",
  ".....g.g.g....lgg",
  "lgggggggggggggggg",
  "dgggggggggggggggg",
  ".....g.....d..dgg",
  ".....ggggggd...dg",
  "................d",
], { g: "#ffd84a", l: "#fff3b0", d: "#c88a1e" }));

/* 하/중/상 진척 칸 */
export function ProgressPips({ count }: { count: number }) {
  return <span className="progress-pips">{Text.ui.difficultyShort.map((label, index) => <i key={label} className={index < count ? "on" : ""}>{label}</i>)}</span>;
}

/* 진척도만큼 아래에서부터 색이 차오르는 훈장 */
function FillingMedal({ kind, from, to, size }: { kind: MedalKind; from: number; to: number; size: number }) {
  const [value, setValue] = useState(from);
  useEffect(() => { const timer = window.setTimeout(() => setValue(to), 450); return () => window.clearTimeout(timer); }, [to]);
  return (
    <span className="filling-medal" style={{ height: size, width: (size * 25) / 35 }}>
      <Medal kind={kind} earned={false} />
      <span className="filling-medal-color" style={{ clipPath: `inset(${(1 - value / 3) * 100}% 0 0 0)` }}><Medal kind={kind} earned /></span>
    </span>
  );
}

export default function WinFlow({ reward, children, onTone, onExit, onImpact, onClearEnter }: { reward: Reward; children: ReactNode; onTone: (frequency: number, duration?: number) => void; onExit: (to: "map" | "title") => void; onImpact?: (seconds: number) => void /* [추가 12/12] 도장·팡파레 동안 배경음악을 잠깐 줄임 */; onClearEnter?: () => void /* [추가 12/13] 결과 화면에서 Enter → 랭킹 보기 (Space는 다음으로) */ }) {
  const [step, setStep] = useState<Step>("clear");
  const [ready, setReady] = useState(false);
  const [choice, setChoice] = useState(0);
  const allDone = KINDS.every((kind) => reward.certificates[kind]);
  const certCount = KINDS.filter((kind) => reward.certificates[kind]).length;
  const certName = (Text.scenarios as Record<string, { certificate: string }>)[reward.scenario].certificate;
  const showsChoice = step === "progress" || (step === "stamp" && !allDone);

  /* 단계별 효과음 + 입력 대기 시간 */
  useEffect(() => {
    setReady(false);
    const timers: number[] = [];
    const at = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
    at(READY_MS[step], () => setReady(true));
    if (step === "progress") { at(450, () => onTone(990, 0.08)); at(600, () => onTone(1320, 0.12)); }
    if (step === "stamp") {
      onImpact?.(1.8);
      at(330, () => { onTone(70, 0.45); onTone(110, 0.3); onTone(1760, 0.05); }); /* 쾅! */
      at(640, () => onTone(1320, 0.08));                                         /* 훈장 착 */
      at(1000, () => onTone(880, 0.1)); at(1110, () => onTone(1175, 0.1)); at(1220, () => onTone(1568, 0.28));
    }
    if (step === "master") {
      onImpact?.(3.4);
      FANFARE.forEach(([ms, frequency, duration]) => at(ms, () => onTone(frequency, duration)));
      [1900, 2250, 2600, 2950].forEach((ms, index) => at(ms, () => onTone(1500 + index * 180, 0.04))); /* 폭죽 펑 */
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const next = () => {
    if (!ready) return;
    onTone(760, 0.1);
    if (step === "clear") { setStep(reward.newCert ? "stamp" : "progress"); return; }
    if (step === "stamp" && allDone) { setStep("master"); return; }
    if (step === "master") { onExit("title"); return; }
    onExit(choice === 0 ? "map" : "title");
  };

  const latest = useRef({ next, showsChoice, ready, step, onClearEnter });
  latest.current = { next, showsChoice, ready, step, onClearEnter };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const current = latest.current;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) && current.showsChoice) {
        event.preventDefault();
        if (current.ready) { setChoice((old) => 1 - old); onTone(440, 0.05); }
        return;
      }
      /* [추가 12/13] STAGE CLEAR 결과 화면: Enter는 랭킹 창 열기, Space만 다음으로 */
      if ((event.key === "Enter" || event.code === "NumpadEnter") && current.step === "clear" && current.onClearEnter) {
        event.preventDefault();
        if (!event.repeat) { onTone(760, 0.08); current.onClearEnter(); }
        return;
      }
      if (event.code === "Space" || event.key === "Enter" || event.code === "NumpadEnter") {
        event.preventDefault();
        if (!event.repeat) current.next();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onTone]);

  const nextKey = <button className={`next-key${ready ? " is-ready" : ""}`} onClick={next} aria-label="Space"><SpaceKey /></button>;
  const choices = (
    <>
      <div className="ending-actions win-choice">
        {([{ label: Text.ui.toMap, to: "map" }, { label: Text.ui.toTitle, to: "title" }] as const).map((item, index) => (
          <button key={item.to} className={choice === index ? "action-button is-chosen" : "text-button"} onMouseEnter={() => setChoice(index)} onClick={() => onExit(item.to)}>{choice === index && "▶ "}{item.label}</button>
        ))}
      </div>
      <KeyHints className="win-choice-hint" items={[{ keys: <LeftRightKeys />, label: Text.keys.select }, { keys: <SpaceKey />, label: Text.keys.decide }]} />
    </>
  );

  return (
    <div className={`win-flow step-${step}`}>
      {step === "clear" && <>{children}{nextKey}</>}

      {step === "progress" && (
        <div className="reward-card pixel-panel">
          <p className="reward-kicker">{Text.reward.collectionKicker}</p>
          <FillingMedal kind={reward.scenario} from={reward.prevProgress} to={reward.progress} size={150} />
          <h2 className="reward-title">{certName} <b>{reward.progress} / 3</b></h2>
          <ProgressPips count={reward.progress} />
          <p className="reward-line">{reward.progress >= 3 ? Text.reward.progressDone.replace("{name}", certName) : Text.reward.progressLine.replace("{name}", withJosa(certName, "이", "가"))}</p>
          {choices}
        </div>
      )}

      {step === "stamp" && (
        <div className="stamp-scene">
          <div className="stamp-flash" />
          <div className="stamp-body">
            <div className="stamp-rays" />
            <div className="cert-stamp">{Text.reward.stampLabel}</div>
            <Medal kind={reward.scenario} earned size={190} className="stamp-medal" title={certName} />
            <h2 className="stamp-title">{Text.reward.stampTitle.replace("{name}", certName)}</h2>
            <div className="stamp-footer">
              <div className="master-progress">
                <span>{Text.reward.masterProgress.replace("{count}", String(certCount))}</span>
                <span className="mini-medals">{KINDS.map((kind) => <Medal key={kind} kind={kind} earned={reward.certificates[kind]} size={36} />)}</span>
              </div>
              {!allDone && choices}
            </div>
          </div>
          {allDone && nextKey}
        </div>
      )}

      {step === "master" && (
        <div className="master-scene">
          <div className="confetti" aria-hidden="true">
            {CONFETTI.map((piece, index) => <i key={index} style={{ left: `${piece.left}%`, width: piece.size, height: piece.size, background: piece.color, animationDelay: `${piece.delay}s`, animationDuration: `${piece.duration}s`, "--sway": `${piece.sway}px` } as CSSProperties} />)}
          </div>
          {FIREWORKS.map((burst, index) => (
            <div key={index} className="firework" style={{ left: `${burst.left}%`, top: `${burst.top}%`, animationDelay: `${burst.delay}s`, color: burst.color } as CSSProperties} aria-hidden="true">
              {Array.from({ length: 12 }, (_, dot) => <i key={dot} style={{ "--angle": `${dot * 30}deg`, animationDelay: `${burst.delay}s` } as CSSProperties} />)}
            </div>
          ))}
          <div className="master-banner">
            <span className="banner-rope rope-left" /><span className="banner-rope rope-right" />
            <span className="banner-tail tail-left" /><span className="banner-tail tail-right" />
            <div className="banner-cloth"><b>{Text.reward.masterBanner}</b></div>
          </div>
          <div className="trumpet trumpet-left"><PixelSprite grid={TRUMPET} /><em>{Text.reward.fanfare}</em></div>
          <div className="trumpet trumpet-right"><PixelSprite grid={TRUMPET} /><em>{Text.reward.fanfare}</em></div>
          <p className="master-line">{Text.reward.masterLine}</p>
          <div className="master-medals">{KINDS.map((kind) => <Medal key={kind} kind={kind} earned size={124} className="master-medal" />)}</div>
          <button className={`action-button master-home${ready ? " is-ready" : ""}`} onClick={next} tabIndex={ready ? 0 : -1}>{Text.reward.home} <SpaceKey /></button>
        </div>
      )}
    </div>
  );
}
