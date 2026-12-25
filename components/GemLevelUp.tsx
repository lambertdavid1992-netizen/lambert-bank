"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { gemCutout } from "@/lib/gemCutout";
import { GEM_GRADIENTS, MONEY_RANKS, moneyGemSrc, moneyRankFor, type MoneyRank } from "@/lib/moneyRanks";
import { resolveTimeRank, timeRankName } from "@/components/ProfileRanks";
import { GEM_PHRASES, loadTimeBadges, type TimeBadge } from "@/components/ProfileRanks";
import { membershipSeconds, useSessionTimer } from "@/components/SessionTimerProvider";
import { playEffect, playGemChime } from "@/lib/sfx";

type Shape = "petal" | "shard" | "coin" | "heart" | "bubble" | "star" | "leaf" | "gear" | "sand" | "drop";
type Motion = "burst" | "fall" | "rise" | "orbit";
type GemFx = {
  enter: string;
  inner?: string;
  aura: string;
  extra: "rays" | "prism" | "rings" | "nebula" | "none";
  rayColor?: string;
  particles: { motion: Motion; shape: Shape; colors: string[]; count: number };
};

// Each gem's entrance and themed effects follow the shape of its badge image.
const GEM_FX: Record<MoneyRank["name"], GemFx> = {
  Rosanite: { enter: "gl-grow", aura: "#f9a8d4", extra: "none", particles: { motion: "fall", shape: "petal", colors: ["#f9a8d4", "#fbcfe8", "#ec4899"], count: 28 } },
  Onyx: { enter: "gl-drop", aura: "#a1a1aa", extra: "rings", rayColor: "#e4e4e7", particles: { motion: "burst", shape: "shard", colors: ["#18181b", "#d4d4d8", "#71717a"], count: 26 } },
  Amethyst: { enter: "gl-pop-shake", aura: "#a78bfa", extra: "none", particles: { motion: "burst", shape: "shard", colors: ["#7c3aed", "#a78bfa", "#ddd6fe"], count: 32 } },
  Topaz: { enter: "gl-spin-y", aura: "#fbbf24", extra: "rays", rayColor: "#fcd34d", particles: { motion: "burst", shape: "star", colors: ["#f59e0b", "#fde68a", "#fbbf24"], count: 30 } },
  Opal: { enter: "gl-drip", inner: "gl-iris 3s linear infinite", aura: "#c4b5fd", extra: "rings", rayColor: "#f0abfc", particles: { motion: "rise", shape: "bubble", colors: ["#f9a8d4", "#7dd3fc", "#86efac", "#fde68a", "#c4b5fd"], count: 26 } },
  Sapphire: { enter: "gl-surface", aura: "#3b82f6", extra: "rings", rayColor: "#93c5fd", particles: { motion: "rise", shape: "bubble", colors: ["#60a5fa", "#bfdbfe", "#1d4ed8"], count: 28 } },
  Emerald: { enter: "gl-flip-x", aura: "#34d399", extra: "none", particles: { motion: "orbit", shape: "leaf", colors: ["#10b981", "#6ee7b7", "#047857"], count: 26 } },
  Ruby: { enter: "gl-pop", inner: "gl-heartbeat 1.1s ease-in-out 1s infinite", aura: "#ef4444", extra: "none", particles: { motion: "rise", shape: "heart", colors: ["#e8231c", "#ff5a45", "#ff8f7d"], count: 24 } },
  Tanzanite: { enter: "gl-spin-z", aura: "#8b5cf6", extra: "nebula", particles: { motion: "orbit", shape: "star", colors: ["#c0bdf7", "#7270d6", "#ffffff"], count: 30 } },
  Diamond: { enter: "gl-flash", inner: "gl-glint 1.6s ease-in-out infinite", aura: "#e0f2fe", extra: "prism", particles: { motion: "burst", shape: "star", colors: ["#ffffff", "#bae6fd", "#f0abfc", "#fde68a"], count: 40 } },
  Jade: { enter: "gl-hatch", aura: "#4ade80", extra: "rays", rayColor: "#fde68a", particles: { motion: "fall", shape: "coin", colors: ["#fbbf24"], count: 34 } },
};

// Time ranks, keyed by badge image, follow the same idea: the entrance and particles echo the badge artwork.
const BADGE_FX: Record<string, GemFx> = {
  "time-waster.png": { enter: "gl-drip", aura: "#fde68a", extra: "none", particles: { motion: "fall", shape: "drop", colors: ["#fef3c7", "#e5e7eb", "#fbbf24"], count: 28 } },
  "clock-novice.png": { enter: "gl-pop", inner: "gl-tick 1s ease-in-out 1s infinite", aura: "#f59e0b", extra: "rings", rayColor: "#fcd34d", particles: { motion: "burst", shape: "star", colors: ["#f59e0b", "#fde68a", "#ffffff"], count: 28 } },
  "hourglass-apprentice.png": { enter: "gl-flip-x", aura: "#fbbf24", extra: "none", particles: { motion: "fall", shape: "sand", colors: ["#fbbf24", "#fde68a", "#d97706"], count: 70 } },
  "timeline-sergeant.png": { enter: "gl-dash", aura: "#facc15", extra: "rays", rayColor: "#fde047", particles: { motion: "burst", shape: "shard", colors: ["#facc15", "#9ca3af", "#fef08a"], count: 30 } },
  "temporal-veteran.png": { enter: "gl-drop", aura: "#eab308", extra: "rings", rayColor: "#d4d4d8", particles: { motion: "burst", shape: "gear", colors: ["#eab308", "#a1a1aa", "#fde68a"], count: 22 } },
  "minute-master.png": { enter: "gl-spin-y", aura: "#60a5fa", extra: "rings", rayColor: "#fbbf24", particles: { motion: "orbit", shape: "gear", colors: ["#fbbf24", "#93c5fd", "#fde68a"], count: 24 } },
  "chronographer.png": { enter: "gl-spin-z", aura: "#fbbf24", extra: "nebula", particles: { motion: "orbit", shape: "star", colors: ["#fde68a", "#ffffff", "#fbbf24"], count: 30 } },
  "time-titan.png": { enter: "gl-flash", inner: "gl-glint 1.6s ease-in-out infinite", aura: "#3b82f6", extra: "rays", rayColor: "#93c5fd", particles: { motion: "burst", shape: "star", colors: ["#60a5fa", "#fde68a", "#ffffff"], count: 40 } },
  "eon-warden.png": { enter: "gl-hatch", aura: "#f59e0b", extra: "rays", rayColor: "#fde68a", particles: { motion: "orbit", shape: "gear", colors: ["#f59e0b", "#fde68a", "#b45309"], count: 28 } },
  "grand-timekeeper.png": { enter: "gl-surface", inner: "gl-glint 1.6s ease-in-out infinite", aura: "#6366f1", extra: "nebula", particles: { motion: "fall", shape: "sand", colors: ["#fbbf24", "#fde68a", "#ffffff"], count: 80 } },
};

