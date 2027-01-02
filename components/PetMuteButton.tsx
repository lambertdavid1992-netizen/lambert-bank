"use client";

import { useSyncExternalStore } from "react";
import { armSounds, followEffect } from "@/lib/sfx";

const KEY = "deez-pet-muted";
const listeners = new Set<() => void>();
const playing = new Set<() => void>();
let muted: boolean | null = null;

function isMuted() {
  if (muted == null) {
    try {
      muted = localStorage.getItem(KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function toggle() {
  muted = !isMuted();
  try {
    localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    /* The choice still holds until the page reloads. */
  }
  if (muted) for (const stop of [...playing]) stop();
  else armSounds();
  for (const listener of listeners) listener();
}

export function usePetMuted() {
  return useSyncExternalStore(subscribe, isMuted, () => false);
}

/** Plays a raising sound unless pet sounds are muted. */
export function followPetEffect(video: HTMLVideoElement | null, url: string) {
  if (isMuted()) return () => undefined;
  const halt = followEffect(video, url, { volume: 0.95 });
  const stop = () => {
    playing.delete(stop);
    halt();
  };
  playing.add(stop);
  return stop;
}

export function PetMuteButton() {
  const off = usePetMuted();
  const label = off ? "Unmute pet sounds" : "Mute pet sounds";
  return (
    <button type="button" className="pet-mute-button" onClick={toggle} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor" />
        {off ? <path d="m16 9 6 6m0-6-6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
      </svg>
    </button>
  );
}
