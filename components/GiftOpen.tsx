"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { createPortal } from "react-dom";
import { Emoji } from "@/components/Emoji";
import GiftMark from "@/components/GiftMark";
import { playGiftSoundFile, stopGiftSound } from "@/lib/giftSounds";
import { formatMoney } from "@/lib/money";
import { GIFTS } from "@/lib/socialUpgrade";

type GiftInfo = { id: string; cents: number; name: string };

const OPENED_KEY = "deez-gifts-opened";
const MIN_SHOW_MS = 2800;
const BOX_OPEN_MS = 900;

const rand = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const hashOf = (text: string) => {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h % 9973) + 1;
};

function giftIndex(id: string) {
  const index = GIFTS.findIndex((gift) => gift.id === id);
  return index < 0 ? 0 : index;
}

// Bigger gifts get more fireworks: six tiers across the gift list.
function tierOf(index: number) {
  return Math.min(5, Math.floor((index / Math.max(1, GIFTS.length - 1)) * 6));
}

function paletteOf(index: number) {
  const hue = (index * 47) % 360;
  const colors = [`hsl(${hue} 95% 62%)`, `hsl(${(hue + 40) % 360} 95% 66%)`, `hsl(${(hue + 320) % 360} 90% 70%)`, "#ffffff"];
  if (tierOf(index) >= 4) colors.push("#fde68a", "#fbbf24");
  return colors;
}

