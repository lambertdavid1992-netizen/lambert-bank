"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PetFilm } from "@/components/PetFilm";
import { petFilmNeedsStack, petStackSrc } from "@/lib/petFilm";
import { petArtRoot } from "@/lib/pets";

function subscribePhoneFilms() {
  return () => {};
}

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

function petAuraStage(age = 0, variation = "Nature") {
  const stage = petAgeStage(age);
  if (variation === "Aqua") return stage;
  if (stage <= 1) return 0;
  if (stage >= 10) return 9;
  return stage - 1;
}

function petAuraMedia(variation: string, age = 0) {
  const stage = petAuraStage(age, variation);
  const file = AURA_FILES[variation] ?? "nature";
  return {
    video: `/pets/auras/${stage}/${file}.mp4`,
    poster: `/pets/auras/${stage}/${file}.jpg`,
  };
}

function petStageBackground(age = 0) {
  return `/pets/stages/${petAgeStage(age)}.jpg`;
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

const STAGE_WASH: Record<string, string> = {
  Nature: "58, 179, 28",
  Aqua: "35, 142, 173",
  Shadow: "125, 86, 185",
  Inferno: "182, 78, 74",
  Volt: "161, 118, 27",
  Secret: "119, 119, 119",
  Rainbow: "168, 55, 182",
};

const WASH_PEAK_MS = 340;
const WASH_MS = 900;

function useStageWash(src: string) {
  const [shown, setShown] = useState(src);
  const [washId, setWashId] = useState(0);
  const live = useRef(src);

  useEffect(() => {
    if (src === live.current) return;
    let cancel = false;
    let peak = 0;
    const img = new Image();
    const show = () => {
      if (cancel) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      live.current = src;
      if (reduce) {
        setShown(src);
        setWashId(0);
        return;
      }
      setWashId((id) => id + 1);
      peak = window.setTimeout(() => {
        if (!cancel) setShown(src);
      }, WASH_PEAK_MS);
    };
    img.onload = show;
    img.onerror = show;
    img.src = src;
    return () => {
      cancel = true;
      window.clearTimeout(peak);
    };
  }, [src]);

  useEffect(() => {
    if (!washId) return;
    const id = window.setTimeout(() => setWashId(0), WASH_MS);
    return () => window.clearTimeout(id);
  }, [washId]);

  return { shown, washId };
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
}: {
  variation?: string;
  age?: number;
  stageAge?: number;
  compact?: boolean;
  still?: boolean;
  hidePet?: boolean;
  petNo?: number;
}) {
  const stage = petAgeStage(age);
  const backdrop = petAgeStage(stageAge ?? age);
  const [track, setTrack] = useState({ stage, variation });
  if (track.stage !== stage || track.variation !== variation) {
    setTrack({ stage, variation });
  }
  const aura = petAuraMedia(variation, age);
  const petSrc = petAgePlaceholder(variation, age, petNo);
  const idleSrc = petIdleMedia(variation, age, petNo);
  const poster = useFadingImage(aura.poster, false);
  const pet = useFadingImage(petSrc, false, false);
  const stagePic = useStageWash(petStageBackground(backdrop));
  const wash = STAGE_WASH[variation] ?? STAGE_WASH.Nature;
  const wrapRef = useRef<HTMLSpanElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frontVideoRef = useRef<HTMLVideoElement>(null);
  const idleRef = useRef<HTMLVideoElement>(null);
  const [playVideo, setPlayVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [frontReady, setFrontReady] = useState(false);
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
    setFrontReady(false);
  }, [aura.video]);

  useEffect(() => {
    setIdleReady(false);
  }, [idleSrc]);

  useEffect(() => {
    const video = videoRef.current;
    const front = frontVideoRef.current;
    if (!playVideo) return;
    if (video) {
      if (video.readyState >= 2) setVideoReady(true);
      void video.play().catch(() => {});
    }
    if (front) {
      if (front.readyState >= 2) setFrontReady(true);
      void front.play().catch(() => {});
    }
  }, [playVideo, aura.video]);

  useEffect(() => {
    const back = videoRef.current;
    const front = frontVideoRef.current;
    if (!back || !front || !playVideo) return;
    const sync = () => {
      if (Math.abs(front.currentTime - back.currentTime) > 0.05) {
        try {
          front.currentTime = back.currentTime;
        } catch {
          /* ignore seek errors while the front clip loads */
        }
      }
    };
    back.addEventListener("timeupdate", sync);
    return () => back.removeEventListener("timeupdate", sync);
  }, [playVideo, aura.video, videoReady, frontReady]);

  useEffect(() => {
    const video = idleRef.current;
    if (!video || !playVideo || holdStill || reduceMotion) return;
    void video.play().catch(() => {});
  }, [playVideo, idleSrc, holdStill, hidePet, reduceMotion]);

  useEffect(() => {
    if (holdStill) return;
    const stage = petAgeStage(age);
    const next = Math.min(11, stage + 1);
    const file = AURA_FILES[variation] ?? "nature";
    const nextAura = petAuraStage(next, variation);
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
  const auraSize = variation === "Aqua" ? "" : stage === 0 ? " is-aura-small" : stage === 11 ? " is-aura-large" : "";
  const auraReady = videoReady && frontReady;

  return (
    <span ref={wrapRef} className={`pet-master-aura${compact ? " is-compact" : ""}${idle ? " is-idle" : ""}${auraSize}`} aria-hidden="true">
      <span className="pet-stage">
        <span className="pet-stage-image" style={{ backgroundImage: `url("${stagePic.shown}")` }} />
      </span>
      <img className="pet-master-aura-video" src={poster.current} alt="" />
      {poster.previous && <img className="pet-master-aura-video is-age-out" src={poster.previous} alt="" />}
      {playVideo && (
        <video
          key={aura.video}
          ref={videoRef}
          className={`pet-master-aura-video${auraReady ? " is-ready" : ""}`}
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
      <img className="pet-master-aura-video is-aura-front" src={poster.current} alt="" />
      {poster.previous && <img className="pet-master-aura-video is-aura-front is-age-out" src={poster.previous} alt="" />}
      {playVideo && (
        <video
          key={`front-${aura.video}`}
          ref={frontVideoRef}
          className={`pet-master-aura-video is-aura-front${auraReady ? " is-ready" : ""}`}
          src={aura.video}
          poster={poster.current}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          onLoadedData={() => setFrontReady(true)}
          onError={() => setFrontReady(true)}
        />
      )}
      {stagePic.washId > 0 && (
        <span
          key={stagePic.washId}
          className="pet-stage-wash"
          style={{ ["--pet-wash" as string]: wash }}
        />
      )}
    </span>
  );
}
