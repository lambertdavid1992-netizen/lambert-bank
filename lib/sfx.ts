// One player is started inside the click, and every later effect plays through that.

let ac: AudioContext | null = null;
let keeper: OscillatorNode | null = null;
const clips: HTMLAudioElement[] = [];
let clipCursor = 0;
const decoded = new Map<string, AudioBuffer>();
const decoding = new Map<string, Promise<AudioBuffer | null>>();
// iPhone Safari ignores HTML audio volume, so the unlock clip must be silent and muted.
const SILENT_CLIP = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA";
let htmlArming = 0;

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
  if (typeof document === "undefined" || htmlArming) return;
  ensureClips();
  const pending = clips.filter((audio) => audio.getAttribute("data-armed") !== "1");
  if (!pending.length) return;
  const ticket = Date.now();
  htmlArming = ticket;
  let left = pending.length;
  const finish = () => {
    left -= 1;
    if (left <= 0 && htmlArming === ticket) htmlArming = 0;
  };
  // A tap fires touchstart and pointerdown together. Unlock once, and never with the coin clip.
  window.setTimeout(() => {
    if (htmlArming === ticket) htmlArming = 0;
  }, 1500);
  for (const audio of pending) {
    audio.muted = true;
    audio.volume = 0;
    audio.src = SILENT_CLIP;
    void audio.play().then(() => {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        /* not loaded yet */
      }
      audio.muted = false;
      audio.volume = 0.95;
      audio.setAttribute("data-armed", "1");
      finish();
    }).catch(() => {
      audio.muted = false;
      finish();
    });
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

export type Playing = { ok: boolean; stop: () => void; pause: () => void; resume: (at?: number) => void };

function silentPlay(): Playing {
  return { ok: false, stop: () => undefined, pause: () => undefined, resume: () => undefined };
}

function soundOffset(offset: number | (() => number) | undefined) {
  const value = typeof offset === "function" ? offset() : offset ?? 0;
  return Math.max(0, value);
}

function playElement(url: string, volume: number, rate: number, maxMs: number | undefined, onEnded: (() => void) | undefined, offset: number | (() => number) | undefined): Promise<Playing> {
  if (!soundAllowed()) return Promise.resolve(silentPlay());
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
    const startAt = soundOffset(offset);
    try {
      audio.currentTime = startAt;
    } catch {
      /* src may not be loaded yet */
    }
    let stopped = false;
    let paused = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      paused = false;
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      onEnded?.();
    };
    const pause = () => {
      if (stopped || paused) return;
      paused = true;
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
    };
    const resume = (at?: number) => {
      if (stopped || !paused) return;
      paused = false;
      if (at != null) {
        try {
          audio.currentTime = Math.max(0, at);
        } catch {
          /* ignore */
        }
      }
      void audio.play().catch(() => {});
    };
    audio.onended = stop;
    if (maxMs) window.setTimeout(stop, maxMs);
    return audio.play().then(() => ({ ok: true, stop, pause, resume })).catch(() => silentPlay());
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
  onEnded: (() => void) | undefined,
  startOffset = 0
): Playing {
  const gain = ctx.createGain();
  gain.gain.value = volume;
  gain.connect(ctx.destination);
  let node = ctx.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = rate;
  node.connect(gain);
  let stopped = false;
  let paused = false;
  let startedAt = ctx.currentTime;
  let offset = Math.min(Math.max(0, startOffset), Math.max(0, buffer.duration - 0.01));
  const halt = () => {
    node.onended = null;
    try {
      node.stop();
    } catch {
      /* already ended */
    }
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    paused = false;
    halt();
    onEnded?.();
  };
  const pause = () => {
    if (stopped || paused) return;
    paused = true;
    offset += Math.max(0, ctx.currentTime - startedAt) * rate;
    halt();
  };
  const resume = (at?: number) => {
    if (stopped || !paused) return;
    paused = false;
    if (at != null) offset = Math.max(0, at);
    const next = ctx.createBufferSource();
    next.buffer = buffer;
    next.playbackRate.value = rate;
    next.connect(gain);
    node = next;
    startedAt = ctx.currentTime;
    next.onended = stop;
    const startAt = Math.min(offset, Math.max(0, buffer.duration - 0.01));
    next.start(0, startAt);
  };
  node.onended = stop;
  node.start(0, offset);
  if (maxMs) window.setTimeout(stop, maxMs);
  return { ok: true, stop, pause, resume };
}

