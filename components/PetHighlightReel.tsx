"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PetAura } from "@/components/PetAura";
import { PetFeedFilm, type PetCareFilmKind } from "@/components/PetFeedFilm";
import { PetLevelFilm } from "@/components/PetLevelFilm";
import { petHighlightClips, type PetHighlightClip } from "@/lib/petHighlight";
import { preloadPetFilm } from "@/lib/petFilm";
import { petStageSrc } from "@/lib/petStageFit";
import { petLook, petShownVariation } from "@/lib/pets";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { holdPetPagePlay } from "@/lib/petPlayHold";
import { lockPageScroll } from "@/lib/scrollLock";

function ReelClip({
  clip,
  petNo,
  variation,
  armed,
  freeze = false,
  onReady,
  onDone,
  onFail,
}: {
  clip: PetHighlightClip;
  petNo: number;
  variation: string;
  armed: boolean;
  freeze?: boolean;
  onReady: (video: HTMLVideoElement | null) => void;
  onDone: () => void;
  onFail?: () => void;
}) {
  const hatch = clip.kind === "hatch";
  const level = clip.kind === "level" || clip.kind === "end";
  const care = clip.kind === "water" || clip.kind === "feed" || clip.kind === "play" || clip.kind === "train";
  const readyVideo = useRef<HTMLVideoElement | null | undefined>(undefined);
  const readyFn = useRef(onReady);
  readyFn.current = onReady;
  const handleReady = (video: HTMLVideoElement | null) => {
    readyVideo.current = video;
    readyFn.current(video);
  };
  useEffect(() => {
    if (!armed || readyVideo.current === undefined) return;
    readyFn.current(readyVideo.current);
  }, [armed]);
  return (
    <span className={`absolute inset-0 ${armed || freeze ? "z-[5]" : "z-[4] opacity-0"}`}>
      {care && (
        <PetFeedFilm
          age={clip.age}
          variation={variation}
          petNo={petNo}
          kind={clip.kind as PetCareFilmKind}
          armed={armed}
          freeze={freeze || !armed}
          onReady={handleReady}
          onDone={onDone}
          onFail={onFail}
        />
      )}
      {(hatch || level) && (
        <PetLevelFilm
          fromAge={clip.fromAge}
          variation={variation}
          petNo={petNo}
          hatch={hatch}
          end={clip.kind === "end"}
          armed={armed}
          freeze={freeze || !armed}
          holdEnd
          onReady={handleReady}
          onDone={onDone}
          onFail={onFail}
        />
      )}
    </span>
  );
}

export function PetHighlightReel({
  petNo,
  variation,
  onClose,
}: {
  petNo: number;
  variation: number;
  onClose: () => void;
}) {
  const look = petLook(petNo, variation);
  const variationName = look?.variation.name ?? "";
  const clips = useMemo(() => (variationName ? petHighlightClips(petNo, variationName) : []), [petNo, variationName]);
  const [index, setIndex] = useState(0);
  const [levelVideo, setLevelVideo] = useState<HTMLVideoElement | null>(null);
  const stopSound = useRef<(() => void) | null>(null);
  const nextReady = useRef(false);
  const waiting = useRef(false);
  const clip = clips[index] ?? null;
  const upcoming = clips[index + 1] ?? null;

  useEffect(() => holdPetPagePlay(), []);
  useEffect(() => lockPageScroll(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const egg = new Image();
    egg.src = petStageSrc("egg");
    for (let age = 0; age <= 11; age += 1) {
      const stage = new Image();
      stage.src = petStageSrc(age);
    }
  }, []);

  useEffect(() => {
    nextReady.current = false;
    waiting.current = false;
    setLevelVideo(null);
    const currentSound = clips[index]?.sound;
    const nextSound = clips[index + 1]?.sound;
    if (currentSound) preloadEffect(currentSound);
    if (nextSound) preloadEffect(nextSound);
    for (let step = 2; step <= 6; step += 1) {
      const ahead = clips[index + step];
      if (!ahead) continue;
      preloadPetFilm(ahead.src);
      if (ahead.sound) preloadEffect(ahead.sound);
    }
  }, [index, petNo, variationName]);

  useEffect(() => {
    return () => {
      stopSound.current?.();
      stopSound.current = null;
    };
  }, [index]);

  if (!look || !clip) return null;

  const goNext = () => {
    stopSound.current?.();
    stopSound.current = null;
    waiting.current = false;
    if (index + 1 >= clips.length) onClose();
    else setIndex(index + 1);
  };

  const startSound = (video: HTMLVideoElement | null) => {
    if (!clip.sound) return;
    armSounds();
    stopSound.current?.();
    stopSound.current = followEffect(video, clip.sound, { volume: 0.95 });
  };

  const hatch = clip.kind === "hatch";
  const level = clip.kind === "level";
  const auraAge = hatch ? 0 : level ? (clip.fromAge ?? 0) + 1 : clip.age;
  const advance = level && levelVideo ? { from: clip.fromAge ?? 0, video: levelVideo } : null;
  const sceneAge = hatch ? 0 : level && !advance ? (clip.fromAge ?? 0) : auraAge;

  return (
    <div className="fixed inset-0 z-[100002] flex flex-col overflow-hidden overscroll-none bg-black">
      <div className="flex h-full w-full flex-col overflow-hidden bg-black">
        <div className="flex shrink-0 items-center justify-between bg-black px-4 py-3 text-white">
          <h3 className="text-base font-bold">
            {look.pet.name} {petShownVariation(petNo, look.variation.name) === "OP" ? "" : `${petShownVariation(petNo, look.variation.name)} `}highlights
          </h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white" aria-label="Close highlights">
            ✕
          </button>
        </div>
        <div className="h-1 shrink-0 bg-brand" />
        <div className="relative isolate flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black [container-type:size]">
        <div className="pet-reel-backdrop" aria-hidden="true" style={{ backgroundImage: `url("${petStageSrc(hatch ? "egg" : sceneAge)}")` }} />
        <div className="pet-reel-scene relative isolate shrink-0 overflow-hidden bg-black">
          <PetAura
            variation={look.variation.name}
            age={auraAge}
            stageAge={sceneAge}
            petNo={petNo}
            hidePet
            eggScene={hatch}
            instantScene
            playLayer="front"
            advance={advance}
          />
          <ReelClip
            key={clip.key}
            clip={clip}
            petNo={petNo}
            variation={look.variation.name}
            armed
            onReady={(video) => {
              if (level) setLevelVideo(video);
              startSound(video);
            }}
            onDone={() => {
              if (!upcoming) {
                goNext();
                return;
              }
              if (nextReady.current) goNext();
              else waiting.current = true;
            }}
          />
          {upcoming && (
            <ReelClip
              key={upcoming.key}
              clip={upcoming}
              petNo={petNo}
              variation={look.variation.name}
              armed={false}
              onReady={() => {
                nextReady.current = true;
                if (waiting.current) goNext();
              }}
              onDone={() => {}}
              onFail={() => {
                nextReady.current = true;
                if (waiting.current) goNext();
              }}
            />
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

export function PetReelButton({ onClick, label = "Play highlights reel", className = "text-white" }: { onClick: () => void; label?: string; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      className={`relative z-10 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center ${className}`}
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor" aria-hidden="true">
        <path d="M2.2 3.2h2.1v9.6H2.2zm9.5 0h2.1v9.6h-2.1zM6.1 4.1 12 8 6.1 11.9z" />
      </svg>
    </button>
  );
}
