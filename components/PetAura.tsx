"use client";

import { useEffect, useRef, useState } from "react";

const AURA_FILES: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "rainbow",
};

function petAgeStage(age = 0) {
  return Math.max(0, Math.min(11, Math.floor(age)));
}

function petAuraStage(age = 0) {
  const stage = petAgeStage(age);
  if (stage <= 1) return 0;
  if (stage >= 10) return 9;
  return stage - 1;
}

function petAuraMedia(variation: string, age = 0) {
  const stage = petAuraStage(age);
  const file = AURA_FILES[variation] ?? "nature";
  return {
    video: `/pets/auras/${stage}/${file}.mp4`,
    poster: `/pets/auras/${stage}/${file}.jpg`,
  };
}

const PLACEHOLDER_FOLDERS: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
};

function petAgePlaceholder(variation: string, age = 0) {
  const stage = petAgeStage(age);
  const folder = PLACEHOLDER_FOLDERS[variation] ?? "nature";
  return `/pets/ages/${folder}/${stage}.png`;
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

function petIdleMedia(variation: string, age = 0) {
  const stage = petAgeStage(age);
  const folder = IDLE_FOLDERS[stage] ?? "hatchling";
  const file = PLACEHOLDER_FOLDERS[variation] ?? "nature";
  return `/pets/idles/${folder}/${file}.webm`;
}

export function petAuraTone(variation: string) {
  return { core: "#ecfccb", flame: "#22c55e", outer: "#14532d", spark: "#bbf7d0", stage: "#000000", variation };
}

function useFadingImage(src: string, growOnSwap: boolean) {
  const [frame, setFrame] = useState({ current: src, previous: null as string | null, grow: false, id: 0 });
  const live = useRef(src);

  useEffect(() => {
    if (src === live.current) return;
    let cancel = false;
    const img = new Image();
    const show = () => {
      if (cancel) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const previous = reduce || live.current === src ? null : live.current;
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
  }, [src, growOnSwap]);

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
  compact = false,
  still = false,
  hidePet = false,
}: {
  variation?: string;
  age?: number;
  compact?: boolean;
  still?: boolean;
  hidePet?: boolean;
}) {
  const stage = petAgeStage(age);
  const [track, setTrack] = useState({ stage, variation, grow: false });
  if (track.stage !== stage || track.variation !== variation) {
    setTrack({
      stage,
      variation,
      grow: track.variation === variation && track.stage !== stage,
    });
  }
  const aura = petAuraMedia(variation, age);
  const petSrc = petAgePlaceholder(variation, age);
  const idleSrc = petIdleMedia(variation, age);
  const poster = useFadingImage(aura.poster, false);
  const pet = useFadingImage(petSrc, track.grow);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const idleRef = useRef<HTMLVideoElement>(null);
  const [playVideo, setPlayVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [idleReady, setIdleReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    setReduceMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (still) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPlayVideo(Boolean(entry?.isIntersecting)),
      { rootMargin: "80px" }
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [still]);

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
    if (!video || !playVideo || still || hidePet || reduceMotion) return;
    if (video.readyState >= 2) setIdleReady(true);
    void video.play().catch(() => {});
  }, [playVideo, idleSrc, still, hidePet, reduceMotion]);

  useEffect(() => {
    const stage = petAgeStage(age);
    const next = Math.min(11, stage + 1);
    const file = AURA_FILES[variation] ?? "nature";
    const nextAura = petAuraStage(next);
    const nextPoster = new Image();
    nextPoster.src = `/pets/auras/${nextAura}/${file}.jpg`;
    const nextPet = new Image();
    nextPet.src = petAgePlaceholder(variation, next);
    const nextVideo = document.createElement("video");
    nextVideo.preload = "auto";
    nextVideo.muted = true;
    nextVideo.src = `/pets/auras/${nextAura}/${file}.mp4`;
    nextVideo.load();
    const nextIdle = document.createElement("video");
    nextIdle.preload = "auto";
    nextIdle.muted = true;
    nextIdle.src = petIdleMedia(variation, next);
    nextIdle.load();
    return () => {
      nextVideo.src = "";
      nextIdle.src = "";
    };
  }, [variation, age]);

  const hatchClass = `pet-master-hatchling${variation === "Rainbow" ? " is-rainbow" : ""}`;
  const showIdleFilm = playVideo && !still && !hidePet && !reduceMotion;
  const idle = !still && !pet.grow && !pet.previous && !showIdleFilm;
  const auraSize = stage === 0 ? " is-aura-small" : stage === 11 ? " is-aura-large" : "";

  return (
    <span ref={wrapRef} className={`pet-master-aura${compact ? " is-compact" : ""}${idle ? " is-idle" : ""}${auraSize}`} aria-hidden="true">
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
      {!hidePet && pet.previous && (
        <span className="pet-age-layer is-age-out">
          <img className={hatchClass} src={pet.previous} alt="" />
        </span>
      )}
      {!hidePet && (
        <span key={pet.current} className={`pet-age-layer${pet.grow ? " is-age-in" : ""}`}>
          <img className={`${hatchClass}${showIdleFilm && idleReady ? " is-idle-hidden" : ""}`} src={pet.current} alt="" />
          {showIdleFilm && (
            <video
              key={idleSrc}
              ref={idleRef}
              className={`${hatchClass} pet-master-idle${idleReady ? " is-ready" : ""}`}
              muted
              loop
              playsInline
              autoPlay
              preload="auto"
              onLoadedData={() => setIdleReady(true)}
              onPlaying={() => setIdleReady(true)}
            >
              <source src={idleSrc} type="video/webm" />
            </video>
          )}
        </span>
      )}
    </span>
  );
}
