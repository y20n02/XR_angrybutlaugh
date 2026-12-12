import Text from "../locales/ko.json";

/* [추가 hyerinci 12/12] 기싸움 '눈빛 줄다리기' 화면.
   왼쪽 = 상대 눈빛(분홍), 오른쪽 = 내 눈빛(금색). 두 빛줄기가 부딪히는 지점이 position에 따라 움직임.
   position: 0 = 내 쪽 끝까지 밀림(패배) · 50 = 가운데 · 100 = 상대 눈까지 밀어냄(승리)
   surge: 상대가 '기합!'으로 확 밀어붙인 순간이면 true (흔들림 + 글자) */
type Props = { position: number; surge: boolean; big?: boolean }; /* big: 대결 화면에서 두 인물 사이를 가로지르는 큰 빛줄기 */

export default function BeamClash({ position, surge, big = false }: Props) {
  const clash = 100 - Math.max(0, Math.min(100, position)); /* 부딪히는 지점의 왼쪽 기준 위치(%) */
  const danger = position < 25;
  const winning = position > 75;
  return (
    <div className={`beam-clash${big ? " big" : ""}${surge ? " surge" : ""}${danger ? " danger" : ""}${winning ? " winning" : ""}`} aria-label={`${Text.ui.stareMeter} ${Math.round(position)}%`}>
      <span className="beam-label them">{Text.ui.stareThem}</span>
      <div className="beam-track">
        <i className="beam-center" />
        <i className="beam them" style={{ width: `${clash}%` }} />
        <i className="beam me" style={{ width: `${100 - clash}%` }} />
        <i className="beam-spark" style={{ left: `${clash}%` }} />
        {surge && <b className="beam-surge" style={{ left: `${clash}%` }}>{Text.ui.stareSurge}</b>}
      </div>
      <span className="beam-label me">{Text.ui.stareYou}</span>
    </div>
  );
}
