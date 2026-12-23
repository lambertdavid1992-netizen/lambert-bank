"use client";

import { useEffect, useRef } from "react";
import { PetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, playEffect } from "@/lib/sfx";

const HATCH_MS = 3040;

export function HatchFilm({ variation, onDone }: { variation: string; onDone: () => void }) {
  const done = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  const sounded = useRef(false);
  const startSound = () => {
    if (sounded.current) return;
    sounded.current = true;
    armSounds();
    void playEffect("/sfx/pet-hatch-film.wav", { volume: 0.95 });
  };

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) startSound();
    const timer = window.setTimeout(close, reduced ? 700 : HATCH_MS + 800);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative aspect-square overflow-hidden bg-cover bg-center" style={{ backgroundImage: 'url("/pets/stages/0.jpg")' }}>
      <PetLevelFilm variation={variation} hatch onReady={startSound} onDone={close} />
    </div>
  );
}
