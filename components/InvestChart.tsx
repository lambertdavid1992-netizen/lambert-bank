"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  bollinger,
  ema,
  formatAxisLabel,
  formatSpot,
  heikinAshi,
  sma,
  type ChartStudy,
  type ChartStyle,
  type InvestCandle,
  type InvestRange,
} from "@/lib/investments";

type Props = {
  candles: InvestCandle[];
  label: string;
  range: InvestRange;
  style: ChartStyle;
  studies: ChartStudy[];
  selectedAt?: string | null;
  compare?: InvestCandle[];
  compareOn?: boolean;
  onSelect?: (candle: InvestCandle) => void;
  onHover?: (candle: InvestCandle | null) => void;
  onZoom?: (direction: "in" | "out") => void;
};

function linePath(points: Array<number | null>, xAt: (index: number) => number, yAt: (price: number) => number) {
  let started = false;
  return points
    .map((price, index) => {
      if (price == null) return "";
      const command = started ? "L" : "M";
      started = true;
      return `${command}${xAt(index).toFixed(1)} ${yAt(price).toFixed(1)}`;
    })
    .join(" ");
}

const WINDOW = 80;

export default function InvestChart({ candles, label, range, style, studies, selectedAt, compare, compareOn, onSelect, onHover, onZoom }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [endOffset, setEndOffset] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef({ x: 0, offset: 0, moved: false });

  useEffect(() => {
    const node = svgRef.current;
    if (!node || !onZoom) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      onZoom(event.deltaY < 0 ? "in" : "out");
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [onZoom]);
  const full = style === "heikin" ? heikinAshi(candles) : candles;
  const windowSize = full.length > 28 ? Math.min(WINDOW, Math.max(24, Math.round(full.length * 0.55))) : full.length;
  const start = Math.max(0, full.length - windowSize - endOffset);
  const drawn = full.slice(start, Math.max(start + 1, full.length - endOffset));
  const activeIndex = hover ?? drawn.findIndex((candle) => candle.at === selectedAt);
  const active = activeIndex >= 0 ? drawn[activeIndex] : drawn[drawn.length - 1] || null;

  const drawing = useMemo(() => {
    if (drawn.length < 2) return null;
    const width = 420;
    const height = studies.includes("volume") ? 340 : 300;
    const volumeTop = 250;
    const padL = 78;
    const padR = 12;
    const padT = 16;
    const padB = studies.includes("volume") ? 112 : 40;
    const closes = drawn.map((candle) => candle.close);
    const extras: number[] = [];
    if (!compareOn && studies.includes("sma20")) extras.push(...sma(closes, 20).filter((value): value is number => value != null));
    if (!compareOn && studies.includes("sma50")) extras.push(...sma(closes, 50).filter((value): value is number => value != null));
    if (!compareOn && studies.includes("ema12")) extras.push(...ema(closes, 12).filter((value): value is number => value != null));
    if (!compareOn && studies.includes("bb")) {
      for (const band of bollinger(closes)) {
        if (!band) continue;
        extras.push(band.upper, band.lower);
      }
    }
    const compareBase = drawn[0]?.close || 1;
    const comparePct = compareOn ? drawn.map((candle) => (candle.close / compareBase) * 100) : [];
    const silverBase = compare?.[0]?.close || 1;
    const silverPct =
      compareOn && compare?.length
        ? drawn.map((candle) => {
            const at = new Date(candle.at).getTime();
            const nearest = compare.reduce((best, item) => {
              return Math.abs(new Date(item.at).getTime() - at) < Math.abs(new Date(best.at).getTime() - at) ? item : best;
            }, compare[0]);
            return (nearest.close / silverBase) * 100;
          })
        : [];
    const min = compareOn ? Math.min(...comparePct, ...silverPct, 100) : Math.min(...drawn.map((candle) => candle.low), ...extras);
    const max = compareOn ? Math.max(...comparePct, ...silverPct, 100) : Math.max(...drawn.map((candle) => candle.high), ...extras);
    const span = Math.max(max - min, max * 0.002, 0.01);
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVolume = Math.max(...drawn.map((candle) => candle.volume), 1);
    const xAt = (index: number) => padL + ((index + 0.5) / drawn.length) * plotW;
    const yAt = (price: number) => padT + (1 - (price - min) / span) * plotH;
    const candleW = Math.max(2, Math.min(14, (plotW / drawn.length) * 0.7));
    return { width, height, padL, padR, padT, padB, plotW, plotH, min, max, span, maxVolume, xAt, yAt, candleW, volumeTop, closes };
  }, [drawn, studies, compareOn, compare]);

  if (!drawing) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-slate-50 text-xs font-semibold text-gray-500">
        Chart history is still loading.
      </div>
    );
  }

  const ticks = 4;
  const timeMarks = [0, Math.floor(drawn.length / 2), drawn.length - 1];

  return (
    <div className="select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${drawing.width} ${drawing.height}`}
        className="h-[22rem] w-full cursor-grab touch-none select-none rounded-lg bg-[#0f1419] active:cursor-grabbing"
        style={{ userSelect: "none", WebkitUserSelect: "none" }}
        role="img"
        aria-label={`${label} ${style} chart`}
        onPointerDown={(event) => {
          event.preventDefault();
          window.getSelection()?.removeAllRanges();
          dragRef.current = { x: event.clientX, offset: endOffset, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={() => {
          if (!dragRef.current.moved && active) onSelect?.(active);
        }}
        onMouseLeave={() => {
          setHover(null);
          onHover?.(null);
        }}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - box.left) / box.width) * drawing.width;
          const ratio = (x - drawing.padL) / drawing.plotW;
          const index = Math.max(0, Math.min(drawn.length - 1, Math.floor(ratio * drawn.length)));
          setHover(index);
          onHover?.(drawn[index] || null);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          event.preventDefault();
          window.getSelection()?.removeAllRanges();
          const delta = event.clientX - dragRef.current.x;
          if (Math.abs(delta) > 4) dragRef.current.moved = true;
          const shift = Math.round(delta / Math.max(drawing.candleW, 6));
          const maxOffset = Math.max(0, full.length - windowSize);
          setEndOffset(Math.max(0, Math.min(maxOffset, dragRef.current.offset + shift)));
        }}
        onDoubleClick={() => onZoom?.("in")}
      >
        {Array.from({ length: ticks + 1 }, (_, index) => {
          const price = drawing.max - (drawing.span * index) / ticks;
          const y = drawing.yAt(price);
          return (
            <g key={`h-${index}`}>
              <line x1={drawing.padL} x2={drawing.width - drawing.padR} y1={y} y2={y} stroke="#243040" strokeWidth="1" />
              <text x={drawing.padL - 8} y={y + 4} textAnchor="end" fill="#f3f4f6" fontSize="13" fontWeight="700">
                {compareOn ? `${price.toFixed(1)}` : formatSpot(price)}
              </text>
            </g>
          );
        })}
        {timeMarks.map((index) => (
          <g key={`t-${index}`}>
            <line
              x1={drawing.xAt(index)}
              x2={drawing.xAt(index)}
              y1={drawing.padT}
              y2={drawing.height - drawing.padB}
              stroke="#243040"
              strokeWidth="1"
            />
            <text x={drawing.xAt(index)} y={drawing.height - 12} textAnchor="middle" fill="#f3f4f6" fontSize="13" fontWeight="700">
              {formatAxisLabel(drawn[index].at, range)}
            </text>
          </g>
        ))}

        {!compareOn && studies.includes("bb") &&
          (() => {
            const bands = bollinger(drawing.closes);
            const upper = bands.map((band) => band?.upper ?? null);
            const lower = bands.map((band) => band?.lower ?? null);
            const mid = bands.map((band) => band?.mid ?? null);
            return (
              <>
                <path d={linePath(upper, drawing.xAt, drawing.yAt)} fill="none" stroke="#7dd3fc" strokeWidth="1.2" />
                <path d={linePath(mid, drawing.xAt, drawing.yAt)} fill="none" stroke="#38bdf8" strokeWidth="1.2" />
                <path d={linePath(lower, drawing.xAt, drawing.yAt)} fill="none" stroke="#7dd3fc" strokeWidth="1.2" />
              </>
            );
          })()}
        {!compareOn && studies.includes("sma20") && (
          <path d={linePath(sma(drawing.closes, 20), drawing.xAt, drawing.yAt)} fill="none" stroke="#f5c542" strokeWidth="1.5" />
        )}
        {!compareOn && studies.includes("sma50") && (
          <path d={linePath(sma(drawing.closes, 50), drawing.xAt, drawing.yAt)} fill="none" stroke="#fb7185" strokeWidth="1.5" />
        )}
        {!compareOn && studies.includes("ema12") && (
          <path d={linePath(ema(drawing.closes, 12), drawing.xAt, drawing.yAt)} fill="none" stroke="#c084fc" strokeWidth="1.5" />
        )}

        {compareOn && compare && compare.length > 1 && (() => {
          const goldBase = drawn[0]?.close || 1;
          const silverBase = compare[0]?.close || 1;
          const goldLine = drawn.map((candle) => (candle.close / goldBase) * 100);
          const silverLine = drawn.map((candle) => {
            const at = new Date(candle.at).getTime();
            const nearest = compare.reduce((best, item) => {
              return Math.abs(new Date(item.at).getTime() - at) < Math.abs(new Date(best.at).getTime() - at) ? item : best;
            }, compare[0]);
            return (nearest.close / silverBase) * 100;
          });
          return (
            <>
              <path d={linePath(goldLine, drawing.xAt, drawing.yAt)} fill="none" stroke="#f5c542" strokeWidth="2" />
              <path d={linePath(silverLine, drawing.xAt, drawing.yAt)} fill="none" stroke="#94a3b8" strokeWidth="2" />
            </>
          );
        })()}

        {!compareOn && (style === "line" || style === "area") && (
          <>
            {style === "area" && (
              <path
                d={`${linePath(drawing.closes, drawing.xAt, drawing.yAt)} L${drawing.xAt(drawn.length - 1)} ${drawing.height - drawing.padB} L${drawing.xAt(0)} ${drawing.height - drawing.padB} Z`}
                fill="rgba(59,130,246,0.18)"
              />
            )}
            <path d={linePath(drawing.closes, drawing.xAt, drawing.yAt)} fill="none" stroke="#60a5fa" strokeWidth="2" />
          </>
        )}

        {!compareOn && (style === "candle" || style === "heikin" || style === "ohlc") &&
          drawn.map((candle, index) => {
            const x = drawing.xAt(index);
            const up = candle.close >= candle.open;
            const color = up ? "#22c55e" : "#ef4444";
            const top = drawing.yAt(Math.max(candle.open, candle.close));
            const bottom = drawing.yAt(Math.min(candle.open, candle.close));
            const bodyH = Math.max(1.2, bottom - top);
            return (
              <g key={candle.at}>
                <line x1={x} x2={x} y1={drawing.yAt(candle.high)} y2={drawing.yAt(candle.low)} stroke={color} strokeWidth="1.2" />
                {style === "ohlc" ? (
                  <>
                    <line x1={x - drawing.candleW / 2} x2={x} y1={drawing.yAt(candle.open)} y2={drawing.yAt(candle.open)} stroke={color} strokeWidth="1.4" />
                    <line x1={x} x2={x + drawing.candleW / 2} y1={drawing.yAt(candle.close)} y2={drawing.yAt(candle.close)} stroke={color} strokeWidth="1.4" />
                  </>
                ) : (
                  <rect x={x - drawing.candleW / 2} y={top} width={drawing.candleW} height={bodyH} fill={color} />
                )}
              </g>
            );
          })}

        {!compareOn && studies.includes("volume") &&
          drawn.map((candle, index) => {
            const x = drawing.xAt(index);
            const h = (candle.volume / drawing.maxVolume) * 48;
            const up = candle.close >= candle.open;
            return (
              <rect
                key={`v-${candle.at}`}
                x={x - drawing.candleW / 2}
                y={drawing.height - 36 - h}
                width={drawing.candleW}
                height={h}
                fill={up ? "rgba(34,197,94,0.55)" : "rgba(239,68,68,0.55)"}
              />
            );
          })}

        {!compareOn && drawn.length > 0 && (
          <line
            x1={drawing.padL}
            x2={drawing.width - drawing.padR}
            y1={drawing.yAt(drawn[drawn.length - 1].close)}
            y2={drawing.yAt(drawn[drawn.length - 1].close)}
            stroke="#f5c542"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
        )}

        {activeIndex >= 0 && (
          <>
            <line
              x1={drawing.xAt(activeIndex)}
              x2={drawing.xAt(activeIndex)}
              y1={drawing.padT}
              y2={drawing.height - drawing.padB}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1={drawing.padL}
              x2={drawing.width - drawing.padR}
              y1={drawing.yAt(compareOn ? (drawn[activeIndex].close / (drawn[0]?.close || 1)) * 100 : drawn[activeIndex].close)}
              y2={drawing.yAt(compareOn ? (drawn[activeIndex].close / (drawn[0]?.close || 1)) * 100 : drawn[activeIndex].close)}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          </>
        )}
      </svg>
    </div>
  );
}
