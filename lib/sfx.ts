// One player is started inside the click, and every later effect plays through that.

let ac: AudioContext | null = null;
let keeper: OscillatorNode | null = null;
const clips: HTMLAudioElement[] = [];
let clipCursor = 0;
const decoded = new Map<string, AudioBuffer>();
const decoding = new Map<string, Promise<AudioBuffer | null>>();

function context() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ac || ac.state === "closed") ac = new Ctor();
  return ac;
}

function ensureClips() {
  while (clips.length < 4) {
    const audio = document.createElement("audio");
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    audio.style.display = "none";
    document.body.appendChild(audio);
    clips.push(audio);
  }
}

export function armSounds() {
  const ctx = context();
  if (!ctx) return;
  // A quiet tone started inside the click keeps the player from suspending
  // the moment the click ends. Later effects use this same player.
  if (!keeper) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.00001;
      osc.frequency.value = 1;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      keeper = osc;
    } catch {
      keeper = null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume();
  if (typeof document === "undefined") return;
  ensureClips();
  for (const audio of clips) {
    if (audio.getAttribute("data-armed") === "1") continue;
    if (!audio.paused && !audio.ended && audio.currentTime > 0) continue;
    audio.volume = 0;
    audio.src = "/money/sfx/coin-credit.mp3";
    void audio.play().then(() => {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        /* not loaded yet */
      }
      audio.volume = 0.95;
      audio.setAttribute("data-armed", "1");
    }).catch(() => undefined);
  }
}

if (typeof window !== "undefined") {
  const onGesture = () => {
    armSounds();
  };
  window.addEventListener("pointerdown", onGesture, true);
  window.addEventListener("keydown", onGesture, true);
  window.addEventListener("touchstart", onGesture, true);
}

export function runningContext() {
  const ctx = context();
  if (ctx && ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function takeClip() {
  ensureClips();
  for (let i = 0; i < clips.length; i += 1) {
    const audio = clips[(clipCursor + i) % clips.length];
    if (audio.paused || audio.ended) {
      clipCursor = (clipCursor + i + 1) % clips.length;
      return audio;
    }
  }
  const audio = clips[clipCursor % clips.length];
  clipCursor = (clipCursor + 1) % clips.length;
  try {
    audio.pause();
  } catch {
    /* ignore */
  }
  return audio;
}

function loadBuffer(url: string, ctx: AudioContext) {
  const hit = decoded.get(url);
  if (hit) return Promise.resolve(hit);
  let job = decoding.get(url);
  if (!job) {
    job = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error("sfx");
        return res.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes.slice(0)))
      .then((buffer) => {
        decoded.set(url, buffer);
        return buffer;
      })
      .catch(() => {
        decoding.delete(url);
        return null;
      });
    decoding.set(url, job);
  }
  return job;
}

export type Playing = { ok: boolean; stop: () => void };

function silentPlay(): Playing {
  return { ok: false, stop: () => undefined };
}

function playElement(url: string, volume: number, rate: number, maxMs: number | undefined, onEnded: (() => void) | undefined): Promise<Playing> {
  try {
    const audio = takeClip();
    audio.pause();
    audio.src = url;
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.playbackRate = rate;
    try {
      audio.preservesPitch = false;
    } catch {
      /* Edge rejects this on some builds */
    }
    try {
      audio.currentTime = 0;
    } catch {
      /* src may not be loaded yet */
    }
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      onEnded?.();
    };
    audio.onended = stop;
    if (maxMs) window.setTimeout(stop, maxMs);
    return audio.play().then(() => ({ ok: true, stop })).catch(() => silentPlay());
  } catch {
    return Promise.resolve(silentPlay());
  }
}

export function preloadEffect(url: string) {
  const ctx = context();
  if (!ctx) return;
  void loadBuffer(url, ctx);
}

function startBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  rate: number,
  maxMs: number | undefined,
  onEnded: (() => void) | undefined
): Playing {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(gain).connect(ctx.destination);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      src.stop();
    } catch {
      /* already ended */
    }
    onEnded?.();
  };
  src.onended = stop;
  src.start();
  if (maxMs) window.setTimeout(stop, maxMs);
  return { ok: true, stop };
}

export function playEffect(
  url: string,
  options?: { volume?: number; rate?: number; maxMs?: number; onEnded?: () => void }
): Promise<Playing> {
  const volume = options?.volume ?? 0.95;
  const rate = options?.rate ?? 1;
  const maxMs = options?.maxMs;
  const onEnded = options?.onEnded;
  armSounds();
  const ctx = context();
  if (!ctx) return playElement(url, volume, rate, maxMs, onEnded);
  const cached = decoded.get(url);
  if (cached && ctx.state === "running") return Promise.resolve(startBuffer(ctx, cached, volume, rate, maxMs, onEnded));
  const ready = ctx.state === "suspended" ? ctx.resume().then(() => ctx).catch(() => ctx) : Promise.resolve(ctx);
  return ready.then(() => loadBuffer(url, ctx)).then((buffer) => {
    if (!buffer || ctx.state !== "running") return playElement(url, volume, rate, maxMs, onEnded);
    return startBuffer(ctx, buffer, volume, rate, maxMs, onEnded);
  });
}

function tone(ctx: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

// Same chime Chrome plays: coin, then a chord that rises one semitone per gem.
export function playGemChime(level: number) {
  armSounds();
  const ctx = context();
  if (!ctx || ctx.state !== "running") return false;
  try {
    const rank = Math.max(0, level);
    const t = ctx.currentTime + 0.05;
    tone(ctx, 988, t, 0.08, "square", 0.06);
    tone(ctx, 1319, t + 0.08, 0.4, "square", 0.06);
    const root = 523.25 * Math.pow(2, rank / 12);
    [1, 1.26, 1.5, 2].forEach((ratio, i) => {
      tone(ctx, root * ratio, t + 0.4 + i * 0.09, 1.3, "sine", 0.12);
      tone(ctx, root * ratio * 2, t + 0.4 + i * 0.09, 0.6, "triangle", 0.025);
    });
    for (let i = 0; i < 5 + rank * 2; i += 1) {
      tone(ctx, 1700 + ((i * 373) % 1500), t + 0.85 + i * 0.065 + (i % 3) * 0.02, 0.12, "square", 0.02);
    }
    tone(ctx, root * 4, t + 0.85, 1.8, "sine", 0.035);
    return true;
  } catch {
    return false;
  }
}
