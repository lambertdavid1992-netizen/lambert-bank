"use client";

import { useEffect, useRef, useState } from "react";

const CARE_MS = 3040;

const CARE_FOLDER: Record<number, string> = {
  0: "hatchling",
  1: "newborn",
  2: "infant",
  3: "juvenile",
  4: "adolescent",
  5: "young",
  6: "adult",
  7: "elder",
  8: "ancient",
  9: "archaic",
  10: "legendary",
  11: "apocalyptic",
};

const FEED_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-feed.wav",
  1: "/sfx/pet-newborn-feed.wav",
  2: "/sfx/pet-infant-feed.wav",
  3: "/sfx/pet-juvenile-feed.wav",
  4: "/sfx/pet-adolescent-feed.wav",
  5: "/sfx/pet-young-feed.wav",
  6: "/sfx/pet-adult-feed.wav",
  7: "/sfx/pet-elder-feed.wav",
  8: "/sfx/pet-ancient-feed.wav",
  9: "/sfx/pet-archaic-feed.wav",
  10: "/sfx/pet-legendary-feed.wav",
  11: "/sfx/pet-apocalyptic-feed.wav",
};

const WATER_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-water.wav",
  1: "/sfx/pet-newborn-water.wav",
  2: "/sfx/pet-infant-water.wav",
  3: "/sfx/pet-juvenile-water.wav",
  4: "/sfx/pet-adolescent-water.wav",
  5: "/sfx/pet-young-water.wav",
  6: "/sfx/pet-adult-water.wav",
  7: "/sfx/pet-elder-water.wav",
  8: "/sfx/pet-ancient-water.wav",
  9: "/sfx/pet-archaic-water.wav",
  10: "/sfx/pet-legendary-water.wav",
  11: "/sfx/pet-apocalyptic-water.wav",
};

const CARE_FILE: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
};

export type PetCareFilmKind = "feed" | "water";

export function petFeedSound(age: number) {
  return FEED_SOUND[age] ?? FEED_SOUND[0];
}

export function petWaterSound(age: number) {
  return WATER_SOUND[age] ?? WATER_SOUND[0];
}

export function petCareSound(kind: PetCareFilmKind, age: number) {
  return kind === "water" ? petWaterSound(age) : petFeedSound(age);
}

export function hasPetFeedFilm(age: number) {
  return age in CARE_FOLDER;
}

export function hasPetWaterFilm(age: number) {
  return age in CARE_FOLDER;
}

export function hasPetCareFilm(kind: PetCareFilmKind, age: number) {
  return kind === "water" ? hasPetWaterFilm(age) : hasPetFeedFilm(age);
}

export function PetFeedFilm({
  age,
  variation,
  kind = "feed",
  onReady,
  onDone,
}: {
  age: number;
  variation: string;
  kind?: PetCareFilmKind;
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
  const folder = CARE_FOLDER[age] ?? CARE_FOLDER[0];
  const file = CARE_FILE[variation] ?? "nature";
  const root = kind === "water" ? "waters" : "feeds";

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
    const timer = window.setTimeout(close, CARE_MS + 600);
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
      <source src={`/pets/${root}/${folder}/${file}.webm`} type="video/webm" />
    </video>
  );
}
