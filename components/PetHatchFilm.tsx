"use client";

import { useEffect, useRef } from "react";
import { PetLevelFilm } from "@/components/PetLevelFilm";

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

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(close, reduced ? 700 : HATCH_MS + 800);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative aspect-square overflow-hidden bg-black">
      <PetLevelFilm variation={variation} hatch onDone={close} />
    </div>
  );
}
