import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ComponentType, CSSProperties, MutableRefObject } from "react";
import Text from "../locales/ko.json";
import { opponentName } from "./maps";
import { speak, stopVoice, unlockVoice } from "./tts";
import type { VoiceRole } from "./tts";
/* [추가 김홍경 12/09] 인트로 대사 TTS 음성 on/off. 남자 목소리 준비 전까지 꺼 둠 (효과음은 그대로) */
const VOICE_ENABLED = false;

/* 게임을 켜면 타이틀 전에 한 번 나오는 오프닝 (90년대 PC 비주얼노벨 스타일).
   가운데 장면 창 + 장식 테두리 + 아래 대사창. 대사는 ko.json의 intro.beats에서 고칩니다.
   - narration: 밤의 자취방, taunt: 그 상대의 맵 + 초상화, finale: 불 꺼진 방
   - [추가 김홍경 12/09] rewind: 불 꺼진 방 + 되감기 효과 ("다시 그 순간으로")
   - [추가 김홍경 12/09] answer: 상대 앞에서 반박(answer)이 입력창에 저절로 타이핑되고, 다 치면 상대 멘탈이 깎이며 놀란 표정
   - [추가 김홍경 12/09] 대사를 TTS로 읽어 줌 (tts.ts). voice로 목소리 역할을 정할 수 있음: narration / male / female / player
   - [수정 김홍경 12/12] 인트로 3장면 구성: ①자취방 독백 → ②되감기 + 한 장면 안에서 동기·팀원·손님이 차례로 왼쪽에서 페이드인 → 도발 → 반박 타이핑 → 페이드아웃 → ③후련한 마무리(ending)
     name: 대사창 이름(예: "영식 · 회사 동기"), ending: 불 켜진 방 + 마지막 문장
   - [수정 김홍경 12/12] 2장면은 세 명이 한 무대에 동시에 서 있고, 말하는 사람만 스포트라이트를 받아 밝고 크게, 나머지는 어둡게 (장면이 끊기지 않음) */
type IntroProps = {
  T: any;
  frameRef: MutableRefObject<((dt: number) => void) | null>;
  Portrait: ComponentType<{ kind: string; face: any; small?: boolean }>;
  onTone: (frequency: number, duration?: number) => void;
  onDone: () => void;
  soundOn: boolean; /* [추가 김홍경 12/09] 효과음 끄면 TTS도 끔 */
};

type Beat = { kind: string; text: string; character?: string; face?: string; answer?: string; mental?: number; voice?: VoiceRole; name?: string }; /* [수정 김홍경 12/12] name 추가 */
const BEATS = Text.intro.beats as Beat[];
/* [추가 김홍경 12/12] 2장면 무대에 왼쪽부터 서는 순서 */
const LINEUP = ["office", "team", "shop"];

/* [추가 김홍경 12/09] 장면마다 누가 읽는지: 따로 안 적으면 상대 = 남자 목소리, 나·마지막 문장 = 주인공, 나머지 = 나레이션 */
function voiceOf(beat: Beat): VoiceRole {
  if (beat.voice) return beat.voice;
  if (beat.kind === "answer" || beat.kind === "finale" || beat.kind === "ending" || beat.name === Text.intro.me) return "player";
  if (beat.character) return "male";
  return "narration";
}