function readOpened(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(OPENED_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function markOpened(id: string) {
  const list = readOpened().filter((item) => item !== id);
  list.push(id);
  localStorage.setItem(OPENED_KEY, JSON.stringify(list.slice(-500)));
}

type Firework = { x: number; y: number; at: number; colors: string[]; sparks: number; spread: number };

function fireworksFor(index: number, seed: number): Firework[] {
  const tier = tierOf(index);
  const palette = paletteOf(index);
  return Array.from({ length: 4 + tier * 2 }).map((_, i) => ({
    x: 12 + rand(i, seed) * 76,
    y: 12 + rand(i, seed + 1) * 42,
    at: 1.05 + i * (2.6 / (4 + tier * 2)) + rand(i, seed + 2) * 0.25,
    colors: [palette[i % palette.length], palette[(i + 1) % palette.length], "#ffffff"],
    sparks: 18 + tier * 3,
    spread: 14 + rand(i, seed + 3) * 10 + tier * 1.5,
  }));
}

const KEYFRAMES = `
@keyframes gf-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes gf-shake { 0%,100% { transform: rotate(0) } 15% { transform: rotate(-12deg) scale(1.05) } 30% { transform: rotate(12deg) } 45% { transform: rotate(-10deg) scale(1.1) } 60% { transform: rotate(10deg) } 75% { transform: rotate(-6deg) scale(1.15) } }
@keyframes gf-burst-box { 0% { transform: scale(1); opacity: 1 } 100% { transform: scale(2.4); opacity: 0; filter: blur(6px) brightness(2.5) } }
@keyframes gf-flash { 0% { opacity: 0; transform: translate(-50%,-50%) scale(.2) } 30% { opacity: 1 } 100% { opacity: 0; transform: translate(-50%,-50%) scale(3) } }
@keyframes gf-reveal { 0% { transform: scale(0) rotate(-30deg) } 60% { transform: scale(1.25) rotate(8deg) } 80% { transform: scale(.95) rotate(-3deg) } 100% { transform: none } }
@keyframes gf-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
@keyframes gf-rocket { 0% { transform: translate(-50%, 0); opacity: 1 } 100% { transform: translate(-50%, var(--rise)); opacity: 1 } }
@keyframes gf-spark { 0% { transform: translate(-50%,-50%) scale(1); opacity: 1 } 70% { opacity: 1 } 100% { transform: translate(-50%,-50%) translate(var(--dx), calc(var(--dy) + 6vmin)) scale(.3); opacity: 0 } }
@keyframes gf-text { 0% { opacity: 0; transform: translateY(14px) } 100% { opacity: 1; transform: none } }
@keyframes gf-wiggle { 0%,80%,100% { transform: rotate(0) } 84% { transform: rotate(-10deg) } 88% { transform: rotate(10deg) } 92% { transform: rotate(-6deg) } 96% { transform: rotate(6deg) } }
`;

function Fireworks({ fireworks }: { fireworks: Firework[] }) {
  return (
    <>
      {fireworks.map((fw, i) => (
        <div key={i}>
          <span
            style={{
              position: "absolute",
              left: `${fw.x}%`,
              bottom: 0,
              width: 4,
              height: 14,
              borderRadius: 4,
              background: `linear-gradient(${fw.colors[0]}, transparent)`,
              boxShadow: `0 0 8px ${fw.colors[0]}`,
              ["--rise" as string]: `-${100 - fw.y}vh`,
              animation: `gf-rocket .55s ease-out ${(fw.at - 0.55).toFixed(2)}s both, gf-fade .01s linear ${fw.at.toFixed(2)}s reverse forwards`,
            }}
          />
          {Array.from({ length: fw.sparks }).map((_, s) => {
            const angle = (s / fw.sparks) * Math.PI * 2 + rand(s, i) * 0.3;
            const distance = fw.spread * (0.75 + rand(s, i + 9) * 0.35);
            const color = fw.colors[s % fw.colors.length];
            return (
              <span
                key={s}
                style={{
                  position: "absolute",
                  left: `${fw.x}%`,
                  top: `${fw.y}%`,
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: color,
                  boxShadow: `0 0 6px ${color}, 0 0 14px ${color}`,
                  ["--dx" as string]: `${Math.cos(angle) * distance}vmin`,
                  ["--dy" as string]: `${Math.sin(angle) * distance}vmin`,
                  animation: `gf-spark ${(1.1 + rand(s, i + 4) * 0.5).toFixed(2)}s cubic-bezier(.15,.8,.3,1) ${fw.at.toFixed(2)}s both`,
                }}
              />
            );
          })}
        </div>
      ))}
    </>
  );
}

function GiftCelebration({ gift, seed, heading, onDone }: { gift: GiftInfo; seed: number; heading: string; onDone: () => void }) {
  const index = giftIndex(gift.id);
  const mark = GIFTS[index]?.mark || "🎁";
  const palette = paletteOf(index);
  const [fireworks] = useState(() => fireworksFor(index, seed));
  const doneRef = useRef(onDone);
  const closedRef = useRef(false);

  useEffect(() => {
    doneRef.current = onDone;
  });

  const close = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    stopGiftSound();
    doneRef.current();
  };

  useEffect(() => {
    closedRef.current = false;
    let cancelled = false;
    let autoTimer = 0;
    // Gift SFX starts with the box burst; celebration waits for the clip (or tap).
    void playGiftSoundFile(gift.id, BOX_OPEN_MS).then((durationMs) => {
      if (cancelled || closedRef.current) return;
      const wait = Math.max(MIN_SHOW_MS, BOX_OPEN_MS + durationMs + 200);
      autoTimer = window.setTimeout(() => close(), wait);
    });
    return () => {
      cancelled = true;
      if (autoTimer) window.clearTimeout(autoTimer);
      stopGiftSound();
    };
  }, [gift.id, index, fireworks]);

  return createPortal(
    <div
      role="dialog"
      aria-label={`${gift.name} gift`}
      onClick={(event) => {
        event.stopPropagation();
        close();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      className="fixed inset-0 z-[2000] cursor-pointer overflow-hidden select-none"
      style={{ background: `radial-gradient(circle at 50% 45%, ${palette[0]}33 0%, rgba(0,0,0,.35) 70%)`, animation: "gf-fade .3s ease-out both" }}
    >
      <style>{KEYFRAMES}</style>
      <Fireworks fireworks={fireworks} />

      <div className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2" style={{ width: "min(55vw, 260px)", height: "min(55vw, 260px)" }}>
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ animation: "gf-shake .9s ease-in-out both, gf-burst-box .25s ease-out .9s forwards" }}
        >
          <Emoji emoji="🎁" className="h-[70%] w-[70%]" />
        </div>
        <span
          className="absolute left-1/2 top-1/2 h-full w-full rounded-full"
          style={{ background: `radial-gradient(circle, #fff 0%, ${palette[0]} 35%, transparent 70%)`, animation: "gf-flash .7s ease-out .9s both" }}
        />
        <div className="absolute inset-0 flex items-center justify-center" style={{ animation: "gf-reveal .8s cubic-bezier(.2,.8,.3,1) 1s both" }}>
          <div className="h-[85%] w-[85%]" style={{ animation: "gf-float 2.4s ease-in-out 1.8s infinite", filter: `drop-shadow(0 0 18px ${palette[0]}) drop-shadow(0 0 40px ${palette[1]})` }}>
            <GiftMark mark={mark} className="h-full w-full" animated alt={gift.name} />
          </div>
        </div>
      </div>

      <div className="absolute inset-x-0 flex flex-col items-center px-4 text-center" style={{ top: "calc(45% + min(27vw, 130px) + 20px)", animation: "gf-text .6s ease-out 1.4s both" }}>
        <p className="text-[11px] font-black uppercase tracking-[0.35em] text-white sm:text-xs" style={{ textShadow: "0 1px 6px rgba(0,0,0,.8)" }}>
          {heading}
        </p>
        <p className="mt-1 text-4xl font-black uppercase tracking-wide text-white sm:text-6xl" style={{ textShadow: `0 0 14px ${palette[0]}, 0 2px 8px rgba(0,0,0,.7)` }}>
          {gift.name}
        </p>
        <p className="font-digital mt-1 text-base text-white sm:text-lg" style={{ textShadow: "0 1px 6px rgba(0,0,0,.8)" }}>
          {formatMoney(gift.cents)}
        </p>
        <p className="mt-4 text-[10px] font-semibold uppercase tracking-widest text-white/80" style={{ textShadow: "0 1px 4px rgba(0,0,0,.8)" }}>
          Tap to continue
        </p>
      </div>
    </div>,
    document.body
  );
}

const BONUS_COLORS = ["#4ade80", "#fbbf24", "#fde68a", "#ffffff"];

/** A shorter gift-style celebration for a claimed pet bonus. The credit sound plays separately. */
export function BonusCelebration({ title, cents, onDone }: { title: string; cents: number; onDone: () => void }) {
  const [fireworks] = useState<Firework[]>(() => {
    const seed = 1 + Math.floor(Math.random() * 9000);
    return Array.from({ length: 5 }).map((_, i) => ({
      x: 12 + rand(i, seed) * 76,
      y: 12 + rand(i, seed + 1) * 36,
      at: 0.55 + i * 0.22,
      colors: [BONUS_COLORS[i % 3], BONUS_COLORS[(i + 1) % 3], "#ffffff"],
      sparks: 20,
      spread: 14 + rand(i, seed + 3) * 8,
    }));
  });
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => doneRef.current(), 2600);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") doneRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-label={`${title} bonus claimed`}
      onClick={onDone}
      className="fixed inset-0 z-[100002] cursor-pointer overflow-hidden select-none"
      style={{ background: "radial-gradient(circle at 50% 45%, rgba(12,60,30,.82) 0%, rgba(0,0,0,.8) 70%)", animation: "gf-fade .25s ease-out both" }}
    >
      <style>{KEYFRAMES}</style>
      <Fireworks fireworks={fireworks} />
      <div className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2" style={{ width: "min(45vw, 200px)", height: "min(45vw, 200px)" }}>
        <span className="absolute left-1/2 top-1/2 h-full w-full rounded-full" style={{ background: "radial-gradient(circle, #fff 0%, #4ade80 35%, transparent 70%)", animation: "gf-flash .7s ease-out both" }} />
        <div className="absolute inset-0 flex items-center justify-center" style={{ animation: "gf-reveal .7s cubic-bezier(.2,.8,.3,1) .05s both" }}>
          <div className="h-[85%] w-[85%]" style={{ animation: "gf-float 2s ease-in-out .8s infinite", filter: "drop-shadow(0 0 18px #4ade80) drop-shadow(0 0 36px #fbbf24)" }}>
            <Emoji emoji="💰" className="h-full w-full" />
          </div>
        </div>
      </div>
      <span className="chat-credit-float font-digital pointer-events-none absolute left-1/2 whitespace-nowrap text-lg font-black text-[#4ade80]" style={{ top: "calc(45% - min(22vw, 100px) - 24px)", textShadow: "0 1px 6px rgba(0,0,0,.9)" }}>+{formatMoney(cents)}</span>
      <div className="absolute inset-x-0 flex flex-col items-center px-4 text-center" style={{ top: "calc(45% + min(22vw, 100px) + 16px)", animation: "gf-text .5s ease-out .3s both" }}>
        <p className="text-[11px] font-black uppercase tracking-[0.35em] text-white sm:text-xs" style={{ textShadow: "0 1px 6px rgba(0,0,0,.8)" }}>Bonus claimed</p>
        <p className="mt-1 text-3xl font-black uppercase tracking-wide text-white sm:text-5xl" style={{ textShadow: "0 0 14px #4ade80, 0 2px 8px rgba(0,0,0,.7)" }}>{title}</p>
        <p className="font-digital mt-2 text-xl font-black text-[#4ade80] sm:text-2xl" style={{ textShadow: "0 1px 6px rgba(0,0,0,.9)" }}>+{formatMoney(cents)}</p>
      </div>
    </div>,
    document.body
  );
}

