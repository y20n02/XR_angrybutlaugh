/* [추가 12/12] 배경음악 악보 (8비트 고전 게임 느낌, 브라우저에서 직접 연주 — 파일 없음)
   연주는 chiptune.ts가 하고, 여기는 악보와 악보를 읽는 도구만 있음 (브라우저 기능을 쓰지 않아 테스트에서도 읽을 수 있음)

   ■ 악보 읽는 법 — 칸 하나 = 16분음표 한 칸, 한 마디 = 16칸
     "C5"  도(5옥타브)       "F#4" / "Bb3"  샵·플랫
     "-"   앞 음을 계속 끌기   "."   쉼표
     "C4+E4+G4"  화음(동시에)   "|"  마디 구분(읽을 때 무시)
   ■ 드럼 — k 킥, s 스네어, h 하이햇, o 열린 하이햇, r 림(딱), "k+h"처럼 동시에
   ■ 음색 — pulse25(고전 게임 멜로디), pulse12(얇은 소리), pulse50(사각파), triangle(부드러운 베이스·플루트), sawtooth, sine
   ■ 성부마다 길이가 달라도 됨: 짧은 성부는 저절로 반복 (드럼 1마디 + 멜로디 8마디 같은 식) */

export type Wave = "pulse50" | "pulse25" | "pulse12" | "triangle" | "sawtooth" | "sine";
export type MelodyVoice = {
  wave: Wave;
  volume: number;
  notes: string;
  gate?: number;     /* 음 길이 중 실제로 소리 나는 비율 (기본 0.92, 작을수록 통통 끊김) */
  decay?: number;    /* 초: 소리가 sustain까지 줄어드는 시간 (뜯는 소리) */
  sustain?: number;  /* decay 후 남는 크기 0~1 */
  vibrato?: number;  /* 긴 음에 떨림 (센트) */
};
export type DrumVoice = { drums: string; volume: number };
export type Voice = MelodyVoice | DrumVoice;
export type Track = { bpm: number; swing?: number; voices: Voice[] };

export type TrackId = "intro" | "title" | "office" | "school" | "cafe" | "briefing" | "battle" | "stare" | "fever" | "clear";

/* ───────── 악보 도구 ───────── */
export const tokens = (text: string) => text.split(/\s+/).filter((token) => token && token !== "|");

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/* "A4" → 69 (MIDI 번호), 잘못된 이름이면 null */
export function midiOf(name: string): number | null {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) return null;
  return (Number(match[3]) + 1) * 12 + NOTE_INDEX[match[1]] + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
}
export const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type NoteEvent = { length: number; frequencies: number[] };
/* 성부 악보 → 칸마다 시작하는 음 (없으면 null) */
export function compileMelody(notes: string): (NoteEvent | null)[] {
  const list = tokens(notes);
  const events: (NoteEvent | null)[] = list.map(() => null);
  let last: NoteEvent | null = null;
  list.forEach((token, index) => {
    if (token === "-") { if (last) last.length += 1; return; }
    if (token === ".") { last = null; return; }
    const midis = token.split("+").map(midiOf);
    if (midis.some((midi) => midi === null)) throw new Error(`악보에 모르는 음: ${token}`);
    last = { length: 1, frequencies: (midis as number[]).map(frequencyOf) };
    events[index] = last;
  });
  return events;
}
export const DRUM_KINDS = ["k", "s", "h", "o", "r"];
export function compileDrums(pattern: string): (string[] | null)[] {
  return tokens(pattern).map((token) => {
    if (token === "." || token === "-") return null;
    const kinds = token.split("+");
    if (kinds.some((kind) => !DRUM_KINDS.includes(kind))) throw new Error(`악보에 모르는 드럼: ${token}`);
    return kinds;
  });
}

/* 반복 줄이기 도구 */
const join = (...parts: string[]) => parts.join(" ");
/* 음 목록을 16칸(한 마디) 동안 차례로 반복: 아르페지오 */
const arp = (notes: string, steps = 16) => { const list = tokens(notes); return Array.from({ length: steps }, (_, i) => list[i % list.length]).join(" "); };
/* 8분음표 8개 → 16칸 (음 뒤에 쉼표) */
const eighths = (notes: string) => tokens(notes).map((note) => `${note} .`).join(" ");
/* 박자 무늬의 X 자리에 화음을 넣음 */
const stab = (chord: string, pattern = ". . X - . . X - . . X - . . X -") => pattern.replace(/X/g, chord);

