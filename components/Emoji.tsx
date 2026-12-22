"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { AnimationItem } from "lottie-web";
import { closeOpenActionMenu, controlClickClaimed, pinPageTop, pressControlAction } from "@/lib/clickGuard";
import { openLeaveSite } from "@/components/LeaveSite";
import { findWebLinks, typedLinkClass } from "@/lib/webLinks";

// Skin tones aren't pictographic on their own, so they must be matched with the emoji they colour.
const emojiPattern =
  /(\p{Regional_Indicator}{2}|\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?(?:\u200D\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?)*)/gu;

function emojiCode(emoji: string) {
  return Array.from(emoji)
    .map((char) => char.codePointAt(0)!.toString(16))
    .filter((hex) => hex !== "fe0f" && hex !== "fe0e")
    .join("_");
}

export function emojiSrc(emoji: string) {
  return `https://fonts.gstatic.com/s/e/notoemoji/latest/${emojiCode(emoji)}/emoji.svg`;
}

// Not every emoji has an animated version; each one is fetched at most once per page load.
const animationData = new Map<string, Promise<object | null>>();

function loadAnimationData(emoji: string) {
  const code = emojiCode(emoji);
  let pending = animationData.get(code);
  if (!pending) {
    pending = fetch(`https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/lottie.json`)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
    animationData.set(code, pending);
  }
  return pending;
}

let lottiePlayer: Promise<typeof import("lottie-web").default> | null = null;

function loadLottie() {
  lottiePlayer ??= import("lottie-web/build/player/lottie_light").then((module) => module.default);
  return lottiePlayer;
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => true
  );
}

const imageProps = {
  draggable: false,
  onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  onDragStart: (event: React.DragEvent) => event.preventDefault(),
  style: { WebkitTouchCallout: "none", WebkitUserSelect: "none" } as React.CSSProperties,
};

function AnimatedEmoji({ emoji, className, align }: { emoji: string; className: string; align: string }) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const stageRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;
    let animation: AnimationItem | null = null;
    let visible = false;
    let started = false;
    let cancelled = false;

    const start = async () => {
      started = true;
      const [data, lottie] = await Promise.all([loadAnimationData(emoji), loadLottie()]);
      if (cancelled || !data) return;
      animation = lottie.loadAnimation({
        container: stage,
        renderer: "svg",
        loop: true,
        autoplay: visible,
        animationData: data,
        rendererSettings: { preserveAspectRatio: "xMidYMid meet", progressiveLoad: true },
      });
      animation.addEventListener("DOMLoaded", () => {
        if (!cancelled) setReady(true);
      });
    };

    // Only visible emojis animate; anything scrolled away is paused to save battery.
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible && !started) void start();
        if (animation) {
          if (visible) animation.play();
          else animation.pause();
        }
      },
      { rootMargin: "100px" }
    );
    observer.observe(frame);

    return () => {
      cancelled = true;
      observer.disconnect();
      animation?.destroy();
      setReady(false);
    };
  }, [emoji]);

  return (
    <span
      ref={frameRef}
      role="img"
      aria-label={emoji}
      data-emoji={emoji}
      className={`pointer-events-none relative inline-block select-none overflow-visible ${align} ${className}`}
      {...imageProps}
    >
      <img src={emojiSrc(emoji)} alt="" aria-hidden className={`h-full w-full object-contain ${ready ? "invisible" : ""}`} draggable={false} />
      <span ref={stageRef} aria-hidden className="absolute inset-0 overflow-visible [&>svg]:block [&>svg]:h-full [&>svg]:w-full" />
    </span>
  );
}