const TIME_GRADIENT = "linear-gradient(135deg, #fef3c7 0%, #fbbf24 35%, #fffbeb 55%, #d97706 80%, #fde68a 100%)";

const rand = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

let audio: AudioContext | null = null;
function audioContext() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audio ??= new Ctor();
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

// Coin pickup, then a gem chime that climbs a semitone per level, then a coin shower that grows with the level.
let gemBusy = false;

function playGemFile(level: number) {
  if (gemBusy) return Promise.resolve(false);
  const rank = Math.max(0, Math.min(MONEY_RANKS.length - 1, level));
  gemBusy = true;
  const release = () => {
    gemBusy = false;
  };
  let chimed = false;
  try {
    chimed = playGemChime(rank);
  } catch {
    chimed = false;
  }
  if (chimed) {
    window.setTimeout(release, 3200);
    return Promise.resolve(true);
  }
  return playEffect(`/sfx/gem-${rank}.wav`, { volume: 0.95, maxMs: 3200 }).then((played) => {
    if (played.ok) window.setTimeout(release, 3200);
    else release();
    return played.ok;
  });
}

let gongPromise: Promise<AudioBuffer | null> | null = null;

function preloadGong() {
  const ac = audioContext();
  if (!ac || gongPromise) return gongPromise;
  gongPromise = fetch("/sfx/clock-gong.mp3")
    .then((res) => {
      if (!res.ok) throw new Error("gong");
      return res.arrayBuffer();
    })
    .then((bytes) => ac.decodeAudioData(bytes))
    .catch(() => null);
  return gongPromise;
}

let gongBusy = false;
let gongAudible = false;
const gongWaiters: Array<() => void> = [];

function afterGong(waiter: () => void) {
  if (!gongBusy) waiter();
  else gongWaiters.push(waiter);
}

function holdGong() {
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    gongBusy = false;
    gongAudible = false;
    const waiters = gongWaiters.splice(0);
    for (const waiter of waiters) waiter();
  };
  return release;
}

/** Real clock gong — pitch rises from low (first rank) to baseline at Grand Timekeeper. One copy at a time, so focusing the tab cannot stack a second strike on the first. */
async function playBadgeSound(level: number, maxLevel: number, shouldStart: () => boolean = () => true, waitMs = 1500) {
  if (gongBusy) return false;
  gongBusy = true;
  const release = holdGong();
  const top = Math.max(1, maxLevel);
  const rate = 0.72 + Math.min(1, Math.max(0, level / top)) * 0.28;
  const ac = audioContext();
  if (!ac) {
    release();
    return shouldStart() ? playGongFile(rate) : false;
  }
  try {
    const buffer = await preloadGong();
    if (!buffer) gongPromise = null;
    if (ac.state !== "running") {
      await Promise.race([
        ac.resume().catch(() => undefined),
        new Promise((resolve) => window.setTimeout(resolve, waitMs)),
      ]);
    }
    if (!shouldStart()) {
      release();
      return false;
    }
    if (buffer && ac.state === "running") {
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.onended = release;
      window.setTimeout(release, Math.ceil((buffer.duration / rate) * 1000) + 400);
      const gain = ac.createGain();
      gain.gain.value = 0.95;
      src.connect(gain).connect(ac.destination);
      gongAudible = true;
      src.start();
      return true;
    }
    release();
    return playGongFile(rate);
  } catch {
    release();
    return playGongFile(rate);
  }
}

function playGongFile(rate: number) {
  if (gongBusy) return Promise.resolve(false);
  gongBusy = true;
  const release = holdGong();
  const backup = window.setTimeout(release, 8000);
  return playEffect("/sfx/clock-gong.mp3", {
    volume: 0.95,
    rate,
    maxMs: 8000,
    onEnded: () => {
      window.clearTimeout(backup);
      release();
    },
  }).then((played) => {
    if (!played.ok) {
      window.clearTimeout(backup);
      release();
      return false;
    }
    gongAudible = true;
    return true;
  });
}