/* ───────── 곡 ───────── */
export const TRACKS: Record<TrackId, Track> = {
  /* 인트로: 밤의 자취방 — 오르골 같은 아르페지오 위에 잔잔한 멜로디 (Am F C G / Am F G E) */
  intro: {
    bpm: 80,
    voices: [
      { wave: "pulse12", volume: 0.045, decay: 0.22, sustain: 0.35, notes: join(
        arp("A3 C4 E4 A4 C5 A4 E4 C4"), arp("F3 A3 C4 F4 A4 F4 C4 A3"), arp("C4 E4 G4 C5 E5 C5 G4 E4"), arp("G3 B3 D4 G4 B4 G4 D4 B3"),
        arp("A3 C4 E4 A4 C5 A4 E4 C4"), arp("F3 A3 C4 F4 A4 F4 C4 A3"), arp("G3 B3 D4 G4 B4 G4 D4 B3"), arp("E3 G#3 B3 E4 G#4 E4 B3 G#3")) },
      { wave: "triangle", volume: 0.16, vibrato: 10, notes: join(
        "E5 - - - - - D5 - C5 - - - B4 - C5 -", "A4 - - - - - - - . . . . C5 - D5 -",
        "E5 - - - G5 - - - E5 - D5 - C5 - - -", "D5 - - - - - - - - - - - . . . .",
        "E5 - - - - - D5 - C5 - - - B4 - C5 -", "A4 - - - - - C5 - F5 - - - E5 - D5 -",
        "D5 - - - - - B4 - G4 - - - B4 - D5 -", "G#4 - - - - - B4 - D5 - - - C5 - B4 -") },
      { wave: "triangle", volume: 0.2, notes: join(
        "A2 - - - - - - - E2 - - - - - - -", "F2 - - - - - - - C2 - - - - - - -",
        "C3 - - - - - - - G2 - - - - - - -", "G2 - - - - - - - D2 - - - - - - -",
        "A2 - - - - - - - E2 - - - - - - -", "F2 - - - - - - - C2 - - - - - - -",
        "G2 - - - - - - - D2 - - - - - - -", "E2 - - - - - - - B2 - - - - - - -") },
    ],
  },

  /* 타이틀: 밝고 경쾌한 메인 테마 (C G Am F / C G F G) */
  title: {
    bpm: 132,
    voices: [
      { wave: "pulse25", volume: 0.12, vibrato: 8, notes: join(
        "C5 - E5 - G5 - - - E5 - G5 - A5 - G5 -", "G5 - - - D5 - - - B4 - D5 - G5 - - -",
        "A5 - - - E5 - A5 - C6 - B5 - A5 - G5 -", "F5 - - - A5 - - - G5 - F5 - E5 - D5 -",
        "C5 - E5 - G5 - - - E5 - G5 - A5 - G5 -", "G5 - - - B5 - - - D6 - C6 - B5 - G5 -",
        "A5 - - - C6 - - - A5 - G5 - F5 - A5 -", "G5 - - - - - F5 - E5 - - - D5 - - -") },
      { wave: "pulse12", volume: 0.05, gate: 0.7, notes: join(
        stab("C4+E4+G4"), stab("B3+D4+G4"), stab("A3+C4+E4"), stab("A3+C4+F4"),
        stab("C4+E4+G4"), stab("B3+D4+G4"), stab("A3+C4+F4"), stab("B3+D4+G4")) },
      { wave: "triangle", volume: 0.26, gate: 0.8, notes: join(
        eighths("C2 C3 C2 C3 C2 C3 C2 C3"), eighths("G2 G3 G2 G3 G2 G3 G2 G3"), eighths("A2 A3 A2 A3 A2 A3 A2 A3"), eighths("F2 F3 F2 F3 F2 F3 F2 F3"),
        eighths("C2 C3 C2 C3 C2 C3 C2 C3"), eighths("G2 G3 G2 G3 G2 G3 G2 G3"), eighths("F2 F3 F2 F3 F2 F3 F2 F3"), eighths("G2 G3 G2 G3 G2 B2 D3 G3")) },
      { drums: "k . h . s . h . k . h k s . h .", volume: 0.5 },
    ],
  },

  /* 회사: 바쁘게 돌아가는 사무실, 통통 튀는 업무 리듬 (F Dm Bb C) */
  office: {
    bpm: 116,
    voices: [
      { wave: "pulse25", volume: 0.1, gate: 0.6, notes: join(
        "A4 . C5 . F5 . C5 . A4 . C5 . F5 - E5 .", "D5 . F5 . A5 . F5 . D5 . F5 . A5 - G5 .",
        "D5 . F5 . Bb5 . F5 . D5 . F5 . G5 - F5 .", "E5 - - - G5 - - - C6 - Bb5 - G5 - E5 -",
        "A4 . C5 . F5 . C5 . A4 . C5 . F5 - E5 .", "D5 . F5 . A5 . F5 . D5 . F5 . A5 - G5 .",
        "F5 - D5 - Bb4 - D5 - C5 - E5 - G5 - Bb5 -", "A5 - - - G5 - - - F5 - - - . . . .") },
      { wave: "pulse12", volume: 0.045, gate: 0.7, notes: join(
        stab("A3+C4+F4"), stab("A3+D4+F4"), stab("Bb3+D4+F4"), stab("G3+C4+E4")) },
      { wave: "triangle", volume: 0.26, gate: 0.75, notes: join(
        eighths("F2 C3 F2 C3 F2 C3 F2 A2"), eighths("D2 A2 D2 A2 D2 A2 D2 F2"),
        eighths("Bb2 F2 Bb2 F2 Bb2 F2 Bb2 D3"), eighths("C2 G2 C2 G2 C2 G2 E2 G2")) },
      { drums: "k . h . r . h . k . h . r . h h", volume: 0.42 },
    ],
  },

  /* 학교 팀 프로젝트: 발랄한 캠퍼스 행진곡 (G C D G / Em C D D7) */
  school: {
    bpm: 124,
    voices: [
      { wave: "pulse25", volume: 0.12, vibrato: 8, notes: join(
        "D5 - G5 - G5 - A5 - B5 - - - G5 - - -", "E5 - - - G5 - - - C6 - B5 - A5 - G5 -",
        "F#5 - A5 - - - F#5 - D5 - E5 - F#5 - - -", "G5 - - - - - - - D5 - - - . . . .",
        "E5 - G5 - B5 - - - A5 - G5 - E5 - - -", "C5 - E5 - G5 - - - A5 - G5 - E5 - - -",
        "D5 - F#5 - A5 - - - C6 - B5 - A5 - - -", "F#5 - - - - - - - A5 - - - . . D5 -") },
      { wave: "pulse12", volume: 0.05, gate: 0.6, notes: join(
        stab("B3+D4+G4", ". . X . . . X . . . X . . . X ."), stab("C4+E4+G4", ". . X . . . X . . . X . . . X ."),
        stab("A3+D4+F#4", ". . X . . . X . . . X . . . X ."), stab("B3+D4+G4", ". . X . . . X . . . X . . . X ."),
        stab("B3+E4+G4", ". . X . . . X . . . X . . . X ."), stab("C4+E4+G4", ". . X . . . X . . . X . . . X ."),
        stab("A3+D4+F#4", ". . X . . . X . . . X . . . X ."), stab("A3+C4+F#4", ". . X . . . X . . . X . . . X .")) },
      { wave: "triangle", volume: 0.26, gate: 0.75, notes: join(
        eighths("G2 D3 G2 D3 G2 D3 G2 B2"), eighths("C3 G2 C3 G2 C3 G2 C3 E3"), eighths("D2 A2 D2 A2 D2 A2 D2 F#2"), eighths("G2 D3 G2 D3 G2 D3 G2 B2"),
        eighths("E2 B2 E2 B2 E2 B2 E2 G2"), eighths("C3 G2 C3 G2 C3 G2 C3 E3"), eighths("D2 A2 D2 A2 D2 A2 D2 F#2"), eighths("D2 A2 D2 A2 C3 A2 F#2 A2")) },
      { drums: "k . h . s . h . k . h . s . h s", volume: 0.45 },
    ],
  },

  /* 카페: 느긋한 보사노바, 부드러운 세븐스 화음 (Dmaj7 Bm7 Em7 A7) */
  cafe: {
    bpm: 96,
    swing: 0.12,
    voices: [
      { wave: "triangle", volume: 0.16, vibrato: 12, notes: join(
        "F#5 - - - - - E5 - F#5 - A5 - - - - -", "B4 - - - - - - - . . A4 - B4 - D5 -",
        "E5 - - - - - D5 - E5 - G5 - - - F#5 -", "E5 - - - - - - - C#5 - - - . . . .",
        "A5 - - - - - G5 - F#5 - E5 - F#5 - - -", "D5 - - - - - - - B4 - - - D5 - F#5 -",
        "G5 - - - F#5 - - - E5 - - - D5 - - -", "C#5 - - - - - - - E5 - - - . . . .") },
      { wave: "pulse12", volume: 0.04, notes: join(
        stab("D4+F#4+A4+C#5", "X - - X - - X - - - X - - X - -"), stab("D4+F#4+A4+B4", "X - - X - - X - - - X - - X - -"),
        stab("E4+G4+B4+D5", "X - - X - - X - - - X - - X - -"), stab("C#4+E4+G4+B4", "X - - X - - X - - - X - - X - -")) },
      { wave: "triangle", volume: 0.22, notes: join(
        "D2 - - - - - A2 - D2 - - - - - A2 -", "B2 - - - - - F#2 - B2 - - - - - F#2 -",
        "E2 - - - - - B2 - E2 - - - - - B2 -", "A2 - - - - - E2 - A2 - - - - - E2 -") },
      { drums: "k+r h h r h h r h k h r h r h h h", volume: 0.3 },
    ],
  },

  /* 오늘의 상대: 대결 직전의 팽팽함 — 낮은 심장 박동 + 서늘한 화음 (Dm Gm Bb A / Dm Bb Gm A) */
  briefing: {
    bpm: 92,
    voices: [
      { wave: "triangle", volume: 0.17, vibrato: 14, notes: join(
        "A4 - - - - - - - - - - - Bb4 - A4 -", "G4 - - - - - - - F4 - - - E4 - - -",
        "D5 - - - - - - - C5 - - - Bb4 - - -", "A4 - - - - - - - - - - - - - - -",
        "A4 - - - - - - - D5 - - - F5 - E5 -", "D5 - - - - - - - Bb4 - - - A4 - G4 -",
        "A4 - - - - - - - G4 - - - F4 - E4 -", "C#5 - - - - - - - E5 - - - - - - -") },
      { wave: "pulse12", volume: 0.04, notes: join(
        "D4+F4+A4 - - - - - - - - - - - - - - -", "D4+G4+Bb4 - - - - - - - - - - - - - - -",
        "D4+F4+Bb4 - - - - - - - - - - - - - - -", "C#4+E4+A4 - - - - - - - - - - - - - - -",
        "D4+F4+A4 - - - - - - - - - - - - - - -", "D4+F4+Bb4 - - - - - - - - - - - - - - -",
        "D4+G4+Bb4 - - - - - - - - - - - - - - -", "C#4+E4+A4 - - - - - - - - - - - - - - -") },
      { wave: "triangle", volume: 0.3, gate: 0.5, notes: join(
        "D2 . D2 . . . . . D2 . D2 . . . . .", "G2 . G2 . . . . . G2 . G2 . . . . .",
        "Bb2 . Bb2 . . . . . Bb2 . Bb2 . . . . .", "A2 . A2 . . . . . A2 . A2 . . . . .",
        "D2 . D2 . . . . . D2 . D2 . . . . .", "Bb2 . Bb2 . . . . . Bb2 . Bb2 . . . . .",
        "G2 . G2 . . . . . G2 . G2 . . . . .", "A2 . A2 . . . . . A2 . A2 . A2 . A2 .") },
      { drums: "k . k . h . h . k . k . h . h .", volume: 0.3 },
    ],
  },

  /* 대결 중: 긴장감 있게 밀고 나가지만 타자에 방해되지 않는 밀도 (Gm Eb F Gm / Gm Eb Cm D) */
  battle: {
    bpm: 128,
    voices: [
      { wave: "pulse25", volume: 0.1, vibrato: 10, notes: join(
        "G5 - - - D5 - - - G5 - A5 - Bb5 - - -", "G5 - - - - - Eb5 - - - F5 - G5 - - -",
        "F5 - - - C5 - - - F5 - G5 - A5 - - -", "Bb5 - - - A5 - - - G5 - - - D5 - - -",
        "G5 - - - D5 - - - G5 - A5 - Bb5 - C6 -", "D6 - - - C6 - - - Bb5 - - - G5 - - -",
        "C6 - - - Bb5 - - - A5 - - - G5 - - -", "F#5 - - - - - - - A5 - - - D5 - - -") },
      { wave: "pulse12", volume: 0.045, gate: 0.6, notes: join(
        eighths("G4 Bb4 D5 Bb4 G4 Bb4 D5 Bb4"), eighths("G4 Bb4 Eb5 Bb4 G4 Bb4 Eb5 Bb4"), eighths("F4 A4 C5 A4 F4 A4 C5 A4"), eighths("G4 Bb4 D5 Bb4 G4 Bb4 D5 Bb4"),
        eighths("G4 Bb4 D5 Bb4 G4 Bb4 D5 Bb4"), eighths("G4 Bb4 Eb5 Bb4 G4 Bb4 Eb5 Bb4"), eighths("G4 C5 Eb5 C5 G4 C5 Eb5 C5"), eighths("F#4 A4 D5 A4 F#4 A4 D5 A4")) },
      { wave: "triangle", volume: 0.28, gate: 0.7, notes: join(
        "G2 . . G2 . . G3 . G2 . . G2 . . D3 .", "Eb2 . . Eb2 . . Eb3 . Eb2 . . Eb2 . . Bb2 .",
        "F2 . . F2 . . F3 . F2 . . F2 . . C3 .", "G2 . . G2 . . G3 . G2 . . G2 . . D3 .",
        "G2 . . G2 . . G3 . G2 . . G2 . . D3 .", "Eb2 . . Eb2 . . Eb3 . Eb2 . . Eb2 . . Bb2 .",
        "C2 . . C2 . . C3 . C2 . . C2 . . G2 .", "D2 . . D2 . . D3 . D2 . . D2 . . F#2 .") },
      { drums: "k . h . s . h . k k h . s . h .", volume: 0.45 },
    ],
  },

  /* 눈싸움: 빠르게 몰아치는 긴장감, 째깍거리는 초침 (Em Em C B / Em F Em B) */
  stare: {
    bpm: 150,
    voices: [
      { wave: "pulse25", volume: 0.12, vibrato: 16, notes: join(
        "B4 - - - - - - - C5 - - - B4 - - -", "B4 - - - - - - - D5 - - - C5 - B4 -",
        "E5 - - - - - - - D5 - - - C5 - - -", "D#5 - - - - - - - F#5 - - - D#5 - B4 -",
        "E5 - - - - - - - G5 - - - F#5 - E5 -", "F5 - - - - - - - A5 - - - G5 - F5 -",
        "E5 - - - G5 - - - B5 - - - A5 - G5 -", "F#5 - - - - - - - D#5 - - - B4 - - -") },
      { wave: "pulse12", volume: 0.035, gate: 0.25, notes: "E6 . . . E6 . . . E6 . . . E6 . E6 ." },
      { wave: "triangle", volume: 0.28, gate: 0.8, notes: join(
        "E2 E2 B2 E2 E2 B2 E2 B2 E2 E2 B2 E2 E2 B2 E2 B2", "E2 E2 B2 E2 E2 B2 E2 B2 E2 E2 B2 E2 E2 B2 E2 B2",
        "C2 C2 G2 C2 C2 G2 C2 G2 C2 C2 G2 C2 C2 G2 C2 G2", "B2 B2 F#3 B2 B2 F#3 B2 F#3 B2 B2 F#3 B2 B2 F#3 B2 F#3",
        "E2 E2 B2 E2 E2 B2 E2 B2 E2 E2 B2 E2 E2 B2 E2 B2", "F2 F2 C3 F2 F2 C3 F2 C3 F2 F2 C3 F2 F2 C3 F2 C3",
        "E2 E2 B2 E2 E2 B2 E2 B2 E2 E2 B2 E2 E2 B2 E2 B2", "B2 B2 F#3 B2 B2 F#3 B2 F#3 B2 B2 F#3 B2 B3 B2 A2 B2") },
      { drums: "k h h h s h h k k h h h s h h h", volume: 0.45 },
    ],
  },

  /* 피버 타임: 가장 빠르고 뜨겁게, 이제 따질 시간! (Am F G Am / Am F G E) */
  fever: {
    bpm: 172,
    voices: [
      { wave: "pulse25", volume: 0.12, vibrato: 10, notes: join(
        "A5 - - - E5 - A5 - C6 - - - B5 - A5 -", "A5 - - - F5 - A5 - C6 - - - D6 - C6 -",
        "B5 - - - G5 - B5 - D6 - - - C6 - B5 -", "A5 - - - - - - - E5 - G5 - A5 - - -",
        "C6 - B5 - A5 - E5 - A5 - B5 - C6 - D6 -", "E6 - D6 - C6 - A5 - F5 - A5 - C6 - - -",
        "D6 - C6 - B5 - G5 - D5 - G5 - B5 - - -", "G#5 - - - B5 - - - E6 - - - - - - -") },
      { wave: "pulse12", volume: 0.045, gate: 0.6, notes: join(
        arp("A4 C5 E5 C5"), arp("F4 A4 C5 A4"), arp("G4 B4 D5 B4"), arp("A4 C5 E5 C5"),
        arp("A4 C5 E5 C5"), arp("F4 A4 C5 A4"), arp("G4 B4 D5 B4"), arp("E4 G#4 B4 G#4")) },
      { wave: "triangle", volume: 0.28, gate: 0.8, notes: join(
        eighths("A2 A3 A2 A3 A2 A3 A2 A3"), eighths("F2 F3 F2 F3 F2 F3 F2 F3"), eighths("G2 G3 G2 G3 G2 G3 G2 G3"), eighths("A2 A3 A2 A3 A2 A3 A2 A3"),
        eighths("A2 A3 A2 A3 A2 A3 A2 A3"), eighths("F2 F3 F2 F3 F2 F3 F2 F3"), eighths("G2 G3 G2 G3 G2 G3 G2 G3"), eighths("E2 E3 E2 E3 E2 E3 G#2 B2")) },
      { drums: "k h h h s h h k k h h h s h s s", volume: 0.48 },
    ],
  },

  /* 스테이지 클리어: 신나는 승리 테마 (C F G C / Am F G C) */
  clear: {
    bpm: 140,
    voices: [
      { wave: "pulse25", volume: 0.11, vibrato: 8, notes: join(
        "C5 - E5 - G5 - C6 - - - G5 - C6 - E6 -", "F6 - - - E6 - D6 - C6 - - - A5 - - -",
        "B5 - - - D6 - - - G5 - A5 - B5 - - -", "C6 - - - - - - - G5 - E5 - G5 - - -",
        "A5 - - - C6 - - - E6 - D6 - C6 - - -", "A5 - - - C6 - - - F6 - E6 - D6 - - -",
        "D6 - - - B5 - - - G5 - B5 - D6 - F6 -", "E6 - - - - - - - C6 - - - . . . .") },
      { wave: "pulse12", volume: 0.045, gate: 0.6, notes: join(
        stab("C4+E4+G4"), stab("A3+C4+F4"), stab("B3+D4+G4"), stab("C4+E4+G4"),
        stab("A3+C4+E4"), stab("A3+C4+F4"), stab("B3+D4+G4"), stab("C4+E4+G4")) },
      { wave: "triangle", volume: 0.26, gate: 0.75, notes: join(
        eighths("C2 G2 C3 G2 C2 G2 C3 G2"), eighths("F2 C3 F3 C3 F2 C3 F3 C3"), eighths("G2 D3 G3 D3 G2 D3 G3 D3"), eighths("C2 G2 C3 G2 C2 G2 C3 G2"),
        eighths("A2 E3 A3 E3 A2 E3 A3 E3"), eighths("F2 C3 F3 C3 F2 C3 F3 C3"), eighths("G2 D3 G3 D3 G2 D3 G3 D3"), eighths("C2 G2 C3 G2 C3 G2 E2 G2")) },
      { drums: "k . h . s . h . k . h . s . h h", volume: 0.45 },
    ],
  },
};

export const isDrumVoice = (voice: Voice): voice is DrumVoice => "drums" in voice;
