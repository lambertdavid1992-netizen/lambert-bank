"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PetFilm } from "@/components/PetFilm";
import { petIdleSound } from "@/components/PetFeedFilm";
import { petAuraFit } from "@/lib/petAuraFit";
import { petFilmIsPhone, petFilmNeedsStack, peekPetFilmSrc, petMediaUrl, preloadPetFilm, syncPetLoop } from "@/lib/petFilm";
import { petCollectionAuraMedia, petCollectionIdleSrc, petCollectionStageSrc, petCollectionStillSrc } from "@/lib/petCollectionMedia";
import { watchCollectionPlay } from "@/lib/petCollectionPlay";
import { petPlayBlocked, subscribePetPlayHold, type PetPlayLayer } from "@/lib/petPlayHold";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { petIdleRoomStyle } from "@/components/PetFilmRoom";
import { petLevelHandoff, petLevelProgress, petStageFitStyle, petStageFootBetween, petStageSrc } from "@/lib/petStageFit";
import { petArtClass, petArtRoot, petCareSmooth } from "@/lib/pets";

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
  King: "nature",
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
    video: petMediaUrl(`/pets/auras/${stage}/${file}.mp4`),
    poster: petMediaUrl(`/pets/auras/${stage}/${file}.jpg`),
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
  King: "nature",
};

function petAgePlaceholder(variation: string, age = 0, petNo = 1) {
  const stage = petAgeStage(age);
  const folder = PLACEHOLDER_FOLDERS[variation] ?? "nature";
  return petMediaUrl(`${petArtRoot(petNo)}/ages/${folder}/${stage}.png`);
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
  return petMediaUrl(`${petArtRoot(petNo)}/idles/${folder}/${file}.webm`);
}

export function petAuraTone(variation: string) {
  return { core: "#ecfccb", flame: "#22c55e", outer: "#14532d", spark: "#bbf7d0", stage: "#000000", variation };
}