/** Puts the same animated Noto emoji into a plain element, for composers that are not React trees. */
export function mountAnimatedEmoji(host: HTMLElement, emoji: string) {
  host.replaceChildren();
  host.setAttribute("role", "img");
  host.setAttribute("aria-label", emoji);
  host.dataset.emoji = emoji;
  const img = document.createElement("img");
  img.src = emojiSrc(emoji);
  img.alt = "";
  img.draggable = false;
  img.className = "h-full w-full object-contain";
  const stage = document.createElement("span");
  stage.setAttribute("aria-hidden", "true");
  stage.className = "absolute inset-0 overflow-hidden [&>svg]:block [&>svg]:h-full [&>svg]:w-full";
  host.append(img, stage);
  if (window.matchMedia(reducedMotionQuery).matches) return;

  let animation: AnimationItem | null = null;
  let cancelled = false;
  let started = false;
  let observer: IntersectionObserver | null = null;
  let removal: MutationObserver | null = null;
  const cleanup = () => {
    cancelled = true;
    observer?.disconnect();
    removal?.disconnect();
    animation?.destroy();
    animation = null;
  };
  const start = async () => {
    started = true;
    const [data, lottie] = await Promise.all([loadAnimationData(emoji), loadLottie()]);
    if (cancelled || !data || !host.isConnected) return;
    animation = lottie.loadAnimation({
      container: stage,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: data,
      rendererSettings: { preserveAspectRatio: "xMidYMid meet", progressiveLoad: true },
    });
    animation.addEventListener("DOMLoaded", () => {
      if (!cancelled) img.classList.add("invisible");
    });
  };
  observer = new IntersectionObserver(
    (entries) => {
      if (!host.isConnected) {
        cleanup();
        return;
      }
      const visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !started) void start();
      if (animation) {
        if (visible) animation.play();
        else animation.pause();
      }
    },
    { rootMargin: "100px" }
  );
  observer.observe(host);
  removal = new MutationObserver(() => {
    if (!host.isConnected) cleanup();
  });
  let tries = 0;
  const watchParent = () => {
    if (cancelled) return;
    if (!host.isConnected || !host.parentNode) {
      if (tries++ < 12) requestAnimationFrame(watchParent);
      return;
    }
    removal?.observe(host.parentNode, { childList: true });
  };
  queueMicrotask(watchParent);
}

export function Emoji({
  emoji,
  className,
  animated = true,
  align = "align-[-0.15em]",
}: {
  emoji: string;
  className?: string;
  animated?: boolean;
  align?: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const size = className || "h-[1.15em] w-[1.15em]";
  if (animated && !reducedMotion) return <AnimatedEmoji key={emoji} emoji={emoji} className={size} align={align} />;
  return (
    <img
      src={emojiSrc(emoji)}
      alt={emoji}
      data-emoji={emoji}
      decoding="async"
      className={`pointer-events-none inline-block select-none object-contain ${align} ${size}`}
      {...imageProps}
    />
  );
}

function EmojiRun({ text, emojiClassName, animated }: { text: string; emojiClassName?: string; animated: boolean }) {
  const pieces = text.split(emojiPattern);
  return (
    <>
      {pieces.map((piece, index) =>
        index % 2 === 1 ? (
          <Emoji
            key={`${piece}-${index}`}
            emoji={piece}
            className={`${emojiClassName || "h-[1.15em] w-[1.15em]"} mx-[0.1em] my-[0.08em]`}
            align="align-middle"
            animated={animated}
          />
        ) : (
          <span key={`${index}-${piece}`}>{piece}</span>
        )
      )}
    </>
  );
}

function WebLinkButton({ href, label, path, className }: { href: string; label: string; path: string | null; className: string }) {
  const router = useRouter();
  const open = () => {
    if (href.startsWith("mailto:")) {
      window.location.href = href;
      return;
    }
    if (path) {
      const pathOnly = path.split("?")[0].split("#")[0];
      if (pathOnly === window.location.pathname) {
        window.history.pushState(window.history.state, "", path);
        window.dispatchEvent(new CustomEvent("deez-forward-url", { detail: path }));
      } else {
        router.push(path);
      }
      if (pathOnly === "/profile" || pathOnly.startsWith("/user/")) pinPageTop();
      return;
    }
    openLeaveSite(href);
  };
  return (
    <button
      type="button"
      data-chat-action="1"
      className={`inline max-w-full cursor-pointer break-words [overflow-wrap:anywhere] ${className}`}
      onPointerDown={(event) => {
        event.stopPropagation();
        pressControlAction(open);
      }}
      onTouchStart={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (controlClickClaimed()) return;
        closeOpenActionMenu();
        open();
      }}
    >
      {label}
    </button>
  );
}

export function EmojiText({
  text,
  emojiClassName,
  animated = true,
  links = true,
  linkClassName = typedLinkClass,
}: {
  text: string;
  emojiClassName?: string;
  animated?: boolean;
  links?: boolean;
  linkClassName?: string;
}) {
  const found = links ? findWebLinks(text) : [];
  if (!found.length) return <EmojiRun text={text} emojiClassName={emojiClassName} animated={animated} />;
  const pieces: React.ReactNode[] = [];
  let last = 0;
  found.forEach((link, index) => {
    if (link.start > last) pieces.push(<EmojiRun key={`t${last}`} text={text.slice(last, link.start)} emojiClassName={emojiClassName} animated={animated} />);
    pieces.push(<WebLinkButton key={`u${index}-${link.start}`} href={link.href} label={link.label} path={link.path} className={linkClassName} />);
    last = link.end;
  });
  if (last < text.length) pieces.push(<EmojiRun key={`t${last}`} text={text.slice(last)} emojiClassName={emojiClassName} animated={animated} />);
  return <>{pieces}</>;
}
