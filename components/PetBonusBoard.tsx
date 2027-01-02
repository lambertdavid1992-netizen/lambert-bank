"use client";

import { useState, type ReactNode } from "react";
import { PetCollectionArt } from "@/components/PetCollectionArt";
import { PetMergeTree } from "@/components/PetMergeTree";
import { formatMoney } from "@/lib/money";
import { petShownVariation, isSpecialPet, PET_SET_BONUSES, type PetBonusSet, PET_VARIATION_COUNT, PETS, petCollectionBonusCents, petLook, petTrainCostCents, petVariationTotal } from "@/lib/pets";

type Owned = Map<string, { copies: number; points: number }>;
type Card = { petNo: number; variationNo: number };
export type PetBonusRecipe = { key: string; group: string; title: string; cards: Card[]; result: Card; hidden: boolean };

function copiesOf(owned: Owned, card: Card) {
  return owned.get(`${card.petNo}-${card.variationNo}`)?.copies ?? 0;
}

function Face({ card, stats = false }: { card: Card; stats?: boolean }) {
  const look = petLook(card.petNo, card.variationNo);
  if (!look) return null;
  const points = petVariationTotal(card.petNo, card.variationNo);
  return <PetCollectionArt petNo={card.petNo} variation={card.variationNo} copies={1} points={points} menu still focus={stats} value={stats} egg={stats} />;
}

