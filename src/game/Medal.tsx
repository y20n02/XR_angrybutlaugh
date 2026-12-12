/* [추가 12/12] 픽셀 훈장 — 사회생활 컬렉션 자격증마다 하나씩
   - office(최고의 회사원): 파란 리본 + 금색 십자 훈장 + 서류 가방
   - team(팀플 생존왕): 초록 리본 + 은색 원형 훈장(월계수) + 학사모
   - shop(프로 알바생): 주황 리본 + 구리색 별 훈장 + 커피잔
   그림은 칸(픽셀) 단위로 계산해서 SVG 사각형으로 그림. 외곽선은 자동으로 둘러짐.
   획득 전에는 CSS에서 회색으로 보임 (.medal.is-locked) */
import type { CSSProperties, ReactElement } from "react";

export type MedalKind = "office" | "team" | "shop";
type Grid = (string | null)[][];

const INK = "#14122e";

/* 칸 그림을 SVG로: 같은 색이 가로로 이어지면 사각형 하나로 합침 */
export function PixelSprite({ grid, className, style, title }: { grid: Grid; className?: string; style?: CSSProperties; title?: string }) {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const rects: ReactElement[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < width) {
      const color = row[x];
      if (!color) { x += 1; continue; }
      let end = x + 1;
      while (end < width && row[end] === color) end += 1;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={end - x} height={1} fill={color} />);
      x = end;
    }
  });
  return (
    <svg className={className} style={style} viewBox={`0 0 ${width} ${height}`} shapeRendering="crispEdges" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {rects}
    </svg>
  );
}

/* 문자 그림 → 칸 그림 ('.'은 빈칸) */
export function gridFromRows(rows: string[], palette: Record<string, string>): Grid {
  return rows.map((row) => Array.from(row).map((char) => palette[char] ?? null));
}

/* 빈칸 중 위아래좌우에 그림이 있으면 외곽선 색으로 채움 */
export function outlined(grid: Grid, ink = INK): Grid {
  return grid.map((row, y) => row.map((color, x) => {
    if (color) return color;
    const near = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([nx, ny]) => grid[ny]?.[nx]);
    return near ? ink : null;
  }));
}

type MedalDef = {
  shape: "cross" | "round" | "star";
  ribbon: string[];               /* 리본 세로 줄무늬 13칸 */
  body: [string, string, string]; /* 기본, 밝은 면, 그림자 */
  accent?: string;                /* 원형 훈장의 월계수 */
  disc: string;                   /* 가운데 원 */
  emblem: string[];               /* 가운데 그림 7×7 */
  emblemColors: Record<string, string>;
};

const DEFS: Record<MedalKind, MedalDef> = {
  office: {
    shape: "cross",
    ribbon: ["#26305a", "#26305a", "#3f5bd6", "#3f5bd6", "#9cc1ff", "#3f5bd6", "#ffd84a", "#3f5bd6", "#9cc1ff", "#3f5bd6", "#3f5bd6", "#26305a", "#26305a"],
    body: ["#ffd84a", "#fff3b0", "#c88a1e"],
    disc: "#26305a",
    emblem: [
      "..bbb..",
      ".bb.bb.",
      "aaaaaaa",
      "aaaaaaa",
      "cccbccc",
      "aaaaaaa",
      "aaaaaaa",
    ],
    emblemColors: { a: "#e8963a", b: "#fff3b0", c: "#7a4314" },
  },
  team: {
    shape: "round",
    ribbon: ["#1f6b3f", "#2f9e5a", "#2f9e5a", "#ffd84a", "#2f9e5a", "#2f9e5a", "#ffffff", "#2f9e5a", "#2f9e5a", "#ffd84a", "#2f9e5a", "#2f9e5a", "#1f6b3f"],
    body: ["#dfe5f2", "#ffffff", "#8f9ab8"],
    accent: "#3fae6a",
    disc: "#2f8a55",
    emblem: [
      "...d...",
      ".addda.",
      "aaaaaaa",
      ".aaaaab",
      "..ccc.b",
      "..ccc.b",
      "......b",
    ],
    emblemColors: { a: "#1e1a2e", d: "#6a6496", b: "#ffd84a", c: "#3a3552" },
  },
  shop: {
    shape: "star",
    ribbon: ["#6b3a1e", "#e0603a", "#e0603a", "#f3dcb0", "#f3dcb0", "#e0603a", "#6b3a1e", "#e0603a", "#f3dcb0", "#f3dcb0", "#e0603a", "#e0603a", "#6b3a1e"],
    body: ["#f09a4a", "#ffd2a0", "#b0582a"],
    disc: "#fff2d8",
    emblem: [
      ".b.b...",
      "b.b....",
      "aaaaac.",
      "aaaaa.c",
      "aaaaac.",
      ".aaa...",
      "ccccc..",
    ],
    emblemColors: { a: "#7a4320", b: "#b08a6a", c: "#7a4320" },
  },
};