function useFadingImage(src: string, growOnSwap: boolean, fade = true, instant = false) {
  const [frame, setFrame] = useState({ current: src, previous: null as string | null, grow: false, id: 0 });
  const live = useRef(src);
  if (instant && (frame.current !== src || frame.previous)) {
    setFrame({ current: src, previous: null, grow: false, id: frame.id + 1 });
  }

  useEffect(() => {
    if (instant) {
      live.current = src;
      return;
    }
    if (!src) {
      live.current = "";
      setFrame((prev) => (prev.current || prev.previous ? { current: "", previous: null, grow: false, id: prev.id + 1 } : prev));
      return;
    }
    if (src === live.current) return;
    let cancel = false;
    const img = new Image();
    const show = () => {
      if (cancel) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const previous = !fade || reduce || live.current === src || !live.current ? null : live.current;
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
  }, [src, growOnSwap, fade, instant]);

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
  instantScene = false,
  collection = false,
  idleSound,
  playLayer = "page",
  advance = null,
}: {
  variation?: string;
  age?: number;
  stageAge?: number;
  compact?: boolean;
  still?: boolean;
  hidePet?: boolean;
  petNo?: number;
  eggScene?: boolean;
  instantScene?: boolean;
  collection?: boolean;
  idleSound?: boolean;
  playLayer?: PetPlayLayer;
  advance?: { from: number; video: HTMLVideoElement | null } | null;
}) {
  const stage = petAgeStage(age);
  const backdrop = eggScene ? "egg" : petAgeStage(stageAge ?? age);
  const [track, setTrack] = useState({ stage, variation });
  if (track.stage !== stage || track.variation !== variation) {
    setTrack({ stage, variation });
  }
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(!collection);
  const [seen, setSeen] = useState(!collection);
  const mediaOn = !collection || seen;
  const aura = collection ? petCollectionAuraMedia(variation) : petAuraMedia(variation, age);
  const petSrc = collection ? petCollectionStillSrc(variation, petNo) : petAgePlaceholder(variation, age, petNo);
  const idleSrc = collection ? petCollectionIdleSrc(variation, petNo) : petIdleMedia(variation, age, petNo);
  const advancing = Boolean(advance);
  const snapScene = advancing || instantScene;
  const poster = useFadingImage(mediaOn ? aura.poster : "", false, true, snapScene);
  const pet = useFadingImage(mediaOn ? petSrc : "", false, false, snapScene);
  const stageSrc = collection ? petCollectionStageSrc() : petStageBackground(backdrop);
  const stagePic = useFadingImage(mediaOn ? stageSrc : "", false, true, false);
  const stageReady = Boolean(stagePic.current) && stagePic.current === stageSrc;
  const videoRef = useRef<HTMLVideoElement>(null);
  const idleRef = useRef<HTMLVideoElement>(null);
  const [playVideo, setPlayVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [idleReady, setIdleReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const phoneFilms = useSyncExternalStore(subscribePhoneFilms, petFilmIsPhone, () => true);
  const playHeld = useSyncExternalStore(subscribePetPlayHold, () => petPlayBlocked(playLayer), () => false);
  const holdStill = still || (compact && phoneFilms);
  const playing = playVideo && !playHeld;
  const [auraSrc, setAuraSrc] = useState(() => peekPetFilmSrc(aura.video) ?? aura.video);
  const filmPreload = collection ? "none" : "auto";

  useEffect(() => {
    setReduceMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (holdStill) setPlayVideo(false);
  }, [holdStill]);

  useEffect(() => {
    if (!collection) {
      setNear(true);
      return;
    }
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setNear(visible);
        if (visible) setSeen(true);
      },
      { rootMargin: "160px" }
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [collection]);

  useEffect(() => {
    if (holdStill || playHeld) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (collection) {
      if (!near) {
        setPlayVideo(false);
        return;
      }
      return watchCollectionPlay(wrap, setPlayVideo);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setPlayVideo(Boolean(entry?.isIntersecting));
      },
      { rootMargin: "240px" }
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [holdStill, playHeld, idleSrc, aura.video, collection, near]);

  useEffect(() => {
    setVideoReady(false);
    setAuraSrc(peekPetFilmSrc(aura.video) ?? aura.video);
  }, [aura.video]);

  useEffect(() => {
    setIdleReady(false);
  }, [idleSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing) return;
    if (video.readyState >= 2) setVideoReady(true);
    if (compact) syncPetLoop(video, 0.04);
    void video.play().catch(() => {});
    if (!compact) return;
    const tick = window.setInterval(() => {
      if (!video.paused) syncPetLoop(video);
    }, 400);
    return () => window.clearInterval(tick);
  }, [playing, aura.video, auraSrc, compact]);

  useEffect(() => {
    const video = idleRef.current;
    if (!video) return;
    if (hidePet || !playing || holdStill || reduceMotion) {
      video.pause();
      if (!hidePet || !petCareSmooth(petNo)) return;
      // Care films end on the idle's opening pose, so resume from there.
      const rewind = window.setTimeout(() => {
        if (video.readyState >= 1) video.currentTime = 0;
      }, 150);
      return () => window.clearTimeout(rewind);
    }
    if (compact) syncPetLoop(video, 0.04);
    void video.play().catch(() => {});
  }, [playing, idleSrc, holdStill, hidePet, reduceMotion, petNo, compact]);

  useEffect(() => {
    const video = idleRef.current;
    const hearIdle = idleSound ?? !collection;
    const soundOn = Boolean(video) && playing && !holdStill && !hidePet && !reduceMotion && !advancing && hearIdle;
    if (!soundOn || !video) return;
    const sound = petIdleSound(age, petNo);
    preloadEffect(sound);
    armSounds();
    return followEffect(video, sound, { volume: 0.95, loop: true });
  }, [playing, idleSrc, idleReady, holdStill, hidePet, reduceMotion, advancing, collection, idleSound, age, petNo]);

  useEffect(() => {
    if (holdStill || collection) return;
    const stage = petAgeStage(age);
    const next = Math.min(11, stage + 1);
    const nextStage = new Image();
    nextStage.src = petStageBackground(next);
    if (compact) return;
    const file = AURA_FILES[variation] ?? "nature";
    const nextAura = petAuraStage(next);
    const nextPoster = new Image();
    nextPoster.src = petMediaUrl(`/pets/auras/${nextAura}/${file}.jpg`);
    const nextPet = new Image();
    nextPet.src = petAgePlaceholder(variation, next, petNo);
    preloadPetFilm(petMediaUrl(`/pets/auras/${nextAura}/${file}.mp4`));
    preloadPetFilm(petIdleMedia(variation, next, petNo));
  }, [variation, age, holdStill, petNo, compact, collection]);

  const hatchClass = `pet-master-hatchling${petArtClass(petNo)}${variation === "Rainbow" ? " is-rainbow" : ""}`;
  const showIdleFilm = playing && !holdStill && !reduceMotion;
  const idle = !collection && !holdStill && !advancing && (!showIdleFilm || hidePet);
  const auraFile = AURA_FILES[variation] ?? "nature";
  const auraFit = petAuraFit(age, petAuraStage(age), auraFile);
  const stageFit = petStageFitStyle(age, backdrop);
  const idleRoom = collection ? undefined : petIdleRoomStyle(petArtRoot(petNo), stage);
  const stageInRef = useRef<HTMLSpanElement>(null);
  const auraInRef = useRef<HTMLSpanElement>(null);
  const auraOutRef = useRef<HTMLSpanElement>(null);
  const petInRef = useRef<HTMLSpanElement>(null);
  const auraClock = useRef(0);
  const advanceFrom = advance ? petAgeStage(advance.from) : stage;
  const advanceVideo = advance?.video ?? null;
  const oldAura = advancing ? petAuraMedia(variation, advanceFrom) : null;
  const oldFit = advancing ? petAuraFit(advanceFrom, advanceFrom, auraFile) : null;

  useEffect(() => {
    if (!advancing) return;
    const stageIn = stageInRef.current;
    const auraIn = auraInRef.current;
    const auraOut = auraOutRef.current;
    const petIn = petInRef.current;
    const idleVideo = idleRef.current;
    const holdIdle = () => {
      if (!idleVideo) return;
      idleVideo.pause();
      if (idleVideo.currentTime > 0) idleVideo.currentTime = 0;
      if (idleVideo.readyState >= 2 && !petFilmNeedsStack()) setIdleReady(true);
    };
    if (idleVideo) {
      holdIdle();
      idleVideo.addEventListener("loadeddata", holdIdle);
    }
    const oldVideo = auraOut?.querySelector("video");
    const resumeAt = auraClock.current;
    if (oldVideo && resumeAt > 0) {
      const resume = () => {
        if (oldVideo.duration > 0) oldVideo.currentTime = resumeAt % oldVideo.duration;
      };
      if (oldVideo.readyState >= 1) resume();
      else oldVideo.addEventListener("loadedmetadata", resume, { once: true });
    }
    const fromFoot = petStageFootBetween(advanceFrom, stage, 0);
    const toFoot = petStageFootBetween(advanceFrom, stage, 1);
    const started = performance.now();
    let frame = 0;
    const paint = () => {
      const progress = advanceVideo
        ? petLevelProgress(advanceVideo)
        : Math.min(1, (performance.now() - started) / 2500);
      const foot = fromFoot + (toFoot - fromFoot) * progress;
      if (stageIn) stageIn.style.opacity = String(stageReady ? progress : 0);
      if (petIn) petIn.style.opacity = String(Math.min(1, petLevelHandoff(advanceVideo) * 2));
      if (auraIn) {
        auraIn.style.opacity = String(progress);
        auraIn.style.transform = `translateY(${((foot - toFoot) / 512) * 100}%)`;
      }
      if (auraOut) {
        auraOut.style.opacity = String(1 - progress);
        auraOut.style.transform = `translateY(${((foot - fromFoot) / 512) * 100}%)`;
      }
    };
    const tick = () => {
      paint();
      frame = window.requestAnimationFrame(tick);
    };
    paint();
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      idleVideo?.removeEventListener("loadeddata", holdIdle);
      for (const node of [stageIn, auraIn, petIn]) {
        if (!node) continue;
        node.style.opacity = "";
        node.style.transform = "";
      }
    };
  }, [advancing, advanceFrom, advanceVideo, stage, stageReady]);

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
        {advancing && <span className="pet-stage-image" style={{ backgroundImage: `url("${petStageBackground(advanceFrom)}")` }} />}
        {!advancing && stagePic.previous && <span className="pet-stage-image" style={{ backgroundImage: `url("${stagePic.previous}")` }} />}
        <span
          ref={stageInRef}
          className={`pet-stage-image${!advancing && stagePic.previous ? " is-age-in" : ""}`}
          style={{ backgroundImage: stageReady ? `url("${stagePic.current}")` : mediaOn ? `url("${stageSrc}")` : undefined, ...(advancing ? { opacity: 0 } : {}) }}
        />
      </span>
      {oldAura && oldFit && (
        <span
          ref={auraOutRef}
          className="pet-aura-layer"
          style={{
            ["--aura-ox" as string]: oldFit.originX,
            ["--aura-oy" as string]: oldFit.originY,
            ["--aura-dx" as string]: oldFit.dx,
            ["--aura-dy" as string]: oldFit.dy,
            ["--aura-scale" as string]: oldFit.scale,
            ...petStageFitStyle(advanceFrom),
          }}
        >
          <img className="pet-master-aura-video" src={oldAura.poster} alt="" />
          {playing && (
            <video className="pet-master-aura-video is-ready" src={oldAura.video} poster={oldAura.poster} muted loop playsInline autoPlay preload={filmPreload} />
          )}
        </span>
      )}
      <span ref={auraInRef} className="pet-aura-layer" style={advancing ? { opacity: 0 } : undefined}>
        {poster.current ? <img className="pet-master-aura-video" src={poster.current} alt="" /> : null}
        {poster.previous && <img className="pet-master-aura-video is-age-out" src={poster.previous} alt="" />}
        {playing && (
          <video
            key={aura.video}
            ref={videoRef}
            className={`pet-master-aura-video${videoReady ? " is-ready" : ""}`}
            src={auraSrc}
            poster={poster.current}
            muted
            loop
            playsInline
            autoPlay
            preload={filmPreload}
            onLoadedData={() => setVideoReady(true)}
            onTimeUpdate={(event) => {
              if (!advancing) auraClock.current = event.currentTarget.currentTime;
            }}
          />
        )}
      </span>
      <span ref={petInRef} className="pet-stage-fit" style={advancing ? { opacity: 0, ...idleRoom } : idleRoom}>
        <span key={pet.current} className={`pet-age-layer${petCareSmooth(petNo) ? " is-smooth" : ""}${hidePet && !advancing ? " is-care-hidden" : ""}`}>
          {pet.current ? <img className={`${hatchClass}${showIdleFilm && idleReady ? " is-idle-hidden" : ""}`} src={pet.current} alt="" /> : null}
          {showIdleFilm && (
            <PetFilm
              key={idleSrc}
              src={idleSrc}
              videoRef={idleRef}
              loop
              syncLoop={compact}
              preload={filmPreload}
              className={`${hatchClass} pet-master-idle${idleReady ? " is-ready" : ""}`}
              onReady={() => {
                setIdleReady(true);
                const video = idleRef.current;
                if (advancing && video) {
                  video.pause();
                  if (video.currentTime > 0) video.currentTime = 0;
                }
              }}
            />
          )}
        </span>
      </span>
    </span>
  );
}
