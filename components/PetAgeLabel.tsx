"use client";

import { useId } from "react";
import { petAgeName } from "@/lib/pets";

function SceneAgeMark({ stage }: { stage: number }) {
  const maskId = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className="h-4 w-4 shrink-0" aria-hidden="true">
      <mask id={maskId}>
        <circle cx="16" cy="16" r="16" fill="#fff" />
        <text
          x="16"
          y="16.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#000"
          fontSize={stage >= 10 ? 14 : 19}
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          {stage}
        </text>
      </mask>
      <circle cx="16" cy="16" r="16" fill="#fff" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function PetAgeCircle({ age }: { age: number }) {
  const stage = Math.max(0, Math.min(11, Math.floor(age)));
  const maskId = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <mask id={maskId}>
        <circle cx="16" cy="16" r="16" fill="#fff" />
        <text
          x="16"
          y="16.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#000"
          fontSize={stage >= 10 ? 15 : 19}
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          {stage}
        </text>
      </mask>
      <circle cx="16" cy="16" r="16" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function PetSceneAge({ age, named = false }: { age: number; named?: boolean }) {
  return (
    <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 inline-flex items-center gap-1 rounded bg-black/70 px-1 py-0.5 text-[10px] font-black leading-none text-white">
      <PetAgeCircle age={age} />
      {named ? <span>{petAgeName(age)}</span> : null}
    </span>
  );
}

export function PetAgeLabel({ age, ink = false }: { age: number; ink?: boolean }) {
  const stage = Math.max(0, Math.min(11, Math.floor(age)));
  return (
    <span className="inline-flex items-center gap-1">
      {ink ? (
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-black text-[8px] font-black leading-none text-white"
        >
          {stage}
        </span>
      ) : (
        <SceneAgeMark stage={stage} />
      )}
      <span>{petAgeName(age)}</span>
    </span>
  );
}
