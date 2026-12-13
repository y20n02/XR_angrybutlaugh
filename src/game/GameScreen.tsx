import { startingSocial, replyReward } from "./social";
import { judgeReply, replyAccuracy, curseMental, containsProfanity } from "./reply";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react"; /* [추가 김홍경 12/10] TimeBar 스타일 변수용 */
import Text from "../locales/ko.json";
import Assets from "../assets.json";
import "./game.css";
/* [추가 인트로·튜토리얼] 화면 본체는 아래 두 파일에 있고, 이 파일에는 연결 코드만 있음 */
import "./intro-tutorial.css";
import "./battle-layout.css";
import PlayerBack from "./PlayerBack";
import IntroScreen from "./IntroScreen";
import { liveAccuracy as calcLiveAccuracy, keyStrokes } from "./hangul";
import TutorialScreen from "./TutorialScreen";
import CalmRace, { raceProgress, raceSeconds } from "./CalmRace"; /* [추가 김홍경 11/17] 분노 조절 → 진정 레이스 */
import BriefingScreen from "./BriefingScreen";
import TitleScreen from "./TitleScreen";
import BeamClash from "./BeamClash";
import MapScreen, { MapCloseup } from "./MapScreen";
import WinFlow, { ProgressPips } from "./WinFlow"; /* [추가 12/12] 클리어 후 컬렉션 진척도·훈장·만렙 연출 */
import type { Reward } from "./WinFlow";
import { Medal } from "./Medal";
import { EnterKey, EscKey, KeyIcon, KeyText, SoundIcon, SpaceKey } from "./KeyIcons"; /* [수정 12/12] 조작 안내 글씨 → 키 아이콘 */
import "./play-theme.css";
import { music } from "./music/chiptune"; /* [추가 12/12] 8비트 배경음악·효과음 */
import type { TrackId } from "./music/chiptune";
import { opponentName, setPlayerGender } from "./maps";
import type { Gender } from "./maps";
import PlayerSelect from "./PlayerSelect";
import { RankingBoard, RankingSummary, useRanking } from "./RankingBoard"; /* [추가 12/13] 종합 순위표 (김세영 순위표 버전) */
import { strokesPerMinute } from "./rankingRules";

/* TUNABLES CONTRACT — read before editing this file.
   1. Gameplay and UI constants live in DebugPanel.define below; read T.* where used.
   2. Tuning requests edit schema defaults only.
   3. The platform injects DebugPanel; never add a local copy or script tag.
   4. Add tunables for every new gameplay feature and control. */
/* [수정 김홍경 11/03] 로컬 실행(npm run dev)용 대체 DebugPanel
   DebugPanel은 Verse8 플랫폼이 넣어 주는 기능이라, Verse8 밖(내 컴퓨터)에서는 없어서 게임이 로딩 화면에서 멈췄음.
   Verse8에서는 플랫폼 것을 그대로 쓰고, 없을 때만 아래 기본값(value)으로 동작하게 함. */
const LocalDebugPanel = {
  define(schema: Record<string, Record<string, any>>) {
    const out: Record<string, Record<string, any>> = {};
    for (const group of Object.keys(schema)) {
      out[group] = {};
      for (const key of Object.keys(schema[group])) {
        if (key === "_label") continue;
        const item = schema[group][key];
        out[group][key] = item.value;
        if (item.cssVar) document.documentElement.style.setProperty(item.cssVar, `${item.value}${item.unit ?? ""}`);
      }
    }
    return out as any;
  },
  stat() {},
  frame(raw: number) { return raw; },
};
/* [수정 12/12] 배포(프로덕션) 빌드에는 플랫폼 DebugPanel 참조를 넣지 않음.
   Verse8 MCP 배포는 플랫폼 shim 없이 'DebugPanel' 참조가 남아 있으면 막기 때문. 배포본은 어차피 스키마 기본값을 쓰므로 플레이어 화면은 같고,
   npm run dev와 Verse8 미리보기(개발 모드)에서는 지금처럼 플랫폼 패널로 값을 조절할 수 있음. */
const DebugPanel = import.meta.env.DEV ? ((window as any).DebugPanel ?? LocalDebugPanel) : LocalDebugPanel;
const T = DebugPanel.define({
  game: {
    _label: "게임 진행",
    easyTime: { value: 18, min: 10, max: 40, step: 1, label: "입문 문장 제한 시간 (초)" },
    /* [수정 12/12] 하/중/상 체감 차이를 키움: 25 → 18초, 20 → 12초, 18 → 9초
       목표 문장이 난이도와 상관없이 평균 21자(자판 약 43타)라, 최장 문장 기준 필요한 속도: 하 약 170타, 중 약 260타, 상 약 360타 (분당) */
    normalTime: { value: 12, min: 8, max: 35, step: 1, label: "숙련 문장 제한 시간 (초)" },
    expertTime: { value: 9, min: 8, max: 30, step: 1, label: "전문가 문장 제한 시간 (초)" },
    angerThreshold: { value: 70, min: 40, max: 90, step: 1, label: "분노 조절 이벤트 시작 수치" },
    /* [추가 김홍경 12/10] 시간 바 폭탄: 시간이 이 비율만큼 지나면 폭탄이 나타나 점점 커지고, 남은 시간이 bombDangerSeconds 이하면 빨갛게 흔들림 */
    bombShowRatio: { value: 0.5, min: 0, max: 0.9, step: 0.05, label: "폭탄이 나타나기 시작하는 시점 (지난 시간 비율)" },
    bombDangerSeconds: { value: 5, min: 1, max: 10, step: 1, label: "폭탄 위험 표시 시작 (남은 초)" },
  },
  minigame: {
    _label: "미니게임",
    /* [수정 김홍경 11/17] 분노 조절이 '호흡 바늘'에서 '진정 레이스'로 바뀜 → 상대가 달리는 속도(분당 글자 수, 하/중/상) */
    /* [수정 김홍경 11/18] 하 → 중 → 상으로 갈수록 상대가 확실히 빨라지게 간격을 벌림 (90/110/130 → 80/115/150)
       15자 문장 기준 상대 도착: 하 약 11초 · 중 약 8초 · 상 약 6초 */
    calmRaceCpm: { value: 80, min: 30, max: 250, step: 5, label: "진정 레이스 상대 속도 (분당 글자, 하)" },
    calmRaceCpmNormal: { value: 115, min: 30, max: 250, step: 5, label: "진정 레이스 상대 속도 (분당 글자, 중)" },
    calmRaceCpmHard: { value: 150, min: 30, max: 250, step: 5, label: "진정 레이스 상대 속도 (분당 글자, 상)" },
    /* [수정 김홍경 11/03] 기싸움 난이도별 목표 연타 수·제한 시간 (하 → 중 → 상으로 갈수록 어려움) */
    /* [수정 hyerinci 12/12] 기싸움 → '눈빛 줄다리기': Space 연타로 부딪히는 지점(0~100, 시작 50)을 상대 쪽(100)으로 밈.
       상대가 미는 힘(초당) = 기본 힘 × (1 + stareBand × (위치−50)/50)   ← 내가 앞설수록 더 버팀
                            + stareWave × 파도(0~1, stareWavePeriod초 주기) ← 힘을 줬다 뺐다
                            + '기합!' 중이면 stareSurge                        ← 평균 stareSurgeEvery초마다 0.5초
       마지막 stareFinale초는 '막판!': 파도가 빨라지고(주기 ×0.55) stareFinaleBoost배 세짐
       → 5초 동안 앞서다 밀리다를 반복하다 막판에 갈림 (이길 확률 약 80%: 하 1초 6번, 중 7번, 상 8번 연타) */
    /* [수정 김홍경 12/12] 연타 난이도를 조금 쉽게: 한 번에 미는 양 6 → 7
       (이길 확률 약 85~95%에 필요한 연타: 하 1초 6 → 5번, 중 7 → 6번, 상 8 → 7번) */
    stareTapPush: { value: 7, min: 2, max: 15, step: 0.5, label: "기싸움 Space 한 번에 미는 양" },
    stareOpp: { value: 16, min: 0, max: 80, step: 1, label: "기싸움 상대 기본 힘 (초당, 하)" },
    stareOppNormal: { value: 22, min: 0, max: 80, step: 1, label: "기싸움 상대 기본 힘 (초당, 중)" },
    stareOppHard: { value: 27, min: 0, max: 80, step: 1, label: "기싸움 상대 기본 힘 (초당, 상)" },
    stareBand: { value: 0.9, min: 0, max: 2, step: 0.1, label: "기싸움 앞설수록 상대가 더 버티는 정도" },
    stareWave: { value: 22, min: 0, max: 60, step: 1, label: "기싸움 상대 힘 파도 크기 (초당)" },
    stareWavePeriod: { value: 1.1, min: 0.5, max: 4, step: 0.1, label: "기싸움 상대 힘 파도 주기 (초)" },
    stareSurge: { value: 32, min: 0, max: 80, step: 1, label: "기싸움 '기합!' 동안 추가로 미는 힘 (초당)" },
    stareSurgeEvery: { value: 1.6, min: 0.8, max: 6, step: 0.1, label: "기싸움 '기합!' 평균 간격 (초)" },
    stareFinale: { value: 2, min: 0, max: 5, step: 0.5, label: "기싸움 '막판!' 시간 (마지막 초)" },
    stareFinaleBoost: { value: 1.5, min: 1, max: 3, step: 0.1, label: "기싸움 '막판!' 상대 파도 세기 배수" },
    stareSeconds: { value: 5, min: 3, max: 15, step: 0.5, label: "기싸움 제한 시간 (초, 하)" },
    stareSecondsNormal: { value: 5, min: 2, max: 15, step: 0.5, label: "기싸움 제한 시간 (초, 중)" },
    stareSecondsHard: { value: 5, min: 2, max: 15, step: 0.5, label: "기싸움 제한 시간 (초, 상)" },
    /* [수정 김홍경 11/17] 피버가 문장 → 어절 단위로 바뀌면서 더 빨리 떨어지게 함 (12 → 26, 추가 시간 3초 → 0초)
       중(숙련) 기준 어절 1개 낙하 약 3.5초, 하는 ×0.78, 상은 ×1.2 속도 */
    feverSpeed: { value: 26, min: 5, max: 60, step: 1, label: "피버 어절 낙하 속도 (높을수록 어려움)" },
    feverExtraSeconds: { value: 1.3, min: 0, max: 10, step: 0.1, label: "피버 문구 1개 낙하 시간 추가 (초)" }, /* [수정 김홍경 12/12] 피버가 너무 빠르다는 의견 → 모든 난이도에서 문구마다 1.3초 더 (0 → 1.3) */
    /* [추가 김홍경 12/09] 피버 문구가 2~3어절로 길어져서, 3글자를 넘는 글자 하나마다 낙하 시간을 이만큼 더 줌 */
    feverCharSeconds: { value: 0.3, min: 0, max: 1, step: 0.05, label: "피버 문구 글자당 추가 낙하 시간 (초)" },
  },
  ui: {
    _label: "조작부 위치와 크기",
    controlX: { value: 0, min: -100, max: 100, step: 1, cssVar: "--control-x", unit: "px", label: "버튼 가로 위치" },
    controlY: { value: 0, min: -80, max: 80, step: 1, cssVar: "--control-y", unit: "px", label: "버튼 세로 위치" },
    controlW: { value: 188, min: 120, max: 320, step: 1, cssVar: "--control-w", unit: "px", label: "버튼 너비" },
    controlH: { value: 50, min: 38, max: 76, step: 1, cssVar: "--control-h", unit: "px", label: "버튼 높이" },
    inputX: { value: 0, min: -100, max: 100, step: 1, cssVar: "--input-x", unit: "px", label: "입력창 가로 위치" },
    inputY: { value: 0, min: -80, max: 80, step: 1, cssVar: "--input-y", unit: "px", label: "입력창 세로 위치" },
    /* [수정 김홍경 11/03] 입력창 크기 키움: 너비 620→760, 높이 62→74 */
    inputW: { value: 760, min: 320, max: 1000, step: 1, cssVar: "--input-w", unit: "px", label: "입력창 너비" },
    inputH: { value: 74, min: 44, max: 100, step: 1, cssVar: "--input-h", unit: "px", label: "입력창 높이" },
  },
  /* [추가 인트로·튜토리얼] 오프닝 속도와 연습 난이도 */
  tutorial: {
    _label: "인트로·튜토리얼",
    introCharsPerSecond: { value: 24, min: 8, max: 60, step: 1, label: "인트로 글자 출력 속도 (초당)" },
    introHoldSeconds: { value: 1.4, min: 0.4, max: 5, step: 0.1, label: "인트로 문장 유지 시간 (초)" },
    introFinaleSeconds: { value: 2.2, min: 0.5, max: 6, step: 0.1, label: "인트로 마지막 문장 유지 시간 (초)" },
    /* [추가 김홍경 12/09] 인트로 '다시 그 순간으로' 장면: 반박이 입력창에 쳐지는 속도, 다 친 뒤 남는 상대 멘탈 */
    introAnswerCharsPerSecond: { value: 11, /* [수정 김홍경 12/12] 9 → 14는 너무 빨라서 11 */ min: 3, max: 30, step: 1, label: "인트로 반박 자동 타이핑 속도 (초당 글자)" },
    introMentalAfter: { value: 55, min: 0, max: 100, step: 1, label: "인트로 반박 후 상대 멘탈 (%)" },
    typos: { value: 3, min: 0, max: 8, step: 1, label: "튜토리얼 허용 오타 수" },
    startAnger: { value: 30, min: 0, max: 60, step: 1, label: "튜토리얼 시작 분노" },
    calmRaceCpm: { value: 45, min: 15, max: 200, step: 5, label: "튜토리얼 진정 레이스 상대 속도 (분당 글자)" }, /* [수정 김홍경 11/17] */
    stareOpp: { value: 12, min: 0, max: 60, step: 1, label: "튜토리얼 기싸움 상대가 미는 힘 (초당)" }, /* [수정 hyerinci 12/12] 눈빛 줄다리기 연습 */
    /* [수정 김홍경 11/17] 튜토리얼 피버도 어절 단위 → 낙하 시간 15초 → 6초 */
    feverFallSeconds: { value: 7.3, min: 2, max: 30, step: 0.1, /* [수정 김홍경 12/12] 본 게임과 같이 1.3초 늘림 (6 → 7.3) */ label: "튜토리얼 피버 어절 낙하 시간 (초)" },
  },
  audio: {
    _label: "효과음",
    volume: { value: 0.22, min: 0, max: 0.6, step: 0.01, label: "효과음 음량" },
    voiceVolume: { value: 0.9, min: 0, max: 1, step: 0.05, label: "음성(TTS) 음량, 0이면 끔" }, /* [추가 김홍경 12/09] */
    musicVolume: { value: 0.35, min: 0, max: 1, step: 0.05, label: "배경음악 음량, 0이면 끔" }, /* [추가 12/12] */
  },
  advanced: {
    _label: "세부 밸런스",
    angerMax: { value: 100, min: 70, max: 150, step: 1, label: "분노 최대치" },
    socialMax: { value: 100, min: 50, max: 150, step: 1, label: "사회생활력 최대치" },
    mentalMax: { value: 100, min: 50, max: 150, step: 1, label: "상대 멘탈 최대치" },
    feverLine: { value: 78, min: 60, max: 90, step: 1, label: "피버타임 낙하 실패선 (%)" },
    blanketSeconds: { value: 45, min: 20, max: 90, step: 1, label: "이불킥 문장 제한 시간 (초)" },
    minimumSendMs: { value: 550, min: 0, max: 1500, step: 50, label: "답변 전 최소 생각 시간 (ms)" },
    easyTypos: { value: 3, min: 0, max: 8, step: 1, label: "입문 허용 오타 수" },
    normalTypos: { value: 2, min: 0, max: 6, step: 1, label: "숙련 허용 오타 수" },
    expertTypos: { value: 1, min: 0, max: 4, step: 1, label: "전문가 허용 오타 수" },
    curseLimit: { value: 2, min: 1, max: 6, step: 1, label: "게임 오버 욕설 누적 횟수" },
    easyRounds: { value: 3, min: 2, max: 6, step: 1, label: "입문 대화 라운드 수" },
    normalRounds: { value: 4, min: 2, max: 8, step: 1, label: "숙련 대화 라운드 수" },
    expertRounds: { value: 5, min: 2, max: 10, step: 1, label: "전문가 대화 라운드 수" },
    feverEasyScale: { value: 0.78, min: 0.5, max: 1.4, step: 0.01, label: "입문 피버 속도 보정" },
    feverHardScale: { value: 1.2, min: 0.8, max: 2, step: 0.01, label: "전문가 피버 속도 보정" },
    angerTimeout: { value: 25, min: 5, max: 50, step: 1, label: "시간 초과 분노 증가" },
    socialTimeout: { value: 15, min: 0, max: 40, step: 1, label: "시간 초과 사회생활력 감소" },
    angerTypo: { value: 15, min: 0, max: 40, step: 1, label: "오타 초과 분노 증가" },
    /* [추가 12/12] 기본 타이핑 실패(오타 초과·시간 초과) 벌점을 난이도별로 키움. 하는 ×1 그대로, 미니게임·욕설은 그대로
       중 ×1.4, 상 ×1.8 → 상 기준 오타 초과 분노 +27, 시간 초과 분노 +45 / 사회생활력 −27 */
    normalPenaltyScale: { value: 1.4, min: 1, max: 2.5, step: 0.05, label: "숙련 타이핑 실패 벌점 배수" },
    expertPenaltyScale: { value: 1.8, min: 1, max: 3, step: 0.05, label: "전문가 타이핑 실패 벌점 배수" },
    angerCurse: { value: 50, min: 5, max: 60, step: 1, label: "욕설 분노 증가" },
    socialCurse: { value: 30, min: 5, max: 60, step: 1, label: "욕설 사회생활력 감소" },
    angerSuccess: { value: 10, min: 0, max: 30, step: 1, label: "성공 시 분노 감소" },
    socialUnfinished: { value: 10, min: 0, max: 40, step: 1, label: "말끝 흐림 사회생활력 감소" },
    mentalHit: { value: 20, min: 5, max: 40, step: 1, label: "반박 성공 시 상대 멘탈 감소" },
    angerCalmSuccess: { value: 25, min: 5, max: 50, step: 1, label: "진정 레이스 승리 시 분노 감소" },
    angerCalmMiss: { value: 15, min: 0, max: 40, step: 1, label: "진정 레이스 패배 시 분노 증가" },
    angerStareMiss: { value: 15, min: 0, max: 40, step: 1, label: "기싸움 실패 시 분노 증가" },
    mentalStareWin: { value: 20, min: 5, max: 40, step: 1, label: "기싸움 성공 상대 멘탈 감소" },
    angerFeverSuccess: { value: 20, min: 5, max: 40, step: 1, label: "피버 완벽 성공 분노 감소" },
    mentalFeverFull: { value: 40, min: 10, max: 60, step: 1, label: "피버 완벽 성공 상대 멘탈 감소" },
    socialStareWin: { value: 10, min: 0, max: 25, step: 1, label: "기싸움 성공 사회생활력 회복" },
    angerFeverPartial: { value: 5, min: 0, max: 20, step: 1, label: "피버 절반 이상 성공 분노 감소" },
    mentalFeverPartial: { value: 20, min: 5, max: 40, step: 1, label: "피버 절반 이상 성공 상대 멘탈 감소" },
    mentalFeverOne: { value: 10, min: 0, max: 25, step: 1, label: "피버 1어절 이상 성공 상대 멘탈 감소" },
    angerFeverFail: { value: 25, min: 5, max: 50, step: 1, label: "피버 전부 실패 분노 증가" },
    selectionX: { value: 0, min: -100, max: 100, step: 1, cssVar: "--selection-x", unit: "px", label: "상황·난이도 버튼 가로 위치" },
    selectionY: { value: 0, min: -80, max: 80, step: 1, cssVar: "--selection-y", unit: "px", label: "상황·난이도 버튼 세로 위치" },
    selectionW: { value: 100, min: 60, max: 100, step: 1, cssVar: "--selection-w", unit: "%", label: "상황·난이도 버튼 너비" },
    /* [수정 김홍경 11/03] 상황·난이도 버튼 높이 75→92 (글자 키운 만큼) */
    selectionH: { value: 92, min: 50, max: 110, step: 1, cssVar: "--selection-h", unit: "px", label: "상황·난이도 버튼 높이" },
    soundX: { value: 0, min: -50, max: 50, step: 1, cssVar: "--sound-x", unit: "px", label: "효과음 버튼 가로 위치" },
    soundY: { value: 0, min: -25, max: 25, step: 1, cssVar: "--sound-y", unit: "px", label: "효과음 버튼 세로 위치" },
    soundW: { value: 95, min: 60, max: 150, step: 1, cssVar: "--sound-w", unit: "px", label: "효과음 버튼 너비" },
    soundH: { value: 28, min: 18, max: 42, step: 1, cssVar: "--sound-h", unit: "px", label: "효과음 버튼 높이" },
    rankSAccuracy: { value: 0.97, min: 0.8, max: 1, step: 0.01, label: "최고 등급 정확도 기준" },
    rankSSocial: { value: 80, min: 50, max: 100, step: 1, label: "최고 등급 사회생활력 기준" },
    rankAAccuracy: { value: 0.85, min: 0.6, max: 0.98, step: 0.01, label: "우수 등급 정확도 기준" },
    rankASocial: { value: 55, min: 30, max: 90, step: 1, label: "우수 등급 사회생활력 기준" },
    rankBAccuracy: { value: 0.65, min: 0.4, max: 0.9, step: 0.01, label: "성장 등급 정확도 기준" },
  },
});