// Only the recipient can open a gift and collect it once; after that the recipient can replay it.
export function GiftBubble({
  gift,
  messageId,
  isMe,
  sender,
  recipient,
  onOpen,
  onCelebrated,
}: {
  gift: GiftInfo & { opened?: boolean };
  messageId: string;
  isMe: boolean;
  sender: string;
  recipient: string;
  onOpen?: () => Promise<boolean>;
  onCelebrated?: () => void;
}) {
  const [openedHere, setOpenedHere] = useState(() => typeof window !== "undefined" && readOpened().includes(messageId));
  const [playing, setPlaying] = useState(false);
  const [opening, setOpening] = useState(false);
  const mark = GIFTS[giftIndex(gift.id)]?.mark || "🎁";
  const opened = gift.opened || (!isMe && openedHere);
  const card = "block rounded-2xl border border-amber-300 bg-white px-3 py-2 text-center text-xs text-gray-900 md:px-2.5 md:py-1.5";

  const open = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (opened || opening) return;
    setOpening(true);
    const ok = onOpen ? await onOpen() : true;
    setOpening(false);
    if (!ok) return;
    markOpened(messageId);
    setOpenedHere(true);
    // Credit float must fire with the balance update, not after the celebration ends.
    onCelebrated?.();
    setPlaying(true);
  };

  // Replay is animation only: no onOpen and no credit float.
  const replay = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (isMe || !opened || playing) return;
    setPlaying(true);
  };

  return (
    <>
      {opened ? (
        <div className={card}>
          <GiftMark mark={mark} className="mx-auto h-16 w-16 md:h-14 md:w-14" animated alt={gift.name} />
          <p className="mt-1 font-black">{gift.name}</p>
          <p className="mt-0.5 text-[10px]">
            {isMe ? `You credited ${atName(recipient)} ${formatMoney(gift.cents)}.` : `${atName(sender)} credited you ${formatMoney(gift.cents)}.`}
          </p>
          {!isMe && (
            <button
              type="button"
              onClick={replay}
              title="Replay this gift"
              aria-label={`Replay ${gift.name} gift`}
              className="mt-1 cursor-pointer rounded-full border border-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 transition hover:bg-amber-50"
            >
              ▶ Replay
            </button>
          )}
        </div>
      ) : isMe ? (
        <div className={card}>
          <span className="mx-auto block h-16 w-16 md:h-14 md:w-14">
            <Emoji emoji="🎁" className="h-full w-full" />
          </span>
          <p className="mt-1 font-black">{gift.name} sent</p>
          <p className="mt-0.5 text-[10px]">
            {formatMoney(gift.cents)} reaches <Handle name={recipient} /> when they open it.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={open}
          disabled={opening}
          title="Open your gift"
          className={`${card} cursor-pointer transition hover:bg-amber-50 disabled:cursor-wait disabled:opacity-70`}
        >
          <span className="mx-auto block h-16 w-16 md:h-14 md:w-14" style={{ animation: "gf-wiggle 2.2s ease-in-out infinite" } as CSSProperties}>
            <Emoji emoji="🎁" className="h-full w-full" />
          </span>
          <p className="mt-1 font-black">Gift from <Handle name={sender} /></p>
          <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">Tap to open</p>
          <style>{KEYFRAMES}</style>
        </button>
      )}
      {playing && (
        <GiftCelebration
          gift={gift}
          seed={hashOf(messageId)}
          heading={`${atName(sender)} sent you`}
          onDone={() => setPlaying(false)}
        />
      )}
    </>
  );
}
