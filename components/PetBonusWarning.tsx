import { formatMoney } from "@/lib/money";
import type { PetBonusSet } from "@/lib/pets";

export function PetBonusWarning({ sets, action, busy = false, onClaim }: { sets: PetBonusSet[]; action: string; busy?: boolean; onClaim?: (ids: number[]) => void }) {
  if (sets.length < 1) return null;
  const total = formatMoney(sets.reduce((sum, set) => sum + set.cents, 0));
  const warning = (
    <p className="text-xs font-bold leading-relaxed text-scarlet">
      Warning: you haven&apos;t claimed the {total} collection bonus for {sets.map((set) => set.name).join(", ")}. {action} now uses up cards you need to claim it.
    </p>
  );
  if (!onClaim) return warning;
  return (
    <div className="space-y-2">
      {warning}
      <button type="button" disabled={busy} onClick={() => onClaim(sets.map((set) => set.id))} className="w-full cursor-pointer rounded bg-money py-2 text-xs font-black text-white shadow-xs disabled:cursor-default disabled:opacity-60">
        {sets.length > 1 ? "Claim bonuses" : "Claim bonus"} · {total}
      </button>
    </div>
  );
}
