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
