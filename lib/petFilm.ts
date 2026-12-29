/** Phone and Safari playback uses a stacked H.264 copy of each transparent pet film. */
export function petStackSrc(webmSrc: string) {
  return webmSrc.replace(/\.webm$/i, ".mp4");
}

export function petFilmNeedsStack() {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  const phone = window.matchMedia("(max-width: 767.98px)").matches || window.matchMedia("(pointer: coarse)").matches;
  if (iOS || safari || phone) return true;
  const probe = document.createElement("video");
  return probe.canPlayType('video/webm; codecs="vp9"') === "";
}

const warmedFilms = new Map<string, HTMLVideoElement>();

function petFilmPlaySrc(src: string) {
  return /\.webm$/i.test(src) && petFilmNeedsStack() ? petStackSrc(src) : src;
}

/** Fetch a pet film into the media cache so the next play can start immediately. */
export function preloadPetFilm(filmSrc: string) {
  if (typeof window === "undefined" || !filmSrc) return;
  const src = petFilmPlaySrc(filmSrc);
  if (warmedFilms.has(src)) return;
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = src;
  warmedFilms.set(src, video);
  video.addEventListener(
    "error",
    () => {
      warmedFilms.delete(src);
    },
    { once: true }
  );
  video.load();
}
