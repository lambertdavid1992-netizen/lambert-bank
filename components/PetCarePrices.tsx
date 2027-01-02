import type { CSSProperties } from "react";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { formatMoney } from "@/lib/money";
import { petCareClicksNeeded, petCarePriceCents, petRaiseClicksDone } from "@/lib/pets";

export type PetCareCounts = Record<PetCareAction, number>;

const ACTIONS: PetCareAction[] = ["water", "feed", "play", "train"];

/** Next click price for each care action, shown in the card's spare info panel. */
export function PetCarePrices({ petNo, variation, age, counts }: { petNo: number; variation: number; age: number; counts: Record<PetCareAction, number> }) {
  const needed = petCareClicksNeeded(age);
  const total = petRaiseClicksDone(age, counts.water, counts.feed, counts.play, counts.train);
  const rows = ACTIONS.map((action) => {
    const done = counts[action] >= needed;
    return { action, done, text: done ? "Done" : `-${formatMoney(petCarePriceCents(petNo, variation, age, counts[action], total))}` };
  });
  const chars = Math.max(...rows.map((row) => row.text.length));
  return (
    <span className="pet-care-prices" style={{ "--chars": chars } as CSSProperties}>
      {rows.map(({ action, done, text }) => (
        <span key={action} className={done ? "is-done" : undefined} aria-label={`${PET_CARE_LABEL[action]} ${text}`}>
          <PetCareGlyph action={action} />
          {text}
        </span>
      ))}
    </span>
  );
}
