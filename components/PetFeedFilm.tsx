"use client";

import { useEffect, useRef } from "react";

const FEED_MS = 3040;

const FEED_FOLDER: Record<number, string> = {
  0: "hatchling",
  1: "newborn",
  2: "infant",
  3: "juvenile",
};

const FEED_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-feed.wav",
  1: "/sfx/pet-newborn-feed.wav",
  2: "/sfx/pet-infant-feed.wav",
  3: "/sfx/pet-juvenile-feed.wav",
};

const FEED_FILE: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
};

export function petFeedSound(age: number) {
  return FEED_SOUND[age] ?? FEED_SOUND[0];
}

export function hasPetFeedFilm(age: number) {
  return age in FEED_FOLDER;
}

export function PetFeedFilm({
  age,
  variation,
  onDone,
}: {
  age: number;
  variation: string;
  onDone: () => void;
}) {
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const folder = FEED_FOLDER[age] ?? FEED_FOLDER[0];
  const file = FEED_FILE[variation] ?? "nature";

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  useEffect(() => {
    const timer = window.setTimeout(close, FEED_MS + 600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <video
      className={`pet-master-hatchling pet-hatchling-feed${variation === "Rainbow" ? " is-rainbow" : ""}`}
      muted
      playsInline
      autoPlay
      preload="auto"
      onEnded={close}
      onError={close}
    >
      <source src={`/pets/feeds/${folder}/${file}.webm`} type="video/webm" />
    </video>
  );
}