function shapeStyle(shape: Shape, color: string, size: number): CSSProperties {
  switch (shape) {
    case "petal":
      return { width: size * 1.4, height: size, background: color, borderRadius: "50% 0 50% 0" };
    case "shard":
      return { width: size * 0.6, height: size * 1.6, background: color, clipPath: "polygon(50% 0, 100% 30%, 50% 100%, 0 30%)" };
    case "coin":
      return { width: size * 1.6, height: size * 1.6, borderRadius: "50%", background: "radial-gradient(circle at 35% 30%, #fff7d6, #fbbf24 45%, #b45309)", border: "2px solid #a16207", boxShadow: "0 0 8px rgba(251,191,36,.8)" };
    case "bubble":
      return { width: size * 1.3, height: size * 1.3, borderRadius: "50%", border: `2px solid ${color}`, background: "radial-gradient(circle at 30% 30%, rgba(255,255,255,.9), transparent 45%)" };
    case "leaf":
      return { width: size * 0.8, height: size * 1.4, background: color, borderRadius: "0 100% 0 100%" };
    case "sand":
      return { width: size * 0.35, height: size * 0.35, borderRadius: "50%", background: color, boxShadow: `0 0 4px ${color}` };
    case "drop":
      return { width: size * 0.7, height: size * 1.1, background: color, borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%", boxShadow: "inset -2px -3px 0 rgba(0,0,0,.12)" };
    case "gear":
      return { color, fontSize: size * 1.9, lineHeight: 1, textShadow: `0 0 8px ${color}` };
    case "heart":
    case "star":
      return { color, fontSize: size * 1.6, lineHeight: 1, textShadow: `0 0 8px ${color}` };
  }
}

const GLYPHS: Partial<Record<Shape, string>> = { heart: "♥", star: "✦", gear: "⚙\uFE0E" };

function Particles({ fx, seed, repeat }: { fx: GemFx; seed: number; repeat: boolean }) {
  const { motion, shape, colors, count } = fx.particles;
  return (
    <>
      {Array.from({ length: count }).map((_, i) => {
        const angle = rand(i, seed) * Math.PI * 2;
        const distance = 30 + rand(i, seed + 1) * 45;
        const size = 8 + rand(i, seed + 2) * 12;
        const style: CSSProperties & Record<string, string | number> = {
          ...shapeStyle(shape, colors[i % colors.length], size),
          position: "absolute",
          "--dx": `${Math.cos(angle) * distance}vmin`,
          "--dy": `${Math.sin(angle) * distance}vmin`,
          "--rot": `${Math.round(rand(i, seed + 3) * 720 - 360)}deg`,
          "--a": `${Math.round(rand(i, seed + 4) * 360)}deg`,
          "--r": `${22 + rand(i, seed + 5) * 22}vmin`,
          "--sway": `${Math.round(rand(i, seed + 6) * 30 - 15)}vw`,
          animationDelay: `${(0.3 + rand(i, seed + 7) * (motion === "burst" ? 0.5 : 3)).toFixed(2)}s`,
          animationDuration: `${(motion === "burst" ? 1.4 : 2.6) + rand(i, seed + 8) * 1.6}s`,
          animationIterationCount: repeat ? "infinite" : 1,
          animationFillMode: "both",
          animationTimingFunction: motion === "fall" || motion === "rise" ? "linear" : "cubic-bezier(.2,.8,.3,1)",
        };
        if (motion === "burst" || motion === "orbit") Object.assign(style, { left: "50%", top: "42%", animationName: motion === "burst" ? "gl-burst" : "gl-orbit" });
        if (motion === "fall") Object.assign(style, { left: `${rand(i, seed + 9) * 100}%`, top: "-6vh", animationName: "gl-fall" });
        if (motion === "rise") Object.assign(style, { left: `${rand(i, seed + 9) * 100}%`, bottom: "-6vh", animationName: "gl-rise" });
        return (
          <span key={i} style={style}>
            {GLYPHS[shape] ?? null}
          </span>
        );
      })}
    </>
  );
}

function Sparkles({ aura }: { aura: string }) {
  return (
    <>
      {Array.from({ length: 22 }).map((_, i) => {
        const angle = (i / 22) * Math.PI * 2 + rand(i, 41) * 0.4;
        const distance = 16 + rand(i, 42) * 18;
        const color = i % 3 === 0 ? aura : "#ffffff";
        return (
          <span
            key={i}
            style={{
              position: "absolute",
              left: "50%",
              top: "42%",
              color,
              fontSize: `${12 + rand(i, 43) * 16}px`,
              lineHeight: 1,
              textShadow: `0 0 6px ${color}, 0 0 14px ${aura}`,
              animation: `gl-sparkle ${(1.1 + rand(i, 44) * 0.9).toFixed(2)}s ease-out ${(0.6 + rand(i, 45) * 1.4).toFixed(2)}s infinite both`,
              ["--dx" as string]: `${Math.cos(angle) * distance}vmin`,
              ["--dy" as string]: `${Math.sin(angle) * distance}vmin`,
            }}
          >
            ✦
          </span>
        );
      })}
    </>
  );
}

function Extra({ fx }: { fx: GemFx }) {
  const centred: CSSProperties = { position: "absolute", left: "50%", top: "42%", transform: "translate(-50%,-50%)" };
  if (fx.extra === "rays" || fx.extra === "prism") {
    const background =
      fx.extra === "prism"
        ? "repeating-conic-gradient(#f0abfc 0 3deg, transparent 3deg 10deg, #7dd3fc 10deg 13deg, transparent 13deg 20deg, #fde68a 20deg 23deg, transparent 23deg 30deg)"
        : `repeating-conic-gradient(${fx.rayColor} 0 6deg, transparent 6deg 18deg)`;
    return (
      <div
        style={{
          ...centred,
          width: "160vmax",
          height: "160vmax",
          background,
          opacity: 0.45,
          maskImage: "radial-gradient(circle, black 0, transparent 45%)",
          WebkitMaskImage: "radial-gradient(circle, black 0, transparent 45%)",
          animation: "gl-rays 14s linear infinite, gl-fade-in .8s ease-out both",
        }}
      />
    );
  }
  if (fx.extra === "rings") {
    return (
      <>
        {[0, 0.8, 1.6].map((delay) => (
          <div
            key={delay}
            style={{ ...centred, width: "min(62vw, 300px)", height: "min(62vw, 300px)", borderRadius: "50%", border: `3px solid ${fx.rayColor}`, animation: `gl-ring 2.4s ease-out ${delay + 0.6}s infinite both` }}
          />
        ))}
      </>
    );
  }
  if (fx.extra === "nebula") {
    return (
      <>
        <div style={{ ...centred, width: "90vmin", height: "60vmin", borderRadius: "50%", background: "radial-gradient(circle, rgba(139,92,246,.55), transparent 65%)", filter: "blur(20px)", animation: "gl-nebula 6s ease-in-out infinite" }} />
        <div style={{ ...centred, width: "60vmin", height: "90vmin", borderRadius: "50%", background: "radial-gradient(circle, rgba(96,165,250,.4), transparent 65%)", filter: "blur(24px)", animation: "gl-nebula 7s ease-in-out infinite reverse" }} />
      </>
    );
  }
  return null;
}

const KEYFRAMES = `
@keyframes gl-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes gl-text { 0% { opacity: 0; transform: translateY(16px) scale(.9) } 100% { opacity: 1; transform: none } }
@keyframes gl-turn { from { transform: rotateY(0) } to { transform: rotateY(360deg) } }
@keyframes gl-rays { from { transform: translate(-50%,-50%) rotate(0) } to { transform: translate(-50%,-50%) rotate(360deg) } }
@keyframes gl-ring { 0% { transform: translate(-50%,-50%) scale(.6); opacity: .9 } 100% { transform: translate(-50%,-50%) scale(2.6); opacity: 0 } }
@keyframes gl-nebula { 0%,100% { transform: translate(-50%,-50%) rotate(0) scale(1) } 50% { transform: translate(-50%,-50%) rotate(40deg) scale(1.15) } }
@keyframes gl-burst { 0% { transform: translate(-50%,-50%) scale(.2); opacity: 0 } 10% { opacity: 1 } 100% { transform: translate(-50%,-50%) translate(var(--dx),var(--dy)) rotate(var(--rot)) scale(1); opacity: 0 } }
@keyframes gl-orbit { 0% { transform: translate(-50%,-50%) rotate(var(--a)) translateX(calc(var(--r) * .4)) scale(.2); opacity: 0 } 20% { opacity: 1 } 100% { transform: translate(-50%,-50%) rotate(calc(var(--a) + 360deg)) translateX(var(--r)) scale(1); opacity: 0 } }
@keyframes gl-fall { 0% { transform: translate(0,0) rotate(0); opacity: 0 } 8% { opacity: 1 } 100% { transform: translate(var(--sway),115vh) rotate(var(--rot)); opacity: 1 } }
@keyframes gl-rise { 0% { transform: translate(0,0) rotate(0); opacity: 0 } 10% { opacity: .95 } 100% { transform: translate(var(--sway),-115vh) rotate(calc(var(--rot) / 6)); opacity: 0 } }
@keyframes gl-sparkle { 0% { transform: translate(-50%,-50%) scale(0) rotate(0); opacity: 0 } 30% { transform: translate(-50%,-50%) translate(calc(var(--dx) * .55),calc(var(--dy) * .55)) scale(1.1) rotate(90deg); opacity: 1 } 100% { transform: translate(-50%,-50%) translate(var(--dx),var(--dy)) scale(0) rotate(200deg); opacity: 0 } }
@keyframes gl-grow { 0% { transform: scale(.6,0); transform-origin: 50% 100%; opacity: 0 } 60% { transform: scale(1,1.15); transform-origin: 50% 100%; opacity: 1 } 80% { transform: scale(1,.95) } 100% { transform: none } }
@keyframes gl-drop { 0% { transform: translateY(-70vh) } 55% { transform: translateY(0) scale(1.12,.85) } 70% { transform: translateY(-8vh) } 85% { transform: translateY(0) scale(1.05,.95) } 93% { transform: translateY(-2vh) } 100% { transform: none } }
@keyframes gl-pop-shake { 0% { transform: scale(0) } 45% { transform: scale(1.25) } 58% { transform: rotate(-9deg) } 70% { transform: rotate(9deg) } 82% { transform: rotate(-4deg) } 100% { transform: none } }
@keyframes gl-spin-y { 0% { transform: rotateY(0) scale(.1) } 100% { transform: rotateY(1080deg) scale(1) } }
@keyframes gl-drip { 0% { transform: translateY(-70vh) scale(.7,1.3) } 60% { transform: translateY(0) scale(1.25,.75) } 80% { transform: scale(.92,1.08) } 100% { transform: none } }
@keyframes gl-surface { 0% { transform: translateY(45vh); opacity: 0 } 60% { transform: translateY(-4vh); opacity: 1 } 80% { transform: translateY(2vh) } 100% { transform: none } }
@keyframes gl-flip-x { 0% { transform: rotateX(900deg) scale(.2) } 100% { transform: rotateX(0) scale(1) } }
@keyframes gl-pop { 0% { transform: scale(0) } 60% { transform: scale(1.3) } 100% { transform: none } }
@keyframes gl-spin-z { 0% { transform: rotate(-720deg) scale(0) } 100% { transform: none } }
@keyframes gl-flash { 0% { transform: scale(2.6); opacity: 0; filter: blur(14px) brightness(3) } 100% { transform: none; opacity: 1; filter: none } }
@keyframes gl-hatch { 0% { transform: scale(.4) } 15% { transform: scale(1) rotate(-14deg) } 30% { transform: rotate(14deg) } 45% { transform: rotate(-10deg) } 60% { transform: rotate(10deg) } 74% { transform: rotate(-4deg) } 86% { transform: scale(1.3) } 100% { transform: none } }
@keyframes gl-heartbeat { 0%,100% { transform: scale(1) } 15% { transform: scale(1.14) } 30% { transform: scale(1) } 45% { transform: scale(1.09) } }
@keyframes gl-iris { from { filter: hue-rotate(0) saturate(1.3) } to { filter: hue-rotate(360deg) saturate(1.3) } }
@keyframes gl-glint { 0%,100% { filter: brightness(1) } 50% { filter: brightness(1.25) drop-shadow(0 0 12px #fff) } }
@keyframes gl-tick { 0%,100% { transform: rotate(-4deg) } 50% { transform: rotate(4deg) } }
@keyframes gl-dash { 0% { transform: translateX(-90vw) skewX(-20deg) } 60% { transform: translateX(5vw) skewX(10deg) } 80% { transform: translateX(-1.5vw) skewX(-3deg) } 100% { transform: none } }
`;

type CelebrationProps = {
  label: string;
  name: string;
  detail: string;
  phrase?: string | null;
  gradient: string;
  fx: GemFx;
  src: string;
  seed: number;
  play: () => void;
  onDone: () => void;
  onShown?: () => void;
};

function Celebration({ label, name, detail, phrase, fx, src, seed, play, onDone, onShown }: CelebrationProps) {
  const playRef = useRef(play);
  const onShownRef = useRef(onShown);
  const onDoneRef = useRef(onDone);
  const closed = useRef(false);
  const finish = () => {
    if (closed.current) return;
    closed.current = true;
    onDoneRef.current();
  };
  const [looping, setLooping] = useState(() => document.visibilityState !== "visible");
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    playRef.current = play;
    onShownRef.current = onShown;
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    let shown = false;
    let playedHidden = false;
    let playedVisible = false;
    const looking = () => document.visibilityState === "visible";
    let heardWhileVisible = looking();
    const playNow = (slot: "hidden" | "visible") => {
      const ac = audioContext();
      const start = () => {
        if (slot === "hidden") {
          if (playedHidden || looking()) return;
          if (ac && ac.state !== "running") return;
          playedHidden = true;
        } else {
          if (playedVisible) return;
          if (ac && ac.state !== "running") return;
          playedVisible = true;
        }
        playRef.current();
      };
      if (ac && ac.state !== "running") {
        void ac.resume().then(start).catch(start);
        return;
      }
      start();
    };
    // Once right away, including while minimized. If that was silenced, play again when the page is actually open.
    playNow(looking() ? "visible" : "hidden");
    const seen = () => {
      if (!looking()) return;
      if (!heardWhileVisible) {
        heardWhileVisible = true;
        setCycle((n) => n + 1);
        playNow("visible");
      }
      if (shown) return;
      shown = true;
      setLooping(false);
      onShownRef.current?.();
    };
    const onGesture = () => {
      if (looking()) playNow("visible");
    };
    seen();
    const kick = window.setInterval(() => {
      if (looking()) playNow("visible");
    }, 400);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("focus", seen);
    window.addEventListener("pageshow", seen);
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      window.clearInterval(kick);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("focus", seen);
      window.removeEventListener("pageshow", seen);
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, []);

  useEffect(() => {
    const close = () => finish();
    window.addEventListener("pointerup", close);
    return () => window.removeEventListener("pointerup", close);
  }, [onDone]);

  return (
    <div
      role="dialog"
      aria-label={`${name} ${label.toLowerCase()}`}
      onPointerUp={finish}
      onClick={finish}
      className="fixed inset-0 z-[2000] cursor-pointer overflow-hidden select-none"
      style={{ background: `radial-gradient(circle at 50% 42%, ${fx.aura}66 0%, rgba(0,0,0,.88) 62%)`, opacity: 1 }}
    >
      <style>{KEYFRAMES}</style>
      <div className="pointer-events-none">
      <Extra key={`extra-${cycle}`} fx={fx} />
      <Particles key={`particles-${cycle}`} fx={fx} seed={seed} repeat={looping} />
      </div>

      <div
        className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2"
        style={{ width: "min(62vw, 300px)", height: "min(62vw, 300px)", perspective: "900px" }}
      >
        <div
          className="absolute -inset-[15%] rounded-full"
          style={{ background: `radial-gradient(circle, ${fx.aura}aa 0%, ${fx.aura}44 40%, transparent 68%)`, opacity: 1 }}
        />
        <div className="absolute inset-0 flex items-center justify-center" style={{ opacity: 1, transform: "none" }}>
          <div
            className="flex h-[82%] w-[82%] items-center justify-center"
            style={{ opacity: 1, animation: "gl-turn 3.4s linear infinite", transformStyle: "preserve-3d", filter: `drop-shadow(0 0 14px ${fx.aura}) drop-shadow(0 0 36px ${fx.aura}99)` }}
          >
            <img src={src} alt={name} className="h-full w-full object-contain" style={{ opacity: 1, animation: fx.inner }} draggable={false} />
          </div>
        </div>
      </div>

      <div className="pointer-events-none">
      <Sparkles aura={fx.aura} />
      </div>

      <div className="pointer-events-none absolute inset-x-0 flex flex-col items-center px-4 text-center" style={{ top: "calc(42% + min(31vw, 150px) + 28px)", opacity: 1 }}>
        <p className="text-[11px] font-black uppercase tracking-[0.35em] text-white/80 sm:text-xs">{label}</p>
        <p
          className="mt-1 text-4xl font-black uppercase tracking-wide text-white sm:text-6xl"
          style={{ textShadow: `0 0 16px ${fx.aura}` }}
        >
          {name}
        </p>
        <p className="font-digital mt-1 text-base text-white sm:text-lg">{detail}</p>
        {phrase && <p className="mt-1 max-w-sm text-xs italic text-white/70 sm:text-sm">&ldquo;{phrase}&rdquo;</p>}
        <p className="mt-4 text-[10px] font-semibold uppercase tracking-widest text-white/50">Tap to continue</p>
      </div>
    </div>
  );
}

