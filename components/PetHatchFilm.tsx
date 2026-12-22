"use client";

import { useEffect, useRef } from "react";

const HATCHES: Record<string, { video: string; poster: string }> = {
  Nature: { video: "/pets/hatches/nature.mp4", poster: "/pets/hatches/nature.jpg" },
  Aqua: { video: "/pets/hatches/aqua.mp4", poster: "/pets/hatches/aqua.jpg" },
  Shadow: { video: "/pets/hatches/shadow.mp4", poster: "/pets/hatches/shadow.jpg" },
  Inferno: { video: "/pets/hatches/inferno.mp4", poster: "/pets/hatches/inferno.jpg" },
  Volt: { video: "/pets/hatches/volt.mp4", poster: "/pets/hatches/volt.jpg" },
  Secret: { video: "/pets/hatches/secret.mp4", poster: "/pets/hatches/secret.jpg" },
  Rainbow: { video: "/pets/hatches/rainbow.mp4", poster: "/pets/hatches/rainbow.jpg" },
};

const HATCH_MS = 3410;

export function HatchFilm({ variation, onDone }: { variation: string; onDone: () => void }) {
  const clip = HATCHES[variation] ?? HATCHES.Nature;
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(close, reduced ? 700 : HATCH_MS + 800);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative aspect-square overflow-hidden bg-black">
      <video
        className="h-full w-full object-contain"
        src={clip.video}
        poster={clip.poster}
        muted
        playsInline
        autoPlay
        preload="auto"
        onEnded={close}
        onError={close}
      />
    </div>
  );
}