/* [추가 김홍경 12/12] 대사 강조 문법: **금색 강조**, [키] → 키 모양. 글자 수는 기호를 뺀 글자로 셈 */
type Seg = { text: string; kind: "plain" | "em" | "key" };
function parseMarks(text: string): Seg[] {
  const segs: Seg[] = [];
  const re = /\*\*(.+?)\*\*|\[(.+?)\]/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) segs.push({ text: text.slice(last, m.index), kind: "plain" });
    segs.push(m[1] !== undefined ? { text: m[1], kind: "em" } : { text: m[2], kind: "key" });
    last = m.index + m[0].length;
  }
  if (last < text.length) segs.push({ text: text.slice(last), kind: "plain" });
  return segs;
}
/* 앞에서부터 shown 글자만 보이게 그림 (나머지는 자리만 차지) */
function MarkedText({ segs, shown }: { segs: Seg[]; shown: number }) {
  let left = shown;
  return <>{segs.map((seg, i) => {
    const chars = Array.from(seg.text);
    const visible = chars.slice(0, Math.max(0, left)).join("");
    const hidden = chars.slice(Math.max(0, left)).join("");
    left -= chars.length;
    const cls = seg.kind === "em" ? "vn-em" : seg.kind === "key" ? "vn-key" : undefined;
    /* 강조 배경이 안 보이는 글자 자리까지 미리 칠해지지 않게, 보이는 부분과 숨은 부분을 따로 그림 */
    return <Fragment key={i}>{visible && <span className={cls}>{visible}</span>}{hidden && <span className={`vn-ghost${cls ? ` ${cls}` : ""}`}>{hidden}</span>}</Fragment>;
  })}</>;
}

/* [추가 김홍경 12/12] 대사가 한 줄에 다 들어가게: 줄바꿈 없이 그려 보고 넘치면 --fit(글자 크기 배율)을 줄임. cqh 기준이라 창 크기가 바뀌어도 비율 유지 */
function useFitOneLine(ref: { current: HTMLElement | null }, key: unknown) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--fit", "1");
    if (el.scrollWidth > el.clientWidth + 1) el.style.setProperty("--fit", String((el.clientWidth / el.scrollWidth) * 0.97));
  }, [key]);
}

/* ---------- 자취방 장면 (288×132 도트) ---------- */
const SW = 288;
const SH = 132;
const R = {
  wall: "#34306e", wallStripe: "#2b2762", wallTop: "#211d50", line: "#14122e",
  desk: "#8d86c9", deskTop: "#b9b2e6", deskShade: "#625ba3", metal: "#d9d3ee", metalShade: "#a29bcc",
  screen: "#1d2a4a", glow: "#8fd1ff", glowSoft: "#5c9bd6", night: "#0f1736", night2: "#1c2a5c",
  moon: "#fff3c4", lamp: "#ffe3a6", curtain: "#5a4f9e", curtainShade: "#463d85", paper: "#ece6f7",
  book: ["#e48aa8", "#8fd1ff", "#ffd27a", "#9be0b0", "#c7a6ff"],
};

