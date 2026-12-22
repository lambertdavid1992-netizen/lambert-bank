"use client";

import { useRef, useSyncExternalStore, type ReactNode } from "react";

export type LiveTextStore = {
  get: () => string;
  set: (next: string) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createLiveText(initial = ""): LiveTextStore {
  let text = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    set: (next: string) => {
      if (next === text) return;
      text = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useLiveText(initial = ""): LiveTextStore {
  const store = useRef<LiveTextStore | null>(null);
  if (!store.current) store.current = createLiveText(initial);
  return store.current;
}

/** Re-renders only this slot when the composer text changes, not the page around it. */
export function LiveText({ store, children }: { store: LiveTextStore; children: (text: string) => ReactNode }) {
  const text = useSyncExternalStore(store.subscribe, store.get, store.get);
  return children(text);
}