/* [수정 김홍경 11/03] 난이도(0=하, 1=중, 2=상)별 기싸움 목표 연타 수·제한 시간 */
/* [추가 김홍경 11/17] 진정 레이스: 난이도별 상대 속도, 이번에 칠 문장(라운드마다 바뀜) */
const calmCpmFor = (level: number) => level === 0 ? T.minigame.calmRaceCpm : level === 1 ? T.minigame.calmRaceCpmNormal : T.minigame.calmRaceCpmHard;
const calmSentenceFor = (completed: number, level: number) => { const list: string[] = Text.ui.calmSentences; return list[(completed + level * 2) % list.length]; };
const stareOppFor = (level: number) => level === 0 ? T.minigame.stareOpp : level === 1 ? T.minigame.stareOppNormal : T.minigame.stareOppHard;
const stareSecondsFor = (level: number) => level === 0 ? T.minigame.stareSeconds : level === 1 ? T.minigame.stareSecondsNormal : T.minigame.stareSecondsHard;
const INTERNAL = { storageKey: "time-to-get-mad-save-v1", secondsPerMinute: 60, millisecondsPerSecond: 1000, typingUnit: 5, frameClampSeconds: 0.05, renderThrottleMs: 80, percentMax: 100, feverStartY: -14 };
/* [추가 김홍경 11/17] 게임 화면 기준 해상도 (game.css의 .screen-frame 크기와 같아야 함) */
const STAGE = { width: 1280, height: 720 };
const TUTORIAL_STORAGE_KEY = "time-to-get-mad-tutorial-v1";
const LAST_MAP_KEY = "time-to-get-mad-last-map-v1";
const PLAYER_KEY = "time-to-get-mad-player-v1";
const SCENARIO_IDS = ["office", "team", "shop"] as const;
type ScenarioId = (typeof SCENARIO_IDS)[number];
const ROUND_VOICE_FOLDERS: Record<ScenarioId, readonly string[]> = {
  office: ["01-donggi", "02-park-manager", "03-choi-director"],
  team: ["01-passive-member", "02-opinionated-member", "03-irresponsible-member"],
  shop: ["01-male-customer", "02-female-customer", "03-couple"],
};
function roundOpeningVoice(scenario: ScenarioId, level: number, roundIndex: number) {
  return `round-opening-tts/${scenario}/${ROUND_VOICE_FOLDERS[scenario][level]}/${scenario}_l0${level + 1}_r${String(roundIndex + 1).padStart(2, "0")}.mp3`;
}
type Screen = "intro" | "tutorial" | "briefing" | "title" | "select" | "map" | "howto" | "scenarios" | "difficulty" | "play" | "ending" | "collection";
type Mode = "typing" | "reaction" | "calm" | "stare" | "fever";
type Ending = "win" | "over" | "night" | "blanket" | "done";
type Face = "NORMAL" | "SMILE" | "SMIRK" | "ANNOYED" | "SURPRISED" | "ANGRY" | "DEFEATED" | "FLUSTERED"; /* [수정 김홍경 12/10] FLUSTERED(당황·언짢음) 추가: 반박 성공 직후 표정 */
type Certificate = { date: string; rank: string };
type SaveData = { unlocked: Record<ScenarioId, number>; certificates: Partial<Record<ScenarioId, Certificate>> };
type Session = {
  scenario: ScenarioId;
  level: number;
  mode: Mode;
  roundIndex: number;
  completed: number;
  input: string;
  remaining: number;
  anger: number;
  social: number;
  mental: number;
  curses: number;
  feedback: string;
  face: Face;
  reactionKind: "round" | "event";
  calmConsumed: boolean;
  stareDone: boolean;
  feverDone: boolean;
  calmPosition: number;
  calmDirection: number;
  stareRemaining: number;
  stareGauge: number; /* 눈빛 줄다리기 위치 0~100 (50 = 가운데, 100 = 승리) */
  stareSurgeAt: number; /* 상대 '기합!' 순간 (performance.now) */
  feverIndex: number;
  feverY: number;
  feverHits: number;
  combo: number;
  feverWon: boolean;
  stareWon: boolean;
  misses: string[];
  typedChars: number;
  matchingChars: number;
  targetChars: number;
  typingMilliseconds: number;
  /* [추가 12/13] 순위표 '평균 타수'용 (김세영 순위표 버전): 반박에 성공한 문장의 두벌식 타수와 그 문장을 입력한 시간만 셈 */
  rankTypingStrokes: number;
  rankTypingMs: number;
  inputStarted: number;
  /* [수정 김홍경 11/03] 시작 버튼을 누르기 전 대기 상태 (반박하기·기싸움·피버). true면 시간이 흐르지 않음 */
  waiting?: boolean;
  blanketIndex: number;
};

const STARTING_SAVE: SaveData = { unlocked: { office: 0, team: 0, shop: 0 }, certificates: {} };

/* [추가 12/12] 로컬 테스트용 진행 상황 바꾸기 — npm run dev에서만 동작 (배포 버전에서는 무시)
   주소 뒤에 붙이고 새로고침:  http://localhost:5174/?reset
   ?reset  → 클리어 기록 전부 지움 (아무것도 안 깬 상태에서 하 → 중 → 상, 자격 인증까지 직접)
   ?stamp  → 세 상황 모두 '상'까지 열림, 자격증 0개 → 아무 상황이나 '상'을 깨면 바로 자격 인증 도장
   ?master → 학교·카페 자격증은 이미 있고 회사만 '상'이 남음 → 회사 '상'을 깨면 도장 + 사회생활 만렙 축하
   적용 후에는 주소에서 지워져서, 새로고침해도 다시 초기화되지 않음 */
