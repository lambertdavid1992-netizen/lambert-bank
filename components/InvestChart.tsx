"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  fill?: boolean;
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

export default function InvestChart({ candles, label, range, style, studies, selectedAt, compare, compareOn, onSelect, onHover, onZoom, fill = false }: Props) {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [endOffset, setEndOffset] = useState(0);
  const [marks, setMarks] = useState<number[]>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ x: 0, offset: 0, moved: false });
  const [size, setSize] = useState({ width: 420, height: 300 });
  const full = style === "heikin" ? heikinAshi(candles) : candles;
  const fitted = Math.max(24, Math.round(size.width / 8));
  const windowSize = full.length > 28 ? Math.min(full.length, fitted, Math.max(24, full.length - 8)) : full.length;
  const start = Math.max(0, full.length - windowSize - endOffset);
  const drawn = full.slice(start, Math.max(start + 1, full.length - endOffset));

  useEffect(() => {
    setEndOffset(0);
    setMarks([]);
  }, [range, label]);

  useLayoutEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => {
      const width = Math.max(280, Math.round(node.clientWidth));
      const height = fill
        ? Math.max(160, Math.round(node.clientHeight))
        : Math.round(Math.max(260, Math.min(460, width * 0.5)));
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [drawn.length, fill]);

  const drawing = useMemo(() => {
    if (drawn.length < 2) return null;
    const width = size.width;
    const height = studies.includes("volume") ? size.height + 40 : size.height;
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
  }, [drawn, studies, compareOn, compare, size]);

  if (!drawing) {
    return (
      <div ref={wrapRef} className={`flex items-center justify-center rounded-lg bg-slate-50 text-xs font-semibold text-gray-500 ${fill ? "h-full min-h-0 overflow-hidden" : "h-72"}`}>
        Chart history is still loading.
      </div>
    );
  }

  const ticks = Math.max(
    size.width < 420 ? 3 : size.width < 720 ? 4 : size.width < 1000 ? 5 : 7,
    size.height < 240 ? 3 : size.height < 400 ? 5 : size.height < 620 ? 7 : 9,
  );
  const timeSlots = size.width < 420 ? 3 : size.width < 720 ? 4 : size.width < 1000 ? 6 : 8;
  const timeMarks = Array.from({ length: Math.min(timeSlots, drawn.length) }, (_, index) =>
    Math.round((index * (drawn.length - 1)) / Math.max(1, Math.min(timeSlots, drawn.length) - 1)),
  );
  const plotBottom = drawing.height - drawing.padB;
  const hoverX = pointer?.x ?? null;
  const hoverY = pointer?.y ?? null;
  const priceY = hoverY == null ? null : Math.max(drawing.padT, Math.min(plotBottom, hoverY));
  const hoverPrice =
    priceY == null ? null : drawing.min + (1 - (priceY - drawing.padT) / drawing.plotH) * drawing.span;
  const hoverIndex =
    hoverX == null
      ? drawn.findIndex((candle) => candle.at === selectedAt)
      : Math.max(0, Math.min(drawn.length - 1, Math.floor(((hoverX - drawing.padL) / drawing.plotW) * drawn.length)));
  const active = hoverIndex >= 0 ? drawn[hoverIndex] : drawn[drawn.length - 1] || null;
  const priceLabel = hoverPrice == null ? "" : compareOn ? hoverPrice.toFixed(2) : formatSpot(hoverPrice);

  const readPointer = (event: { currentTarget: SVGSVGElement; clientX: number; clientY: number }) => {
    const svg = event.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  };

  return (
    <div ref={wrapRef} className={`select-none ${fill ? "h-full min-h-0 overflow-hidden" : ""}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${drawing.width} ${drawing.height}`}
        className="block w-full cursor-crosshair touch-none select-none rounded-lg bg-[#0f1419] active:cursor-crosshair"
        style={{ userSelect: "none", WebkitUserSelect: "none", height: drawing.height }}
        role="img"
        aria-label={`${label} ${style} chart`}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          window.getSelection()?.removeAllRanges();
          if (event.button === 2) return;
          setPointer(readPointer(event));
          dragRef.current = { x: event.clientX, offset: endOffset, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (event.button === 2) {
            setMarks((current) => current.slice(0, -1));
            return;
          }
          if (dragRef.current.moved) return;
          if (active) onSelect?.(active);
          const next = readPointer(event);
          const plotBottom = drawing.height - drawing.padB;
          if (next.y < drawing.padT || next.y > plotBottom || next.x < drawing.padL || next.x > drawing.width - drawing.padR) return;
          const hit = marks.findIndex((price) => Math.abs(drawing.yAt(price) - next.y) <= 8);
          if (hit >= 0) {
            setMarks((current) => current.filter((_, index) => index !== hit));
            return;
          }
          if (marks.length >= 3) return;
          const price = drawing.min + (1 - (next.y - drawing.padT) / drawing.plotH) * drawing.span;
          setMarks((current) => (current.length >= 3 ? current : [...current, price]));
        }}
        onPointerLeave={() => {
          setPointer(null);
          onHover?.(null);
        }}
        onPointerMove={(event) => {
          const next = readPointer(event);
          setPointer(next);
          const ratio = (next.x - drawing.padL) / drawing.plotW;
          const index = Math.max(0, Math.min(drawn.length - 1, Math.floor(ratio * drawn.length)));
          onHover?.(drawn[index] || null);
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          event.preventDefault();
          window.getSelection()?.removeAllRanges();
          const delta = event.clientX - dragRef.current.x;
          if (Math.abs(delta) > 4) dragRef.current.moved = true;
          const shift = Math.round(delta / Math.max(drawing.candleW, 6));
          const maxOffset = Math.max(0, full.length - windowSize);
          setEndOffset(Math.max(0, Math.min(maxOffset, dragRef.current.offset + shift)));
        }}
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
        {timeMarks.map((index, mark) => (
          <g key={`t-${index}`}>
            <line
              x1={drawing.xAt(index)}
              x2={drawing.xAt(index)}
              y1={drawing.padT}
              y2={drawing.height - drawing.padB}
              stroke="#243040"
              strokeWidth="1"
            />
            <text
              x={mark === 0 ? drawing.padL : mark === timeMarks.length - 1 ? drawing.width - drawing.padR : drawing.xAt(index)}
              y={drawing.height - 12}
              textAnchor={mark === 0 ? "start" : mark === timeMarks.length - 1 ? "end" : "middle"}
              fill="#f3f4f6"
              fontSize="13"
              fontWeight="700"
            >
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

        {marks.map((price, index) => {
          const y = drawing.yAt(price);
          if (y < drawing.padT || y > drawing.height - drawing.padB) return null;
          const colors = ["#f8fafc", "#7dd3fc", "#f5c542"];
          return (
            <g key={`mark-${index}-${price}`}>
              <line
                x1={drawing.padL}
                x2={drawing.width - drawing.padR}
                y1={y}
                y2={y}
                stroke={colors[index] || "#f8fafc"}
                strokeWidth="1.6"
              />
              <text x={drawing.width - drawing.padR} y={y - 4} textAnchor="end" fill={colors[index] || "#f8fafc"} fontSize="11" fontWeight="700">
                {compareOn ? price.toFixed(2) : formatSpot(price)}
              </text>
            </g>
          );
        })}

        {hoverX != null && hoverY != null && hoverPrice != null && (
          <>
            <line
              x1={hoverX}
              x2={hoverX}
              y1={0}
              y2={drawing.height}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1={0}
              x2={drawing.width}
              y1={hoverY}
              y2={hoverY}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <rect x={2} y={(priceY ?? hoverY) - 11} width={drawing.padL - 6} height={22} rx={4} fill="#e7b833" />
            <text x={drawing.padL - 8} y={(priceY ?? hoverY) + 4} textAnchor="end" fill="#111827" fontSize="12" fontWeight="800">
              {priceLabel}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}
