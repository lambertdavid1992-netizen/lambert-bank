export const PET_MEDIA_VERSION = "20261231";

export function petMediaUrl(src: string) {
  if (!src || src.startsWith("blob:") || src.startsWith("data:")) return src;
  if (/[?&]v=/.test(src)) return src;
  const version = /^\/pets\/venomax\/levels\/(hatch|0-1)\//.test(src) ? "20270102" : PET_MEDIA_VERSION;
  return `${src}${src.includes("?") ? "&" : "?"}v=${version}`;
}

function filmPath(src: string) {
  return src.split("?")[0] ?? src;
}

/** Safari and iPhone playback uses a stacked H.264 copy of each transparent pet film. */
export function petStackSrc(webmSrc: string) {
  const queryAt = webmSrc.indexOf("?");
  const path = queryAt >= 0 ? webmSrc.slice(0, queryAt) : webmSrc;
  const query = queryAt >= 0 ? webmSrc.slice(queryAt) : "";
  return `${path.replace(/\.webm$/i, ".mp4")}${query}`;
}

export function petFilmIsWebm(src: string) {
  return /\.webm$/i.test(filmPath(src));
}

let stackMemo: boolean | null = null;

export function petFilmNeedsStack() {
  if (typeof window === "undefined") return false;
  if (stackMemo != null) return stackMemo;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  if (iOS || safari) {
    stackMemo = true;
    return true;
  }
  const probe = document.createElement("video");
  stackMemo = probe.canPlayType('video/webm; codecs="vp9"') === "";
  return stackMemo;
}

export function petFilmIsPhone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 767.98px)").matches || window.matchMedia("(pointer: coarse)").matches;
}

const MAX_WARMED_FILMS = 36;
const MAX_WARM_JOBS = 2;
const warmedFilms = new Map<string, { url: string; blob: boolean }>();
const warmingFilms = new Map<string, Promise<string>>();
const warmQueue: Array<() => void> = [];
let activeWarms = 0;

export function petFilmPlaySrc(src: string) {
  return petFilmIsWebm(src) && petFilmNeedsStack() ? petStackSrc(src) : src;
}

function rememberFilm(src: string, url: string, blob: boolean) {
  warmedFilms.delete(src);
  warmedFilms.set(src, { url, blob });
  while (warmedFilms.size > MAX_WARMED_FILMS) {
    const oldest = warmedFilms.keys().next().value;
    if (!oldest) break;
    const hit = warmedFilms.get(oldest);
    warmedFilms.delete(oldest);
    if (hit?.blob) URL.revokeObjectURL(hit.url);
  }
}

export function peekPetFilmSrc(filmSrc: string) {
  if (typeof window === "undefined" || !filmSrc) return null;
  const src = petFilmPlaySrc(filmSrc);
  const hit = warmedFilms.get(src);
  if (!hit) return null;
  warmedFilms.delete(src);
  warmedFilms.set(src, hit);
  return hit.url;
}

export function petFilmWarming(filmSrc: string) {
  if (typeof window === "undefined" || !filmSrc) return false;
  return warmingFilms.has(petFilmPlaySrc(filmSrc));
}

function pumpWarmQueue() {
  while (activeWarms < MAX_WARM_JOBS && warmQueue.length) {
    const next = warmQueue.shift();
    next?.();
  }
}

/** Fetch a pet film into memory so the next play can start from a local copy. */
export function ensurePetFilm(filmSrc: string, urgent = false) {
  if (typeof window === "undefined" || !filmSrc) return Promise.resolve(filmSrc);
  const src = petFilmPlaySrc(filmSrc);
  const hit = peekPetFilmSrc(src);
  if (hit) return Promise.resolve(hit);
  const pending = warmingFilms.get(src);
  if (pending) return pending;
  const job = new Promise<string>((resolve) => {
    const start = () => {
      activeWarms += 1;
      void fetch(src)
        .then((response) => {
          if (!response.ok) throw new Error("film");
          return response.blob();
        })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          rememberFilm(src, url, true);
          resolve(url);
        })
        .catch(() => {
          rememberFilm(src, src, false);
          resolve(src);
        })
        .finally(() => {
          warmingFilms.delete(src);
          activeWarms -= 1;
          pumpWarmQueue();
        });
    };
    if (activeWarms < MAX_WARM_JOBS) start();
    else if (urgent) warmQueue.unshift(start);
    else warmQueue.push(start);
  });
  warmingFilms.set(src, job);
  return job;
}

export function preloadPetFilm(filmSrc: string, urgent = false) {
  void ensurePetFilm(filmSrc, urgent);
}

/** Shared loop clock so collection idles and auras move together. */
export function petLoopTime(duration: number) {
  if (!(duration > 0) || !Number.isFinite(duration)) return 0;
  return (performance.now() / 1000) % duration;
}

export function syncPetLoop(video: HTMLVideoElement | null, slack = 0.08) {
  if (!video || video.readyState < 1) return;
  const next = petLoopTime(video.duration);
  const drift = Math.abs(video.currentTime - next);
  const wrapped = Math.min(drift, Math.abs(video.duration - drift));
  if (wrapped <= slack) return;
  try {
    video.currentTime = next;
  } catch {
    /* metadata may not be ready yet */
  }
}