export function followEffect(
  video: HTMLVideoElement | null,
  url: string,
  options?: { volume?: number; rate?: number; maxMs?: number; onEnded?: () => void; loop?: boolean }
) {
  if (!video) {
    void playEffect(url, options);
    return () => undefined;
  }
  let handle: Playing | null = null;
  let stopped = false;
  let started = false;
  let lastTime = video.currentTime || 0;
  const looping = Boolean(options?.loop);

  const start = () => {
    if (stopped || started) return;
    started = true;
    void playEffect(url, { ...options, offset: () => Math.max(0, video.currentTime || 0) }).then((played) => {
      if (stopped) {
        played.stop();
        return;
      }
      handle = played;
      if (video.paused || video.ended) played.pause();
    });
  };

  const restart = () => {
    handle?.stop();
    handle = null;
    started = false;
    if (!video.paused && !video.ended) start();
  };

  const onPlaying = () => {
    if (!started) start();
    else handle?.resume(video.currentTime);
  };
  const onWaiting = () => handle?.pause();
  const onEnded = () => {
    if (looping) restart();
    else handle?.stop();
  };
  const onSeeked = () => {
    if (!looping || !handle) return;
    const time = video.currentTime || 0;
    const jumped = Math.abs(time - lastTime) > 0.25 || time < 0.05;
    lastTime = time;
    if (!jumped) return;
    if (video.paused || video.ended) {
      handle.pause();
      return;
    }
    handle.pause();
    handle.resume(time);
  };
  const onTimeUpdate = () => {
    const time = video.currentTime || 0;
    if (looping && time + 0.35 < lastTime) restart();
    lastTime = time;
  };

  video.addEventListener("playing", onPlaying);
  video.addEventListener("waiting", onWaiting);
  video.addEventListener("ended", onEnded);
  if (looping) {
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("timeupdate", onTimeUpdate);
  }
  if (!video.paused && !video.ended) onPlaying();

  return () => {
    stopped = true;
    handle?.stop();
    video.removeEventListener("playing", onPlaying);
    video.removeEventListener("waiting", onWaiting);
    video.removeEventListener("ended", onEnded);
    video.removeEventListener("seeked", onSeeked);
    video.removeEventListener("timeupdate", onTimeUpdate);
  };
}

function soundAllowed() {
  const ctx = context();
  if (ctx?.state === "running") return true;
  const activation = typeof navigator !== "undefined" ? navigator.userActivation : undefined;
  // iPhone holds a blocked play until the next tap. A later menu tap must not release that coin.
  if (activation && !activation.isActive) return false;
  return true;
}

export function playEffect(
  url: string,
  options?: { volume?: number; rate?: number; maxMs?: number; onEnded?: () => void; offset?: number | (() => number) }
): Promise<Playing> {
  const volume = options?.volume ?? 0.95;
  const rate = options?.rate ?? 1;
  const maxMs = options?.maxMs;
  const onEnded = options?.onEnded;
  const offset = options?.offset;
  if (!soundAllowed()) return Promise.resolve(silentPlay());
  armSounds();
  const ctx = context();
  if (!ctx) return playElement(url, volume, rate, maxMs, onEnded, offset);
  const cached = decoded.get(url);
  if (cached && ctx.state === "running") return Promise.resolve(startBuffer(ctx, cached, volume, rate, maxMs, onEnded, soundOffset(offset)));
  const ready = ctx.state === "suspended" ? ctx.resume().then(() => ctx).catch(() => ctx) : Promise.resolve(ctx);
  return ready.then(() => loadBuffer(url, ctx)).then((buffer) => {
    if (!buffer || ctx.state !== "running") return playElement(url, volume, rate, maxMs, onEnded, offset);
    return startBuffer(ctx, buffer, volume, rate, maxMs, onEnded, soundOffset(offset));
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
