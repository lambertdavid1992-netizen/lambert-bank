// Real SFX clips in /public/gifts/sfx/{giftId}.mp3

import { playEffect } from "@/lib/sfx";

const DEFAULT_MAX_MS = 8000;
const VOLUME = 0.92;

/** Per-gift play caps so long source files stay punchy. */
const MAX_MS: Record<string, number> = {
  cookie: 900,
  pizza: 900,
  rooster: 2500,
  sausagedog: 1200,
  lonewolf: 5000,
  jet: 1800,
  helicopter: 1600,
  donut: 1100,
  supernova: 12000,
  bodybag: 5000,
  elon: 8000,
  galaxy: 3500,
};

let stops: Array<() => void> = [];
let stopTimer = 0;

function stopCurrent() {
  for (const stop of stops) stop();
  stops = [];
  if (stopTimer) {
    window.clearTimeout(stopTimer);
    stopTimer = 0;
  }
}

function playLayer(src: string, volume: number, whenMs: number) {
  window.setTimeout(() => {
    void playEffect(src, { volume, maxMs: 4000 }).then((played) => {
      if (played.ok) stops.push(played.stop);
    });
  }, whenMs);
}

/**
 * Play the gift's sound effect.
 * Resolves with approximate play duration in ms once the clip ends (or is stopped).
 */
export function playGiftSoundFile(giftId: string, delayMs = 0): Promise<number> {
  if (typeof window === "undefined") return Promise.resolve(0);
  const id = String(giftId || "").trim();
  if (!id) return Promise.resolve(0);

  return new Promise((resolve) => {
    const start = () => {
      stopCurrent();

      const loud = id === "supernova" || id === "bodybag" || id === "elon";
      const maxMs = MAX_MS[id] ?? DEFAULT_MAX_MS;
      const started = performance.now();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (stopTimer) {
          window.clearTimeout(stopTimer);
          stopTimer = 0;
        }
        resolve(Math.max(350, Math.min(maxMs, performance.now() - started)));
      };

      if (id === "galaxy") {
        playLayer("/gifts/sfx/galaxy-twinkle.mp3", 0.75, 120);
        playLayer("/gifts/sfx/galaxy.mp3", 0.55, 280);
        playLayer("/gifts/sfx/galaxy-twinkle.mp3", 0.7, 520);
        playLayer("/gifts/sfx/galaxy.mp3", 0.45, 780);
      }

      void playEffect(`/gifts/sfx/${encodeURIComponent(id)}.mp3`, {
        volume: loud ? (id === "supernova" || id === "elon" ? 2.2 : 1.8) : VOLUME,
        maxMs,
        onEnded: finish,
      }).then((played) => {
        if (!played.ok) finish();
        else stops.push(played.stop);
      });
      stopTimer = window.setTimeout(finish, maxMs);
    };

    if (delayMs > 0) window.setTimeout(start, delayMs);
    else start();
  });
}

/** Stop any playing gift SFX immediately. */
export function stopGiftSound() {
  if (typeof window === "undefined") return;
  stopCurrent();
}