const W = 25;
const H = 35;
const CX = 12.5; /* 가운데 칸(12번)의 중심 */
const CY = 23.5; /* 훈장 몸통 중심(23번 줄) */

function insideBody(shape: MedalDef["shape"], dx: number, dy: number) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (shape === "cross") return (ax <= 1.6 + 0.42 * ay && ay <= 9.6) || (ay <= 1.6 + 0.42 * ax && ax <= 9.6);
  const r = Math.hypot(dx, dy);
  if (shape === "round") return r <= 9.4;
  const angle = Math.atan2(dy, dx);
  return r <= 6.2 + 3.6 * Math.cos(4 * angle) ** 2;
}

function buildMedal(def: MedalDef): Grid {
  const grid: Grid = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  const set = (x: number, y: number, color: string) => { if (grid[y] && x >= 0 && x < W) grid[y][x] = color; };

  /* 리본: 13칸 사각형 → 아래로 좁아지며 고리로 */
  for (let y = 1; y <= 8; y += 1) def.ribbon.forEach((color, i) => set(6 + i, y, color));
  def.ribbon.slice(1, 12).forEach((color, i) => set(7 + i, 9, color));
  def.ribbon.slice(3, 10).forEach((color, i) => set(9 + i, 10, color));
  /* 고리 */
  for (let x = 10; x <= 14; x += 1) set(x, 11, x === 10 ? def.body[1] : def.body[0]);
  for (let x = 11; x <= 13; x += 1) set(x, 12, x === 11 ? def.body[1] : def.body[2]);

  /* 몸통 */
  const body: boolean[][] = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => y >= 13 && insideBody(def.shape, x + 0.5 - CX, y + 0.5 - CY)));
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    if (!body[y][x]) continue;
    const dx = x + 0.5 - CX;
    const dy = y + 0.5 - CY;
    const r = Math.hypot(dx, dy);
    const edgeTopLeft = !body[y][x - 1] || !body[y - 1]?.[x];
    const edgeBottomRight = !body[y][x + 1] || !body[y + 1]?.[x];
    let color = edgeTopLeft ? def.body[1] : edgeBottomRight ? def.body[2] : def.body[0];
    /* 원형 훈장: 월계수 고리 (잎을 번갈아 찍음) */
    if (def.shape === "round" && def.accent && r >= 6.4 && r <= 7.9) {
      const leaf = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 16) % 2 === 0;
      if (leaf) color = def.accent;
    }
    /* 가운데 원과 테두리 */
    if (r <= 4.7) color = def.disc;
    else if (r <= 5.6) color = def.body[2];
    set(x, y, color);
  }

  /* 가운데 그림 */
  def.emblem.forEach((row, ey) => Array.from(row).forEach((char, ex) => {
    const color = def.emblemColors[char];
    if (color) set(9 + ex, 20 + ey, color);
  }));

  return outlined(grid);
}

const GRIDS: Record<MedalKind, Grid> = {
  office: buildMedal(DEFS.office),
  team: buildMedal(DEFS.team),
  shop: buildMedal(DEFS.shop),
};

export function Medal({ kind, earned, size, className = "", title }: { kind: MedalKind; earned: boolean; size?: number; className?: string; title?: string }) {
  return (
    <span className={`medal medal-${kind} ${earned ? "is-earned" : "is-locked"} ${className}`} style={size ? { height: size, width: (size * W) / H } : undefined}>
      <PixelSprite grid={GRIDS[kind]} title={title} />
    </span>
  );
}
