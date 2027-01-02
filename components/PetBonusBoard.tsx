"use client";

import { useState, type ReactNode } from "react";
import { CollectionCard, PetCollectionArt } from "@/components/PetCollectionArt";
import { PetMergeTree } from "@/components/PetMergeTree";
import { formatMoney } from "@/lib/money";
import { isSecretPet, isKingPet, isOpPet, petShownVariation, isRowPet, PET_VARIATION_COUNT, PETS, petCollectionBonusCents, petLook, petVariationTotal } from "@/lib/pets";

type Owned = Map<string, { copies: number; points: number }>;
type Card = { petNo: number; variationNo: number };
export type PetBonusRecipe = { key: string; group: string; title: string; cards: Card[]; result: Card; hidden: boolean };

function copiesOf(owned: Owned, card: Card) {
  return owned.get(`${card.petNo}-${card.variationNo}`)?.copies ?? 0;
}

function Face({ card, owned, hidden = false, stats = false }: { card: Card; owned: Owned; hidden?: boolean; stats?: boolean }) {
  const look = petLook(card.petNo, card.variationNo);
  if (!look) return null;
  if (hidden && isKingPet(card.petNo, card.variationNo)) {
    return (
      <div className="flex aspect-[3/4] w-full items-center justify-center [container-type:inline-size]" aria-label="Unknown pet">
        <span className="text-[90cqw] font-black leading-none text-gray-800">?</span>
      </div>
    );
  }
  if (hidden) {
    return (
      <CollectionCard petNo={card.petNo} variationNo={card.variationNo} variation={look.variation.name} name="" title={isOpPet(card.petNo, card.variationNo) ? "OP" : isSecretPet(card.petNo, card.variationNo) ? `${petShownVariation(card.petNo, look.variation.name)} ${look.pet.name}` : undefined} tier="common">
        <span className="text-[40cqw] font-black leading-none text-slate-200">?</span>
      </CollectionCard>
    );
  }
  const row = owned.get(`${card.petNo}-${card.variationNo}`);
  const points = row && row.copies > 0 ? row.points / row.copies : petVariationTotal(card.petNo, card.variationNo);
  return <PetCollectionArt petNo={card.petNo} variation={card.variationNo} copies={1} points={points} menu still focus={stats} value={stats} />;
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
              <div className={missing ? "opacity-45 grayscale" : undefined}><Face card={card} owned={owned} /></div>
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

export function PetBonusBoard({ recipes, owned, claimed, busy, onMerge, onClaim }: {
  recipes: PetBonusRecipe[];
  owned: Owned;
  claimed: Set<number>;
  busy: boolean;
  onMerge: (key: string) => void;
  onClaim: (petNo: number) => void;
}) {
  const [view, setView] = useState<"merges" | "bonuses">("merges");
  const scored = recipes.map((recipe) => {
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
  const open = pets.filter((petNo) => !claimed.has(petNo)).sort((a, b) => progress(b) - progress(a));
  const claimable = open.filter((petNo) => progress(petNo) === PET_VARIATION_COUNT).length;
  const done = pets.filter((petNo) => claimed.has(petNo));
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
        <Heading count={`${ready.length} of ${recipes.length} ready`}>Merge recipes</Heading>
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.name}>
              <SubHeading>{group.name}</SubHeading>
              <div className="grid gap-3 md:grid-cols-2">
                {group.list.map((recipe) => (
                  <div key={recipe.key} className={`rounded-lg border p-2 ${recipe.ready ? "border-scarlet" : "border-gray-200"} ${recipe.cards.length > 6 ? "md:col-span-2" : ""}`}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-black text-gray-900">
                        {recipe.title} <span className="ml-1 font-bold text-gray-500">{recipe.have}/{recipe.cards.length}</span>
                      </p>
                      <button
                        type="button"
                        disabled={busy || !recipe.ready}
                        onClick={() => onMerge(recipe.key)}
                        className="cursor-pointer rounded-lg bg-scarlet px-3 py-1.5 text-[11px] font-black text-white shadow-xs disabled:cursor-default disabled:opacity-40"
                      >
                        Pet merge
                      </button>
                    </div>
                    <PetMergeTree
                      cards={recipe.cards.flatMap((card) => {
                        const look = petLook(card.petNo, card.variationNo);
                        if (!look) return [];
                        const missing = copiesOf(owned, card) < 1;
                        const hidden = missing && isRowPet(card.petNo, card.variationNo);
                        return [{
                          key: `${card.petNo}-${card.variationNo}`,
                          label: hidden ? "Mystery pet" : `${petShownVariation(card.petNo, look.variation.name)} ${look.pet.name}`,
                          missing,
                          node: <Face card={card} owned={owned} hidden={hidden} />,
                        }];
                      })}
                      result={<Face card={recipe.result} owned={owned} hidden={recipe.hidden} stats={!recipe.hidden} />}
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
        <Heading count={`${done.length} of ${pets.length} claimed`}>Collection bonuses</Heading>
        <div className="space-y-4">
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
