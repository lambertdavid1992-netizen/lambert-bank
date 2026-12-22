"use client";

import { useEffect, useRef, useState } from "react";

export default function PdfPages({ data }: { data: ArrayBuffer }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const copy = data.slice(0);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
        const pdf = await pdfjs.getDocument({ data: copy }).promise;
        const host = hostRef.current;
        if (!host || cancelled) return;
        host.replaceChildren();
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNumber);
          const unscaled = page.getViewport({ scale: 1 });
          const width = host.clientWidth || 320;
          const viewport = page.getViewport({ scale: Math.min(2, width / unscaled.width) });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "mb-3 h-auto w-full bg-white";
          const context = canvas.getContext("2d");
          if (!context) continue;
          host.appendChild(canvas);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open that PDF.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data]);

  return (
    <div ref={hostRef} className="h-[70vh] w-[95vw] max-w-3xl overflow-y-auto rounded-xl bg-white p-2">
      {error ? <p className="p-4 text-xs font-bold text-gray-900">{error}</p> : null}
    </div>
  );
}
