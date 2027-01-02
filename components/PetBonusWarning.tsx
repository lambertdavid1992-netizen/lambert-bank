import { formatMoney } from "@/lib/money";
import type { PetBonusSet } from "@/lib/pets";

export function PetBonusWarning({ sets, action }: { sets: PetBonusSet[]; action: string }) {
  if (sets.length < 1) return null;
  return (
    <p className="text-xs font-bold leading-relaxed text-scarlet">
      Warning: you haven&apos;t claimed the {formatMoney(sets.reduce((sum, set) => sum + set.cents, 0))} collection bonus for {sets.map((set) => set.name).join(", ")}. {action} now uses up cards you need to claim it.
    </p>
  );
}
