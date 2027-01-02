"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PetFilm } from "@/components/PetFilm";
import { PetFilmRoom } from "@/components/PetFilmRoom";
import { petFilmNeedsStack, petMediaUrl } from "@/lib/petFilm";
import { petStageFitStyle } from "@/lib/petStageFit";
import { PET_EMBER_NO, PET_GLIMMER_NO, PET_IRON_CLAW_NO, PET_PINKA_NO, PET_SCOUTER_NO, PET_VENOMAX_NO, petArtRoot, petCareSmooth, petFilmClass } from "@/lib/pets";

function subscribePhoneFilm() {
  return () => {};
}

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

const PLAY_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-play.wav",
  1: "/sfx/pet-newborn-play.wav",
  2: "/sfx/pet-infant-play.wav",
  3: "/sfx/pet-juvenile-play.wav",
  4: "/sfx/pet-adolescent-play.wav",
  5: "/sfx/pet-young-play.wav",
  6: "/sfx/pet-adult-play.wav",
  7: "/sfx/pet-elder-play.wav",
  8: "/sfx/pet-ancient-play.wav",
  9: "/sfx/pet-archaic-play.wav",
  10: "/sfx/pet-legendary-play.wav",
  11: "/sfx/pet-apocalyptic-play.wav",
};

const TRAIN_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-train.wav",
  1: "/sfx/pet-newborn-train.wav",
  2: "/sfx/pet-infant-train.wav",
  3: "/sfx/pet-juvenile-train.wav",
  4: "/sfx/pet-adolescent-train.wav",
  5: "/sfx/pet-young-train.wav",
  6: "/sfx/pet-adult-train.wav",
  7: "/sfx/pet-elder-train.wav",
  8: "/sfx/pet-ancient-train.wav",
  9: "/sfx/pet-archaic-train.wav",
  10: "/sfx/pet-legendary-train.wav",
  11: "/sfx/pet-apocalyptic-train.wav",
};

const LEVEL_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-level.wav",
  1: "/sfx/pet-newborn-level.wav",
  2: "/sfx/pet-infant-level.wav",
  3: "/sfx/pet-juvenile-level.wav",
  4: "/sfx/pet-adolescent-level.wav",
  5: "/sfx/pet-young-level.wav",
  6: "/sfx/pet-adult-level.wav",
  7: "/sfx/pet-elder-level.wav",
  8: "/sfx/pet-ancient-level.wav",
  9: "/sfx/pet-archaic-level.wav",
  10: "/sfx/pet-legendary-level.wav",
};

const IDLE_SOUND: Record<number, string> = {
  0: "/sfx/pet-hatchling-idle.wav",
  1: "/sfx/pet-newborn-idle.wav",
  2: "/sfx/pet-infant-idle.wav",
  3: "/sfx/pet-juvenile-idle.wav",
  4: "/sfx/pet-adolescent-idle.wav",
  5: "/sfx/pet-young-idle.wav",
  6: "/sfx/pet-adult-idle.wav",
  7: "/sfx/pet-elder-idle.wav",
  8: "/sfx/pet-ancient-idle.wav",
  9: "/sfx/pet-archaic-idle.wav",
  10: "/sfx/pet-legendary-idle.wav",
  11: "/sfx/pet-apocalyptic-idle.wav",
};

const CARE_FILE: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
  King: "nature",
};

export type PetCareFilmKind = "feed" | "water" | "play" | "train";

const CARE_ROOT: Record<PetCareFilmKind, string> = {
  feed: "feeds",
  water: "waters",
  play: "plays",
  train: "trains",
};

