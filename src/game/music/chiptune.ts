/* [추가 12/12] 8비트 배경음악·효과음 연주기 (Web Audio로 직접 연주, 음악 파일 없음)
   - music.play("battle")처럼 곡 이름만 넘기면 앞 곡은 스르르 줄고 새 곡이 반복(루프) 재생
   - 효과음 버튼(soundOn)을 끄면 setEnabled(false)로 음악도 같이 꺼짐
   - 브라우저는 클릭·키 입력 전엔 소리를 막아서, 첫 입력 때 unlock()으로 소리를 켬
   악보는 tracks.ts */
import { TRACKS, compileDrums, compileMelody, isDrumVoice } from "./tracks.ts";
import type { MelodyVoice, NoteEvent, TrackId, Wave } from "./tracks.ts";

type CompiledVoice =
  | { kind: "melody"; voice: MelodyVoice; events: (NoteEvent | null)[] }
  | { kind: "drums"; volume: number; events: (string[] | null)[] };
type Compiled = { stepSeconds: number; swing: number; voices: CompiledVoice[] };
type Playing = { id: TrackId; compiled: Compiled; gain: GainNode; step: number; next: number };

const LOOKAHEAD = 0.15;   /* 몇 초 앞까지 미리 예약할지 */
const TICK_MS = 25;
const FADE_IN = 0.5;
const FADE_OUT = 0.45;

const compiledCache = new Map<TrackId, Compiled>();
function compile(id: TrackId): Compiled {
  const cached = compiledCache.get(id);
  if (cached) return cached;
  const track = TRACKS[id];
  const compiled: Compiled = {
    stepSeconds: 60 / track.bpm / 4,
    swing: track.swing ?? 0,
    voices: track.voices.map((voice) => isDrumVoice(voice)
      ? { kind: "drums", volume: voice.volume, events: compileDrums(voice.drums) }
      : { kind: "melody", voice, events: compileMelody(voice.notes) }),
  };
  compiledCache.set(id, compiled);
  return compiled;
}

class ChiptunePlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;   /* 음악 음량 (켜기/끄기 포함) */
  private duckGain: GainNode | null = null; /* 음성·연출 때 잠깐 줄이기 */
  private sfxGain: GainNode | null = null;
  private waves = new Map<string, PeriodicWave>();
  private noise: AudioBuffer | null = null;
  private playing: Playing | null = null;
  private wanted: TrackId | null = null;
  private enabled = true;
  private volume = 0.35;
  private timer: number | null = null;
  private lastSfx = 0;

  /* 소리 장치 준비 (처음 한 번) */
  context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      const ctx = new AudioContextClass();
      this.master = ctx.createGain();
      this.duckGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(this.duckGain);
      this.duckGain.connect(ctx.destination);
      this.sfxGain.connect(ctx.destination);
      this.ctx = ctx;
    } catch { return null; }
    return this.ctx;
  }

  /* 첫 클릭·키 입력 때 호출: 막혀 있던 소리를 켬 */
  unlock() {
    const ctx = this.context();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => { /* 다음 입력 때 다시 시도 */ });
  }

  play(id: TrackId | null) { this.wanted = id; this.sync(); }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    this.sync();
  }

  setVolume(volume: number) {
    if (Math.abs(volume - this.volume) < 0.001) return;
    this.volume = volume;
    if (this.master && this.ctx && this.enabled) this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
  }

  /* 음악만 잠깐 줄이기: level(0~1)로 줄였다가 seconds 뒤 원래대로. seconds가 없으면 계속 유지 (duck(1)로 복귀) */
  duck(level: number, seconds?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.duckGain) return;
    const gain = this.duckGain.gain;
    gain.cancelScheduledValues(ctx.currentTime);
    gain.setTargetAtTime(level, ctx.currentTime, 0.06);
    if (seconds) gain.setTargetAtTime(1, ctx.currentTime + seconds, 0.25);
  }

  private sync() {
    const target = this.enabled ? this.wanted : null;
    if (this.playing?.id === target) return;
    if (this.playing) this.fadeOut(this.playing);
    this.playing = null;
    if (!target) { this.stopTimer(); return; }
    const ctx = this.context();
    if (!ctx || !this.master) return;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE_IN);
    gain.connect(this.master);
    this.playing = { id: target, compiled: compile(target), gain, step: 0, next: ctx.currentTime + 0.08 };
    this.startTimer();
  }

  private fadeOut(old: Playing) {
    const ctx = this.ctx;
    if (!ctx) return;
    old.gain.gain.cancelScheduledValues(ctx.currentTime);
    old.gain.gain.setValueAtTime(old.gain.gain.value, ctx.currentTime);
    old.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE_OUT);
    window.setTimeout(() => old.gain.disconnect(), (FADE_OUT + LOOKAHEAD + 0.2) * 1000);
  }

  private startTimer() {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }
  private stopTimer() {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }

  private tick() {
    const ctx = this.ctx;
    const playing = this.playing;
    if (!ctx || !playing || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (playing.next < now) playing.next = now + 0.05; /* 탭이 가려졌다 돌아오면 밀린 음을 한꺼번에 치지 않고 건너뜀 */
    const { stepSeconds, swing, voices } = playing.compiled;
    while (playing.next < now + LOOKAHEAD) {
      const at = playing.next + (playing.step % 2 === 1 ? swing * stepSeconds : 0);
      for (const voice of voices) {
        const event = voice.events[playing.step % voice.events.length];
        if (!event) continue;
        if (voice.kind === "drums") (event as string[]).forEach((kind) => this.drum(kind, at, voice.volume, playing.gain));
        else this.note(voice.voice, event as NoteEvent, at, stepSeconds, playing.gain);
      }
      playing.next += stepSeconds;
      playing.step += 1;
    }
  }

  /* 펄스파(고전 게임기 소리): 듀티비별로 한 번 만들어 둠 */
  private wave(ctx: AudioContext, type: Wave): PeriodicWave | null {
    const duty = type === "pulse25" ? 0.25 : type === "pulse12" ? 0.125 : type === "pulse50" ? 0.5 : 0;
    if (!duty) return null;
    const cached = this.waves.get(type);
    if (cached) return cached;
    const size = 48;
    const real = new Float32Array(size);
    const imag = new Float32Array(size);
    for (let n = 1; n < size; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    const wave = ctx.createPeriodicWave(real, imag);
    this.waves.set(type, wave);
    return wave;
  }

  private oscillator(ctx: AudioContext, type: Wave) {
    const osc = ctx.createOscillator();
    const periodic = this.wave(ctx, type);
    if (periodic) osc.setPeriodicWave(periodic);
    else osc.type = type as OscillatorType;
    return osc;
  }

  private note(voice: MelodyVoice, event: NoteEvent, at: number, stepSeconds: number, out: AudioNode) {
    const ctx = this.ctx!;
    const length = event.length * stepSeconds * (voice.gate ?? 0.92);
    const end = at + Math.max(0.03, length);
    const level = voice.volume / Math.sqrt(event.frequencies.length); /* 화음은 음마다 조금씩 작게 */
    for (const frequency of event.frequencies) {
      const osc = this.oscillator(ctx, voice.wave);
      osc.frequency.setValueAtTime(frequency, at);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level, at + 0.005);
      if (voice.decay) gain.gain.setTargetAtTime(level * (voice.sustain ?? 0.5), at + 0.005, voice.decay / 3);
      gain.gain.setTargetAtTime(0, end, 0.012);
      osc.connect(gain);
      gain.connect(out);
      if (voice.vibrato && length > 0.3) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 5.5;
        depth.gain.setValueAtTime(0, at);
        depth.gain.linearRampToValueAtTime(voice.vibrato, at + 0.25);
        lfo.connect(depth);
        depth.connect(osc.detune);
        lfo.start(at);
        lfo.stop(end + 0.1);
      }
      osc.start(at);
      osc.stop(end + 0.1);
    }
  }

  private noiseBuffer(ctx: AudioContext) {
    if (this.noise) return this.noise;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  private noiseHit(at: number, volume: number, decay: number, filter: BiquadFilterType, frequency: number, q: number, out: AudioNode) {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(ctx);
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.value = frequency;
    biquad.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + decay);
    source.connect(biquad);
    biquad.connect(gain);
    gain.connect(out);
    source.start(at, Math.random() * 0.5);
    source.stop(at + decay + 0.02);
  }

  private drum(kind: string, at: number, volume: number, out: AudioNode) {
    const ctx = this.ctx!;
    if (kind === "k") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(150, at);
      osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
      gain.gain.setValueAtTime(volume * 0.9, at);
      gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(at);
      osc.stop(at + 0.18);
    } else if (kind === "s") {
      this.noiseHit(at, volume * 0.42, 0.13, "bandpass", 1900, 0.7, out);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(200, at);
      osc.frequency.exponentialRampToValueAtTime(120, at + 0.06);
      gain.gain.setValueAtTime(volume * 0.35, at);
      gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.08);
      osc.connect(gain);
      gain.connect(out);
      osc.start(at);
      osc.stop(at + 0.1);
    } else if (kind === "h") this.noiseHit(at, volume * 0.16, 0.035, "highpass", 7000, 0.5, out);
    else if (kind === "o") this.noiseHit(at, volume * 0.14, 0.16, "highpass", 6500, 0.5, out);
    else if (kind === "r") this.noiseHit(at, volume * 0.3, 0.03, "bandpass", 3200, 4, out);
  }

  /* ───────── 효과음 ───────── */
  private sweep(type: Wave, from: number, to: number, at: number, seconds: number, volume: number) {
    const ctx = this.ctx!;
    const osc = this.oscillator(ctx, type);
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + seconds);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.006);
    gain.gain.setTargetAtTime(0, at + seconds * 0.75, seconds * 0.12);
    osc.connect(gain);
    gain.connect(this.sfxGain!);
    osc.start(at);
    osc.stop(at + seconds + 0.12);
  }

  private ready() {
    const ctx = this.context();
    if (!ctx || !this.sfxGain) return null;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  }

  /* 욕설 경고가 한 칸 찰 때: 경고등처럼 위로 치솟는 소리, 칸이 많을수록 더 높고 길게 */
  warning(level: number, volume: number) {
    const ctx = this.ready();
    if (!ctx) return;
    const at = ctx.currentTime + 0.01;
    const base = 330 * 2 ** ((level - 1) / 3);
    const repeats = level + 1;
    for (let i = 0; i < repeats; i++) this.sweep("pulse25", base * 2 ** (i / 6), base * 2.2 * 2 ** (i / 6), at + i * 0.11, 0.1, volume * 0.8);
    this.sweep("pulse50", base * 2.4, base * 2.4, at + repeats * 0.11, 0.18, volume * 0.55);
    this.duck(0.35, 0.6 + repeats * 0.11);
  }

  /* 정확도 소리: 0~100% → 330Hz(미)~1047Hz(도) */
  private accuracyPitch(value: number) { return 330 * 2 ** (Math.max(0, Math.min(100, value)) / 60); }

  /* 정확도가 올라갈 때: 위로 차오르는 차징 소리, 100%가 되면 '띵' */
  charge(from: number, to: number, volume: number) {
    const ctx = this.ready();
    if (!ctx || ctx.currentTime - this.lastSfx < 0.05) return;
    this.lastSfx = ctx.currentTime;
    const at = ctx.currentTime + 0.005;
    this.sweep("pulse12", this.accuracyPitch(from), this.accuracyPitch(to), at, 0.12, volume * 0.55);
    this.sweep("triangle", this.accuracyPitch(from) * 2, this.accuracyPitch(to) * 2, at, 0.12, volume * 0.35);
    if (to >= 100) { this.sweep("pulse25", 1319, 1319, at + 0.12, 0.06, volume * 0.4); this.sweep("pulse25", 1976, 1976, at + 0.18, 0.12, volume * 0.4); }
  }

  /* 정확도가 내려갈 때: 김이 빠지듯 떨어지는 디차징 소리 */
  discharge(from: number, to: number, volume: number) {
    const ctx = this.ready();
    if (!ctx || ctx.currentTime - this.lastSfx < 0.05) return;
    this.lastSfx = ctx.currentTime;
    const at = ctx.currentTime + 0.005;
    this.sweep("sawtooth", this.accuracyPitch(from), this.accuracyPitch(to) * 0.7, at, 0.16, volume * 0.32);
    this.sweep("pulse50", this.accuracyPitch(from) / 2, this.accuracyPitch(to) * 0.35, at, 0.16, volume * 0.3);
  }
}

export const music = new ChiptunePlayer();
/* 로컬 확인용 (npm run dev에서만): 브라우저 콘솔에서 __music 으로 지금 곡 확인 */
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __music?: ChiptunePlayer }).__music = music;
export type { TrackId };
