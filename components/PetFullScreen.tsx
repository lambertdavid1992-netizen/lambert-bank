"use client";

import { useEffect, useRef } from "react";
import { lockPageScroll } from "@/lib/scrollLock";

function leaveFullScreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

let detailWanted = false;
let detailOwned = false;

/** Call from the click that opens a pet's details. */
export function enterDetailFullScreen() {
  detailWanted = true;
  if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen().then(() => {
    if (detailWanted) detailOwned = true;
    else leaveFullScreen();
  }).catch(() => {});
}

/** Leaves full screen with the details, and closes the details when the browser leaves full screen. */
export function useDetailFullScreen(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onChange = () => {
      if (document.fullscreenElement) return;
      detailOwned = false;
      closeRef.current();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      detailWanted = false;
      if (detailOwned) leaveFullScreen();
      detailOwned = false;
    };
  }, [open]);
}

/** Keeps the browser's full screen in step with the raised card view. */
export function usePetFullScreen(open: boolean, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!open) {
      leaveFullScreen();
      return;
    }
    const onChange = () => {
      if (!document.fullscreenElement) setOpen(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [open, setOpen]);
  useEffect(() => leaveFullScreen, []);
}

export function PetFullScreenButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      className="pet-mute-button pet-full-button"
      onClick={() => {
        // The whole page goes full screen so dialogs and notices stay visible.
        // Browsers without support keep the in-page view.
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        onOpen();
      }}
      title="Full screen"
      aria-label="Raise pet in full screen"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      </svg>
    </button>
  );
}

export function PetFullScreenClose({ onClose, hold = false }: { onClose: () => void; hold?: boolean }) {
  useEffect(() => lockPageScroll(), []);
  useEffect(() => {
    if (hold) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"][aria-modal="true"]')) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hold, onClose]);
  return (
    <button type="button" autoFocus onClick={onClose} aria-label="Close full screen" title="Close" className="pet-full-close">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}
