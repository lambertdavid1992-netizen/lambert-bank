import { petFilmNeedsStack } from "@/lib/petFilm";

type PlayListener = (play: boolean) => void;

type PlayCard = {
  node: Element;
  visible: boolean;
  play: boolean;
  notify: PlayListener;
};

const cards = new Map<Element, PlayCard>();
let observer: IntersectionObserver | null = null;
let frame = 0;
let settleTimer = 0;
const SETTLE_MS = 160;

function playLimit() {
  if (typeof window === "undefined") return 0;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  return petFilmNeedsStack() ? 2 : 6;
}

function viewportCenter() {
  return (window.innerHeight || 0) / 2;
}

function distanceToCenter(node: Element) {
  const box = node.getBoundingClientRect();
  return Math.abs(box.top + box.height / 2 - viewportCenter());
}

function applyPlay() {
  const limit = playLimit();
  const ranked = [...cards.values()]
    .filter((card) => card.visible)
    .sort((a, b) => distanceToCenter(a.node) - distanceToCenter(b.node));
  const allowed = new Set(ranked.slice(0, limit).map((card) => card.node));
  for (const card of cards.values()) {
    const next = allowed.has(card.node);
    if (card.play === next) continue;
    card.play = next;
    card.notify(next);
  }
}

function schedulePlay() {
  if (frame) return;
  frame = window.requestAnimationFrame(() => {
    frame = 0;
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(applyPlay, SETTLE_MS);
  });
}

function ensureObserver() {
  if (observer || typeof window === "undefined") return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const card = cards.get(entry.target);
        if (!card) continue;
        card.visible = entry.isIntersecting && entry.intersectionRatio > 0.2;
      }
      schedulePlay();
    },
    { threshold: [0, 0.2, 0.6, 1] }
  );
  window.addEventListener("scroll", schedulePlay, { passive: true });
  window.addEventListener("resize", schedulePlay);
}

export function watchCollectionPlay(node: Element, notify: PlayListener) {
  ensureObserver();
  const card: PlayCard = { node, visible: false, play: false, notify };
  cards.set(node, card);
  observer?.observe(node);
  notify(false);
  return () => {
    observer?.unobserve(node);
    cards.delete(node);
    notify(false);
    schedulePlay();
  };
}
