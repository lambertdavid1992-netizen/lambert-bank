"use client";

import { useLayoutEffect, useRef } from "react";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { formatRetail } from "@/lib/money";
import { petCareClicksNeeded, petCarePriceCents, petRaiseClicksDone } from "@/lib/pets";

export type PetCareCounts = Record<PetCareAction, number>;

const ACTIONS: PetCareAction[] = ["water", "feed", "play", "train"];
const px = (value: string) => Number.parseFloat(value) || 0;

/** Next click price for each care action, sized to fill the card's spare info panel. */
export function PetCarePrices({ petNo, variation, age, counts }: { petNo: number; variation: number; age: number; counts: Record<PetCareAction, number> }) {
  const needed = petCareClicksNeeded(age);
  const total = petRaiseClicksDone(age, counts.water, counts.feed, counts.play, counts.train);
  const rows = ACTIONS.map((action) => {
    const done = counts[action] >= needed;
    return { action, done, text: done ? "Done" : formatRetail(petCarePriceCents(petNo, variation, age, counts[action], total)) };
  });
  const key = rows.map((row) => row.text).join("|");
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    const box = node?.parentElement;
    if (!node || !box) return;
    const fit = () => {
      const style = getComputedStyle(box);
      // The shadow frame nudges the prices sideways, so leave it more room.
      const room = box.closest('[data-frame="shadow"]') ? 0.9 : 0.98;
      const width = (px(style.width) || box.clientWidth) * room;
      const height = (px(style.height) || box.clientHeight) * 0.94;
      if (!width || !height) return;
      // Layout sizes ignore card flips and the hover zoom.
      node.style.transform = "";
      node.style.fontSize = "20px";
      const used = getComputedStyle(node);
      const w = px(used.width) || node.offsetWidth;
      const h = px(used.height) || node.offsetHeight;
      if (!w || !h) return;
      const tall = height / h;
      // Long prices may narrow a little so they can stand taller.
      const k = Math.min(tall, (width / w) / 0.82);
      const squeeze = Math.min(1, width / (w * k));
      node.style.fontSize = `${20 * k}px`;
      if (squeeze < 1) node.style.transform = `scaleX(${squeeze})`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    let alive = true;
    void document.fonts?.ready.then(() => alive && fit());
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      alive = false;
      watch.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [key]);

  return (
    <span ref={ref} className="pet-care-prices">
      {rows.map(({ action, done, text }) => (
        <span key={action} className={done ? "is-done" : undefined} aria-label={`${PET_CARE_LABEL[action]} ${text}`}>
          <PetCareGlyph action={action} />
          {text}
        </span>
      ))}
    </span>
  );
}
