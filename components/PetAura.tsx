"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PetFilm } from "@/components/PetFilm";
import { petAuraFit } from "@/lib/petAuraFit";
import { petFilmNeedsStack, petStackSrc } from "@/lib/petFilm";
import { petStageFitStyle, petStageSrc } from "@/lib/petStageFit";
import { petArtRoot } from "@/lib/pets";

function subscribePhoneFilms() {
  return () => {};
}

const AURA_FILES: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "rainbow",
};

function petAgeStage(age = 0) {
  return Math.max(0, Math.min(11, Math.floor(age)));
}

function petAuraStage(age = 0) {
  return petAgeStage(age);
}

function petAuraMedia(variation: string, age = 0) {
  const stage = petAuraStage(age);
  const file = AURA_FILES[variation] ?? "nature";
  return {
    video: `/pets/auras/${stage}/${file}.mp4`,
    poster: `/pets/auras/${stage}/${file}.jpg`,
  };
}

function petStageBackground(age: number | "egg" = 0) {
  return petStageSrc(age);
}

const PLACEHOLDER_FOLDERS: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
};

function petAgePlaceholder(variation: string, age = 0, petNo = 1) {
  const stage = petAgeStage(age);
  const folder = PLACEHOLDER_FOLDERS[variation] ?? "nature";
  return `${petArtRoot(petNo)}/ages/${folder}/${stage}.png`;
}

