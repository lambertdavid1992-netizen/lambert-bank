/** Safari and iPhone playback uses a stacked H.264 copy of each transparent pet film. */
export function petStackSrc(webmSrc: string) {
  return webmSrc.replace(/\.webm$/i, ".mp4");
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

const MAX_WARMED_FILMS = 20;
const warmedFilms = new Map<string, { url: string; blob: boolean }>();
const warmingFilms = new Map<string, Promise<string>>();

export function petFilmPlaySrc(src: string) {
  return /\.webm$/i.test(src) && petFilmNeedsStack() ? petStackSrc(src) : src;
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

/** Fetch a pet film into memory so the next play can start from a local copy. */
export function ensurePetFilm(filmSrc: string) {
  if (typeof window === "undefined" || !filmSrc) return Promise.resolve(filmSrc);
  const src = petFilmPlaySrc(filmSrc);
  const hit = peekPetFilmSrc(src);
  if (hit) return Promise.resolve(hit);
  const pending = warmingFilms.get(src);
  if (pending) return pending;
  const job = fetch(src)
    .then((response) => {
      if (!response.ok) throw new Error("film");
      return response.blob();
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      rememberFilm(src, url, true);
      return url;
    })
    .catch(() => {
      rememberFilm(src, src, false);
      return src;
    })
    .finally(() => {
      warmingFilms.delete(src);
    });
  warmingFilms.set(src, job);
  return job;
}

export function preloadPetFilm(filmSrc: string) {
  void ensurePetFilm(filmSrc);
}
