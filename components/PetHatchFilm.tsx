"use client";

import { useEffect, useRef } from "react";
import { petHatchSound } from "@/components/PetFeedFilm";
import { PetAura } from "@/components/PetAura";
import { PetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, followEffect, playEffect, preloadEffect } from "@/lib/sfx";

const HATCH_MS = 3040;

export function HatchFilm({ variation, petNo = 1, onDone }: { variation: string; petNo?: number; onDone: () => void }) {
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  const sounded = useRef(false);
  const hold = useRef(0);
  const stopSound = useRef<(() => void) | null>(null);
  const startSound = (video?: HTMLVideoElement | null) => {
    if (sounded.current) return;
    sounded.current = true;
    armSounds();
    if (video) stopSound.current = followEffect(video, petHatchSound(petNo), { volume: 0.95 });
    else void playEffect(petHatchSound(petNo), { volume: 0.95 });
  };

  useEffect(() => {
    preloadEffect(petHatchSound(petNo));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) startSound();
    const fallback = window.setTimeout(close, reduced ? 700 : HATCH_MS + 4000);
    return () => {
      window.clearTimeout(fallback);
      window.clearTimeout(hold.current);
      stopSound.current?.();
    };
  }, [petNo]);

  const holdFromReady = (video: HTMLVideoElement | null) => {
    startSound(video);
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(close, HATCH_MS + 800);
  };

  return (
    <div className="relative isolate aspect-square overflow-hidden bg-black">
      <PetAura variation={variation} age={0} petNo={petNo} hidePet eggScene still />
      <PetLevelFilm variation={variation} petNo={petNo} hatch onReady={holdFromReady} onDone={close} />
    </div>
  );
}
