"use client";

type Tone = { freqs: number[]; on: number; off: number }[];

const RINGBACK: Tone = [{ freqs: [440, 480], on: 2000, off: 4000 }];
const RINGTONE: Tone = [
  { freqs: [523.25, 659.25], on: 400, off: 200 },
  { freqs: [523.25, 659.25], on: 400, off: 2000 },
];

let sharedContext: AudioContext | null = null;

function audioContext() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedContext || sharedContext.state === "closed") sharedContext = new Ctor();
  return sharedContext;
}

function playPattern(pattern: Tone, volume: number, vibrate?: number[]) {
  const ctx = audioContext();
  let stopped = false;
  let timer: number | null = null;
  let step = 0;
  const nodes = new Set<OscillatorNode>();

  const unlock = () => {
    void ctx?.resume();
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  const beep = () => {
    if (stopped) return;
    const part = pattern[step % pattern.length];
    step += 1;
    if (ctx) {
      void ctx.resume();
      const gain = ctx.createGain();
      const start = ctx.currentTime;
      const end = start + part.on / 1000;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.03);
      gain.gain.setValueAtTime(volume, end - 0.03);
      gain.gain.linearRampToValueAtTime(0, end);
      gain.connect(ctx.destination);
      for (const freq of part.freqs) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.connect(gain);
        osc.start(start);
        osc.stop(end);
        nodes.add(osc);
        osc.onended = () => nodes.delete(osc);
      }
    }
    if (vibrate && step % pattern.length === 1) navigator.vibrate?.(vibrate);
    timer = window.setTimeout(beep, part.on + part.off);
  };
  beep();

  return () => {
    stopped = true;
    if (timer) window.clearTimeout(timer);
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
    nodes.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Already stopped.
      }
    });
    navigator.vibrate?.(0);
  };
}

export function playRingback() {
  return playPattern(RINGBACK, 0.08);
}

export function playRingtone() {
  return playPattern(RINGTONE, 0.15, [400, 200, 400]);
}
