"use client";

import { useEffect, useState } from "react";

interface Notice {
  title: string;
  message: string;
}

export function openSiteNotice(title: string, message: string) {
  window.dispatchEvent(new CustomEvent("deez-notice", { detail: { title, message } }));
}

export function openCreditNotice(message: string) {
  const low = message.toLowerCase().includes("not enough credit");
  openSiteNotice(low ? "Not enough credit" : "Credit", message);
}

export default function SiteNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<Notice>).detail;
      if (detail?.message) setNotice(detail);
    };
    window.addEventListener("deez-notice", onNotice);
    return () => window.removeEventListener("deez-notice", onNotice);
  }, []);

  if (!notice) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[100001]">
      <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
        <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
          <h3 className="text-base font-bold text-white">{notice.title}</h3>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-700 font-medium leading-relaxed">{notice.message}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="w-full py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
