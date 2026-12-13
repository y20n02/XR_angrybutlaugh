import { useEffect, useRef, useState } from "react";
import Text from "../locales/ko.json";
import titleLogo from "../assets/images/title-logo-pixel.webp";
import { MapBackdrop } from "./MapScreen";
import { EnterKey, EscKey, KeyHints, SoundIcon, UpDownKeys } from "./KeyIcons"; /* [수정 12/12] 조작 안내·효과음 글씨 → 아이콘 */
import { MAPS } from "./maps";
import "./title-screen.css";

/* 타이틀 화면: 배경은 플레이어가 지금 있는 맵(진행 상황 그대로), 가운데 픽셀 로고 + 메뉴 */
type TitleProps = {
  mapId: string;
  collectionCount: number;
  soundOn: boolean;
  onToggleSound: () => void;
  onStart: (mapId: string) => void; /* [수정 12/12] '어디로 갈까?'에서 고른 장소로 시작 */
  onHowTo: () => void;
  onCollection: () => void;
  onRankings: () => void; /* [추가 12/13] 종합 순위표 창 (김세영 순위표 버전) */
  onTone: (frequency: number, duration?: number) => void;
};

const PLACE_IDS = Object.keys(MAPS);

/* 메뉴 커서: 웃는 얼굴에 화난 표시 (10×10 도트) */
function CursorIcon() {
  const face = [
    "..yyyyyy..",
    ".yyyyyyyyr",
    "yyyyyyyrrr",
    "yykyyyykyr",
    "yykyyyykyy",
    "yyyyyyyyyy",
    "yykyyyykyy",
    "yyykkkkyyy",
    ".yyyyyyyy.",
    "..yyyyyy..",
  ];
  const colors: Record<string, string> = { y: "#ffd84a", k: "#2a2230", r: "#ff4d4d" };
  return (
    <svg className="px-cursor" viewBox="-1 -1 12 12" shapeRendering="crispEdges" aria-hidden>
      {face.flatMap((row, y) => Array.from(row).map((ch, x) => ch === "." ? null : <rect key={`o${x}-${y}`} x={x - 0.5} y={y - 0.5} width={2} height={2} fill="#2a2230" />))}
      {face.flatMap((row, y) => Array.from(row).map((ch, x) => ch === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={colors[ch]} />))}
    </svg>
  );
}

export default function TitleScreen({ mapId, collectionCount, soundOn, onToggleSound, onStart, onHowTo, onCollection, onRankings, onTone }: TitleProps) {
  /* [추가 12/12] GAME START → 먼저 '어디로 갈까?' 창 (맵의 이동 메뉴와 같은 모양). null이면 닫힘, 숫자면 고른 줄 */
  const [place, setPlace] = useState<number | null>(null);
  const openPlaces = () => setPlace(Math.max(0, PLACE_IDS.indexOf(mapId)));
  const choosePlace = (index: number) => { setPlace(null); onStart(PLACE_IDS[index]); };
  const items = [
    { label: Text.ui.start, action: openPlaces },
    { label: Text.ui.howTo, action: onHowTo },
    { label: Text.ui.collection, action: onCollection, extra: `${collectionCount}/3` },
    { label: Text.leaderboard.rankButton, action: onRankings },
  ];
  const [selected, setSelected] = useState(0);
  const latest = useRef({ items, selected, place, choosePlace });
  latest.current = { items, selected, place, choosePlace };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing) return;
      const move = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const open = latest.current.place;
      if (open !== null) {
        if (move) { event.preventDefault(); setPlace((i) => ((i ?? 0) + move + PLACE_IDS.length) % PLACE_IDS.length); onTone(520, 0.04); }
        else if (event.key === "Enter" || event.code === "Space") { event.preventDefault(); onTone(760, 0.08); latest.current.choosePlace(open); }
        else if (event.code === "Escape") { event.preventDefault(); setPlace(null); onTone(420, 0.05); }
        return;
      }
      if (move) { event.preventDefault(); setSelected((i) => (i + move + latest.current.items.length) % latest.current.items.length); onTone(520, 0.04); }
      else if (event.key === "Enter" || event.code === "Space") {
        event.preventDefault();
        onTone(760, 0.08);
        latest.current.items[latest.current.selected].action();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onTone]);

  return (
    <section className="title-screen px-title">
      <MapBackdrop mapId={mapId} />
      <div className="px-dim" />
      <h1 className="px-logo"><img src={titleLogo} alt={Text.title} draggable={false} /></h1>
      <nav className="px-menu" data-ui>
        {items.map((item, i) => (
          <button key={item.label} className={`px-menu-item${i === selected ? " selected" : ""}`} onMouseEnter={() => setSelected(i)} onClick={() => { onTone(760, 0.08); item.action(); }}>
            <span className="px-cursor-slot">{i === selected && <CursorIcon />}</span>
            <span className="px-label">{item.label}</span>
            {item.extra && <small>{item.extra}</small>}
          </button>
        ))}
      </nav>
      <button className={`px-sound${soundOn ? " is-on" : " is-off"}`} data-ui aria-pressed={soundOn} aria-label={soundOn ? Text.ui.soundOn : Text.ui.soundOff} title={soundOn ? Text.ui.soundOn : Text.ui.soundOff} onClick={onToggleSound}><SoundIcon on={soundOn} /></button>
      <div className="px-footer">
        <span>© 2026 {Text.ui.titleFooterLeft}</span>
        <KeyHints className="px-hint" items={[{ keys: <UpDownKeys />, label: Text.keys.select }, { keys: <EnterKey />, label: Text.keys.decide }]} />
        <span>{Text.ui.version}</span>
      </div>
      {place !== null && (
        <div className="map-menu-backdrop" onClick={() => setPlace(null)}>
          <div className="map-menu" data-ui onClick={(event) => event.stopPropagation()}>
            <h3>{Text.map.menuTitle}</h3>
            {PLACE_IDS.map((id, i) => (
              <button key={id} className={place === i ? "selected" : ""} onMouseEnter={() => setPlace(i)} onClick={() => { onTone(760, 0.08); choosePlace(i); }}>
                <span className="map-menu-cursor">{place === i ? "▶" : ""}</span>
                {(Text.scenarios as Record<string, { name: string }>)[id].name}
                {id === mapId && <small>{Text.map.here}</small>}
              </button>
            ))}
            <KeyHints className="map-menu-hint" items={[{ keys: <UpDownKeys />, label: Text.keys.select }, { keys: <EnterKey />, label: Text.keys.go }, { keys: <EscKey />, label: Text.keys.close }]} />
          </div>
        </div>
      )}
    </section>
  );
}
