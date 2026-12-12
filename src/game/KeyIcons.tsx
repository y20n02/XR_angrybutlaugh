/* [추가 12/12] 키보드 키 모양 아이콘 (맵 조작 안내, 클리어 후 'Space 누르기' 표시)
   크기는 글자 크기(em) 기준이라, 감싸는 요소의 font-size만 바꾸면 같이 커지고 작아짐. 스타일은 rewards.css
   [수정 12/12] 화면 아래 조작 안내 글씨(↑↓ 선택 / Enter 확인 / ESC 돌아가기)를 전부 키 아이콘으로 바꾸면서
   Enter 키, 화살표 두 개짜리 키, 안내 줄(KeyHints), 효과음 아이콘(SoundIcon)을 추가 */
import type { ReactNode } from "react";

/* Space 키: 꺾쇠(⎵) 기호를 직접 그림 (폰트에 기호가 없어도 똑같이 보이게) */
export function SpaceKey({ className = "" }: { className?: string }) {
  return (
    <span className={`keycap keycap-space ${className}`} aria-label="Space">
      <svg viewBox="0 0 16 6" shapeRendering="crispEdges" aria-hidden="true">
        <path d="M1.5 0 V4.5 H14.5 V0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
      </svg>
    </span>
  );
}

/* Enter 키: 꺾인 화살표(⏎)를 직접 그림 */
export function EnterKey({ className = "" }: { className?: string }) {
  return (
    <span className={`keycap keycap-enter ${className}`} aria-label="Enter">
      <svg viewBox="0 0 14 9" aria-hidden="true">
        <path d="M11.6 0.6 V5.2 H3.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" strokeLinejoin="miter" />
        <polygon points="4.4,1.6 0.4,5.2 4.4,8.8" fill="currentColor" />
      </svg>
    </span>
  );
}

export function EscKey({ className = "" }: { className?: string }) {
  return <span className={`keycap keycap-esc ${className}`} aria-label="Esc"><b>ESC</b></span>;
}

function Arrow({ rotate }: { rotate: number }) {
  return (
    <span className="keycap keycap-mini">
      <svg viewBox="0 0 6 6" aria-hidden="true" style={{ transform: `rotate(${rotate}deg)` }}>
        <polygon points="3,1 5.4,4.8 0.6,4.8" fill="currentColor" />
      </svg>
    </span>
  );
}

/* 방향키 4개: 위 한 칸, 아래 왼쪽·아래·오른쪽 */
export function ArrowKeys({ className = "" }: { className?: string }) {
  return (
    <span className={`arrow-keys ${className}`} aria-label="방향키">
      <span className="arrow-keys-row"><Arrow rotate={0} /></span>
      <span className="arrow-keys-row"><Arrow rotate={-90} /><Arrow rotate={180} /><Arrow rotate={90} /></span>
    </span>
  );
}

/* 위아래 / 좌우 두 개짜리 (메뉴 고르기 안내용) */
export function UpDownKeys({ className = "" }: { className?: string }) {
  return <span className={`key-pair ${className}`} aria-label="위아래 방향키"><Arrow rotate={0} /><Arrow rotate={180} /></span>;
}
export function LeftRightKeys({ className = "" }: { className?: string }) {
  return <span className={`key-pair ${className}`} aria-label="좌우 방향키"><Arrow rotate={-90} /><Arrow rotate={90} /></span>;
}

/* 문장 속 [Enter] [Space] [ESC] 표시를 키 아이콘으로 (그 밖의 이름은 글자 키캡) */
export function KeyIcon({ name }: { name: string }) {
  const key = name.trim().toLowerCase();
  if (key === "enter") return <EnterKey className="inline-key" />;
  if (key === "space") return <SpaceKey className="inline-key" />;
  if (key === "esc") return <EscKey className="inline-key" />;
  return <kbd className="keycap keycap-text inline-key">{name}</kbd>;
}

/* "[Enter]를 누르면" 같은 문장을 키 아이콘이 섞인 문장으로 */
export function KeyText({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]]+\])/g).filter(Boolean).map((part, index) => part.startsWith("[") ? <KeyIcon key={index} name={part.slice(1, -1)} /> : part)}</>;
}

/* 화면 아래 조작 안내 한 줄: [키 아이콘] 설명  [키 아이콘] 설명 ... */
export type KeyHintItem = { keys: ReactNode; label: string };
export function KeyHints({ items, className = "" }: { items: KeyHintItem[]; className?: string }) {
  return (
    <span className={`key-hints ${className}`}>
      {items.map((item) => (
        <span className="key-hint" key={item.label}>
          <span className="key-hint-keys">{item.keys}</span>
          <span className="key-hint-label">{item.label}</span>
        </span>
      ))}
    </span>
  );
}

/* 효과음 아이콘: 켜짐 = 스피커 + 소리 물결, 꺼짐 = 스피커 + 빨간 X (도트 그림) */
export function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg className={`sound-icon ${on ? "is-on" : "is-off"}`} viewBox="0 0 14 12" shapeRendering="crispEdges" aria-hidden="true">
      <g className="sound-speaker" fill="currentColor">
        <rect x="1" y="4" width="3" height="4" />
        <rect x="4" y="3" width="1" height="6" />
        <rect x="5" y="2" width="1" height="8" />
        <rect x="6" y="1" width="1" height="10" />
      </g>
      {on ? (
        <g className="sound-waves">
          <rect x="8" y="4" width="1" height="1" /><rect x="9" y="5" width="1" height="2" /><rect x="8" y="7" width="1" height="1" />
          <rect x="10" y="2" width="1" height="1" /><rect x="11" y="3" width="1" height="1" /><rect x="12" y="4" width="1" height="4" /><rect x="11" y="8" width="1" height="1" /><rect x="10" y="9" width="1" height="1" />
        </g>
      ) : (
        <g className="sound-x">
          <rect x="9" y="4" width="1" height="1" /><rect x="12" y="4" width="1" height="1" />
          <rect x="10" y="5" width="2" height="2" />
          <rect x="9" y="7" width="1" height="1" /><rect x="12" y="7" width="1" height="1" />
        </g>
      )}
    </svg>
  );
}