function seeded(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

function drawRoom(ctx: CanvasRenderingContext2D, lightsOn: boolean) {
  const rand = seeded(3);
  const r = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const box = (x: number, y: number, w: number, h: number, c: string) => { r(x, y, w, h, R.line); r(x + 1, y + 1, w - 2, h - 2, c); };
  const dither = (x: number, y: number, w: number, h: number, c: string, step = 2) => {
    ctx.fillStyle = c;
    for (let yy = y; yy < y + h; yy++) for (let xx = x + ((yy - y) % 2); xx < x + w; xx += step) ctx.fillRect(xx, yy, 1, 1);
  };

  /* 벽지 */
  r(0, 0, SW, SH, R.wall);
  for (let x = 0; x < SW; x += 14) r(x, 0, 3, 96, R.wallStripe);
  r(0, 0, SW, 8, R.wallTop); dither(0, 8, SW, 6, R.wallTop);

  /* 창문 + 밤하늘 */
  const wx = 168, wy = 12, ww = 84, wh = 64;
  box(wx - 3, wy - 3, ww + 6, wh + 6, R.metalShade);
  r(wx, wy, ww, wh, R.night2); r(wx, wy, ww, wh / 2, R.night); dither(wx, wy + wh / 2 - 3, ww, 6, R.night);
  for (let i = 0; i < 18; i++) r(wx + Math.floor(rand() * ww), wy + Math.floor(rand() * 34), 1, 1, "#ffffff");
  ctx.fillStyle = R.moon; ctx.beginPath(); ctx.arc(wx + 62, wy + 15, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = R.night; ctx.beginPath(); ctx.arc(wx + 65, wy + 13, 6, 0, Math.PI * 2); ctx.fill();
  let bx = wx;
  while (bx < wx + ww) {
    const bw = 6 + Math.floor(rand() * 10), bh = 10 + Math.floor(rand() * 22);
    r(bx, wy + wh - bh, bw, bh, R.line);
    for (let y = wy + wh - bh + 2; y < wy + wh - 2; y += 4) for (let x = bx + 1; x < bx + bw - 1; x += 3) if (rand() > 0.6) r(x, y, 1, 2, "#ffd27a");
    bx += bw + 1;
  }
  r(wx + ww / 2 - 1, wy, 2, wh, R.metalShade); r(wx, wy + wh / 2 - 1, ww, 2, R.metalShade);
  /* 커튼 */
  [wx - 14, wx + ww + 2].forEach((cx) => { r(cx, wy - 6, 14, wh + 18, R.curtain); for (let x = cx + 2; x < cx + 14; x += 4) r(x, wy - 6, 1, wh + 18, R.curtainShade); });
  r(wx - 16, wy - 8, ww + 34, 3, R.metalShade);

  /* 벽에 붙은 달력·메모 */
  box(28, 18, 26, 32, R.paper);
  for (let y = 26; y < 46; y += 5) r(31, y, 20, 1, R.metalShade);
  r(31, 21, 12, 3, "#e48aa8");
  box(60, 24, 14, 12, "#ffd27a"); r(62, 28, 9, 1, R.line); r(62, 31, 6, 1, R.line);

  /* 책상 */
  r(10, 92, SW - 20, 8, R.deskTop); r(10, 99, SW - 20, 1, R.line);
  r(10, 100, SW - 20, SH - 100, R.desk); r(10, 92, SW - 20, 1, R.line);
  box(22, 104, 54, 16, R.deskShade); r(40, 111, 18, 2, R.line);
  dither(10, 118, SW - 20, 14, R.deskShade);

  /* CRT 모니터 */
  box(104, 46, 58, 44, R.metal); r(158, 48, 3, 41, R.metalShade);
  box(110, 51, 44, 32, R.screen);
  if (lightsOn) {
    r(111, 52, 42, 30, R.glowSoft); dither(111, 52, 42, 30, R.glow, 3);
    box(114, 55, 24, 7, "#ffffff"); box(126, 64, 24, 7, "#ffe3a6"); box(114, 73, 18, 7, "#ffffff");
  }
  box(122, 89, 22, 4, R.metalShade);
  box(100, 94, 52, 5, R.metal);
  for (let x = 103; x < 149; x += 4) r(x, 96, 2, 1, R.metalShade);

  /* 스탠드 */
  const joint = (x: number, y: number) => { ctx.fillStyle = R.line; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = R.metal; ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); };
  const arm = (x1: number, y1: number, x2: number, y2: number) => { ctx.strokeStyle = R.line; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.strokeStyle = R.metal; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  if (lightsOn) {
    ctx.fillStyle = "#ffe3a633";
    ctx.beginPath(); ctx.moveTo(84, 30); ctx.lineTo(62, 92); ctx.lineTo(132, 92); ctx.lineTo(96, 30); ctx.closePath(); ctx.fill();
    dither(70, 88, 50, 4, "#ffe3a6", 4);
  }
  box(40, 88, 18, 5, R.metalShade);
  arm(49, 88, 44, 56); arm(44, 56, 80, 30);
  joint(49, 88); joint(44, 56);
  ctx.fillStyle = R.line; ctx.beginPath(); ctx.moveTo(76, 24); ctx.lineTo(98, 28); ctx.lineTo(92, 36); ctx.lineTo(78, 33); ctx.closePath(); ctx.fill();
  ctx.fillStyle = R.metalShade; ctx.beginPath(); ctx.moveTo(78, 26); ctx.lineTo(95, 29); ctx.lineTo(91, 34); ctx.lineTo(79, 31); ctx.closePath(); ctx.fill();
  if (lightsOn) r(82, 33, 9, 2, R.lamp);

  /* 책·머그컵 */
  let x = 200;
  R.book.concat(R.book.slice(0, 3)).forEach((c, i) => { const h = 16 + (i % 3) * 3; box(x, 92 - h, 5, h, c); x += 5; });
  box(176, 82, 10, 10, R.paper); r(186, 85, 2, 4, R.line);
  /* 의자 등받이 */
  box(214, 100, 56, 32, R.deskShade); r(218, 104, 48, 3, R.metalShade);

  if (!lightsOn) {
    ctx.fillStyle = "#0a0820b0"; ctx.fillRect(0, 0, SW, SH);
    ctx.fillStyle = "#8fa8ff22";
    ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx + ww - 30, SH); ctx.lineTo(wx - 50, SH); ctx.closePath(); ctx.fill();
  }
}

/* ---------- 양옆 장식 기둥 (화면 전체 384×216 도트, 오른쪽은 왼쪽을 뒤집어 그림) ---------- */
const F = {
  bg: "#1a1830", bgDot: "#221f3e", line: "#14122e",
  light: "#f1edff", mid: "#c3bbec", mid2: "#9289d6", dark: "#5f54ad",
  gold: "#ffd84a", goldDark: "#b8862a", navy: "#2a1a6f", pink: "#ff8ad8", pinkDark: "#c2489a",
};
const HEART = [".pp.pp.", "ppppppp", "ppppppp", ".ppppp.", "..ppp..", "...p..."];

function drawPillar(ctx: CanvasRenderingContext2D) {
  const r = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const x0 = 9, x1 = 41, cx = 25;
  const shade = (t: number) => (t < 0.12 ? F.dark : t < 0.3 ? F.mid2 : t < 0.45 ? F.mid : t < 0.62 ? F.light : t < 0.78 ? F.mid : t < 0.9 ? F.mid2 : F.dark);
  const band = (y: number, h: number, inset: number) => {
    r(x0 - inset - 1, y - 1, x1 - x0 + inset * 2 + 2, h + 2, F.line);
    for (let x = x0 - inset; x < x1 + inset; x++) r(x, y, 1, h, shade((x - x0 + inset) / (x1 - x0 + inset * 2)));
  };
  const disc = (px: number, py: number, rad: number, c: string) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill(); };
  const volute = (px: number, py: number) => { disc(px, py, 6, F.line); disc(px, py, 5, F.mid); disc(px, py, 3, F.dark); disc(px, py, 2, F.light); r(px, py, 1, 1, F.gold); };

  /* 몸통: 세로 홈 */
  r(x0 - 1, 26, x1 - x0 + 2, 164, F.line);
  for (let x = x0; x < x1; x++) r(x, 26, 1, 164, shade((x - x0) / (x1 - x0)));
  for (let x = x0 + 4; x < x1 - 3; x += 6) r(x, 30, 1, 156, F.dark);

  /* 금빛 덩굴 */
  for (let y = 30; y < 186; y++) {
    if (y > 88 && y < 128) continue;
    const vx = Math.round(cx + Math.sin(y / 11) * 9);
    r(vx - 1, y, 3, 1, F.line); r(vx, y, 1, 1, F.gold);
    if (y % 12 === 0) {
      const side = Math.cos(y / 11) > 0 ? 1 : -1;
      r(vx + side * 2, y - 1, 3 * side, 3, F.line); r(vx + side * 2, y, 2 * side, 1, F.gold); r(vx + side * 3, y - 1, side, 1, F.goldDark);
    }
  }

  /* 가운데 메달 + 하트 */
  ctx.fillStyle = F.line; ctx.beginPath(); ctx.ellipse(cx, 108, 15, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = F.gold; ctx.beginPath(); ctx.ellipse(cx, 108, 14, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = F.goldDark; ctx.beginPath(); ctx.ellipse(cx + 1, 109, 12, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = F.navy; ctx.beginPath(); ctx.ellipse(cx, 108, 11, 16, 0, 0, Math.PI * 2); ctx.fill();
  HEART.forEach((row, y) => Array.from(row).forEach((ch, x) => { if (ch === "p") { r(cx - 4 + x, 104 + y + 1, 1, 1, F.line); } }));
  HEART.forEach((row, y) => Array.from(row).forEach((ch, x) => { if (ch === "p") r(cx - 4 + x, 104 + y, 1, 1, y > 2 ? F.pinkDark : F.pink); }));
  r(cx - 3, 105, 1, 1, "#ffffff");
  [[cx, 90], [cx, 126], [cx - 12, 108], [cx + 12, 108]].forEach(([px, py]) => { r(px - 1, py - 1, 3, 3, F.line); r(px, py, 1, 1, F.light); });

  /* 기둥 머리 (위) */
  band(4, 6, 5);
  band(12, 8, 2);
  volute(x0 - 2, 16); volute(x1 + 1, 16);
  band(22, 3, 0);
  r(cx - 2, 13, 5, 5, F.line); r(cx - 1, 14, 3, 3, F.gold);

  /* 받침 (아래) */
  band(191, 3, 0);
  band(196, 7, 2);
  band(205, 6, 5);
  for (let x = x0 - 1; x < x1 + 1; x += 5) { r(x, 198, 2, 2, F.line); r(x, 198, 1, 1, F.gold); }
}

function drawFrameArt(ctx: CanvasRenderingContext2D) {
  const W = 384, H = 216;
  ctx.fillStyle = F.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = F.bgDot;
  for (let y = 0; y < H; y += 3) for (let x = (y / 3) % 2 ? 0 : 3; x < W; x += 6) ctx.fillRect(x, y, 1, 1);
  const pillar = document.createElement("canvas");
  pillar.width = 50; pillar.height = H;
  drawPillar(pillar.getContext("2d")!);
  ctx.drawImage(pillar, 0, 0);
  ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1); ctx.drawImage(pillar, 0, 0); ctx.restore();
}

function FrameArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current; if (c) drawFrameArt(c.getContext("2d")!); }, []);
  return <canvas ref={ref} className="vn-frame-art" width={384} height={216} aria-hidden />;
}