function applyDevSavePreset() {
  if (!import.meta.env.DEV || typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const cert = (): Certificate => ({ date: new Date().toLocaleDateString("ko-KR"), rank: "테스트" });
  const preset: SaveData | null = params.has("reset") ? STARTING_SAVE
    : params.has("stamp") ? { unlocked: { office: 2, team: 2, shop: 2 }, certificates: {} }
    : params.has("master") ? { unlocked: { office: 2, team: 2, shop: 2 }, certificates: { team: cert(), shop: cert() } }
    : null;
  if (!preset) return;
  try { localStorage.setItem(INTERNAL.storageKey, JSON.stringify(preset)); } catch { /* 저장 실패 시 무시 */ }
  ["reset", "stamp", "master"].forEach((key) => params.delete(key));
  const query = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
}

function loadSave(): SaveData {
  applyDevSavePreset();
  try {
    const stored = localStorage.getItem(INTERNAL.storageKey);
    if (!stored) return STARTING_SAVE;
    const parsed = JSON.parse(stored) as Partial<SaveData>;
    return {
      unlocked: { ...STARTING_SAVE.unlocked, ...parsed.unlocked },
      certificates: parsed.certificates ?? {},
    };
  } catch {
    return STARTING_SAVE;
  }
}

function loadTutorialDone() {
  try {
    return localStorage.getItem(TUTORIAL_STORAGE_KEY) === "done";
  } catch {
    return false;
  }
}

function getSentence(scenario: ScenarioId, level: number, round: number) {
  return (Text.scenarios as any)[scenario].levels[level].rounds[round];
}


function countErrors(expected: string, actual: string) {
  return judgeReply(expected, actual).errors;
}

function allowedErrors(level: number) {
  return [T.advanced.easyTypos, T.advanced.normalTypos, T.advanced.expertTypos][level];
}

function limitFor(level: number) {
  return [T.game.easyTime, T.game.normalTime, T.game.expertTime][level];
}

/* [추가 12/12] 기본 타이핑 실패 벌점 (난이도 배수 적용) */
function typingPenalty(base: number, level: number) {
  return Math.round(base * [1, T.advanced.normalPenaltyScale, T.advanced.expertPenaltyScale][level]);
}

/* [추가 12/12] 이 상황에서 깬 난이도 수 (0~3): 하·중은 다음 난이도가 열리면, 상은 자격증을 받으면 깬 것 */
function clearedCount(data: SaveData, id: ScenarioId) {
  return Math.min(3, data.unlocked[id] + (data.certificates[id] ? 1 : 0));
}

function levelRoundCount(level: number) {
  return [T.advanced.easyRounds, T.advanced.normalRounds, T.advanced.expertRounds][level];
}

function titleCaseRank(session: Session) {
  const accuracy = session.targetChars ? session.matchingChars / session.targetChars : 0;
  if (accuracy > T.advanced.rankSAccuracy && session.social >= T.advanced.rankSSocial) return Text.ui.rankS;
  if (accuracy > T.advanced.rankAAccuracy && session.social >= T.advanced.rankASocial) return Text.ui.rankA;
  if (accuracy > T.advanced.rankBAccuracy) return Text.ui.rankB;
  return Text.ui.rankC;
}

/* [수정 김홍경 11/17] 피버타임은 문장 통째가 아니라 짧게 끊어서 떨어짐
   [수정 김홍경 12/09] 한 어절씩은 너무 끊겨서, ko.json의 fever에 적은 2~3어절 문구를 항목 하나씩 그대로 떨어뜨림
   - 끝의 마침표·쉼표 등은 빼서 입력하기 쉽게 함 */
function splitFeverWords(phrases: string[]) {
  return phrases.map((phrase) => phrase.trim().replace(/[.,!?…~]+$/u, "")).filter(Boolean);
}
function feverWordsOf(session: Session): string[] {
  return splitFeverWords((Text.scenarios as any)[session.scenario].levels[session.level].fever);
}
/* [수정 김홍경 11/17] 어절마다 떨어지는 가로 위치를 바꿔 산성비 느낌을 냄 (레인 폭 기준 20~80%) */
const feverLaneX = (index: number) => 20 + (index * 37) % 61;
/* [추가 김홍경 12/09] 피버 피드백 효과 하나 (kind: 정답 hit / 오답 wrong / 선 넘음 miss) */
type FeverFx = { id: number; kind: "hit" | "wrong" | "miss"; index: number; text: string; x: number; y: number; combo: number };

function getDeadline(session: Session) {
  return session.mode === "fever" ? feverWordsOf(session)[session.feverIndex] ?? "" : "";
}

const FACE_FALLBACK: Record<string, string> = { surprised: "flustered", annoyed: "smirk", smile: "normal" };

function Portrait({ kind, face, small = false, level = 0 }: { kind: string; face: Face; small?: boolean; level?: number }) {
  /* [수정 hyerinci 12/12] 그림 고르는 순서 (assets.json의 characters["office-0"] 등):
     ① faces[표정] 상반신 표정 그림 → ② bust 상반신 그림 → ③ url 전신 그림 → ④ 상황 기본 그림(office)
     표정 그림이 없는 표정은 비슷한 표정으로 대신함 (surprised→flustered, annoyed→smirk, smile→normal).
     상반신 그림(①②)이면 has-bust 클래스로 확대 없이 그대로 보여 줌 */
  const entry = (Assets as any).characters[`${kind}-${level}`];
  const faceKey = face.toLowerCase();
  const faceUrl = entry?.faces?.[faceKey] ?? entry?.faces?.[FACE_FALLBACK[faceKey] ?? ""];
  const candidates: { url: string; bust: boolean }[] = [
    ...(faceUrl ? [{ url: faceUrl, bust: true }] : []),
    ...(entry?.bust ? [{ url: entry.bust, bust: true }] : []),
    ...(entry?.url ? [{ url: entry.url, bust: false }] : []),
    ...((Assets as any).characters[kind]?.url ? [{ url: (Assets as any).characters[kind].url, bust: false }] : []),
  ];
  const [failed, setFailed] = useState<string[]>([]);
  const art = candidates.find((c) => !failed.includes(c.url));
  const showArt = Boolean(art);
  return (
    <div className={`portrait ${kind} lv-${level} ${showArt ? "has-art" : ""} ${art?.bust ? "has-bust" : ""} ${small ? "portrait-small" : ""} face-${faceKey}`} aria-label={`${Text.ui.opponent} ${Text.ui.moodNames[face]}`}>
      <div className="portrait-shadow" />
      {art ? <img className="portrait-art" src={art.url} alt="" onError={() => setFailed((old) => [...old, art.url])} /> : <>
        <div className="character-body"><i className="neck" /><i className="shirt" /><i className="lapel left" /><i className="lapel right" /></div>
        <div className="character-head">
          <i className="ear left" /><i className="ear right" /><i className="hair-back" /><i className="face-shape" />
          <i className="hair-fringe" /><i className="brow left" /><i className="brow right" />
          <i className="eye left" /><i className="eye right" /><i className="nose" /><i className="mouth" />
        </div>
      </>}
      <span className="portrait-glint">✦</span>
      {/* [수정 김홍경 12/12] 당황·언짢음 이모티콘(!?·💢·💦)은 뺌. 표정은 색·떨림으로만 표현 */}
    </div>
  );
}

/* [추가 김홍경 12/10] 남은 시간 바: 숫자 대신 왼쪽→오른쪽으로 불꽃(도화선)이 타들어 감.
   시간이 bombShowRatio만큼 지나면 오른쪽 끝에 폭탄이 나타나 점점 커지고, bombDangerSeconds 이하면 빨갛게 흔들림. 0초면 💥 */
function TimeBar({ remaining, limit, waiting = false }: { remaining: number; limit: number; waiting?: boolean }) {
  const passed = waiting || limit <= 0 ? 0 : Math.min(1, Math.max(0, 1 - remaining / limit));
  const show = T.game.bombShowRatio >= 1 ? 0 : Math.min(1, Math.max(0, (passed - T.game.bombShowRatio) / (1 - T.game.bombShowRatio)));
  const stage = remaining <= 0 ? "boom" : !waiting && remaining <= T.game.bombDangerSeconds ? "danger" : show > 0 ? "near" : "calm";
  return (
    <div className={`time-bar time-${stage}`} role="timer" aria-label={`${Text.ui.time} ${Math.ceil(remaining)}초`}>
      {/* [수정 12/12] 남은 초 숫자는 숨기고 불꽃 타임라인만 표시 */}
      <div className="time-track">
        <div className="time-fill" style={{ width: `${passed * 100}%` }} />
        {!waiting && <span className="time-spark" style={{ left: `${passed * 100}%` }}>🔥</span>}
      </div>
      <span className="time-bomb" style={{ "--bomb": show } as CSSProperties}>{stage === "boom" ? "💥" : "💣"}</span>
    </div>
  );
}

function GameScreen() {
  const ranking = useRanking(); /* [추가 12/13] 종합 순위표: 대결 시작·클리어 기록, 순위표 창 */
  const [screen, setScreen] = useState<Screen>("intro");
  const [tutorialDone, setTutorialDone] = useState(loadTutorialDone);
  const [tutorialReturn, setTutorialReturn] = useState<Screen>("map");
  const [briefingLevel, setBriefingLevel] = useState(0);
  const introFrameRef = useRef<((dt: number) => void) | null>(null);
  const [ending, setEnding] = useState<Ending>("over");
  /* [수정 12/12] STAGE CLEAR 이후 보상 흐름(WinFlow)에 넘길 정보: 컬렉션 진척도, 새 자격증, 만렙 여부
     (맵으로/타이틀로 선택은 WinFlow 안으로 옮김) */
  const [reward, setReward] = useState<Reward | null>(null);
  /* 마지막으로 있던 맵을 기억 → 다시 켜도 타이틀 배경과 시작 맵이 그 맵 */
  const [selectedScenario, setSelectedScenario] = useState<ScenarioId>(() => {
    try { const stored = localStorage.getItem(LAST_MAP_KEY); return SCENARIO_IDS.includes(stored as ScenarioId) ? stored as ScenarioId : "office"; } catch { return "office"; }
  });
  useEffect(() => { try { localStorage.setItem(LAST_MAP_KEY, selectedScenario); } catch { /* 저장 실패해도 진행에는 영향 없음 */ } }, [selectedScenario]);
  /* 고른 주인공(f/m) — 처음 GAME START 때 고름. 맵 도트 색·대결 뒷모습에 반영 */
  const [playerGender, setPlayerGenderState] = useState<Gender | null>(() => { try { const g = localStorage.getItem(PLAYER_KEY); return g === "f" || g === "m" ? g : null; } catch { return null; } });
  if (playerGender) setPlayerGender(playerGender);
  const pickPlayer = (gender: Gender) => { setPlayerGender(gender); setPlayerGenderState(gender); try { localStorage.setItem(PLAYER_KEY, gender); } catch { /* 저장 실패해도 진행 가능 */ } if (tutorialDone) setScreen("map"); else openTutorial("map"); };
  const [save, setSave] = useState<SaveData>(loadSave);
  const [session, setSession] = useState<Session | null>(null);
  const [typedTarget, setTypedTarget] = useState("");
  const [composing, setComposing] = useState(false);
  /* [추가 김홍경 12/09] 피버 즉시 피드백: 정답(hit)·오답(wrong)·선 넘음(miss) 때 문구 자리에 효과를 띄움. id가 바뀔 때마다 애니메이션이 다시 재생됨 */
  const [feverFx, setFeverFx] = useState<FeverFx | null>(null);
  const feverFxId = useRef(0);
  /* [추가 김홍경 12/10] 일반 반박 즉시 피드백: 반박 성공(win/perfect)·오타(typo)·시간 초과(timeout) 때 화면 가운데 도장 + 상대 흔들림 */
  const [battleFx, setBattleFx] = useState<{ id: number; kind: "win" | "perfect" | "typo" | "unfinished" | "timeout"; damage: number } | null>(null);
  const battleFxId = useRef(0);
  const showBattleFx = (kind: "win" | "perfect" | "typo" | "unfinished" | "timeout", damage = 0) => setBattleFx({ id: ++battleFxId.current, kind, damage });
  const showFeverFx = (kind: FeverFx["kind"], s: Session, y: number, combo = 0) => setFeverFx({ id: ++feverFxId.current, kind, index: s.feverIndex, text: getDeadline(s), x: feverLaneX(s.feverIndex), y, combo });
  const [soundOn, setSoundOn] = useState(true);
  const [blanketInput, setBlanketInput] = useState("");
  const [blanketFeedback, setBlanketFeedback] = useState("");
  const [blanketRemaining, setBlanketRemaining] = useState(T.advanced.blanketSeconds);
  const sessionRef = useRef<Session | null>(null);
  const screenRef = useRef<Screen>(screen);
  const endingRef = useRef<Ending>(ending);
  const audioRef = useRef<AudioContext | null>(null);
  const playToneRef = useRef<(frequency: number, duration?: number) => void>(() => {});
  sessionRef.current = session;
  screenRef.current = screen;
  endingRef.current = ending;

  useEffect(() => { document.title = Text.title; }, []);
  /* [추가 김홍경 11/17] 화면 크기 자동 맞춤: 1280×720 무대를 창에 꽉 차게(16:9 유지) 확대·축소. 테두리 그림자 몫으로 12px 여유 */
  useEffect(() => {
    const fitStage = () => {
      const scale = Math.min((window.innerWidth - 12) / STAGE.width, (window.innerHeight - 12) / STAGE.height);
      document.documentElement.style.setProperty("--stage-scale", String(Math.max(0.2, scale)));
    };
    fitStage();
    window.addEventListener("resize", fitStage);
    return () => window.removeEventListener("resize", fitStage);
  }, []);
  useEffect(() => { localStorage.setItem(INTERNAL.storageKey, JSON.stringify(save)); }, [save]);
  useEffect(() => { DebugPanel.stat("Current scene", () => screenRef.current); }, []);
  useEffect(() => {
    let frame = 0;
    let previous = performance.now();
    let lastPaint = 0;
    let accumulatedDt = 0;
    const tick = (now: number) => {
      const raw = Math.min((now - previous) / INTERNAL.millisecondsPerSecond, INTERNAL.frameClampSeconds);
      previous = now;
      const dt = DebugPanel.frame(raw);
      if (dt) introFrameRef.current?.(dt);
      const current = sessionRef.current;
      if (dt && current && screenRef.current === "play") {
        if (current.mode === "typing" && !current.waiting) {
          accumulatedDt += dt;
          if (now - lastPaint > INTERNAL.renderThrottleMs) {
            lastPaint = now;
            const step = accumulatedDt;
            accumulatedDt = 0;
            setSession((old) => old?.mode === "typing" ? { ...old, remaining: Math.max(0, old.remaining - step) } : old);
          }
        } else if (current.mode === "calm" && !current.waiting) {
          /* [수정 김홍경 11/17] 진정 레이스: calmPosition = 상대 진행도(0~100%), 시작 후 일정 속도로 전진 */
          accumulatedDt = 0;
          const seconds = raceSeconds(calmSentenceFor(current.completed, current.level), calmCpmFor(current.level));
          setSession((old) => old?.mode === "calm" && !old.waiting ? { ...old, calmPosition: Math.min(INTERNAL.percentMax, old.calmPosition + INTERNAL.percentMax / seconds * dt) } : old);
        } else if (current.mode === "stare" && !current.waiting) {
          accumulatedDt += dt;
          if (now - lastPaint > INTERNAL.renderThrottleMs) {
            lastPaint = now;
            const step = accumulatedDt;
            accumulatedDt = 0;
            /* [수정 hyerinci 12/12] 상대 힘: 기본 × 버티기 + 파도 + 기합 (설정값 설명은 위 minigame 참고) */
            const surgeStart = Math.random() < step / T.minigame.stareSurgeEvery && now - current.stareSurgeAt > 900;
            setSession((old) => {
              if (old?.mode !== "stare") return old;
              const total = stareSecondsFor(old.level);
              const elapsed = total - old.stareRemaining;
              const finaleFrom = total - T.minigame.stareFinale;
              const finale = elapsed > finaleFrom;
              /* 막판에는 파도가 빨라지므로 파도 위치(phase)를 구간별로 더함 */
              const phase = Math.min(elapsed, finaleFrom) / T.minigame.stareWavePeriod + Math.max(0, elapsed - finaleFrom) / (T.minigame.stareWavePeriod * 0.55);
              const surging = surgeStart || now - old.stareSurgeAt < 500;
              const force = stareOppFor(old.level) * (1 + T.minigame.stareBand * (old.stareGauge - 50) / 50)
                + (finale ? T.minigame.stareFinaleBoost : 1) * T.minigame.stareWave * Math.max(0, Math.sin(2 * Math.PI * phase))
                + (surging ? T.minigame.stareSurge : 0);
              return {
                ...old,
                stareRemaining: Math.max(0, old.stareRemaining - step),
                stareGauge: Math.max(0, old.stareGauge - Math.max(0, force) * step),
                stareSurgeAt: surgeStart ? now : old.stareSurgeAt,
              };
            });
            if (surgeStart) playToneRef.current(150, 0.12);
            /* 막판에는 1초마다 째깍 */
            const before = current.stareRemaining, after = before - step;
            if (before <= T.minigame.stareFinale + 0.01 && Math.ceil(after) < Math.ceil(before) && after > 0) playToneRef.current(980, 0.05);
          }
        } else if (current.mode === "fever" && !current.waiting) {
          accumulatedDt = 0;
          const multiplier = current.level === 0 ? T.advanced.feverEasyScale : current.level === 1 ? 1 : T.advanced.feverHardScale;
          /* [수정 김홍경 11/03] 원래 낙하 시간 + feverExtraSeconds(3초)가 되도록 속도를 다시 계산 */
          const distance = T.advanced.feverLine - INTERNAL.feverStartY;
          /* [수정 김홍경 12/09] 2~3어절 문구는 길이만큼 떨어지는 시간을 더 줌 (3글자 넘는 글자마다 feverCharSeconds초) */
          const phraseChars = Array.from(getDeadline(current).replace(/\s/g, "")).length;
          const fallSeconds = distance / (T.minigame.feverSpeed * multiplier) + T.minigame.feverExtraSeconds + Math.max(0, phraseChars - 3) * T.minigame.feverCharSeconds;
          setSession((old) => old?.mode === "fever" ? { ...old, feverY: old.feverY + distance / fallSeconds * dt } : old);
        } else accumulatedDt = 0;
      } else if (dt && screenRef.current === "ending" && endingRef.current === "blanket") {
        accumulatedDt += dt;
        if (now - lastPaint > INTERNAL.renderThrottleMs) {
          lastPaint = now;
          const step = accumulatedDt;
          accumulatedDt = 0;
          setBlanketRemaining((old) => old - step);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const playTone = useCallback((frequency: number, duration = 0.08) => {
    if (!soundOn || T.audio.volume <= 0) return;
    try {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      audioRef.current ??= new AudioContextClass();
      if (audioRef.current.state === "suspended") void audioRef.current.resume();
      const oscillator = audioRef.current.createOscillator();
      const gain = audioRef.current.createGain();
      oscillator.frequency.value = frequency;
      oscillator.type = "square";
      gain.gain.setValueAtTime(T.audio.volume, audioRef.current.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioRef.current.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioRef.current.destination);
      oscillator.start();
      oscillator.stop(audioRef.current.currentTime + duration);
    } catch { /* Audio is optional; all game controls work without it. */ }
  }, [soundOn]);
  playToneRef.current = playTone;

  const currentScenario = useMemo(() => (Text.scenarios as any)[selectedScenario], [selectedScenario]);
  const runningScenario = session ? (Text.scenarios as any)[session.scenario] : currentScenario;
  const currentRound = session ? getSentence(session.scenario, session.level, session.roundIndex) : null;
  /* [수정 12/13] '오늘의 상대' 소개 화면에서는 음성을 끄고 대결 라운드에서만 재생 (김세영 12/13 결정으로 되돌림)
     소개 화면 대사와 1라운드 첫 대사가 같은 음성 파일이라 소개 직후 같은 대사가 두 번 들렸음 */
  const voicePath = screen === "play" && session?.mode === "typing" && currentRound
    ? roundOpeningVoice(session.scenario, session.level, session.roundIndex)
    : null;
  const voiceVolume = T.audio.voiceVolume;
  useEffect(() => {
    if (!voicePath || !soundOn || voiceVolume <= 0) return;
    const voice = new Audio(import.meta.env.BASE_URL + voicePath);
    voice.volume = voiceVolume;
    /* [추가 12/12] 상대 목소리가 나오는 동안 배경음악을 줄였다가 끝나면 원래대로 */
    const lowerMusic = () => music.duck(0.35);
    const restoreMusic = () => music.duck(1);
    voice.addEventListener("playing", lowerMusic);
    voice.addEventListener("ended", restoreMusic);
    voice.addEventListener("error", restoreMusic);
    void voice.play().catch(() => {
      // A missing clip or browser playback restriction must not interrupt the round.
    });
    return () => {
      voice.removeEventListener("playing", lowerMusic);
      voice.removeEventListener("ended", restoreMusic);
      voice.removeEventListener("error", restoreMusic);
      restoreMusic();
      voice.pause();
      voice.removeAttribute("src");
      voice.load();
    };
  }, [screen, voicePath, soundOn, voiceVolume]);

  const activeTarget = session?.mode === "fever" ? getDeadline(session) : session?.mode === "typing" ? currentRound?.target : "";
  const feverDifficulty = session ? session.level === 0 ? T.advanced.feverEasyScale : session.level === 1 ? 1 : T.advanced.feverHardScale : 1;

  /* [추가 인트로·튜토리얼] 튜토리얼을 아직 안 봤으면 GAME START 때 먼저 보여 줌 */
  const openTutorial = (returnTo: Screen) => { setTutorialReturn(returnTo); setScreen("tutorial"); };
  const startGame = () => { if (!playerGender) setScreen("select"); else if (tutorialDone) setScreen("map"); else openTutorial("map"); };
  const finishTutorial = () => {
    setTutorialDone(true);
    try { localStorage.setItem(TUTORIAL_STORAGE_KEY, "done"); } catch { /* Saving is optional; the tutorial just shows again. */ }
    setScreen(tutorialReturn);
  };

  const startScenario = (id: ScenarioId, level: number) => {
    setSelectedScenario(id);
    ranking.beginRun(id, level); /* [추가 12/13] 순위 서버에 대결 시작 시각을 남김 */
    setBattleFx(null); /* [추가 김홍경 12/10] 지난 대결의 효과가 다시 재생되지 않게 */
    const now = performance.now();
    setSession({
      scenario: id, level, mode: "typing", roundIndex: 0, completed: 0, input: "", remaining: limitFor(level),
      anger: 0, social: startingSocial(T.advanced.socialMax), mental: T.advanced.mentalMax, curses: 0, feedback: "", face: "NORMAL", reactionKind: "round",
      calmConsumed: false, stareDone: false, feverDone: false, calmPosition: 0, calmDirection: 1,
      stareRemaining: stareSecondsFor(level), stareGauge: 50, stareSurgeAt: 0, feverIndex: 0, feverY: -14,
      feverHits: 0, combo: 0, feverWon: false, stareWon: false, misses: [], typedChars: 0, matchingChars: 0,
      targetChars: 0, typingMilliseconds: 0, rankTypingStrokes: 0, rankTypingMs: 0, inputStarted: now, blanketIndex: 0, waiting: true,
    });
    setTypedTarget("");
    setComposing(false);
    setBlanketRemaining(T.advanced.blanketSeconds);
    setScreen("play");
    playTone(520, 0.12);
  };

  const clearResult = (next: Session) => {
    if (next.anger >= T.advanced.angerMax || next.social <= 0 || next.curses >= T.advanced.curseLimit) {
      setSession({ ...next, mode: "reaction" });
      setEnding("over");
      setScreen("ending");
      playToneRef.current(110, 0.35);
      return true;
    }
    return false;
  };

  const startReaction = (next: Session, message: string, face: Face, kind: "round" | "event") => {
    setSession({ ...next, mode: "reaction", feedback: message, face, reactionKind: kind, input: "" });
    setTypedTarget("");
  };

  const beginFever = (next: Session) => {
    setSession({ ...next, mode: "fever", feverDone: true, feverIndex: 0, feverY: -14, feverHits: 0, combo: 0, input: "", feedback: "", waiting: true });
    setFeverFx(null); /* [추가 김홍경 12/09] 이전 피버 효과 지움 */
    setTypedTarget("");
    playTone(840, 0.2);
  };

  const beginStare = (next: Session) => {
    setSession({ ...next, mode: "stare", stareDone: true, stareRemaining: stareSecondsFor(next.level), stareGauge: 50, stareSurgeAt: 0, face: "ANGRY", feedback: "", waiting: true });
    playTone(190, 0.22);
  };

  /* [수정 김홍경 11/17] 진정 레이스도 시작 버튼(Enter)을 눌러야 상대가 달리기 시작 */
  const beginCalm = (next: Session) => {
    setSession({ ...next, mode: "calm", calmConsumed: true, calmPosition: 0, calmDirection: 1, feedback: "", input: "", waiting: true });
    setTypedTarget("");
    setComposing(false);
  };

  /* [추가 김홍경 11/17] 진정 레이스 결과: 먼저 도착하면 분노 감소, 상대가 먼저면 분노 증가 */
  const finishCalm = (won: boolean) => {
    const s = sessionRef.current;
    if (!s || s.mode !== "calm" || s.waiting) return;
    setTypedTarget("");
    setComposing(false);
    if (won) {
      const anger = Math.max(0, s.anger - T.advanced.angerCalmSuccess);
      playToneRef.current(760, 0.15);
      startReaction({ ...s, anger, calmConsumed: anger >= T.game.angerThreshold, face: "SURPRISED" }, Text.ui.calmSuccess, "SURPRISED", "event");
    } else {
      const next: Session = { ...s, anger: Math.min(T.advanced.angerMax, s.anger + T.advanced.angerCalmMiss), face: "SMIRK" };
      playToneRef.current(160, 0.13);
      if (!clearResult(next)) startReaction(next, Text.ui.calmFail, "SMIRK", "event");
    }
  };

  const finishWin = (next: Session) => {
    /* [추가 12/13] 클리어 기록을 순위 서버에 올림 (평균 타수·종합 점수는 서버가 계산) */
    ranking.submitClear({ scenario: next.scenario, difficulty: next.level, validStrokes: next.rankTypingStrokes, typingMs: Math.round(next.rankTypingMs), accuracy: next.targetChars ? next.matchingChars / next.targetChars * INTERNAL.percentMax : INTERNAL.percentMax, feverHits: next.feverDone ? next.feverHits : 0, feverTotal: next.feverDone ? feverWordsOf(next).length : 0, stareWon: next.stareWon });
    const updated: SaveData = {
      ...save,
      unlocked: { ...save.unlocked, [next.scenario]: Math.max(save.unlocked[next.scenario], Math.min(2, next.level + 1)) },
      certificates: { ...save.certificates },
    };
    if (next.level === 2) updated.certificates[next.scenario] = { date: new Date().toLocaleDateString("ko-KR"), rank: titleCaseRank(next) };
    setSave(updated);
    setReward({
      scenario: next.scenario,
      prevProgress: clearedCount(save, next.scenario),
      progress: clearedCount(updated, next.scenario),
      newCert: next.level === 2 && !save.certificates[next.scenario],
      certificates: { office: !!updated.certificates.office, team: !!updated.certificates.team, shop: !!updated.certificates.shop },
    });
    setSession({ ...next, mode: "reaction", face: "DEFEATED" });
    setEnding("win");
    setScreen("ending");
    playTone(660, 0.18);
  };

  const advanceAt = (initial: Session, completed: number) => {
    let next = { ...initial, completed, input: "", feedback: "" };
    if (next.anger >= T.advanced.angerMax || next.social <= 0 || next.curses >= T.advanced.curseLimit) {
      setSession(next); setEnding("over"); setScreen("ending"); playTone(110, 0.35); return;
    }
    if (next.anger >= T.game.angerThreshold && !next.calmConsumed) { beginCalm(next); return; }
    const middle = Math.ceil(levelRoundCount(next.level) / 2);
    if (completed >= middle && !next.stareDone) { beginStare(next); return; }
    if (completed >= middle && !next.feverDone) { beginFever(next); return; }
    if (completed >= levelRoundCount(next.level)) { finishWin({ ...next, mental: next.mental <= 0 ? 0 : next.mental }); return; }
    const nextRound = completed;
    next = { ...next, mode: "typing", roundIndex: nextRound, remaining: limitFor(next.level), inputStarted: performance.now(), face: "NORMAL", feedback: "", waiting: true };
    setSession(next);
  };

  /* [수정 김홍경 11/03] 시작 버튼(또는 Enter)을 누르면 그때부터 제한 시간·낙하가 시작됨 */
  const startWaiting = () => {
    const s = sessionRef.current;
    if (!s || !s.waiting) return;
    setSession({ ...s, waiting: false, remaining: s.mode === "typing" ? limitFor(s.level) : s.remaining, stareRemaining: s.mode === "stare" ? stareSecondsFor(s.level) : s.stareRemaining, stareGauge: s.mode === "stare" ? 50 : s.stareGauge, inputStarted: performance.now(), feedback: "" });
    setTypedTarget("");
    playTone(620, 0.08);
  };

  const continueReaction = () => {
    if (!session) return;
    playTone(440, 0.06);
    if (session.reactionKind === "round") advanceAt(session, session.completed + 1);
    else advanceAt(session, session.completed);
  };

  const handleTimeout = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.mode !== "typing" || screenRef.current !== "play") return;
    const round = getSentence(s.scenario, s.level, s.roundIndex);
    const currentInput = Array.from(s.input);
    const { length: targetLength, matching: matchedInput } = judgeReply(round.target, s.input);
    const next = { ...s, anger: Math.min(T.advanced.angerMax, s.anger + typingPenalty(T.advanced.angerTimeout, s.level)), social: Math.max(0, s.social - typingPenalty(T.advanced.socialTimeout, s.level)), misses: [...s.misses, round.target], face: "SMIRK" as Face, typedChars: s.typedChars + currentInput.length, matchingChars: s.matchingChars + matchedInput, targetChars: s.targetChars + targetLength, typingMilliseconds: s.typingMilliseconds + (performance.now() - s.inputStarted) };
    showBattleFx("timeout"); /* [추가 김홍경 12/10] 시간 초과 도장 */
    if (!clearResult(next)) startReaction(next, round.timeout, "ANNOYED", "round");
  }, []);

  const handleFeverMiss = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.mode !== "fever" || screenRef.current !== "play") return;
    const index = s.feverIndex + 1;
    const updated = { ...s, feverIndex: index, feverY: INTERNAL.feverStartY, combo: 0, input: "", feedback: Text.ui.feverMiss };
    setTypedTarget("");
    showFeverFx("miss", s, T.advanced.feverLine); /* [추가 김홍경 12/09] 선에 닿은 자리에서 MISS 효과 */
    playToneRef.current(150, 0.12);
    if (index >= feverWordsOf(s).length) finishFever(updated); /* [수정 김홍경 11/17] 어절 개수 기준 */
    else setSession(updated);
  }, []);

  const finishFever = (s: Session) => {
    const count = s.feverHits;
    /* [수정 김홍경 11/17] 어절 단위로 바뀌어 판정을 비율로: 전부 성공 / 절반 이상 / 1개 이상 / 0개 */
    const feverCount = feverWordsOf(s).length;
    const next: Session = count === feverCount
      ? { ...s, mental: Math.max(0, s.mental - T.advanced.mentalFeverFull), anger: Math.max(0, s.anger - T.advanced.angerFeverSuccess), feverWon: true, face: "DEFEATED" }
      : count >= feverCount / 2
        ? { ...s, mental: Math.max(0, s.mental - T.advanced.mentalFeverPartial), anger: Math.max(0, s.anger - T.advanced.angerFeverPartial), feverWon: false, face: "SURPRISED" }
        : count >= 1
          ? { ...s, mental: Math.max(0, s.mental - T.advanced.mentalFeverOne), feverWon: false, face: "ANNOYED" }
          : { ...s, anger: Math.min(T.advanced.angerMax, s.anger + T.advanced.angerFeverFail), feverWon: false, face: "SMIRK" };
    const reaction = count === feverCount ? Text.ui.perfectReaction : count > 0 ? (Text.scenarios as any)[s.scenario].levels[s.level].rounds[s.roundIndex].win : (Text.scenarios as any)[s.scenario].levels[s.level].rounds[s.roundIndex].typo;
    if (!clearResult(next)) startReaction(next, reaction, next.face, "event");
  };

  useEffect(() => {
    if (screen === "play" && session?.mode === "typing" && session.remaining <= 0) handleTimeout();
  }, [screen, session?.mode, session?.remaining, handleTimeout]);
  useEffect(() => {
    if (screen === "play" && session?.mode === "calm" && !session.waiting && session.calmPosition >= INTERNAL.percentMax) finishCalm(false);
  }, [screen, session?.mode, session?.calmPosition]);
  useEffect(() => {
    if (screen === "play" && session?.mode === "fever" && session.feverY >= T.advanced.feverLine) handleFeverMiss();
  }, [screen, session?.mode, session?.feverY, handleFeverMiss]);
  useEffect(() => {
    /* [수정 hyerinci 12/12] 내 쪽 끝(0)까지 밀리면 바로 패배, 시간이 끝나면 가운데(50)보다 앞서 있으면 승리 */
    if (screen === "play" && session?.mode === "stare" && !session.waiting && (session.stareGauge <= 0 || session.stareRemaining <= 0)) {
      if (session.stareGauge > 50) { winStare(session); return; }
      const next = { ...session, anger: Math.min(T.advanced.angerMax, session.anger + T.advanced.angerStareMiss), face: "SMIRK" as Face, stareWon: false };
      if (!clearResult(next)) startReaction(next, Text.ui.stareFail, "SMIRK", "event");
    }
  }, [screen, session?.mode, session?.stareRemaining, session?.stareGauge]);
  useEffect(() => {
    if (screen === "ending" && ending === "blanket" && blanketRemaining <= 0) {
      setBlanketFeedback(Text.ui.blanketTimeout);
      setBlanketInput("");
      setBlanketRemaining(T.advanced.blanketSeconds);
    }
  }, [screen, ending, blanketRemaining]);

  /* [수정 김홍경 11/17] 피버에서 Space로도 제출할 수 있게 입력값을 직접 넘길 수 있음 */
  const submitAnswer = (typedOverride?: string) => {
    /* [추가 김홍경 11/17] 진정 레이스에서 Enter: 문장이 맞으면 도착, 틀리면 고치라고 안내 */
    if (session?.mode === "calm" && !session.waiting) {
      if (composing) return;
      if (typedTarget === calmSentenceFor(session.completed, session.level)) finishCalm(true);
      else setSession({ ...session, feedback: Text.ui.calmTypo });
      return;
    }
    if (!session || (session.mode !== "typing" && session.mode !== "fever") || session.waiting) return;
    if (composing && typedOverride === undefined) return;
    const s = session;
    const expected = activeTarget;
    const typed = typedOverride ?? typedTarget;
    if (s.mode === "typing") {
      if (s.remaining <= 0) { handleTimeout(); return; }
      const round = currentRound;
      if (!round) return;
      const elapsed = performance.now() - s.inputStarted;
      const isProfane = containsProfanity(typed);
      if (!isProfane && elapsed < T.advanced.minimumSendMs) {
        setSession({ ...s, feedback: Text.ui.tooEarly });
        return;
      }
      const { errors, matching, style, length, unfinished } = judgeReply(round.target, typed);
      if (isProfane) {
        const next = { ...s, mental: curseMental(s.mental), anger: Math.min(T.advanced.angerMax, s.anger + T.advanced.angerCurse), social: Math.max(0, s.social - T.advanced.socialCurse), curses: s.curses + 1, misses: [...s.misses, round.target], typedChars: s.typedChars + Array.from(typed).length, targetChars: s.targetChars + length, typingMilliseconds: s.typingMilliseconds + elapsed, face: "ANGRY" as Face };
        setTypedTarget("");
        if (!clearResult(next)) startReaction(next, round.curse, "ANGRY", "round");
        return;
      }
      const measured: Session = { ...s, typedChars: s.typedChars + Array.from(typed).length, matchingChars: s.matchingChars + matching, targetChars: s.targetChars + length, typingMilliseconds: s.typingMilliseconds + elapsed };
      if (unfinished) {
        const loss = Math.min(s.social, T.advanced.socialUnfinished);
        const next = { ...measured, social: s.social - loss, misses: [...s.misses, round.target] };
        const lines = Text.ui.unfinishedReplies;
        setTypedTarget("");
        if (!clearResult(next)) {
          showBattleFx("unfinished", loss);
          startReaction(next, lines[Math.floor(Math.random() * lines.length)], "SMIRK", "round");
          playTone(260, 0.17);
        }
        return;
      }
      if (errors <= allowedErrors(s.level)) {
        const next = { ...measured, rankTypingStrokes: s.rankTypingStrokes + keyStrokes(round.target), rankTypingMs: s.rankTypingMs + elapsed, mental: Math.max(0, s.mental - T.advanced.mentalHit), anger: Math.max(0, s.anger - T.advanced.angerSuccess), social: Math.min(T.advanced.socialMax, s.social + replyReward(T.advanced, levelRoundCount(s.level), s.roundIndex)), face: "FLUSTERED" as Face /* [수정 김홍경 12/10] SURPRISED → 당황·언짢음 */, calmConsumed: s.anger - T.advanced.angerSuccess < T.game.angerThreshold ? false : s.calmConsumed };
        setTypedTarget("");
        showBattleFx(!style && errors === 0 ? "perfect" : "win", Math.min(s.mental, T.advanced.mentalHit)); /* [추가 김홍경 12/10] 반박 성공 도장 + 멘탈 데미지 */
        playTone(740, 0.1);
        /* [추가 김홍경 12/12] 인트로와 같은 "덜덜덜" 소리 (낮은 음 두 개를 150ms 간격으로 7번) + 마지막 "헉" */
        for (let i = 0; i < 7; i++) window.setTimeout(() => playToneRef.current(i % 2 ? 196 : 247, 0.09), 200 + i * 150);
        window.setTimeout(() => playToneRef.current(330, 0.28), 200 + 7 * 150 + 60);
        const lines = style && Text.ui.replyReactions[style];
        const message = lines ? lines[Math.floor(Math.random() * lines.length)] : round.win;
        startReaction(next, message, style ? "ANNOYED" : next.face, "round");
      } else {
        const next = { ...measured, anger: Math.min(T.advanced.angerMax, s.anger + typingPenalty(T.advanced.angerTypo, s.level)), face: "SMIRK" as Face };
        setTypedTarget("");
        showBattleFx("typo"); /* [추가 김홍경 12/10] 오타 도장 */
        if (!clearResult(next)) startReaction(next, round.typo, "SMIRK", "round");
        playTone(170, 0.11);
      }
    } else {
      if (typed.trim() === expected) {
        const newIndex = s.feverIndex + 1;
        const hits = s.feverHits + 1;
        const combo = s.combo + 1;
        const next = { ...s, feverIndex: newIndex, feverY: INTERNAL.feverStartY, feverHits: hits, combo, input: "", feedback: "" };
        setTypedTarget("");
        showFeverFx("hit", s, s.feverY, combo); /* [추가 김홍경 12/09] 맞힌 문구가 그 자리에서 터지는 효과 */
        playTone(500 + combo * 110, 0.08);
        if (newIndex >= feverWordsOf(s).length) finishFever(next);
        else setSession(next);
      } else {
        /* [수정 김홍경 11/17] 틀리면 입력창을 비워 바로 다시 칠 수 있게 함 */
        setTypedTarget("");
        showFeverFx("wrong", s, s.feverY); /* [추가 김홍경 12/09] 떨어지는 문구·입력창이 빨갛게 흔들림 */
        setSession({ ...s, input: "", feedback: Text.ui.typos });
        playTone(180, 0.08);
      }
    }
  };

  /* [수정 hyerinci 12/12] 눈빛 줄다리기: Space 한 번에 stareTapPush만큼 상대 쪽으로 밀고, 100에 닿으면 승리 */
  const winStare = (s: Session) => {
    const next = { ...s, mode: "reaction" as Mode, stareGauge: Math.max(s.stareGauge, 50), mental: Math.max(0, s.mental - T.advanced.mentalStareWin), face: "SURPRISED" as Face, social: Math.min(T.advanced.socialMax, s.social + T.advanced.socialStareWin), stareWon: true, feedback: Text.ui.stareSuccess, reactionKind: "event" as const };
    setSession(next); playTone(820, 0.12);
  };
  const tapStare = () => {
    if (!session || session.mode !== "stare" || session.waiting) return;
    const gauge = Math.min(100, session.stareGauge + T.minigame.stareTapPush);
    if (gauge >= 100) winStare({ ...session, stareGauge: 100 });
    else { setSession({ ...session, stareGauge: gauge }); playTone(320 + gauge * 4, 0.03); }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Escape" && screenRef.current === "play") { setScreen("map"); return; }
      /* [추가 12/12] 컬렉션·HOW TO PLAY 화면에서 ESC → 메인(타이틀) */
      if (event.code === "Escape" && (screenRef.current === "collection" || screenRef.current === "howto")) { event.preventDefault(); setScreen("title"); return; }
      /* [수정 김홍경 11/17] 게임 오버 이후 화면도 Enter로 진행: 게임 오버 → 다음 → 이불킥 복기 시작 / 복기 끝 → 다시 도전
         - 꾹 누른 반복 입력, 한글 조합 중 Enter, 입력창에서 이미 처리한 Enter(복기 문장 전송)는 무시 */
      /* [수정 12/12] STAGE CLEAR 이후 키 입력(Space·방향키)은 WinFlow가 처리 */
      const enterKey = event.key === "Enter" || event.code === "NumpadEnter";
      if (enterKey && !event.repeat && !event.isComposing && !event.defaultPrevented && screenRef.current === "ending") {
        const current = sessionRef.current;
        if (endingRef.current === "over") { event.preventDefault(); beginBlanket(); return; }
        if (endingRef.current === "night") { event.preventDefault(); startBlanketGame(); return; }
        if (endingRef.current === "done" && current) { event.preventDefault(); startScenario(current.scenario, current.level); return; }
      }
      /* [수정 김홍경 11/03] 반응 대사 화면에서 Enter로 '다음 대화' 진행 (마우스 클릭 없이)
         - 길게 누를 때 반복 입력(repeat)과 한글 조합 중 Enter, 입력창에서 이미 처리한 Enter는 무시해서
           반박 문장을 전송한 Enter가 반응 대사까지 건너뛰지 않게 함 */
      const isEnter = event.key === "Enter" || event.code === "NumpadEnter";
      if (isEnter && !event.repeat && !event.isComposing && !event.defaultPrevented && screenRef.current === "play" && sessionRef.current?.mode === "reaction") {
        event.preventDefault(); continueReaction(); return;
      }
      /* [수정 김홍경 11/03] 대기 중일 때 Enter(기싸움은 Space도)로 시작 */
      if (!event.repeat && !event.isComposing && !event.defaultPrevented && screenRef.current === "play" && sessionRef.current?.waiting && (isEnter || (event.code === "Space" && sessionRef.current?.mode === "stare"))) {
        event.preventDefault(); startWaiting(); return;
      }
      if (event.code !== "Space" || screenRef.current !== "play") return;
      if (document.activeElement instanceof HTMLInputElement) return;
      const current = sessionRef.current;
      /* [수정 김홍경 11/03] Space를 꾹 누르고 있을 때 자동 반복 입력(repeat)은 무시 → 한 번 누를 때 1칸만 올라감 */
      if (current?.mode === "stare") { event.preventDefault(); if (!event.repeat) tapStare(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const beginBlanket = () => { setEnding("night"); setBlanketFeedback(""); playTone(320, 0.12); };
  /* [추가 김홍경 11/17] 밤 장면 → 이불킥 복기 시작 (버튼·Enter 공용) */
  const startBlanketGame = () => { setEnding("blanket"); setBlanketInput(""); setBlanketFeedback(""); setBlanketRemaining(T.advanced.blanketSeconds); };
  const missedSentences = session?.misses.length ? session.misses : [currentRound?.target ?? Text.ui.genericMiss];
  const blanketTarget = session ? missedSentences[session.blanketIndex % missedSentences.length] : "";
  const submitBlanket = () => {
    if (!session) return;
    if (blanketInput.trim() === blanketTarget) {
      const index = session.blanketIndex + 1;
      setBlanketInput("");
      if (index >= missedSentences.length) { setSession({ ...session, blanketIndex: index }); setEnding("done"); playTone(600, 0.15); }
      else { setSession({ ...session, blanketIndex: index }); setBlanketFeedback(""); setBlanketRemaining(T.advanced.blanketSeconds); }
    } else { setBlanketFeedback(Text.ui.typos); playTone(180, 0.08); }
  };

  const onTextKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
      event.preventDefault(); submitAnswer();
    }
  };

  const displayedAccuracy = session?.targetChars ? Math.round(session.matchingChars / session.targetChars * INTERNAL.percentMax) : INTERNAL.percentMax;
  /* [수정 12/13] 평균 타이핑 속도: 글자 수 ÷ 5(영어 WPM 방식) → 순위표와 같은 실제 분당 타수 (성공한 문장의 두벌식 타수 ÷ 입력 시간) */
  const averageCpm = session ? strokesPerMinute(session.rankTypingStrokes, session.rankTypingMs) : 0;
  /* [수정 12/12] 치는 중인 글자도 바로 판정 → 오타 치면 즉시 내려가고, 고치면 다시 올라감 (hangul.ts) */
  const liveAccuracy = session?.mode === "typing" ? replyAccuracy(typedTarget, activeTarget ?? "") : calcLiveAccuracy(typedTarget, activeTarget);
  /* [추가 12/12] 대결 입력창 아래 한 줄: 시작 전 안내 → 시작 후엔 욕설/틀림이 있을 때만 멘트 */
  const typingNote: { text: string; tone: "ready" | "warn" | "calm" } | null = session?.mode !== "typing" ? null
    : session.waiting ? { text: Text.ui.countdown, tone: "ready" }
    : typedTarget && containsProfanity(typedTarget) ? { text: Text.ui.profanityLive, tone: "warn" }
    : session.feedback ? { text: session.feedback, tone: "warn" }
    : typedTarget && liveAccuracy < 100 ? { text: Text.ui.calmTips[session.roundIndex % Text.ui.calmTips.length], tone: "calm" }
    : null;
  /* [추가 12/12] 화면마다 배경음악 (8비트, 반복 재생) — 곡은 music/tracks.ts
     인트로 / 타이틀(주인공 선택·HOW TO PLAY·컬렉션 포함) / 맵: 회사·학교·카페 / 오늘의 상대 / 대결(튜토리얼·진정 레이스 포함)
     / 눈싸움 / 피버 / 클리어. 게임 오버 순간은 조용히, 밤 장면·이불킥 복기는 인트로(밤의 자취방) 곡 */
  const MAP_TRACKS: Record<ScenarioId, TrackId> = { office: "office", team: "school", shop: "cafe" };
  const musicTrack: TrackId | null = screen === "intro" ? "intro"
    : screen === "title" || screen === "select" || screen === "howto" || screen === "collection" || screen === "scenarios" || screen === "difficulty" ? "title"
    : screen === "map" ? MAP_TRACKS[selectedScenario]
    : screen === "briefing" ? "briefing"
    : screen === "tutorial" ? "battle"
    : screen === "play" ? (session?.mode === "stare" ? "stare" : session?.mode === "fever" ? "fever" : "battle")
    : screen === "ending" ? (ending === "win" ? "clear" : ending === "over" ? null : "intro")
    : null;
  useEffect(() => { music.setVolume(T.audio.musicVolume); music.setEnabled(soundOn && T.audio.musicVolume > 0); }, [soundOn]);
  useEffect(() => { music.setVolume(T.audio.musicVolume); music.play(musicTrack); }, [musicTrack]);
  /* 브라우저는 첫 클릭·키 입력 전엔 소리를 막음 → 첫 입력 때 소리 켜기 */
  useEffect(() => {
    const unlock = () => music.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);
  /* [추가 12/13] 게임이 iframe 안에 있으면(Verse8 게임 페이지, VS Code 미리보기) 처음엔 키보드 포커스가 바깥 페이지에 있어서
     첫 화면에서 Enter가 안 먹고 클릭해야만 넘어갔음 → 게임을 열자마자 포커스를 게임 쪽으로 가져옴 */
  useEffect(() => { window.focus(); }, []);
  /* [추가 12/12] 욕설 경고가 한 칸 찰 때 경고음 (칸이 늘수록 더 높게) */
  const curseCount = session?.curses ?? 0;
  const lastCurses = useRef(curseCount);
  useEffect(() => {
    if (curseCount > lastCurses.current && soundOn && T.audio.volume > 0) music.warning(curseCount, T.audio.volume);
    lastCurses.current = curseCount;
  }, [curseCount, soundOn]);
  /* [추가 12/12] 정확도 막대가 올라가면 차징 상승음, 내려가면 디차징 하강음 (전송해서 입력창이 비는 순간은 소리 없음) */
  const accuracyShown = typedTarget ? liveAccuracy : 100;
  const lastAccuracy = useRef(accuracyShown);
  useEffect(() => {
    const previous = lastAccuracy.current;
    lastAccuracy.current = accuracyShown;
    const typingNow = screen === "play" && (session?.mode === "typing" || session?.mode === "fever") && !session.waiting;
    if (!typingNow || !typedTarget || !soundOn || T.audio.volume <= 0 || accuracyShown === previous) return;
    if (accuracyShown > previous) music.charge(previous, accuracyShown, T.audio.volume);
    else music.discharge(previous, accuracyShown, T.audio.volume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accuracyShown]);
  const character = (Text.scenarios as any)[session?.scenario ?? selectedScenario].character;
  const roundNumber = session ? Math.min(session.completed + 1, levelRoundCount(session.level)) : 1;

  return (
    <main className="game-shell">
      <div className={`screen-frame${screen === "title" || screen === "map" || screen === "intro" ? " is-fullbleed" : ""}`} data-ui>
        <div className="screen-scanlines" />
        <header className="top-strip">
          <span className="brand-mark">{Text.title}</span>
          <span className="top-center">{screen === "play" && session ? `${Text.ui.stageLabel.replace("{number}", String(SCENARIO_IDS.indexOf(session.scenario) + 1).padStart(2, "0"))} / ${Text.ui.difficultyShort[session.level]}` : Text.subtitle}</span>
          {/* [수정 12/12] 효과음 켜짐/꺼짐 글자 → 스피커 아이콘 버튼 (켜짐: 소리 물결, 꺼짐: 빨간 X) */}
          <button className={`sound-toggle${soundOn ? " is-on" : " is-off"}`} data-ui aria-pressed={soundOn} aria-label={soundOn ? Text.ui.soundOn : Text.ui.soundOff} title={soundOn ? Text.ui.soundOn : Text.ui.soundOff} onClick={() => setSoundOn((value) => !value)}><SoundIcon on={soundOn} /></button>
        </header>

        {screen === "intro" && <IntroScreen T={T} frameRef={introFrameRef} Portrait={Portrait} onTone={playTone} soundOn={soundOn} onDone={() => setScreen("title")} />}{/* [수정 김홍경 12/09] soundOn: 효과음 끄면 인트로 TTS도 끔 */}
        {screen === "tutorial" && <TutorialScreen T={T} frameRef={introFrameRef} kit={{ Portrait, Meter, TypingPreview, countErrors, renderHowText }} onTone={playTone} onFinish={finishTutorial} />}

        {screen === "briefing" && <BriefingScreen scenarioId={selectedScenario} level={briefingLevel} Portrait={Portrait} onTone={playTone} onStart={() => startScenario(selectedScenario, briefingLevel)} onBack={() => setScreen("map")} />}

        {screen === "title" && <TitleScreen mapId={selectedScenario} collectionCount={Object.keys(save.certificates).length} soundOn={soundOn} onToggleSound={() => setSoundOn((value) => !value)} onStart={(id) => { setSelectedScenario(id as ScenarioId); startGame(); }} onHowTo={() => setScreen("howto")} onCollection={() => setScreen("collection")} onRankings={() => ranking.openBoard(selectedScenario, save.unlocked[selectedScenario], Text.leaderboard.backTitle)} onTone={playTone} />}

        {screen === "select" && <PlayerSelect initial={playerGender} onPick={pickPlayer} onBack={() => setScreen("title")} onTone={playTone} />}

        {screen === "map" && <MapScreen walkVolume={soundOn ? T.audio.volume : 0} mapId={selectedScenario} save={save} onChangeMap={(id) => setSelectedScenario(id as ScenarioId)} onTalk={(id, level) => { setSelectedScenario(id as ScenarioId); setBriefingLevel(level); setScreen("briefing"); }} onTitle={() => setScreen("title")} onTone={playTone} />}

        {screen === "howto" && <section className="menu-scene howto-scene">
          <h2 className="scene-heading">{Text.ui.howTitle}</h2><div className="howto-panel pixel-panel">
            {/* [수정 김홍경 11/03] HOW TO PLAY를 "소제목|본문" 형식으로 나누고 강조 표시 지원 (ko.json howBody 참고) */}
            {Text.ui.howBody.map((paragraph, index) => {
              const [head, body] = paragraph.includes("|") ? paragraph.split("|") : ["", paragraph];
              return <p key={paragraph}><b>0{index + 1}</b><span>{head && <strong className="how-head">{head}</strong>}{renderHowText(body)}</span></p>;
            })}
          </div><div className="ending-actions howto-actions"><button className="action-button tutorial-replay" onClick={() => openTutorial("title")}>{Text.tutorial.replay}</button><button className="action-button" onClick={() => setScreen("title")}>{Text.ui.back} <EscKey className="btn-key" /></button></div>
        </section>}

        {screen === "scenarios" && <section className="menu-scene scenario-scene">
          <div className="scene-heading-row"><div><p className="eyebrow">{Text.ui.scenarioEyebrow}</p><h2 className="scene-heading">{Text.ui.select}</h2></div><span className="chapter-count">{Text.ui.stageCount}</span></div>
          <div className="scenario-list" data-ui>{SCENARIO_IDS.map((id, index) => {
            const item = (Text.scenarios as any)[id];
            const level = save.unlocked[id];
            return <button className={`scenario-row ${selectedScenario === id ? "selected" : ""}`} key={id} onClick={() => { setSelectedScenario(id); setScreen("difficulty"); }}>
              <span className={`scenario-icon icon-${item.character}`}><i>{["▦", "▤", "▣"][index]}</i></span>
              <span className="scenario-info"><b>{Text.ui.stageLabel.replace("{number}", String(index + 1).padStart(2, "0"))} — {item.name}</b><small>{item.role}</small></span>
              <span className="scenario-progress">{Text.ui.stageProgress.replace("{level}", Text.ui.difficultyShort[level])}<i>{"◆".repeat(level + 1)}{"◇".repeat(2 - level)}</i></span>
              <span className="row-arrow">▶</span>
            </button>;
          })}</div>
          <button className="text-button" onClick={() => setScreen("title")}>◀ {Text.ui.back}</button>
        </section>}

        {screen === "difficulty" && <section className="menu-scene difficulty-scene">
          <div className="scene-heading-row"><div><p className="eyebrow">{Text.ui.sceneLabel} / {currentScenario.setting}</p><h2 className="scene-heading">{currentScenario.name}</h2></div><span className="chapter-count">{Text.ui.stageScene.replace("{number}", String(SCENARIO_IDS.indexOf(selectedScenario) + 1).padStart(2, "0"))}</span></div>
          <div className="difficulty-list" data-ui>{Text.ui.difficulty.map((label, level) => {
            const unlocked = level <= save.unlocked[selectedScenario];
            const cleared = level < save.unlocked[selectedScenario] || (level === 2 && !!save.certificates[selectedScenario]);
            return <button key={label} className={`difficulty-option level-${level} ${unlocked ? "" : "locked"}`} disabled={!unlocked} onClick={() => { setBriefingLevel(level); setScreen("briefing"); }}>
              <span className="difficulty-number">0{level + 1}</span><span className="difficulty-copy"><b>{label}</b><small>{Text.ui.difficultyMeta[level]}</small></span>
              <span className="difficulty-status">{cleared ? `✓ ${Text.ui.cleared}` : unlocked ? "▶" : `▣ ${Text.ui.locked}`}</span>
            </button>;
          })}</div>
          <button className="text-button" onClick={() => setScreen("scenarios")}>◀ {Text.ui.back}</button>
        </section>}

        {screen === "play" && session && <section className={`play-scene play-${session.mode} mood-${session.face.toLowerCase()} char-${character}`}>
          <div className="scene-background"><MapCloseup mapId={session.scenario} level={session.level} /></div>
          <div className="scene-meta"><span>{runningScenario.setting}</span><span>{Text.ui.round.replace("{current}", String(roundNumber)).replace("{total}", String(levelRoundCount(session.level)))}</span></div>
          <div className="hud-bars"><div className="battle-plate plate-player"><span className="plate-name">{Text.battle.player}</span>
            <Meter label={Text.ui.anger} value={session.anger} max={T.advanced.angerMax} type="anger" />
            <Meter label={Text.ui.social} value={session.social} max={T.advanced.socialMax} type="social" /></div><div className="battle-plate plate-opponent"><span className="plate-name">{session ? opponentName(session.scenario, session.level) : runningScenario.opponent}</span>
            <Meter label={Text.ui.mental} value={session.mental} max={T.advanced.mentalMax} type="mental" /></div>
          </div>
          <PlayerBack kind={character} gender={playerGender} />
          <div className={`stage-character ${session.mode === "stare" ? "character-emphasis" : ""}${battleFx && (battleFx.kind === "win" || battleFx.kind === "perfect") ? ` hit-${battleFx.id % 2 ? "a" : "b"}` : ""}`}>{/* [수정 김홍경 12/10] 반박 성공 시 상대가 맞은 듯 흔들림 */}
            <Portrait key={`${character}-${session.level}`} kind={character} level={session.level} face={session.face} small={session.mode === "fever"} />
            {/* 상대 이름표는 위쪽 게이지 패널(plate-opponent)로 옮김 */}
          </div>
          {/* [추가 김홍경 12/10] 일반 반박 즉시 피드백 도장 (성공: 금빛 + 멘탈 데미지 / 오타: 빨강 / 시간 초과: 💥) */}
          {battleFx && <div key={battleFx.id} className={`battle-fx battle-fx-${battleFx.kind}`} aria-live="polite">
            {(battleFx.kind === "win" || battleFx.kind === "perfect") && <span className="battle-fx-burst" aria-hidden="true" />}
            <b className="battle-fx-stamp">{battleFx.kind === "perfect" ? Text.ui.battlePerfectFx : battleFx.kind === "win" ? Text.ui.battleWinFx : battleFx.kind === "unfinished" ? Text.ui.battleUnfinishedFx : battleFx.kind === "typo" ? Text.ui.battleTypoFx : `💥 ${Text.ui.battleTimeoutFx}`}</b>
            {battleFx.damage > 0 && <span className="battle-fx-damage">{(battleFx.kind === "unfinished" ? Text.ui.unfinishedLoss : Text.ui.battleDamageFx).replace("{value}", String(battleFx.damage))}</span>}
          </div>}
          {session.mode === "typing" && <p key={session.roundIndex} className="battle-taunt"><span>“{currentRound.taunt}”</span></p>}
          {session.mode === "typing" && <div className="dialog-panel pixel-panel">
            <div className="dialog-name"><span>{session ? opponentName(session.scenario, session.level) : runningScenario.opponent}</span><i>{Text.ui.moodNames[session.face]}</i></div>
            {/* 상대 대사는 인물이 보이도록 대화창 위(battle-taunt)로 옮김 */}
            <div className="prompt-row"><span className="prompt-label">{Text.ui.target}</span><span className="prompt-sentence">{currentRound.target}</span></div>
            {/* [수정 김홍경 11/03] 시작 전에는 입력창 대신 시작 버튼을 보여 줌 (시간이 흐르지 않음) */}
            {session.waiting ? <div className="ready-row">
              <button className="action-button ready-button" onClick={startWaiting}>{Text.ui.readyStart} <EnterKey className="btn-key" /></button>
              <span className="ready-hint">{Text.ui.readyHint.replace("{seconds}", String(Math.ceil(session.remaining)))}</span>
            </div> : <div className="input-row">
              <form className="typing-form" onSubmit={(event) => { event.preventDefault(); submitAnswer(); }}>
                <TypingPreview target={currentRound.target} value={typedTarget} composing={composing} />
                <input autoFocus aria-label={Text.ui.placeholder} value={typedTarget} onChange={(event) => { setTypedTarget(event.target.value); setSession((old) => old ? { ...old, input: event.target.value, feedback: "" } : old); }} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onKeyDown={onTextKey} placeholder={Text.ui.placeholder} />
                <button type="submit" className="submit-button" disabled={composing}>{Text.ui.submit} <EnterKey className="btn-key" /></button>
              </form>
            </div>}
            {/* [수정 김홍경 12/10] 남은 시간 숫자 → 입력창 아래 시간 바(🔥 도화선 → 💣 폭탄) */}
            <TimeBar remaining={session.remaining} limit={limitFor(session.level)} waiting={session.waiting} />
            {/* [수정 12/12] 욕설 경고는 왼쪽, 정확도는 오른쪽 세로 막대로 분리 (정확도: 초록 → 주황 → 빨강)
                아래 줄은 시작 전 "준비하고, 차분하게 말하세요." / 시작 후엔 틀렸을 때만 진정 멘트, 욕하면 욕설 경고 멘트 */}
            <CurseWarning count={session.curses} vertical />
            <AccuracyGauge value={typedTarget ? liveAccuracy : 100} idle={session.waiting} />
            <div className="typing-footer">{typingNote && <span key={typingNote.text} className={`typing-note note-${typingNote.tone}`}>{typingNote.text}</span>}</div>
          </div>}

          {session.mode === "reaction" && <div className="dialog-panel reaction-panel pixel-panel">
            <div className="dialog-name"><span>{session ? opponentName(session.scenario, session.level) : runningScenario.opponent}</span><i>{Text.ui.moodNames[session.face]}</i></div>
            <p className="reaction-text">{session.feedback}</p>
            <div className="reaction-controls"><CurseWarning count={session.curses} /><button className="action-button" onClick={continueReaction}>{Text.ui.next} <EnterKey className="btn-key" />{/* [수정 김홍경 11/03] Enter로 넘어간다는 표시: ▶ → ↵ */}</button></div>
          </div>}

          {/* [수정 김홍경 11/17] 분노 조절: 호흡 바늘 → 상대와 '진정 레이스' (문장을 먼저 끝까지 치면 승리) */}
          {session.mode === "calm" && (() => { const calmTarget = calmSentenceFor(session.completed, session.level); return <div className="minigame-shade calm-overlay"><div className="minigame-card race-card pixel-panel">
            <p className="event-kicker">{Text.ui.angerEventKicker}</p><h2>{Text.ui.calmTitle}</h2><p>{Text.ui.calmHelp}</p>{/* [수정 김홍경 11/18] 설명을 한 줄로 단순화 */}
            <CalmRace me={Text.battle.player} rival={opponentName(session.scenario, session.level)} goal={Text.ui.raceGoal} myProgress={session.waiting ? 0 : raceProgress(calmTarget, typedTarget)} rivalProgress={session.calmPosition} />
            <div className="race-sentence"><span>{Text.ui.target}</span>{calmTarget}</div>
            {session.waiting ? <button className="action-button ready-button" onClick={startWaiting}>{Text.ui.readyStart} <EnterKey className="btn-key" /></button> : <form className="fever-form race-form" onSubmit={(event) => { event.preventDefault(); submitAnswer(); }}>
              <TypingPreview target={calmTarget} value={typedTarget} composing={composing} />
              <input autoFocus aria-label={Text.ui.placeholder} value={typedTarget} onChange={(event) => { const value = event.target.value; setTypedTarget(value); if (value === calmTarget) { finishCalm(true); return; } setSession((old) => old ? { ...old, input: value, feedback: "" } : old); }} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onKeyDown={onTextKey} placeholder={Text.ui.placeholder} />
              <button className="submit-button" disabled={composing}>{Text.ui.submit} <EnterKey className="btn-key" /></button>
            </form>}
            <p className="inline-feedback">{session.feedback}</p>
          </div></div>; })()}

          {session.mode === "stare" && <div className={`minigame-shade stare-overlay${!session.waiting && session.stareRemaining <= T.minigame.stareFinale ? " finale" : ""}`}><div className="stare-backdrop">{Text.ui.stareBackdrop}</div><div className="stare-portrait"><Portrait key={`${character}-${session.level}`} kind={character} level={session.level} face="ANGRY" /></div><PlayerBack kind={character} gender={playerGender} />
            {/* [수정 hyerinci 12/12] 상대 얼굴과 내 머리 사이를 가로지르는 눈빛 줄다리기 */}
            <BeamClash big position={session.stareGauge} surge={performance.now() - session.stareSurgeAt < 600} />
            {!session.waiting && <div className="stare-count" aria-hidden="true"><b key={Math.ceil(session.stareRemaining)}>{Math.max(0, Math.ceil(session.stareRemaining))}</b>{session.stareRemaining <= T.minigame.stareFinale && <i>{Text.ui.stareFinale}</i>}</div>}<div className="minigame-card stare-card pixel-panel">
            <p className="event-kicker">{Text.ui.stareEventKicker}</p><h2>{Text.ui.stareTitle}</h2><p><KeyText text={Text.ui.stareHelp.replace("{seconds}", String(stareSecondsFor(session.level)))} /></p>
            {/* [수정 hyerinci 12/12] 연타 게이지 → 눈빛 줄다리기 */}
            <div className="stare-meta"><span>{Text.ui.stareMeter}</span><strong>{session.stareRemaining.toFixed(1)}″</strong></div>
            {/* [수정 김홍경 11/03] 기싸움도 시작 버튼을 눌러야 5초가 흐름 */}
            {session.waiting ? <button className="action-button ready-button" onClick={startWaiting}>{Text.ui.readyStart} <EnterKey className="btn-key" /></button> : <button className="action-button" onClick={tapStare}><SpaceKey className="btn-key" /> {Text.ui.stareAction}</button>}
          </div></div>}

          {session.mode === "fever" && <div className="fever-overlay">
            <div className="fever-top"><span>✦ {Text.ui.fever}</span><b>{Text.ui.combo} ×{session.combo}</b><i>{Text.ui.successCount.replace("{count}", String(session.feverHits)).replace("{total}", String(feverWordsOf(session).length))}</i></div>
            <p className="fever-subtitle">「{Text.ui.feverSub}」</p>
            {/* [추가 12/12] 피버에서도 왼쪽 욕설 경고판, 오른쪽 실시간 정확도 막대 (지금 떨어지는 문구 기준, 맞히면 100%로 돌아감) */}
            <CurseWarning count={session.curses} vertical />
            <AccuracyGauge value={typedTarget ? liveAccuracy : 100} idle={session.waiting} />
            {/* [추가 김홍경 12/09] 피버 즉시 피드백: 레인 테두리 반짝임·흔들림, 문구 자리 효과(터짐/흔들림/MISS) */}
            <div className={`fever-lane${feverFx ? ` lane-${feverFx.kind}-${feverFx.id % 2 ? "a" : "b"}` : ""}`}>
              {feverFx && <div key={feverFx.id} className={`fever-fx fever-fx-${feverFx.kind}`} style={{ left: `${feverFx.x}%`, top: `${feverFx.y}%` }}>
                {feverFx.kind !== "wrong" && <span className="fever-fx-ghost">{feverFx.text}</span>}
                <b className="fever-fx-label">{feverFx.kind === "hit" ? (feverFx.combo >= 2 ? Text.ui.feverHitComboFx.replace("{combo}", String(feverFx.combo)) : Text.ui.feverHitFx) : feverFx.kind === "wrong" ? Text.ui.feverWrongFx : Text.ui.feverMissFx}</b>
              </div>}
              {!session.waiting && <div key={session.feverIndex} className={`falling-sentence falling-word${feverFx?.kind === "wrong" && feverFx.index === session.feverIndex ? ` word-wrong-${feverFx.id % 2 ? "a" : "b"}` : ""}`} style={{ top: `${session.feverY}%`, left: `${feverLaneX(session.feverIndex)}%`, transform: `translateX(-50%) scale(${feverDifficulty})` }}>{getDeadline(session)}</div>}{/* [수정 김홍경 11/17] 어절 하나씩, 위치를 바꿔 가며 떨어짐 */}{/* [수정 김홍경 11/03] 시작 전에는 떨어질 문장을 숨김 */}
              <div className="dead-line" style={{ top: `${T.advanced.feverLine}%` }}><span>{Text.ui.deadLine}</span></div></div>
            {/* [수정 김홍경 11/03] 피버(산성비)도 시작 버튼을 누르면 문장이 떨어지기 시작 */}
            <div className="fever-bottom"><p><KeyText text={session.waiting ? Text.ui.feverReadyHint : Text.ui.feverHint} /></p>{session.waiting ? <button className="action-button ready-button" onClick={startWaiting}>{Text.ui.readyStart} <EnterKey className="btn-key" /></button> : <form className="fever-form" onSubmit={(event) => { event.preventDefault(); submitAnswer(); }}>
              <TypingPreview target={getDeadline(session)} value={typedTarget} composing={composing} />
              {/* [수정 김홍경 11/17] 어절을 치고 Space를 눌러도 바로 제출 (Enter도 그대로 됨)
                  [수정 김홍경 12/09] 문구가 2~3어절이라 중간 띄어쓰기에서 제출되면 안 됨 → 문구를 끝까지 똑같이 쳤을 때만 Space로 제출 */}
              <input className={feverFx ? `input-${feverFx.kind}-${feverFx.id % 2 ? "a" : "b"}` : ""} autoFocus aria-label={Text.ui.placeholder} value={typedTarget} onChange={(event) => { const value = event.target.value; if (/\s$/.test(value) && value.trim() === getDeadline(session)) { submitAnswer(value.trim()); return; } setTypedTarget(value.trimStart()); setSession((old) => old ? { ...old, input: value, feedback: "" } : old); }} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onKeyDown={onTextKey} placeholder={Text.ui.placeholder} />
              <button className="submit-button" disabled={composing}>{Text.ui.submit} <EnterKey className="btn-key" /></button>
            </form>}<span className={`fever-feedback${feverFx ? ` is-${feverFx.kind}` : ""}`}>{session.feedback}</span></div>
          </div>}
          <div className="play-corner"><span /><span className="corner-key"><EscKey /> {Text.ui.escapeHint}</span></div>
          <div className="crt-vignette" />
        </section>}

        {screen === "ending" && session && <section className={`ending-scene ending-${ending} ${ending === "night" || ending === "blanket" || ending === "done" ? "night-scene" : ""}`}>
          {ending === "win" && reward && <WinFlow key={`${session.scenario}-${session.level}-${session.completed}`} reward={reward} onTone={playTone} onImpact={(seconds) => music.duck(0.25, seconds)} onExit={(to) => setScreen(to)} onClearEnter={() => ranking.openBoard(session.scenario, session.level)}>{/* [수정 12/12] 결과 화면 → Space → 컬렉션 진척도 / 자격 인증 도장 / 만렙 축하 */}
            <div className="ending-content win-content pixel-panel">
              <h1>{Text.ui.clearTitle}</h1><h2 className="clear-quote">「{Text.ui.finalLine}」</h2>{/* [수정 12/12] 위·아래 부가 문구를 빼고 마무리 문장만 두 줄로 */}
              <div className="result-grid"><Stat label={Text.ui.accuracy} value={`${displayedAccuracy}%`} /><Stat label={Text.ui.speed} value={Text.ui.wpm.replace("{value}", String(averageCpm))} /><Stat label={Text.ui.social} value={`${session.social}`} /><Stat label={Text.ui.anger} value={`${session.anger}`} /><Stat label={`${Text.ui.feverResult} / ${Text.ui.stareResult}`} value={`${session.feverWon ? Text.ui.won : Text.ui.notWon} / ${session.stareWon ? Text.ui.won : Text.ui.notWon}`} /><Stat label={Text.ui.rating} value={titleCaseRank(session)} /></div>
              <RankingSummary submission={ranking.submission} onOpen={() => ranking.openBoard(session.scenario, session.level)} />{/* [추가 12/13] 이번 주 순위 · 개인 최고 기록 · 순위표 보기 */}
            </div>
          </WinFlow>}
          {ending === "over" && <div className="ending-content over-content pixel-panel"><p className="eyebrow">{Text.ui.overKicker}</p><h1>{Text.ui.overline}</h1><h2>「{Text.ui.overSub}」</h2><p className="over-reason">{session.curses >= T.advanced.curseLimit ? Text.ui.curseCount.replace("{count}", String(session.curses)) : session.anger >= T.advanced.angerMax ? Text.ui.anger : Text.ui.social}</p><button className="action-button" onClick={beginBlanket}>{Text.ui.next} <EnterKey className="btn-key" /></button>{/* [수정 김홍경 11/17] Enter로 진행 표시 ▶ → ↵ */}</div>}
          {ending === "night" && <div className="night-narrative"><p>{Text.ui.badIntro}</p><h2>「{Text.ui.nightThought}」</h2><button className="action-button" onClick={startBlanketGame}>{Text.ui.blanketTitle} <EnterKey className="btn-key" /></button></div>}
          {ending === "blanket" && <div className="blanket-game pixel-panel"><p className="eyebrow">{Text.ui.blanketEventKicker}</p><h2>{Text.ui.blanketTitle}</h2><p>{Text.ui.blanketPrompt}</p><div className="blanket-memory">“{blanketTarget}”</div><form className="blanket-form" onSubmit={(event) => { event.preventDefault(); submitBlanket(); }}><input autoFocus value={blanketInput} onChange={(event) => setBlanketInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) { event.preventDefault(); submitBlanket(); } }} placeholder={Text.ui.placeholder} aria-label={Text.ui.placeholder} /><button className="submit-button">{Text.ui.submit} <EnterKey className="btn-key" /></button></form><p className="blanket-status">{blanketFeedback || `${session.blanketIndex + 1} / ${missedSentences.length} (${Math.ceil(blanketRemaining)}″)`}</p></div>}
          {ending === "done" && <div className="ending-content done-content pixel-panel"><p>{Text.ui.blanketLine1}</p><p>{Text.ui.blanketLine2}</p><h2>「{Text.ui.blanketEnd}」</h2><button className="action-button" onClick={() => startScenario(session.scenario, session.level)}>{Text.ui.retry} <EnterKey className="btn-key" /></button></div>}
          {ending === "night" && <div className="night-room"><div className="night-window"><i /><i /><i /></div><div className="night-bed"><div className="pillow" /><div className="blanket-shape" /></div><span className="night-thought">{Text.ui.nightThought}</span></div>}
        </section>}

        {screen === "collection" && <section className="menu-scene collection-scene">
          {/* [수정 12/12] 화면에 다 들어오게 3칸 배치 + 왼쪽 위 '메인으로'(ESC) + 훈장: 획득 전 회색, 획득하면 훈장마다 고유 색 */}
          <button className="back-button" data-ui onClick={() => setScreen("title")}>◀ {Text.reward.back} <EscKey /></button>
          <div className="collection-head"><p className="eyebrow">{Text.ui.collectionEyebrow}</p><h2 className="scene-heading">{Text.ui.collectionTitle}</h2><p className="collection-hint">{Text.ui.collectionHint}</p></div>
          <div className="medal-grid">{SCENARIO_IDS.map((id) => {
            const earned = save.certificates[id];
            const cleared = clearedCount(save, id);
            return <div className={`medal-card ${earned ? "earned" : "unearned"}`} key={id}>
              <Medal kind={id} earned={!!earned} size={124} title={(Text.scenarios as any)[id].certificate} />
              <small>{(Text.scenarios as any)[id].name}</small><b>{(Text.scenarios as any)[id].certificate}</b>
              <ProgressPips count={cleared} />
              <span className="medal-meta">{earned ? Text.ui.certificateDate.replace("{date}", earned.date) : `${cleared} / 3`}</span>
              {earned && <i>{Text.ui.rating}: {earned.rank}</i>}
            </div>;
          })}</div>
          {(() => {
            const count = SCENARIO_IDS.filter((id) => save.certificates[id]).length;
            return <div className={`master-card ${count === 3 ? "earned" : "unearned"}`}><span className="mini-medals">{SCENARIO_IDS.map((id) => <Medal key={id} kind={id} earned={!!save.certificates[id]} size={34} />)}</span><div><small>{Text.ui.special}</small><b>{Text.ui.allCertificate}</b><i>{count === 3 ? Text.ui.mastery : Text.reward.masterProgress.replace("{count}", String(count))}</i></div></div>;
          })()}
        </section>}
        <div className="frame-corner corner-tl" /><div className="frame-corner corner-tr" /><div className="frame-corner corner-bl" /><div className="frame-corner corner-br" />
        <RankingBoard open={ranking.open} initial={ranking.filter} backLabel={ranking.backLabel} onClose={ranking.closeBoard} />
      </div>
    </main>
  );
}

/* [수정 김홍경 11/03] HOW TO PLAY 강조 표시
   **글자** → 금색 강조, !!글자!! → 빨간색 경고, [키] → 키보드 키 모양 */
function renderHowText(text: string) {
  return text.split(/(\*\*[^*]+\*\*|!![^!]+!!|\[[^\]]+\])/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**")) return <em key={index} className="how-em">{part.slice(2, -2)}</em>;
    if (part.startsWith("!!")) return <em key={index} className="how-warn">{part.slice(2, -2)}</em>;
    if (part.startsWith("[")) return <KeyIcon key={index} name={part.slice(1, -1)} />; /* [수정 12/12] [Enter]·[Space] → 키 아이콘 */
    return part;
  });
}

