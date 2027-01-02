import type { ReactNode } from "react";
import { DirectionIcon } from "@/components/ChatLedgerIcon";
import { petNameOnlyLabel } from "@/lib/pets";

export type PetCareAction = "water" | "feed" | "play" | "train";

export const PET_CARE_LABEL: Record<PetCareAction, string> = {
  water: "Water",
  feed: "Feed",
  play: "Play",
  train: "Train",
};

// Centres each glyph and gives them the same visual size: [scale, centre x, centre y].
const EVEN: Record<PetCareAction, [number, number, number]> = {
  water: [0.98, 12, 11.05],
  feed: [0.77, 11.51, 12],
  play: [0.9, 12, 12],
  train: [1.23, 12, 12],
};

function CareGlyph({ className, fit, children }: { className?: string; fit?: [number, number, number]; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={fit ? 2 / fit[0] : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {fit ? <g transform={`translate(12 12) scale(${fit[0]}) translate(${-fit[1]} ${-fit[2]})`}>{children}</g> : children}
    </svg>
  );
}

export function PetCareGlyph({ action, className = "h-4 w-4", even = false }: { action: PetCareAction; className?: string; even?: boolean }) {
  const fit = even ? EVEN[action] : undefined;
  if (action === "water") {
    return (
      <CareGlyph className={className} fit={fit}>
        <path d="M12 3.2S6.5 9.4 6.5 13.4a5.5 5.5 0 0 0 11 0C17.5 9.4 12 3.2 12 3.2Z" />
      </CareGlyph>
    );
  }
  if (action === "feed") {
    return (
      <CareGlyph className={className} fit={fit}>
        <path d="M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3" />
        <path d="m18.5 6 2.19 4.5a6.48 6.48 0 0 1-2.29 7.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5" />
        <circle cx="12.5" cy="8.5" r="2.5" />
      </CareGlyph>
    );
  }
  if (action === "play") {
    return (
      <CareGlyph className={className} fit={fit}>
        <line x1="6" x2="10" y1="11" y2="11" />
        <line x1="8" x2="8" y1="9" y2="13" />
        <line x1="15" x2="15.01" y1="12" y2="12" />
        <line x1="18" x2="18.01" y1="10" y2="10" />
        <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
      </CareGlyph>
    );
  }
  return (
    <CareGlyph className={className} fit={fit}>
      <path d="M4.5 9.5v5" />
      <path d="M7 8v8" />
      <path d="M17 8v8" />
      <path d="M19.5 9.5v5" />
      <path d="M7 12h10" />
    </CareGlyph>
  );
}

function PawGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <ellipse cx="6.2" cy="8.4" rx="2" ry="2.5" />
      <ellipse cx="10.3" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="14.6" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="18.2" cy="8.6" rx="2" ry="2.5" />
      <path d="M12.2 11.1c-3.4 0-6.2 2.3-6.2 5.2 0 2.2 1.8 3.8 4.2 3.8.8 0 1.4-.3 2-.3s1.2.3 2 .3c2.4 0 4.2-1.6 4.2-3.8 0-2.9-2.8-5.2-6.2-5.2Z" />
    </svg>
  );
}

export function PetCareLedgerIcon({ action }: { action: PetCareAction | null }) {
  const label = action ? `Pet ${PET_CARE_LABEL[action].toLowerCase()}` : "Pet care";
  return (
    <DirectionIcon direction="sent">
      <div title={label} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        {action ? <PetCareGlyph action={action} /> : <PawGlyph />}
      </div>
    </DirectionIcon>
  );
}

function CrackedEggGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M32 6c-11.2 0-19 11.4-19 23.2 0 3.4.8 6.5 2.2 9.1L21 33.2l5.2 6.4 6.3-7.4 6.2 7.2 5.4-6.3 6.7 5.2c1.4-2.6 2.2-5.7 2.2-9.1C51 17.4 43.2 6 32 6Z" />
      <path d="M15.4 40.2c2.4 9.4 8.8 16.8 16.6 16.8s14.2-7.4 16.6-16.8L42.2 35l-5.4 6.3-6.2-7.2-6.3 7.4L21 33.2l-5.6 7Z" />
    </svg>
  );
}

export function PetTxnLedgerIcon({ direction, label }: { direction: "sent" | "received"; label: string }) {
  return (
    <DirectionIcon direction={direction}>
      <div title={label} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        {label === "Pet rehatch" ? <CrackedEggGlyph /> : <PawGlyph />}
      </div>
    </DirectionIcon>
  );
}

export type PetCareTxn = { action: PetCareAction | null; detail: string; title: string };

export function parsePetCareTxn(title: string): PetCareTxn | null {
  if (title === "Pet care") return { action: null, detail: "", title: "Pet care" };
  const match = title.match(/^Pet care · (Water|Feed|Play|Train)(?: · (.+))?$/);
  if (!match) return null;
  const action = match[1].toLowerCase() as PetCareAction;
  return {
    action,
    detail: petNameOnlyLabel(match[2] || ""),
    title: `Pet care · ${match[1]}`,
  };
}

export type PetTxn = { title: string; detail: string };

export function parsePetTxn(title: string): PetTxn | null {
  const sale = title.match(/^Pet sale · (.+)$/);
  if (sale) return { title: "Pet sale", detail: petNameOnlyLabel(sale[1]) };
  const rehatch = title.match(/^Pet rehatch · (.+)$/);
  if (rehatch) return { title: "Pet rehatch", detail: petNameOnlyLabel(rehatch[1]) };
  const collection = title.match(/^Pet collection · (.+)$/);
  if (collection) return { title: "Pet collection", detail: petNameOnlyLabel(collection[1]) };
  const trade = title.match(/^Pet trade · (.+?)(?: · (@\S+))?$/);
  if (trade) return { title: "Pet trade", detail: [petNameOnlyLabel(trade[1]), trade[2]].filter(Boolean).join(" · ") };
  return null;
}
