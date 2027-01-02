"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { armSounds, playEffect } from "@/lib/sfx";
import { petLook, type PetTradeItem } from "@/lib/pets";
import { holdPetPagePlay } from "@/lib/petPlayHold";

const SPARKS = ["#fde68a", "#fbbf24", "#86efac", "#7dd3fc", "#ffffff", "#fb7185"];

export function PetOpenShow({ items, onDone }: { items: PetTradeItem[]; onDone: () => void }) {
  const ordered = useMemo(
    () => [...items].sort((a, b) => a.pet_no - b.pet_no || a.variation - b.variation),
    [items]
  );
  const [index, setIndex] = useState(0);
  const current = ordered[index];
  const shown = current ? petLook(current.pet_no, current.variation) : null;
  const pet = shown?.pet ?? null;
  const look = shown?.variation ?? null;

  useEffect(() => holdPetPagePlay(), []);

  useEffect(() => {
    if (!current) return;
    armSounds();
    void playEffect("/sfx/pet-hatch.wav", { volume: 0.95, maxMs: 1400 });
  }, [current, index]);

  if (!current || !pet || !look) return null;

  return createPortal(
    <div
      role="dialog"
      aria-label={`${pet.name} opened`}
      className="fixed inset-0 z-[100002] flex items-center justify-center overflow-hidden bg-black/80 p-4"
      style={{ background: "radial-gradient(circle at 50% 42%, #86efac66 0%, rgba(0,0,0,.9) 62%)" }}
    >
      <style>{`
        @keyframes pet-open-rays { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes pet-open-pop { 0% { transform: scale(.35); opacity: 0 } 18% { transform: scale(1.08) rotate(-8deg); opacity: 1 } 36% { transform: rotate(8deg) } 54% { transform: rotate(-5deg) } 72% { transform: scale(1.04) } 100% { transform: none } }
        @keyframes pet-open-spark { 0% { transform: translate(-50%,-50%) scale(.2); opacity: 0 } 20% { opacity: 1 } 100% { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(1); opacity: 0 } }
      `}</style>
      <div className="pointer-events-none absolute left-1/2 top-[42%] h-[70vw] max-h-[28rem] w-[70vw] max-w-[28rem] -translate-x-1/2 -translate-y-1/2">
        <div
          className="absolute inset-0 rounded-full opacity-80"
          style={{
            background: "conic-gradient(from 0deg, transparent 0 12deg, #fde68a55 12deg 18deg, transparent 18deg 36deg)",
            animation: "pet-open-rays 8s linear infinite",
          }}
        />
        {SPARKS.map((color, spark) => (
          <span
            key={`${index}-${spark}`}
            className="absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-full"
            style={{
              background: color,
              ["--dx" as string]: `${Math.cos((spark / SPARKS.length) * Math.PI * 2) * 140}px`,
              ["--dy" as string]: `${Math.sin((spark / SPARKS.length) * Math.PI * 2) * 140}px`,
              animation: `pet-open-spark 900ms ease-out ${spark * 40}ms both`,
            }}
          />
        ))}
      </div>
      <div className="relative w-full max-w-xs overflow-hidden rounded-xl border border-gray-200 bg-white text-center shadow-2xl">
        <div className="bg-black px-4 py-3 text-sm font-black text-white">Pet opened</div>
        <div className="h-1 bg-brand" />
        <div className="p-4">
          <div
            key={`${current.pet_no}-${current.variation}-${index}`}
            className="mx-auto w-full max-w-[16rem] overflow-hidden rounded-lg border border-gray-200"
            style={{ animation: "pet-open-pop 900ms ease-out both" }}
          >
            <PetTradeFace petNo={current.pet_no} variation={current.variation} copies={current.copies} points={current.points} large />
          </div>
          <p className="mt-3 text-xs font-bold text-gray-600">{index + 1} of {ordered.length}</p>
          <button
            type="button"
            onClick={() => {
              if (index + 1 >= ordered.length) onDone();
              else setIndex((value) => value + 1);
            }}
            className="mt-3 w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900"
          >
            {index + 1 >= ordered.length ? "Done" : "Next pet"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