function Meter({ label, value, max, type }: { label: string; value: number; max: number; type: string }) {
  const percent = Math.max(0, Math.min(INTERNAL.percentMax, value / max * INTERNAL.percentMax));
  return <div className={`meter meter-${type}`}><div><span>{label}</span><b>{Math.round(value)}<small>/ {Math.round(max)}</small></b></div><i><em style={{ width: `${percent}%` }} /></i></div>;
}

/* [수정 김홍경 12/09] 입력창 안에 목표 문장을 한 번 더 겹쳐 보여 주던 미리보기를 끔 (위쪽 목표 문장과 겹쳐 보여서).
   대결·진정 레이스·피버·튜토리얼이 모두 이 컴포넌트를 써서 한 번에 사라짐. 되살리려면 SHOW_TYPING_PREVIEW를 true로 */
const SHOW_TYPING_PREVIEW = false;
function TypingPreview({ target, value, composing }: { target: string; value: string; composing: boolean }) {
  if (!SHOW_TYPING_PREVIEW) return null;
  const entered = Array.from(value);
  const expected = Array.from(target);
  return <div className="typing-preview" aria-hidden="true">{expected.map((char, index) => <span className={composing && index < entered.length ? "composing" : entered[index] === undefined ? "pending" : entered[index] === char ? "match" : "mismatch"} key={`${index}-${char}`}>{char}</span>)}</div>;
}

