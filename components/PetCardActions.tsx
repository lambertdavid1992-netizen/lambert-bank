"use client";

import { PetReelButton } from "@/components/PetHighlightReel";
import { PetTradeHandIcon } from "@/components/PetTradeDialog";

/** The four buttons along the bottom of a collection card. */
export function PetCardActions({ onOpen, onReel, onSell, onTrade }: { onOpen?: () => void; onReel: () => void; onSell: () => void; onTrade: () => void }) {
  return (
    <>
      <button
        type="button"
        disabled={!onOpen}
        aria-label="Open card details"
        title="Card details"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen?.();
        }}
        className="pet-collectible-action is-search"
      >
        <svg viewBox="0.5 0.5 15 15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="6.6" cy="6.6" r="3.7" />
          <path d="M9.5 9.5 13.2 13.2" strokeLinecap="round" />
        </svg>
      </button>
      <PetReelButton className="pet-collectible-action is-play" onClick={() => onReel()} />
      <button
        type="button"
        aria-label="Sell pet"
        title="Sell pet"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSell();
        }}
        className="pet-collectible-action is-sell"
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 1.5v13M11 5c-.4-1.2-1.5-2-3-2-1.7 0-3 .9-3 2.4C5 8.3 11 7.4 11 10.5c0 1.5-1.3 2.5-3 2.5-1.6 0-2.7-.8-3.1-2" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Trade"
        title="Trade"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onTrade();
        }}
        className="pet-collectible-action is-trade"
      >
        <PetTradeHandIcon />
      </button>
    </>
  );
}
