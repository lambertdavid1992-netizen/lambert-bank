"use client";

import GiftMark from "@/components/GiftMark";
import { GIFTS, formatCredit, type Gift } from "@/lib/socialUpgrade";

export default function GiftPicker({
  onPick,
  onClose,
  className = "",
  busy = false,
  note,
  hideOverlay = false,
}: {
  onPick: (gift: Gift) => void;
  onClose: () => void;
  className?: string;
  busy?: boolean;
  note?: string;
  hideOverlay?: boolean;
}) {
  return (
    <>
      {!hideOverlay && <button type="button" aria-label="Close gifts" className="fixed inset-0 z-40 cursor-default bg-transparent" onClick={onClose} />}
      <div className={`z-50 overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl ${className}`}>
        <div className="flex items-center justify-between gap-2 bg-black px-3 py-2.5 text-white">
          <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-brand" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="8" width="18" height="4" rx="1" />
              <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8Zm0 0h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8Z" />
            </svg>
            Send a gift
          </p>
          {note && <p className="mt-0.5 truncate text-[11px] text-white/60">{note}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gifts"
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>
        <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto overscroll-contain bg-gray-50 p-2">
          {GIFTS.map((gift) => (
            <button
              key={gift.id}
              type="button"
              disabled={busy}
              onClick={() => onPick(gift)}
              className="group flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-1 py-2.5 text-center shadow-2xs transition hover:border-brand hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GiftMark mark={gift.mark} className="h-10 w-10 transition group-hover:scale-110" animated alt={gift.name} />
              <span className="w-full truncate text-[10px] font-bold text-gray-900">{gift.name}</span>
              <span className="rounded-full bg-brand px-2 py-0.5 font-mono text-[10px] font-bold text-gray-900">{formatCredit(gift.cents)}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