const IDLE_FOLDERS: Record<number, string> = {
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

function petIdleMedia(variation: string, age = 0, petNo = 1) {
  const stage = petAgeStage(age);
  const folder = IDLE_FOLDERS[stage] ?? "hatchling";
  const file = PLACEHOLDER_FOLDERS[variation] ?? "nature";
  return `${petArtRoot(petNo)}/idles/${folder}/${file}.webm`;
}

export function petAuraTone(variation: string) {
  return { core: "#ecfccb", flame: "#22c55e", outer: "#14532d", spark: "#bbf7d0", stage: "#000000", variation };
}

function useFadingImage(src: string, growOnSwap: boolean, fade = true) {
  const [frame, setFrame] = useState({ current: src, previous: null as string | null, grow: false, id: 0 });
  const live = useRef(src);

  useEffect(() => {
    if (src === live.current) return;
    let cancel = false;
    const img = new Image();
    const show = () => {
      if (cancel) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const previous = !fade || reduce || live.current === src ? null : live.current;
      live.current = src;
      setFrame((prev) => ({
        current: src,
        previous,
        grow: Boolean(growOnSwap) && !reduce && previous != null,
        id: prev.id + 1,
      }));
    };
    img.onload = show;
    img.onerror = show;
    img.src = src;
    return () => {
      cancel = true;
    };
  }, [src, growOnSwap, fade]);

  useEffect(() => {
    if (!frame.previous) return;
    const id = window.setTimeout(() => {
      setFrame((prev) => (prev.previous ? { ...prev, previous: null, grow: false } : prev));
    }, 1400);
    return () => window.clearTimeout(id);
  }, [frame.id, frame.previous]);

  return frame;
}

export function PetAura({
  variation = "Nature",
  age = 0,
  stageAge,
  compact = false,
  still = false,
  hidePet = false,
  petNo = 1,
  eggScene = false,
}: {
  variation?: string;
  age?: number;
  stageAge?: number;
  compact?: boolean;
  still?: boolean;
  hidePet?: boolean;
  petNo?: number;
  eggScene?: boolean;
}) {
  const stage = petAgeStage(age);
  const backdrop = eggScene ? "egg" : petAgeStage(stageAge ?? age);
  const [track, setTrack] = useState({ stage, variation });
  if (track.stage !== stage || track.variation !== variation) {
    setTrack({ stage, variation });
  }
  const aura = petAuraMedia(variation, age);
  const petSrc = petAgePlaceholder(variation, age, petNo);
  const idleSrc = petIdleMedia(variation, age, petNo);
  const poster = useFadingImage(aura.poster, false);
  const pet = useFadingImage(petSrc, false, false);
  const stagePic = useFadingImage(petStageBackground(backdrop), false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const idleRef = useRef<HTMLVideoElement>(null);
  const [playVideo, setPlayVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [idleReady, setIdleReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const phoneFilms = useSyncExternalStore(subscribePhoneFilms, petFilmNeedsStack, () => true);
  const holdStill = still || (compact && phoneFilms);

  useEffect(() => {
    setReduceMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (holdStill) setPlayVideo(false);
  }, [holdStill]);

  useEffect(() => {
    if (holdStill) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPlayVideo(Boolean(entry?.isIntersecting)),
      { rootMargin: "80px" }
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [holdStill]);

  useEffect(() => {
    setVideoReady(false);
  }, [aura.video]);

  useEffect(() => {
    setIdleReady(false);
  }, [idleSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playVideo) return;
    if (video.readyState >= 2) setVideoReady(true);
    void video.play().catch(() => {});
  }, [playVideo, aura.video]);

  useEffect(() => {
    const video = idleRef.current;
    if (!video) return;
    if (hidePet || !playVideo || holdStill || reduceMotion) {
      video.pause();
      return;
    }
    void video.play().catch(() => {});
  }, [playVideo, idleSrc, holdStill, hidePet, reduceMotion]);

  useEffect(() => {
    if (holdStill) return;
    const stage = petAgeStage(age);
    const next = Math.min(11, stage + 1);
    const file = AURA_FILES[variation] ?? "nature";
    const nextAura = petAuraStage(next);
    const nextPoster = new Image();
    nextPoster.src = `/pets/auras/${nextAura}/${file}.jpg`;
    const nextPet = new Image();
    nextPet.src = petAgePlaceholder(variation, next, petNo);
    const nextVideo = document.createElement("video");
    nextVideo.preload = "auto";
    nextVideo.muted = true;
    nextVideo.src = `/pets/auras/${nextAura}/${file}.mp4`;
    nextVideo.load();
    const nextIdle = document.createElement("video");
    nextIdle.preload = "auto";
    nextIdle.muted = true;
    nextIdle.src = petFilmNeedsStack() ? petStackSrc(petIdleMedia(variation, next, petNo)) : petIdleMedia(variation, next, petNo);
    nextIdle.load();
    const nextStage = new Image();
    nextStage.src = petStageBackground(next);
    return () => {
      nextVideo.src = "";
      nextIdle.src = "";
    };
  }, [variation, age, holdStill, petNo]);

  const hatchClass = `pet-master-hatchling${variation === "Rainbow" ? " is-rainbow" : ""}`;
  const showIdleFilm = playVideo && !holdStill && !reduceMotion;
  const idle = !holdStill && (!showIdleFilm || hidePet);
  const auraFile = AURA_FILES[variation] ?? "nature";
  const auraFit = petAuraFit(age, petAuraStage(age), auraFile);
  const stageFit = petStageFitStyle(age, backdrop);

  return (
    <span
      ref={wrapRef}
      className={`pet-master-aura${compact ? " is-compact" : ""}${idle ? " is-idle" : ""}`}
      aria-hidden="true"
      style={{
        ["--aura-ox" as string]: auraFit.originX,
        ["--aura-oy" as string]: auraFit.originY,
        ["--aura-dx" as string]: auraFit.dx,
        ["--aura-dy" as string]: auraFit.dy,
        ["--aura-scale" as string]: auraFit.scale,
        ...stageFit,
      }}
    >
      <span className="pet-stage">
        {stagePic.previous && <span className="pet-stage-image" style={{ backgroundImage: `url("${stagePic.previous}")` }} />}
        <span className={`pet-stage-image${stagePic.previous ? " is-age-in" : ""}`} style={{ backgroundImage: `url("${stagePic.current}")` }} />
      </span>
      <span className="pet-aura-layer">
        <img className="pet-master-aura-video" src={poster.current} alt="" />
        {poster.previous && <img className="pet-master-aura-video is-age-out" src={poster.previous} alt="" />}
        {playVideo && (
          <video
            key={aura.video}
            ref={videoRef}
            className={`pet-master-aura-video${videoReady ? " is-ready" : ""}`}
            src={aura.video}
            poster={poster.current}
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
            onLoadedData={() => setVideoReady(true)}
          />
        )}
      </span>
      <span className="pet-stage-fit">
        <span key={pet.current} className={`pet-age-layer${hidePet ? " is-care-hidden" : ""}`}>
          <img className={`${hatchClass}${showIdleFilm && idleReady ? " is-idle-hidden" : ""}`} src={pet.current} alt="" />
          {showIdleFilm && (
            <PetFilm
              key={idleSrc}
              src={idleSrc}
              videoRef={idleRef}
              loop
              className={`${hatchClass} pet-master-idle${idleReady ? " is-ready" : ""}`}
              onReady={() => setIdleReady(true)}
            />
          )}
        </span>
      </span>
    </span>
  );
}
