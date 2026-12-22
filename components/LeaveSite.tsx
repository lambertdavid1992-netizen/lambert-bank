"use client";

import { useEffect, useState } from "react";

export function openLeaveSite(href: string) {
  window.dispatchEvent(new CustomEvent("deez-leave", { detail: href }));
}

function hostOf(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return href;
  }
}

export default function LeaveSite() {
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    const onLeave = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (typeof next === "string" && next) setHref(next);
    };
    window.addEventListener("deez-leave", onLeave);
    return () => window.removeEventListener("deez-leave", onLeave);
  }, []);

  if (!href) return null;

  const close = () => setHref(null);
  const go = () => {
    window.open(href, "_blank", "noopener,noreferrer");
    setHref(null);
  };

  return (
    <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={close}>
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-black p-4 text-white">
          <h3 className="text-base font-bold">Leaving DeezChats</h3>
          <button type="button" onClick={close} className="cursor-pointer text-lg leading-none text-gray-400">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="space-y-4 p-5">
          <p className="text-xs font-medium leading-relaxed text-gray-700">
            You are leaving DeezChats to open {hostOf(href)}. That website may or may not be secure.
          </p>
          <p className="break-all font-mono text-[10px] leading-relaxed text-gray-500">{href}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={close}
              className="flex-1 cursor-pointer rounded border border-gray-300 bg-white py-2 text-xs font-bold text-gray-900 hover:bg-gray-50"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={go}
              className="flex-1 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
