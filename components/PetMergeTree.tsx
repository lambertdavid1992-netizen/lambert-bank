import type { ReactNode } from "react";

type Spot = { x: number; y: number };

const W = 560;
const BIG_W = 180;
const BIG_H = 240;
const MID = W / 2;

/** Small ingredient cards flank the large merged card, with a line from each one into it. */
export function PetMergeTree({ cards, result }: { cards: { key: string; label: string; node: ReactNode; missing?: boolean }[]; result: ReactNode }) {
  const leftCount = Math.ceil(cards.length / 2);
  const wide = leftCount > 3;
  const w = wide ? 48 : 60;
  const h = (w * 4) / 3;
  const pitch = wide ? 96 : 92;
  const rows = wide ? Math.ceil(leftCount / 2) + (leftCount % 2 ? 0 : 0.5) : leftCount;
  const H = Math.max(BIG_H, (rows - 1) * pitch + h) + 16;
  const bigTop = (H - BIG_H) / 2;

  const side = (count: number, right: boolean): Spot[] => {
    const inner = wide ? Math.ceil(count / 2) : count;
    const outer = count - inner;
    const spots: Spot[] = [];
    const span = inner - 1 + (outer === inner ? 0.5 : 0);
    const at = (x: number, row: number) =>
      spots.push({ x: right ? W - x - w : x, y: H / 2 + (row - span / 2) * pitch - h / 2 });
    // Outer cards sit level with the gaps between inner cards so their lines pass through.
    for (let i = 0; i < inner; i += 1) {
      at(wide ? 68 : 36, i);
      if (i < outer) at(8, i + 0.5);
    }
    return spots;
  };

  const left = side(leftCount, false);
  const right = side(cards.length - leftCount, true);
  const spots = [...left, ...right];

  const path = (spot: Spot, index: number, total: number, isRight: boolean) => {
    const missing = cards[(isRight ? leftCount : 0) + index]?.missing;
    const flip = (x: number) => (isRight ? W - x : x);
    const x0 = (isRight ? W - spot.x - w : spot.x) + w - 2;
    const y0 = spot.y + h / 2;
    const bend = wide ? 68 + w + 6 : x0;
    const x1 = MID - BIG_W / 2 + 4;
    const y1 = H / 2 + (total > 1 ? (index / (total - 1) - 0.5) * BIG_H * 0.5 : 0);
    const mid = (bend + x1) / 2;
    return <path key={`${isRight ? "r" : "l"}${index}`} d={`M${flip(x0)} ${y0} L${flip(bend)} ${y0} C${flip(mid)} ${y0} ${flip(mid)} ${y1} ${flip(x1)} ${y1}`} stroke={missing ? "#cbd5e1" : undefined} strokeDasharray={missing ? "5 6" : undefined} />;
  };

  const box = (x: number, y: number, width: number) => ({
    position: "absolute" as const,
    left: `${(x / W) * 100}%`,
    top: `${(y / H) * 100}%`,
    width: `${(width / W) * 100}%`,
  });

  return (
    <div className="relative mx-auto w-full max-w-[40rem]" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full" fill="none" stroke="var(--color-scarlet)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} aria-hidden="true">
        {left.map((spot, i) => path(spot, i, left.length, false))}
        {right.map((spot, i) => path(spot, i, right.length, true))}
      </svg>
      {cards.map((card, i) => (
        <div key={card.key} title={card.label} className={card.missing ? "opacity-45 grayscale" : undefined} style={box(spots[i].x, spots[i].y, w)}>{card.node}</div>
      ))}
      <div className="drop-shadow-lg" style={box(MID - BIG_W / 2, bigTop, BIG_W)}>{result}</div>
    </div>
  );
}