function Heading({ children, count }: { children: ReactNode; count: ReactNode }) {
  return (
    <h3 className="mb-2 flex items-center justify-between border-b border-gray-100 pb-1.5 text-xs font-black uppercase text-gray-900">
      {children}
      <span className="text-[11px] font-bold normal-case text-gray-500">{count}</span>
    </h3>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h4 className="mb-2 text-[11px] font-black text-gray-500">{children}</h4>;
}

function BonusStack({ petNo, owned, claimed, busy, onClaim }: { petNo: number; owned: Owned; claimed: boolean; busy: boolean; onClaim: (petNo: number) => void }) {
  const cards = Array.from({ length: PET_VARIATION_COUNT }, (_, i) => ({ petNo, variationNo: i + 1 }));
  const have = cards.filter((card) => copiesOf(owned, card) > 0).length;
  const ready = have === cards.length;
  const reward = formatMoney(petCollectionBonusCents(petNo));
  return (
    <div className={`flex flex-col items-center gap-2 rounded-lg border p-3 ${claimed ? "border-gray-200 bg-gray-50" : ready ? "border-money bg-money-50" : "border-gray-200"}`}>
      <div className="flex w-full items-center justify-between text-[11px] font-black text-gray-900">
        <span>{PETS[petNo - 1]?.name}</span>
        <span className="text-gray-500">{claimed ? "Claimed" : `${have}/${cards.length}`}</span>
      </div>
      <div className="relative w-full max-w-[11rem]" style={{ aspectRatio: "2 / 1.25" }}>
        {cards.map((card, i) => {
          const look = petLook(petNo, card.variationNo);
          const missing = !claimed && copiesOf(owned, card) < 1;
          return (
            <div
              key={card.variationNo}
              title={look ? `${look.variation.name} ${look.pet.name}` : undefined}
              className="absolute top-0 w-[46%] drop-shadow-md"
              style={{ left: `${(i / (cards.length - 1)) * 54}%` }}
            >
              <div className={missing ? "opacity-45 grayscale" : undefined}><Face card={card} /></div>
            </div>
          );
        })}
      </div>
      {claimed ? (
        <p className="w-full rounded-lg bg-gray-200 py-1.5 text-center text-[11px] font-black text-gray-500">✓ {reward} claimed</p>
      ) : (
        <button
          type="button"
          disabled={busy || !ready}
          onClick={() => onClaim(petNo)}
          className="w-full cursor-pointer rounded-lg bg-money py-1.5 text-[11px] font-black text-white shadow-xs disabled:cursor-default disabled:bg-gray-200 disabled:text-gray-500"
        >
          {ready ? `Claim ${reward}` : reward}
        </button>
      )}
    </div>
  );
}

const cardKey = (card: Card) => `${card.petNo}-${card.variationNo}`;

/** A missing merge card mirrors its own recipe: "?" with no progress, then revealed from the top down. */
function missingMergeCard(card: Card, owned: Owned, unlocked: Set<string>, recipes: PetBonusRecipe[]) {
  const look = petLook(card.petNo, card.variationNo);
  const name = look ? `${petShownVariation(card.petNo, look.variation.name)} ${look.pet.name}` : "";
  if (unlocked.has(cardKey(card))) return { label: name, missing: true, node: <Face card={card} /> };
  const source = recipes.find((recipe) => cardKey(recipe.result) === cardKey(card))?.cards ?? [];
  const share = source.length ? (source.filter((part) => copiesOf(owned, part) > 0).length / source.length) * 100 : 0;
  if (share <= 0) {
    return {
      label: "",
      missing: false,
      node: (
        <div className="flex aspect-[3/4] w-full items-center justify-center [container-type:inline-size]">
          <span className="text-[90cqw] font-black leading-none text-gray-400">?</span>
        </div>
      ),
    };
  }
  return {
    label: share >= 15 ? name : "",
    missing: false,
    node: <div style={share >= 100 ? undefined : { clipPath: `inset(0 0 ${100 - share}% 0)` }}><Face card={card} /></div>,
  };
}

function SetBonus({ set, owned, unlocked, recipes, claimed, busy, onClaim }: { set: PetBonusSet; owned: Owned; unlocked: Set<string>; recipes: PetBonusRecipe[]; claimed: boolean; busy: boolean; onClaim: (id: number) => void }) {
  const have = set.cards.filter((card) => copiesOf(owned, card) > 0).length;
  const ready = have === set.cards.length;
  const reward = formatMoney(set.cents);
  return (
    <div className={`flex flex-col gap-2 rounded-lg border p-3 ${claimed ? "border-gray-200 bg-gray-50" : ready ? "border-money bg-money-50" : "border-gray-200"}`}>
      <div className="flex w-full items-center justify-between text-[11px] font-black text-gray-900">
        <span>{set.name}</span>
        <span className="text-gray-500">{claimed ? "Claimed" : `${have}/${set.cards.length}`}</span>
      </div>
      {set.cards.length > 11 ? (
        <div className="space-y-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-money" style={{ width: `${claimed ? 100 : (have / set.cards.length) * 100}%` }} /></div>
          <p className="text-[11px] font-bold text-gray-500">Hold one of every card at the same time.</p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
          {set.cards.map((card) => {
            const shown = !claimed && copiesOf(owned, card) < 1 ? missingMergeCard(card, owned, unlocked, recipes) : { label: "", missing: false, node: <Face card={card} /> };
            return <div key={cardKey(card)} title={shown.label || undefined}><div inert className={shown.missing ? "opacity-45 grayscale" : undefined}>{shown.node}</div></div>;
          })}
        </div>
      )}
      {claimed ? (
        <p className="w-full rounded-lg bg-gray-200 py-1.5 text-center text-[11px] font-black text-gray-500">✓ {reward} claimed</p>
      ) : (
        <button type="button" disabled={busy || !ready} onClick={() => onClaim(set.id)} className="w-full cursor-pointer rounded-lg bg-money py-1.5 text-[11px] font-black text-white shadow-xs disabled:cursor-default disabled:bg-gray-200 disabled:text-gray-500">
          {ready ? `Claim ${reward}` : reward}
        </button>
      )}
    </div>
  );
}

export function PetBonusBoard({ recipes, owned, unlocked, claimed, busy, onMerge, onClaim }: {
  recipes: PetBonusRecipe[];
  owned: Owned;
  unlocked: Set<string>;
  claimed: Set<number>;
  busy: boolean;
  onMerge: (key: string) => void;
  onClaim: (petNo: number) => void;
}) {
  const [view, setView] = useState<"merges" | "bonuses">("merges");
  const [filter, setFilter] = useState("");
  const scored = recipes.filter((recipe) => !filter || recipe.group === filter).map((recipe) => {
    const have = recipe.cards.filter((card) => copiesOf(owned, card) > 0).length;
    return { ...recipe, have, ready: have === recipe.cards.length };
  });
  const ready = scored.filter((recipe) => recipe.ready);
  const groups = [
    { name: "Ready to merge", list: ready },
    ...[...new Set(recipes.map((recipe) => recipe.group))].map((name) => ({
      name,
      list: scored.filter((recipe) => recipe.group === name && !recipe.ready).sort((a, b) => b.have - a.have),
    })),
  ].filter((group) => group.list.length > 0);

  const pets = PETS.map((_, i) => i + 1);
  const progress = (petNo: number) => Array.from({ length: PET_VARIATION_COUNT }, (_, i) => copiesOf(owned, { petNo, variationNo: i + 1 })).filter((n) => n > 0).length;
  const byValue = (a: number, b: number) => petCollectionBonusCents(a) - petCollectionBonusCents(b);
  const open = pets.filter((petNo) => !claimed.has(petNo)).sort(byValue);
  const claimable = open.filter((petNo) => progress(petNo) === PET_VARIATION_COUNT).length
    + PET_SET_BONUSES.filter((set) => !claimed.has(set.id) && set.cards.every((card) => copiesOf(owned, card) > 0)).length;
  const setsDone = PET_SET_BONUSES.filter((set) => claimed.has(set.id)).length;
  const done = pets.filter((petNo) => claimed.has(petNo)).sort(byValue);
  const stackGrid = "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4";

  return (
    <div className="space-y-4 p-3 sm:p-4">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
        {([["merges", `Merges${ready.length ? ` (${ready.length} ready)` : ""}`], ["bonuses", `Bonuses${claimable ? ` (${claimable} to claim)` : ""}`]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`cursor-pointer rounded-md py-1.5 text-[11px] font-black ${view === id ? "bg-white text-gray-900 shadow-xs" : "text-gray-500"}`}>
            {label}
          </button>
        ))}
      </div>
      {view === "merges" ? (
      <div>
        <Heading count={`${ready.length} of ${scored.length} ready`}>Merge recipes</Heading>
        <div role="group" aria-label="Filter merges" className="mb-3 flex flex-wrap gap-1.5">
          {["", ...new Set(recipes.map((recipe) => recipe.group))].map((name) => (
            <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)} className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-black ${filter === name ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>
              {name || "All"}
            </button>
          ))}
        </div>
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.name}>
              <SubHeading>{group.name}</SubHeading>
              <div className="grid gap-3 md:grid-cols-2">
                {group.list.map((recipe) => (
                  <div key={recipe.key} className={`rounded-lg border p-2 ${recipe.ready ? "border-scarlet" : "border-gray-200"} ${recipe.cards.length > 6 ? "md:col-span-2" : ""}`}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                      <p className="text-[11px] font-black text-gray-900">
                        {recipe.title} <span className="ml-1 font-bold text-gray-500">{recipe.have}/{recipe.cards.length}</span>
                      </p>
                      <p className="mt-0.5 text-[10px] font-bold text-gray-500">
                        Free merge · Raise {formatMoney(petTrainCostCents(recipe.result.petNo, recipe.result.variationNo))}
                      </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || !recipe.ready}
                        onClick={() => onMerge(recipe.key)}
                        className="shrink-0 cursor-pointer rounded-lg bg-scarlet px-3 py-1.5 text-[11px] font-black text-white shadow-xs disabled:cursor-default disabled:opacity-40"
                      >
                        Pet merge
                      </button>
                    </div>
                    <PetMergeTree
                      unlocked={!recipe.hidden}
                      cards={recipe.cards.flatMap((card) => {
                        const look = petLook(card.petNo, card.variationNo);
                        if (!look) return [];
                        const missing = copiesOf(owned, card) < 1;
                        const special = isSpecialPet(card.petNo, card.variationNo);
                        if (special && missing) {
                          const part = missingMergeCard(card, owned, unlocked, recipes);
                          return [{ key: cardKey(card), ...part, missing: true as boolean, dim: part.missing, tappable: Boolean(part.label) }];
                        }
                        return [{
                          key: cardKey(card),
                          label: `${petShownVariation(card.petNo, look.variation.name)} ${look.pet.name}`,
                          missing,
                          dim: missing,
                          tappable: true,
                          node: <Face card={card} />,
                        }];
                      })}
                      result={<Face card={recipe.result} stats />}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      ) : (
      <div>
        <Heading count={`${done.length + setsDone} of ${pets.length + PET_SET_BONUSES.length} claimed`}>Collection bonuses</Heading>
        <div className="space-y-4">
          <div>
            <SubHeading>Set bonuses</SubHeading>
            <div className="space-y-2">
              {[...PET_SET_BONUSES].sort((a, b) => byValue(a.id, b.id)).map((set) => <SetBonus key={set.id} set={set} owned={owned} unlocked={unlocked} recipes={recipes} claimed={claimed.has(set.id)} busy={busy} onClaim={onClaim} />)}
            </div>
          </div>
          {open.length > 0 && (
            <div>
              <SubHeading>Unclaimed</SubHeading>
              <div className={stackGrid}>
                {open.map((petNo) => <BonusStack key={petNo} petNo={petNo} owned={owned} claimed={false} busy={busy} onClaim={onClaim} />)}
              </div>
            </div>
          )}
          {done.length > 0 && (
            <div>
              <SubHeading>Claimed</SubHeading>
              <div className={stackGrid}>
                {done.map((petNo) => <BonusStack key={petNo} petNo={petNo} owned={owned} claimed busy={busy} onClaim={onClaim} />)}
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