/* [수정 12/12] 욕설 경고: "욕설 경고 0 / 2" 글자 대신 누적 횟수만큼 빨갛게 켜지는 칸으로 표시 */
function CurseWarning({ count, vertical = false }: { count: number; vertical?: boolean }) {
  const limit = T.advanced.curseLimit;
  const pips = Array.from({ length: limit }, (_, index) => <i key={index} className={index < count ? "on" : ""} />);
  /* [추가 12/12] vertical: 대결 대화창 왼쪽에 세로로 세운 경고판 (위: 이름, 가운데: 칸, 아래: 0 / 2) */
  if (vertical) return (
    <div className={`side-gauge curse-side${count > 0 ? " is-warned" : ""}`} aria-label={Text.ui.curseCount.replace("{count}", String(count))}>
      <em>{Text.ui.curseLabel}</em>
      <span className="curse-side-pips">{pips}</span>
      <b>{count} / {limit}</b>
    </div>
  );
  return (
    <span className={`curse-warning${count > 0 ? " is-warned" : ""}`} aria-label={Text.ui.curseCount.replace("{count}", String(count))}>
      <em>{Text.ui.curseLabel}</em>
      {pips}
    </span>
  );
}

/* [추가 12/12] 실시간 정확도 세로 막대: 90% 이상 초록, 70% 이상 주황, 그 아래 빨강. 아직 안 쳤으면 100%에서 시작 */
function AccuracyGauge({ value, idle }: { value: number; idle: boolean }) {
  const level = value >= 90 ? "good" : value >= 70 ? "mid" : "bad";
  return (
    <div className={`side-gauge accuracy-side is-${level}${idle ? " is-idle" : ""}`} aria-label={Text.ui.liveAccuracy.replace("{value}", String(value))}>
      <em>{Text.ui.accuracy}</em>
      <span className="accuracy-bar"><i style={{ height: `${value}%` }} /></span>
      <b>{value}%</b>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="result-stat"><small>{label}</small><b>{value}</b></div>;
}

export default GameScreen;