function petSfx(path: string, petNo = 1) {
  if (petNo === PET_PINKA_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/pinka/"));
  if (petNo === PET_IRON_CLAW_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/ironclaw/"));
  if (petNo === PET_VENOMAX_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/venomax/"));
  if (petNo === PET_GLIMMER_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/glimmer/"));
  if (petNo === PET_SCOUTER_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/scouter/"));
  if (petNo === PET_EMBER_NO) return petMediaUrl(path.replace("/sfx/", "/sfx/ember/"));
  return petMediaUrl(path);
}

export function petFeedSound(age: number, petNo = 1) {
  return petSfx(FEED_SOUND[age] ?? FEED_SOUND[0], petNo);
}

export function petWaterSound(age: number, petNo = 1) {
  return petSfx(WATER_SOUND[age] ?? WATER_SOUND[0], petNo);
}

export function petPlaySound(age: number, petNo = 1) {
  return petSfx(PLAY_SOUND[age] ?? PLAY_SOUND[0], petNo);
}

export function petTrainSound(age: number, petNo = 1) {
  return petSfx(TRAIN_SOUND[age] ?? TRAIN_SOUND[0], petNo);
}

export function petLevelSound(fromAge: number, petNo = 1) {
  return petSfx(LEVEL_SOUND[fromAge] ?? LEVEL_SOUND[0], petNo);
}

export function petFinaleSound(petNo = 1) {
  return petSfx("/sfx/pet-apocalyptic-level.wav", petNo);
}

export function petHatchSound(petNo = 1) {
  return petSfx("/sfx/pet-hatch-film.wav", petNo);
}

export function petIdleSound(age: number, petNo = 1) {
  return petSfx(IDLE_SOUND[age] ?? IDLE_SOUND[0], petNo);
}

export function petCareSound(kind: PetCareFilmKind, age: number, petNo = 1) {
  if (kind === "water") return petWaterSound(age, petNo);
  if (kind === "play") return petPlaySound(age, petNo);
  if (kind === "train") return petTrainSound(age, petNo);
  return petFeedSound(age, petNo);
}

export function hasPetFeedFilm(age: number) {
  return age in CARE_FOLDER;
}

export function hasPetWaterFilm(age: number) {
  return age in CARE_FOLDER;
}

export function hasPetCareFilm(kind: PetCareFilmKind, age: number) {
  return age in CARE_FOLDER && kind in CARE_ROOT;
}

export function petCareFile(variation: string) {
  return CARE_FILE[variation] ?? "nature";
}

export function petAgeFolder(age: number) {
  return CARE_FOLDER[age] ?? CARE_FOLDER[0];
}

export function petCareFilmSrc(kind: PetCareFilmKind, age: number, variation: string, petNo = 1) {
  const folder = CARE_FOLDER[age] ?? CARE_FOLDER[0];
  const file = CARE_FILE[variation] ?? "nature";
  const root = CARE_ROOT[kind] ?? "feeds";
  return petMediaUrl(`${petArtRoot(petNo)}/${root}/${folder}/${file}.webm`);
}

export function PetFeedFilm({
  age,
  variation,
  kind = "feed",
  petNo = 1,
  armed = true,
  freeze = false,
  onReady,
  onDone,
  onFail,
}: {
  age: number;
  variation: string;
  kind?: PetCareFilmKind;
  petNo?: number;
  armed?: boolean;
  freeze?: boolean;
  onReady?: (video: HTMLVideoElement | null) => void;
  onDone: () => void;
  onFail?: () => void;
}) {
  const done = useRef(false);
  const ready = useRef(false);
  const filmVideo = useRef<HTMLVideoElement>(null);
  const finish = useRef(onDone);
  const show = useRef(onReady);
  finish.current = onDone;
  show.current = onReady;
  const [visible, setVisible] = useState(false);
  const phoneFilm = useSyncExternalStore(subscribePhoneFilm, petFilmNeedsStack, () => false);
  const hideIdle = useRef(0);
  const folder = CARE_FOLDER[age] ?? CARE_FOLDER[0];
  const root = CARE_ROOT[kind] ?? "feeds";
  // These play and train films are larger than 512 so jumps and props are not clipped.
  const tallFilm = (root === "plays" || root === "trains") && petArtRoot(petNo) === "/pets";
  const tallClass = !tallFilm ? "" : folder === "legendary" ? (root === "plays" ? " is-higher" : " is-tall") : folder === "apocalyptic" ? " is-taller" : root === "plays" && folder === "infant" ? " is-lower" : root === "plays" && folder === "archaic" ? " is-wide" : "";

  const armedNow = useRef(armed);
  armedNow.current = armed;
  const close = () => {
    if (!armedNow.current || done.current) return;
    done.current = true;
    finish.current();
  };

  const markReady = () => {
    if (ready.current) return;
    ready.current = true;
    setVisible(true);
    if (!phoneFilm) {
      show.current?.(filmVideo.current);
      return;
    }
    hideIdle.current = window.requestAnimationFrame(() => {
      hideIdle.current = window.requestAnimationFrame(() => show.current?.(filmVideo.current));
    });
  };

  useEffect(() => {
    if (!armed) {
      done.current = false;
      return;
    }
    if (ready.current) show.current?.(filmVideo.current);
    const fallback = window.setTimeout(close, CARE_MS + 4000);
    return () => {
      window.clearTimeout(fallback);
      window.cancelAnimationFrame(hideIdle.current);
    };
  }, [armed]);

  useEffect(() => {
    if (!visible || !armed) return;
    const timer = window.setTimeout(close, CARE_MS + 600);
    return () => window.clearTimeout(timer);
  }, [visible, armed]);

  return (
    <PetFilmRoom artRoot={petArtRoot(petNo)} film={`${root}/${folder}`} from={age} video={filmVideo} active={visible && armed}>
      <span className={`pet-stage-fit is-care-film${petCareSmooth(petNo) ? " is-smooth" : ""}`} style={petStageFitStyle(age, age, petArtRoot(petNo))}>
        <PetFilm
          src={petCareFilmSrc(kind, age, variation, petNo)}
          videoRef={filmVideo}
          className={`pet-master-hatchling pet-hatchling-feed${tallClass}${petFilmClass(petNo, `${root}/${folder}`)}${visible && (armed || freeze) ? " is-ready" : ""}${variation === "Rainbow" ? " is-rainbow" : ""}`}
          syncStart
          hold={!armed && !freeze}
          freeze={freeze}
          onReady={markReady}
          onEnded={close}
          onError={() => {
            close();
            if (!armedNow.current) onFail?.();
          }}
        />
      </span>
    </PetFilmRoom>
  );
}
