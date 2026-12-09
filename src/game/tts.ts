/* [추가 김홍경 12/09] 인트로 대사 읽어 주기(TTS)
   - 브라우저에 들어 있는 음성 합성(Web Speech API, speechSynthesis)을 씀. 설치·비용 없음.
   - 목소리는 PC·브라우저에 깔린 한국어 음성에 따라 달라짐
     (Windows: Microsoft Heami / Edge: SunHi·InJoon 등 / Chrome: Google 한국의).
   - 한국어 음성이 하나도 없거나 브라우저가 지원하지 않으면 조용히 아무것도 안 함 (게임은 그대로 진행).
   - 브라우저는 사용자가 한 번 클릭·키 입력을 하기 전에는 소리를 막으므로, 인트로 시작 화면에서 unlockVoice()를 부름. */

export type VoiceRole = "narration" | "male" | "female" | "player";

/* 역할별 말투: rate 속도(1 = 보통), pitch 높낮이(1 = 보통) */
const STYLE: Record<VoiceRole, { rate: number; pitch: number }> = {
  narration: { rate: 0.95, pitch: 1 },
  male: { rate: 1.05, pitch: 0.8 },
  female: { rate: 1.05, pitch: 1.15 },
  player: { rate: 1.08, pitch: 1.05 },
};
/* 이름으로 남자 목소리를 알아봄 (없으면 아무 한국어 목소리나 씀) */
const MALE_VOICE = /injoon|hyunsu|bongjin|gookmin|male|남성/i;

const supported = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

function koreanVoices(): SpeechSynthesisVoice[] {
  if (!supported()) return [];
  return window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("ko"));
}
function pickVoice(role: VoiceRole): SpeechSynthesisVoice | undefined {
  const voices = koreanVoices();
  if (voices.length === 0) return undefined;
  const male = voices.find((voice) => MALE_VOICE.test(voice.name));
  const female = voices.find((voice) => !MALE_VOICE.test(voice.name));
  if (role === "male") return male ?? voices[0];
  return female ?? voices[0];
}

/* 읽기 좋게 정리: ^^, ㅋㅋ·ㅎㅎ 같은 자음만 있는 웃음, ~, … 등은 빼고 읽음 */
export function speakableText(text: string) {
  return text.replace(/[\^~…]+/g, " ").replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, " ").replace(/\s+/g, " ").trim();
}

/* 첫 클릭·키 입력 때 한 번 불러서 브라우저의 소리 잠금을 풂 (빈 문장을 아주 작게 읽음) */
export function unlockVoice() {
  if (!supported()) return;
  try {
    window.speechSynthesis.getVoices();
    const warmup = new SpeechSynthesisUtterance(" ");
    warmup.volume = 0;
    window.speechSynthesis.speak(warmup);
  } catch { /* 소리는 없어도 게임 진행에는 문제없음 */ }
}

export function stopVoice() {
  if (supported()) window.speechSynthesis.cancel();
}

/* 문장을 읽음. 다 읽으면(또는 읽을 수 없으면) onEnd를 부름.
   일부 브라우저는 onend를 빠뜨리는 경우가 있어서, 글자 수에 맞춘 최대 대기 시간이 지나면 onEnd를 대신 부름 */
export function speak(text: string, role: VoiceRole, volume: number, onEnd: () => void): () => void {
  let finished = false;
  const finish = () => { if (!finished) { finished = true; onEnd(); } };
  const line = speakableText(text);
  if (!supported() || !line || volume <= 0 || koreanVoices().length === 0) { finish(); return () => {}; }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(line);
    const voice = pickVoice(role);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? "ko-KR";
    utterance.rate = STYLE[role].rate;
    utterance.pitch = STYLE[role].pitch;
    utterance.volume = Math.min(1, volume);
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  } catch { finish(); return () => {}; }
  const fallback = window.setTimeout(finish, 2500 + Array.from(line).length * 260);
  return () => { window.clearTimeout(fallback); finished = true; };
}
