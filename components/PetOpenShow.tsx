"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchTradeCards, useLiveCards } from "@/lib/petCards";
import { createClient } from "@/lib/supabase/client";
import { createPortal } from "react-dom";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { armSounds, playEffect } from "@/lib/sfx";
import { PET_DAYS_LABEL, formatPetDays, petTradeCards, petTradeCount } from "@/lib/petGrowth";
import { petLook, type PetTradeItem } from "@/lib/pets";
import { holdPetPagePlay } from "@/lib/petPlayHold";

const SPARKS = ["#fde68a", "#fbbf24", "#86efac", "#7dd3fc", "#ffffff", "#fb7185"];

export function PetOpenShow({ tradeId, items, onDone }: { tradeId: string; items: PetTradeItem[]; onDone: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [start] = useState(items);
  const [loaded, setLoaded] = useState(() => petTradeCards(start));
  const ordered = useLiveCards(loaded);
  const [failed, setFailed] = useState(false);
  const total = failed ? loaded.length : petTradeCount(start);
  const [index, setIndex] = useState(0);
  const current = ordered[Math.min(index, ordered.length - 1)];
  const have = loaded.length;
  useEffect(() => {
    if (have >= total || index < have - 3) return;
    let alive = true;
    fetchTradeCards(supabase, tradeId, start, have).then(
      (page) => alive && setLoaded((cards) => (cards.length === have ? [...cards, ...page.cards] : cards)),
      () => alive && setFailed(true),
    );
    return () => { alive = false; };
  }, [supabase, tradeId, start, have, total, index]);
  const shown = current ? petLook(current.petNo, current.variation) : null;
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
      className="fixed inset-0 z-[100002] flex flex-col overflow-hidden overscroll-none bg-white"
      style={{ background: "radial-gradient(circle at 50% 42%, #86efac66 0%, rgba(0,0,0,.9) 62%)" }}
    >
      <style>{`
        @keyframes pet-open-rays { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes pet-open-pop { 0% { transform: scale(.35); opacity: 0 } 18% { transform: scale(1.08) rotate(-8deg); opacity: 1 } 36% { transform: rotate(8deg) } 54% { transform: rotate(-5deg) } 72% { transform: scale(1.04) } 100% { transform: none } }
        @keyframes pet-open-spark { 0% { transform: translate(-50%,-50%) scale(.2); opacity: 0 } 20% { opacity: 1 } 100% { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(1); opacity: 0 } }
      `}</style>
      <div className="shrink-0 bg-black px-4 py-3 text-center text-base font-bold text-white">Pet opened</div>
      <div className="h-1 shrink-0 bg-brand" />
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-hidden p-3 text-center" style={{ background: "radial-gradient(circle at 50% 45%, #86efac66 0%, rgba(0,0,0,.9) 62%)" }}>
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
        <div className="pet-detail-stage relative w-full">
          <div
            key={`${current.petNo}-${current.variation}-${index}`}
            className="mx-auto w-[min(100cqw,75cqh)] shrink-0"
            style={{ animation: "pet-open-pop 900ms ease-out both" }}
          >
            <PetTradeFace card={current} large />
          </div>
        </div>
          <p className="relative text-sm font-bold text-white">{PET_DAYS_LABEL}: {formatPetDays(current.days)} · {index + 1} of {total}</p>
          <button
            type="button"
            onClick={() => {
              if (index + 1 >= total) onDone();
              else if (index + 1 < ordered.length) setIndex((value) => value + 1);
            }}
            className="relative w-full max-w-md shrink-0 cursor-pointer rounded bg-brand py-2.5 text-sm font-bold text-gray-900"
          >
            {index + 1 >= total ? "Done" : "Next pet"}
          </button>
          {total - index > 2 && (
            <button type="button" onClick={onDone} className="relative shrink-0 cursor-pointer px-3 py-1 text-xs font-bold text-white">Skip all</button>
          )}
      </div>
    </div>,
    document.body
  );
}
