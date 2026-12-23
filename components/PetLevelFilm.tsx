"use client";

import { useEffect, useRef, useState } from "react";
import { petCareFile } from "@/components/PetFeedFilm";

const LEVEL_MS = 3040;
const END_MS = 6040;

export function PetLevelFilm({
  fromAge,
  variation,
  hatch = false,
  end = false,
  onReady,
  onDone,
}: {
  fromAge?: number;
  variation: string;
  hatch?: boolean;
  end?: boolean;
  onReady?: () => void;
  onDone: () => void;
}) {
  const done = useRef(false);
  const ready = useRef(false);
  const finish = useRef(onDone);
  const show = useRef(onReady);
  finish.current = onDone;
  show.current = onReady;
  const [visible, setVisible] = useState(false);
  const file = petCareFile(variation);
  const folder = hatch ? "hatch" : end ? "11-end" : `${fromAge ?? 0}-${(fromAge ?? 0) + 1}`;
  const holdMs = end ? END_MS : LEVEL_MS;

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  const markReady = () => {
    if (ready.current) return;
    ready.current = true;
    setVisible(true);
    show.current?.();
  };

  useEffect(() => {
    const timer = window.setTimeout(close, holdMs + 600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <video
      className={`pet-master-hatchling pet-hatchling-feed${visible ? " is-ready" : ""}${variation === "Rainbow" ? " is-rainbow" : ""}`}
      muted
      playsInline
      autoPlay
      preload="auto"
      onLoadedData={markReady}
      onPlaying={markReady}
      onEnded={close}
      onError={close}
    >
      <source src={`/pets/levels/${folder}/${file}.webm`} type="video/webm" />
    </video>
  );
}