function RoomScene({ lightsOn }: { lightsOn: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current; if (c) drawRoom(c.getContext("2d")!, lightsOn); }, [lightsOn]);
  return <canvas ref={ref} className="vn-room" width={SW} height={SH} aria-hidden />;
}

function IntroScreen({ T, frameRef, Portrait, onTone, onDone, soundOn }: IntroProps) {
  /* [추가 김홍경 12/09] 시작 화면: 브라우저는 클릭·키 입력 전에는 소리를 막아서, 한 번 누르고 시작해야 TTS·효과음이 나옴 */
  const [started, setStarted] = useState(false);
  const startedRef = useRef(false);
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [speechDone, setSpeechDone] = useState(true);
  const dialogRef = useRef<HTMLParagraphElement>(null); /* [추가 김홍경 12/12] 한 줄 맞춤 */
  const targetRef = useRef<HTMLParagraphElement>(null);
  const beat = BEATS[index];
  const segs = parseMarks(beat.text); /* [수정 김홍경 12/12] **강조**·[키] 기호를 뺀 글자로 셈 */
  const plainText = segs.map((seg) => seg.text).join("");
  const chars = Array.from(plainText);
  /* [추가 김홍경 12/09] answer 장면: 대사창 안내(text)와 별개로 입력창에 반박(answer)이 천천히 타이핑됨 */
  const answerChars = Array.from(beat.answer ?? "");
  const answerShown = Math.min(answerChars.length, Math.floor(elapsed * T.tutorial.introAnswerCharsPerSecond));
  const typingSeconds = Math.max(chars.length / T.tutorial.introCharsPerSecond, answerChars.length / T.tutorial.introAnswerCharsPerSecond);
  const holdSeconds = beat.kind === "finale" || beat.kind === "ending" ? T.tutorial.introFinaleSeconds : T.tutorial.introHoldSeconds;
  const shownCount = Math.min(chars.length, Math.floor(elapsed * T.tutorial.introCharsPerSecond));
  const done = shownCount >= chars.length && answerShown >= answerChars.length;
  const hit = beat.kind === "answer" && done; /* 반박을 다 치고 Enter → 상대가 놀람 */
  /* [수정 김홍경 12/12] beat.name이 있으면 그 이름(영식·영호·영철 등)을 씀 */
  const speaker = beat.name ?? (beat.kind === "answer" || beat.kind === "finale" ? Text.intro.me : beat.character ? opponentName(beat.character, 0) : "");
  /* [추가 김홍경 12/12] 무대 위 각 인물의 표정: 지금 말하는 사람은 이 장면 표정, 나머지는 자기 차례에 마지막으로 지었던 표정(아직 차례 전이면 NORMAL) */
  const lineupFace = (kind: string) => {
    if (kind === beat.character) return hit ? "FLUSTERED" : beat.face;
    for (let i = index; i >= 0; i--) if (BEATS[i].character === kind) return BEATS[i].face;
    return "NORMAL";
  };
  /* 상대 멘탈 게이지: answer 장면은 100 → 깎임, 바로 다음 장면은 깎인 값 그대로 (beat.mental로 직접 정할 수도 있음) */
  const mental = beat.kind === "answer" ? (hit ? T.tutorial.introMentalAfter : 100) : BEATS[index - 1]?.kind === "answer" ? T.tutorial.introMentalAfter : beat.mental;

  useFitOneLine(dialogRef, `${started}-${index}`);
  useFitOneLine(targetRef, `${started}-${index}`);
  const finish = () => { stopVoice(); onDone(); };
  const nextBeat = () => {
    if (index + 1 >= BEATS.length) { finish(); return; }
    setIndex(index + 1);
    setElapsed(0);
  };
  const start = () => {
    startedRef.current = true;
    setStarted(true);
    setElapsed(0);
    unlockVoice();
    onTone(660, 0.06);
  };
  /* 글자가 나오는 중이면 문장을 끝까지 보여 주고, 다 나왔으면 다음 장면으로 */
  const advance = () => {
    if (!started) { start(); return; }
    onTone(440, 0.05);
    if (!done) setElapsed(typingSeconds);
    else nextBeat();
  };

  useEffect(() => {
    frameRef.current = (dt) => { if (startedRef.current) setElapsed((old) => old + dt); };
    return () => { frameRef.current = null; stopVoice(); };
  }, [frameRef]);
  /* [추가 김홍경 12/09] 장면이 바뀌면 대사를 TTS로 읽음. 다 읽을 때까지는 자동으로 넘어가지 않음 (Enter·클릭으로는 바로 넘김) */
  useEffect(() => {
    if (!VOICE_ENABLED || !started || !soundOn) { setSpeechDone(true); stopVoice(); return; } /* [수정 김홍경 12/09] TTS 끔 스위치 */
    setSpeechDone(false);
    const cancel = speak(beat.answer ?? plainText, voiceOf(beat), T.audio.voiceVolume, () => setSpeechDone(true));
    return cancel;
  }, [started, index, soundOn]);
  /* [추가 김홍경 12/09] 반박이 한 글자씩 입력될 때 키보드 소리, 다 치면 전송 소리 */
  useEffect(() => {
    if (beat.kind === "answer" && started && answerShown > 0 && answerShown <= answerChars.length && !hit) onTone(880 + (answerShown % 3) * 140, 0.02);
  }, [answerShown]);
  /* [수정 김홍경 12/12] 다 치면 전송 소리 + 상대가 벌벌 떠는 "덜덜덜" 소리 (낮은 음 두 개를 빠르게 번갈아), 마지막에 "헉" 하고 내려가는 음 */
  useEffect(() => {
    if (!hit) return;
    onTone(740, 0.14);
    const timers = Array.from({ length: 9 }, (_, i) => window.setTimeout(() => onTone(i % 2 ? 196 : 247, 0.055), 170 + i * 80));
    timers.push(window.setTimeout(() => onTone(330, 0.18), 170 + 9 * 80 + 40));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [hit]);
  useEffect(() => {
    if (started && speechDone && elapsed >= typingSeconds + holdSeconds) nextBeat();
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Escape") { event.preventDefault(); finish(); return; }
      if (event.key === "Enter" || event.code === "NumpadEnter" || event.code === "Space") { event.preventDefault(); advance(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!started) {
    return (
      <section className="vn-screen vn-narration vn-gate" onClick={advance}>
        <FrameArt />
        <div className="vn-window"><div className="vn-scene"><RoomScene lightsOn={false} /></div></div>
        <div className="vn-dialog vn-gate-dialog">
          <p><span className="vn-gate-start">{Text.intro.start}</span><small>{Text.intro.startSub}</small></p>
        </div>
        <button className="vn-skip" onClick={(event) => { event.stopPropagation(); finish(); }}>{Text.intro.skip}</button>
      </section>
    );
  }

  return (
    <section className={`vn-screen vn-${beat.kind}`} onClick={advance}>
      <FrameArt />

      <div className="vn-window">
        {/* [수정 김홍경 12/12] 인물 장면은 key "lineup" 하나라 장면이 끊기지 않음. 세 명이 동시에 서 있고 말하는 사람만 스포트라이트 */}
        <div className="vn-scene" key={beat.character ? "lineup" : beat.kind}>
          {beat.character
            ? <div className="vn-lineup" style={{ "--spot": LINEUP.indexOf(beat.character) } as CSSProperties}>
                <div className="vn-spot" aria-hidden />
                {LINEUP.map((kind, slot) => {
                  const active = kind === beat.character;
                  return <div key={kind} className={`vn-slot${active ? " active" : ""}`} style={{ "--slot": slot } as CSSProperties}>
                    <div className={`vn-portrait${active && !done ? " talking" : ""}${active && hit ? " hit tremble" : ""}`}>{/* [수정 김홍경 12/12] 반박을 다 치면 벌벌 떪 */}<Portrait kind={kind} face={lineupFace(kind)} /></div>
                  </div>;
                })}
              </div>
            : <RoomScene lightsOn={beat.kind !== "finale" && beat.kind !== "rewind"} />}
          {beat.kind === "rewind" && <div className="vn-rewind-fx" aria-hidden><b>◀◀ REWIND</b></div>}
        </div>
        {/* [추가 김홍경 12/09] 상대 멘탈 게이지: answer 장면에서 100 → introMentalAfter로 깎이고, 다음 장면(mental 값)에서도 유지 */}
        {mental !== undefined && <div className="vn-mental"><span>{Text.ui.mental}</span><div><i style={{ width: `${mental}%` }} /></div><b>{mental}</b></div>}
        {/* [추가 김홍경 12/09] 대결 화면처럼 목표 문장 + 입력창, 반박이 저절로 타이핑됨 */}
        {beat.kind === "answer" && <div className="vn-typing">
          <p ref={targetRef} className="vn-target"><i>{Text.ui.target}</i>{beat.answer}</p>
          <div className={`vn-input${hit ? " sent" : ""}`}><span>{answerChars.slice(0, answerShown).join("")}</span>{!hit && <i className="vn-caret" />}{hit && <b className="vn-enter">{Text.ui.submit} ↵</b>}</div>
        </div>}
      </div>

      <div className="vn-dialog">
        <p ref={dialogRef} aria-label={plainText}>
          {speaker && <b>【{speaker}】</b>}
          {beat.kind === "answer" && <em className="vn-tip">{Text.intro.tip}</em>}{/* [추가 김홍경 12/12] 타자 방법 안내 배지 */}
          <MarkedText segs={segs} shown={shownCount} />
          {done && <i className="vn-next">▼</i>}
        </p>
      </div>

      <button className="vn-skip" onClick={(event) => { event.stopPropagation(); finish(); }}>{Text.intro.skip}</button>
    </section>
  );
}

export default IntroScreen;
