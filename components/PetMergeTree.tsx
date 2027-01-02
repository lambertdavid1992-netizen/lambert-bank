"use client";

import { useState, type ReactNode } from "react";

type Spot = { x: number; y: number };

const W = 560;
const BIG_W = 180;
const BIG_H = 240;
const MID = W / 2;

/** Small ingredient cards flank the large merged card, with a line from each one into it. */
export function PetMergeTree({ cards, result, unlocked = false }: { cards: { key: string; label: string; node: ReactNode; missing?: boolean; dim?: boolean; tappable?: boolean }[]; result: ReactNode; unlocked?: boolean }) {
  const [tapped, setTapped] = useState("");
  const leftCount = Math.ceil(cards.length / 2);
  const wide = leftCount > 3;
  const w = wide ? 48 : 60;
  const h = (w * 4) / 3;
  const pitch = wide ? 96 : 92;
  const rows = wide ? Math.ceil(leftCount / 2) + (leftCount % 2 ? 0 : 0.5) : leftCount;
  // A shared floor keeps every recipe the same height.
  const H = Math.max(BIG_H, 264, (rows - 1) * pitch + h) + 16;
  const bigTop = (H - BIG_H) / 2;
  // Each acquired ingredient reveals an equal share of the merged card, from the top down.
  // The rest stays hidden, or greyed out once the user has ever acquired that merged card.
  const revealed = cards.length ? (cards.filter((card) => !card.missing).length / cards.length) * 100 : 100;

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
    return spots.sort((a, b) => a.y - b.y);
  };

  const left = side(leftCount, false);
  const right = side(cards.length - leftCount, true);
  // Alternate sides: top left, top right, second left, second right.
  const spots = cards.map((_, i) => (i % 2 ? right : left)[Math.floor(i / 2)]);

  const path = (spot: Spot, index: number, total: number, isRight: boolean) => {
    const missing = cards[index * 2 + (isRight ? 1 : 0)]?.missing;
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
      {cards.map((card, i) => {
        const spot = spots[i];
        const face = <div inert className={(card.dim ?? card.missing) ? "opacity-45 grayscale" : undefined}>{card.node}</div>;
        if (!card.tappable) return <div key={card.key} title={card.label || undefined} style={box(spot.x, spot.y, w)}>{face}</div>;
        const open = tapped === card.key;
        return (
          <div key={card.key} className={open ? "z-20" : undefined} style={box(spot.x, spot.y, w)}>
            <button type="button" title={card.label} aria-label={card.label} aria-expanded={open} className="block w-full cursor-pointer" onClick={() => setTapped(open ? "" : card.key)} onBlur={() => setTapped((now) => (now === card.key ? "" : now))}>{face}</button>
            {open && (
              <span role="status" className={`pointer-events-none absolute bottom-full mb-1 whitespace-nowrap rounded bg-gray-900 px-2 py-1 text-[10px] font-black text-white shadow ${spot.x > MID ? "right-0" : "left-0"}`}>
                {card.label}{card.missing ? " (missing)" : ""}
              </span>
            )}
          </div>
        );
      })}
      <div className="drop-shadow-lg" inert style={box(MID - BIG_W / 2, bigTop, BIG_W)}>
        {revealed < 100 && unlocked && <div className="absolute inset-0 grayscale brightness-75 contrast-75">{result}</div>}
        {revealed <= 0 && !unlocked && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center [container-type:inline-size]">
            <span className="text-[90cqw] font-black leading-none text-gray-800">?</span>
          </div>
        )}
        <div className="relative" aria-hidden={unlocked && revealed < 100 ? true : undefined} style={revealed >= 100 ? undefined : revealed <= 0 ? { visibility: "hidden" } : { clipPath: `inset(-20% -20% ${100 - revealed}% -20%)` }}>{result}</div>
      </div>
    </div>
  );
}