const gemSrc = (rank: MoneyRank) => moneyGemSrc(rank.name);

const levelOf = (cents: number) => MONEY_RANKS.findIndex((rank) => rank.name === moneyRankFor(cents)?.name);

const badgeSrc = (badge: TimeBadge) => `/badges/time/${badge.file_name}`;

const pluralDays = (days: number) => `${days.toLocaleString("en-AU")} ${days === 1 ? "day" : "days"}`;

type Reached = { id: number; kind: "gem" | "time"; level: number };

function rememberLevel(key: string, level: number) {
  try {
    localStorage.setItem(key, String(level));
  } catch {
    /* ignore */
  }
}

function readLevel(key: string) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const stored = Number(raw);
    return Number.isFinite(stored) ? stored : null;
  } catch {
    return null;
  }
}

function forgetTimeRank(key: string) {
  try {
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}-closed`);
    localStorage.removeItem(`${key}-dismissed`);
  } catch {
    /* ignore */
  }
}

// Queues one celebration per level climbed. A brand-new browser records the current level without replaying history.
// Falling back (a gem you spent below) is remembered too, so earning that gem again celebrates it.
// The new level is stored as soon as it is reached, so a refresh or another login does not play it again.
function queueClimb(key: string, next: number, kind: Reached["kind"], noted: { current: number | null }, push: (items: Reached[]) => void, retreat: boolean) {
  if (noted.current === null) {
    const raw = localStorage.getItem(key);
    const stored = raw === null ? null : Number(raw);
    // A missing or negative level is a browser that has not recorded this account yet.
    // Save the level it already has and stay quiet. A later rise is the only thing that celebrates.
    if (stored === null || !Number.isFinite(stored) || stored < 0) {
      noted.current = next;
      rememberLevel(key, next);
      return 0;
    }
    noted.current = stored;
  }
  const prev = noted.current;
  if (!Number.isFinite(prev)) return 0;
  if (next < prev) {
    if (retreat) {
      noted.current = next;
      rememberLevel(key, next);
    }
    return 0;
  }
  if (next === prev) return 0;
  noted.current = next;
  // Remember the level now, so a refresh or a new login does not play these ranks again.
  rememberLevel(key, next);
  push(Array.from({ length: next - prev }, (_, i) => ({ id: Date.now() + Math.random() + i, kind, level: prev + 1 + i })));
  return next - prev;
}

export default function GemLevelUp({ supabase, username }: { supabase: any; username: string }) {
  const [queue, setQueue] = useState<Reached[]>([]);
  const [themeNote, setThemeNote] = useState(false);
  const themeNotePending = useRef(false);
  const gemNoted = useRef<number | null>(null);
  const timeNoted = useRef<number | null>(null);
  const [cutouts, setCutouts] = useState<Record<string, string>>({});
  const [badges, setBadges] = useState<TimeBadge[]>([]);
  const [serverSeconds, setServerSeconds] = useState<number | null>(null);
  const gemSettled = useRef(false);
  const timeHold = useRef(true);

  useEffect(() => {
    gemNoted.current = null;
    timeNoted.current = null;
    gemSettled.current = false;
    timeHold.current = true;
    setServerSeconds(null);
  }, [username]);
  const { accumulatedMs, clockReady } = useSessionTimer();

  useEffect(() => {
    let alive = true;
    loadTimeBadges(supabase).then((list) => {
      if (!alive) return;
      setBadges(list);
      if (new URLSearchParams(window.location.search).get("ranks") === "preview") {
        setQueue((current) => [...current, ...list.map((_, level) => ({ id: Date.now() + Math.random() + level, kind: "time" as const, level }))]);
      }
    });
    return () => {
      alive = false;
    };
  }, [supabase]);

  useEffect(() => {
    if (!username || !clockReady || badges.length === 0 || serverSeconds === null || timeHold.current) return;
    const localSeconds = Math.floor(accumulatedMs / 1000);
    // The session clock ticks from zero before the account's saved time arrives.
    // Rank from the saved time until that clock catches up, or a new device replays every rank.
    const seconds = localSeconds + 2 >= serverSeconds ? Math.max(serverSeconds, localSeconds) : serverSeconds;
    const next = resolveTimeRank(badges, seconds).index;
    const key = `deez-time-level-${username.toLowerCase()}`;
    // Reset All / Reset clears the server clock. The click only forgets the celebration in that browser,
    // so another browser (Edge) still thinks this rank was already shown and stays silent.
    if (serverSeconds !== null) {
      const remembered = timeNoted.current ?? readLevel(key);
      if (remembered !== null && next < remembered) {
        forgetTimeRank(key);
        timeNoted.current = next;
      }
    }
    // The first saved time of this visit is where they already are. Logging in, or opening the site on a new device, does not replay ranks.
    if (timeNoted.current === null) {
      timeNoted.current = next;
      rememberLevel(key, next);
      return;
    }
    queueClimb(key, next, "time", timeNoted, (items) => setQueue((current) => [...current, ...items]), false);
  }, [accumulatedMs, badges, clockReady, serverSeconds, username]);

  useEffect(() => {
    const unlock = () => {
      void audioContext()?.resume();
      void preloadGong();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!username || !clockReady) return;
    let stopped = false;
    const key = `deez-gem-level-${username.toLowerCase()}`;

    const noteGem = (cents: number) => {
      const level = levelOf(cents);
      if (!gemSettled.current) {
        gemSettled.current = true;
        // First balance of this visit, including a brand-new device. Record it and stay quiet.
        // Only a gem reached after this point celebrates.
        gemNoted.current = level;
        rememberLevel(key, level);
        return;
      }
      const before = gemNoted.current;
      const climbed = queueClimb(key, level, "gem", gemNoted, (items) => setQueue((current) => [...current, ...items]), true);
      if (climbed > 0) themeNotePending.current = true;
      // Spending below a gem drops that celebration, including one still waiting on screen.
      if (before !== null && level < before) {
        setQueue((current) => current.filter((item) => item.kind !== "gem" || item.level <= level));
        themeNotePending.current = false;
      }
    };
    const seen = (cents: number) => {
      window.dispatchEvent(new CustomEvent("deez-balance-sync", { detail: cents }));
      noteGem(cents);
    };
    // A live balance can arrive before the profile row. It must not become the level we remember.
    let liveSeq = 0;
    const seenLive = (cents: number) => {
      liveSeq += 1;
      window.dispatchEvent(new CustomEvent("deez-balance-sync", { detail: cents }));
      if (!gemSettled.current) return;
      noteGem(cents);
    };
    const onBalance = (event: Event) => {
      if (!gemSettled.current) return;
      const cents = Number((event as CustomEvent<number>).detail);
      if (!Number.isFinite(cents)) return;
      liveSeq += 1;
      noteGem(cents);
    };
    let profileTimeReady = false;
    const seenSeconds = (seconds: unknown, fromProfile = false) => {
      const value = Number(seconds);
      if (seconds === null || seconds === undefined || !Number.isFinite(value)) return;
      if (!fromProfile && !profileTimeReady) return;
      if (fromProfile) profileTimeReady = true;
      setServerSeconds(Math.max(0, value));
    };

    let request = 0;
    const load = async () => {
      const ticket = ++request;
      const startedLive = liveSeq;
      const { data } = await supabase
        .from("profiles")
        .select("balance_cents, accumulated_session_seconds, membership_started_at, membership_bonus_seconds")
        .ilike("username", username)
        .maybeSingle();
      if (stopped || ticket !== request || !data) return;
      // A spend or live wallet update that landed while this read was in flight is newer than the row we just got.
      const staleBalance = gemSettled.current && liveSeq !== startedLive;
      const polled = data.balance_cents == null || data.balance_cents === "" ? null : Number(data.balance_cents);
      if (!staleBalance && polled != null && Number.isFinite(polled)) seen(polled);
      const membership = membershipSeconds(data.membership_started_at, Number(data.membership_bonus_seconds) || 0);
      const saved = Number(data.accumulated_session_seconds) || 0;
      timeHold.current = false;
      seenSeconds(Math.max(membership, saved), true);
    };

    if (new URLSearchParams(window.location.search).get("gems") === "preview") {
      setQueue((current) => [...current, ...MONEY_RANKS.map((_, level) => ({ id: Date.now() + Math.random() + level, kind: "gem" as const, level }))]);
    }

    load();
    const channel = supabase
      .channel(`gem-level-${username}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `username=eq.${username}` },
        (payload: { new: { balance_cents?: number | string; accumulated_session_seconds?: number | string } }) => {
          const rawCents = payload.new?.balance_cents;
          const cents = typeof rawCents === "number" ? rawCents : typeof rawCents === "string" && rawCents.trim() !== "" ? Number(rawCents) : NaN;
          if (Number.isFinite(cents)) seenLive(cents);
          seenSeconds(payload.new?.accumulated_session_seconds);
        }
      )
      .subscribe();
    window.addEventListener("deez-paid", load);
    window.addEventListener("deez-balance", onBalance);
    const onVisible = () => {
      void audioContext()?.resume();
      void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    const watch = window.setInterval(() => void load(), 4000);
    return () => {
      stopped = true;
      window.clearInterval(watch);
      window.removeEventListener("deez-paid", load);
      window.removeEventListener("deez-balance", onBalance);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [clockReady, supabase, username]);

  const current = queue[0];
  const gem = current?.kind === "gem" ? MONEY_RANKS[current.level] : null;
  const badge = current?.kind === "time" ? badges[current.level] : null;
  const currentSrc = gem ? gemSrc(gem) : badge ? badgeSrc(badge) : null;
  const timeGongId = current?.kind === "time" ? current.id : null;
  const timeGongLevel = current?.kind === "time" ? current.level : 0;
  const gemChimeId = current?.kind === "gem" ? current.id : null;
  const gemChimeLevel = current?.kind === "gem" ? current.level : 0;

  // Gong as soon as the rank is reached, including while minimized or on another tab, then once more when this tab is opened. The second strike waits until the first has finished so they do not echo.
  useEffect(() => {
    if (timeGongId === null) return;
    let cancelled = false;
    let hereFlight = false;
    let playedHere = false;
    let visitQueued = false;
    const looking = () => document.visibilityState === "visible";
    const top = Math.max(1, badges.length - 1);
    const rate = 0.72 + Math.min(1, timeGongLevel / top) * 0.28;
    const playVisit = () => {
      if (cancelled || playedHere || hereFlight || visitQueued) return;
      const go = () => {
        visitQueued = false;
        if (cancelled || playedHere) return;
        hereFlight = true;
        void playGongFile(rate).then((ok) => {
          hereFlight = false;
          if (ok) playedHere = true;
        });
      };
      if (gongBusy) {
        visitQueued = true;
        afterGong(go);
        return;
      }
      go();
    };
    if (looking()) {
      hereFlight = true;
      void playGongFile(rate).then((ok) => {
        hereFlight = false;
        if (ok) playedHere = true;
        else if (looking()) playVisit();
      });
    } else {
      void playGongFile(rate).then((ok) => {
        if (cancelled) return;
        if (looking() && !ok) playVisit();
      });
    }
    const onLook = () => {
      if (looking()) playVisit();
    };
    const onGesture = () => {
      if (looking()) playVisit();
    };
    document.addEventListener("visibilitychange", onLook);
    window.addEventListener("focus", onLook);
    window.addEventListener("pageshow", onLook);
    window.addEventListener("pointerdown", onGesture);
    const ac = audioContext();
    ac?.addEventListener("statechange", onLook);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onLook);
      window.removeEventListener("focus", onLook);
      window.removeEventListener("pageshow", onLook);
      window.removeEventListener("pointerdown", onGesture);
      ac?.removeEventListener("statechange", onLook);
    };
  }, [timeGongId, timeGongLevel, badges.length]);

  // Gem chime uses a wav file, same as the clock gong, so Edge plays it without a running AudioContext.
  // Rosanite is level 0; each later gem is one semitone higher, through Jade.
  useEffect(() => {
    if (gemChimeId === null) return;
    let cancelled = false;
    let hereFlight = false;
    let playedHere = false;
    const looking = () => document.visibilityState === "visible";
    const playVisit = () => {
      if (cancelled || playedHere || hereFlight || gemBusy) return;
      hereFlight = true;
      void playGemFile(gemChimeLevel).then((ok) => {
        hereFlight = false;
        if (ok) playedHere = true;
      });
    };
    if (looking()) {
      hereFlight = true;
      void playGemFile(gemChimeLevel).then((ok) => {
        hereFlight = false;
        if (ok) playedHere = true;
        else if (looking()) playVisit();
      });
    } else {
      void playGemFile(gemChimeLevel).then((ok) => {
        if (cancelled) return;
        if (looking() && !ok) playVisit();
      });
    }
    const kick = window.setInterval(() => {
      if (looking() && !playedHere) playVisit();
    }, 400);
    const onLook = () => {
      if (looking()) playVisit();
    };
    document.addEventListener("visibilitychange", onLook);
    window.addEventListener("focus", onLook);
    window.addEventListener("pageshow", onLook);
    window.addEventListener("pointerdown", onLook);
    return () => {
      cancelled = true;
      window.clearInterval(kick);
      document.removeEventListener("visibilitychange", onLook);
      window.removeEventListener("focus", onLook);
      window.removeEventListener("pageshow", onLook);
      window.removeEventListener("pointerdown", onLook);
    };
  }, [gemChimeId, gemChimeLevel]);

  useEffect(() => {
    if (!currentSrc || cutouts[currentSrc]) return;
    if (currentSrc.includes("/badges/money/")) {
      setCutouts((map) => ({ ...map, [currentSrc]: currentSrc }));
      return;
    }
    let alive = true;
    gemCutout(currentSrc).then((url) => {
      if (alive) setCutouts((map) => ({ ...map, [currentSrc]: url }));
    });
    return () => {
      alive = false;
    };
  }, [currentSrc, cutouts]);

  const next = () => setQueue((list) => list.slice(1));
  useEffect(() => {
    if (queue.length > 0 || !themeNotePending.current) return;
    themeNotePending.current = false;
    setThemeNote(true);
  }, [queue.length]);
  if (typeof document === "undefined") return null;
  const picture = currentSrc ? cutouts[currentSrc] || currentSrc : null;
  if (!current || !currentSrc || !picture) {
    return themeNote
      ? createPortal(
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
            <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close" onClick={() => setThemeNote(false)} />
            <div className="relative w-full max-w-xs overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
              <div className="bg-black px-4 py-3 text-sm font-bold text-white">New theme unlocked!</div>
              <div className="h-1 bg-brand" />
              <div className="space-y-3 p-4">
                <p className="text-xs leading-relaxed text-gray-700">
                  You have acquired a new gem level. Open{" "}
                  <span className="inline-flex items-center gap-0.5 whitespace-nowrap align-middle">
                    settings
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Settings" role="img">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065Z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    </svg>
                  </span>{" "}
                  to change the site theme. Every gem level achieved unlocks a new theme colour.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setThemeNote(false);
                    window.dispatchEvent(new Event("deez-open-settings"));
                  }}
                  className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900"
                >
                  OK
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;
  }
  const level = current.level;
  return createPortal(
    gem ? (
      <Celebration
        key={current.id}
        label="New gem level reached"
        name={gem.name}
        detail={gem.amount}
        phrase={GEM_PHRASES[gem.name]}
        gradient={GEM_GRADIENTS[gem.name] ?? `linear-gradient(135deg, ${gem.ring}, ${gem.facet}, ${gem.ring})`}
        fx={GEM_FX[gem.name]}
        src={picture}
        seed={level * 7 + 1}
        play={() => {
          /* The chime starts when the gem is reached, including while this picture is still loading. */
        }}
        onShown={() => rememberLevel(`deez-gem-level-${username.toLowerCase()}`, level)}
        onDone={next}
      />
    ) : (
      <Celebration
        key={current.id}
        label="New time rank reached"
        name={timeRankName(level, badge!.title)}
        detail={level === 0 ? "1 minute active" : `${pluralDays(badge!.min_days)} active`}
        phrase={badge!.quirky_phrase}
        gradient={TIME_GRADIENT}
        fx={BADGE_FX[badge!.file_name] ?? BADGE_FX["clock-novice.png"]}
        src={picture}
        seed={level * 11 + 100}
        play={() => {
          /* The gong is started when the rank is reached, including while this picture is still loading. */
        }}
        onShown={() => rememberLevel(`deez-time-level-${username.toLowerCase()}`, level)}
        onDone={() => {
          rememberLevel(`deez-time-level-${username.toLowerCase()}-dismissed`, level);
          next();
        }}
      />
    ),
    document.body
  );
}
