"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { PetCollectionArt } from "@/components/PetCollectionArt";
import { PetMergeTree } from "@/components/PetMergeTree";
import { formatMoney } from "@/lib/money";
import { isOpPet, petFullName, petShownVariation, isSpecialPet, PET_SET_BONUSES, type PetBonusSet, PET_VARIATION_COUNT, PETS, petCollectionBonusCents, petLook, petTrainCostCents, petVariationTotal } from "@/lib/pets";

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

function cardName(card: Card) {
  const look = petLook(card.petNo, card.variationNo);
  return look ? petFullName(petShownVariation(card.petNo, look.variation.name), look.pet.name) : "";
}

function Progress({ have, total }: { have: number; total: number }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={have} className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
      <div className="h-full rounded-full bg-money" style={{ width: `${(have / total) * 100}%` }} />
    </div>
  );
}

type Tip = { text: string; x: number; y: number } | null;

/** Shows one tapped card name at a time, kept inside the bonus box. */
function TipArea({ className, style, children }: { className: string; style?: CSSProperties; children: (show: (node: HTMLElement, text: string) => void, hide: () => void) => ReactNode }) {
  const [tip, setTip] = useState<Tip>(null);
  const [last, setLast] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!tip) return;
    // Safari does not focus tapped buttons, so blur alone would leave the name open.
    const away = (event: PointerEvent) => {
      if (!last?.contains(event.target as Node)) setTip(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [tip, last]);
  const show = (node: HTMLElement, text: string) => {
    const area = node.closest<HTMLElement>("[data-tip-area]");
    if (!area) return;
    if (tip && last === node) {
      setTip(null);
      return;
    }
    const box = area.getBoundingClientRect();
    const at = node.getBoundingClientRect();
    setLast(node);
    setTip({ text, x: at.left - box.left + at.width / 2, y: at.top - box.top });
  };
  return (
    <div data-tip-area="" className={`relative ${className}`} style={style}>
      {children(show, () => setTip(null))}
      {tip && (
        <span
          role="status"
          ref={(node) => {
            if (!node?.parentElement) return;
            const room = node.parentElement.clientWidth - node.offsetWidth;
            node.style.left = `${Math.max(0, Math.min(room, tip.x - node.offsetWidth / 2))}px`;
          }}
          className="pointer-events-none absolute z-20 mb-1 -translate-y-full rounded bg-gray-900 px-2 py-1 text-[10px] font-black text-white shadow"
          style={{ top: tip.y - 4, width: "max-content", maxWidth: "100%" }}
        >
          {tip.text}
        </span>
      )}
    </div>
  );
}

type TipProps = { show: (node: HTMLElement, text: string) => void; hide: () => void };

function TapCard({ label, missing, dim, node, show, hide }: TipProps & { label: string; missing: boolean; dim: boolean; node: ReactNode }) {
  const face = <div inert className={dim ? "opacity-45 grayscale" : undefined}>{node}</div>;
  if (!label) return face;
  const text = `${label}${missing ? " (missing)" : ""}`;
  return <button type="button" title={label} aria-label={text} className="block w-full cursor-pointer" onClick={(event) => show(event.currentTarget, text)} onBlur={hide}>{face}</button>;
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
      <TipArea className="w-full max-w-[11rem]" style={{ aspectRatio: "2 / 1.25" }}>
        {(show, hide) => cards.map((card, i) => {
          const missing = !claimed && copiesOf(owned, card) < 1;
          return (
            <div
              key={card.variationNo}
              className="absolute top-0 w-[46%] drop-shadow-md"
              style={{ left: `${(i / (cards.length - 1)) * 54}%` }}
            >
              <TapCard label={cardName(card)} missing={missing} dim={missing} node={<Face card={card} />} show={show} hide={hide} />
            </div>
          );
        })}
      </TipArea>
      <Progress have={claimed ? cards.length : have} total={cards.length} />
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

/** Bonus cards stay greyed out until held. Names follow the same reveal rule as merge recipes. */
function bonusCard(card: Card, owned: Owned, unlocked: Set<string>, recipes: PetBonusRecipe[], claimed: boolean) {
  const missing = !claimed && copiesOf(owned, card) < 1;
  if (!missing || !isSpecialPet(card.petNo, card.variationNo)) return { label: cardName(card), missing, dim: missing, node: <Face card={card} /> };
  const part = missingMergeCard(card, owned, unlocked, recipes);
  const started = (recipes.find((recipe) => cardKey(recipe.result) === cardKey(card))?.cards ?? []).some((item) => copiesOf(owned, item) > 0);
  const named = Boolean(part.label) || (started && isOpPet(card.petNo, card.variationNo));
  return { label: named ? cardName(card) : "", missing, dim: started || part.missing, node: part.node };
}

function BonusGrid({ cards, ...rest }: { cards: Card[]; owned: Owned; unlocked: Set<string>; recipes: PetBonusRecipe[]; claimed: boolean }) {
  return (
    <TipArea className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
      {(show, hide) => cards.map((card) => (
        <div key={cardKey(card)}><TapCard {...bonusCard(card, rest.owned, rest.unlocked, rest.recipes, rest.claimed)} show={show} hide={hide} /></div>
      ))}
    </TipArea>
  );
}

function SetBonus({ set, owned, unlocked, recipes, claimed, busy, onClaim }: { set: PetBonusSet; owned: Owned; unlocked: Set<string>; recipes: PetBonusRecipe[]; claimed: boolean; busy: boolean; onClaim: (id: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  const have = set.cards.filter((card) => copiesOf(owned, card) > 0).length;
  const ready = have === set.cards.length;
  const reward = formatMoney(set.cents);
  const big = set.cards.length > 11;
  const absent = claimed ? [] : set.cards.filter((card) => copiesOf(owned, card) < 1);
  const groups = big && expanded ? [
    ...PETS.map((pet, i) => ({ name: pet.name, cards: absent.filter((card) => card.petNo === i + 1) })),
    { name: "Mystery & Supreme pets", cards: absent.filter((card) => card.petNo > PETS.length) },
  ].filter((group) => group.cards.length > 0) : [];
  const grid = { owned, unlocked, recipes, claimed };
  return (
    <div className={`flex flex-col gap-2 rounded-lg border p-3 ${claimed ? "border-gray-200 bg-gray-50" : ready ? "border-money bg-money-50" : "border-gray-200"}`}>
      <div className="flex w-full items-center justify-between text-[11px] font-black text-gray-900">
        <span>{set.name}</span>
        <span className="text-gray-500">{claimed ? "Claimed" : `${have}/${set.cards.length}`}</span>
      </div>
      {big ? (
        <div className="space-y-1.5">
          <Progress have={claimed ? set.cards.length : have} total={set.cards.length} />
          <p className="text-[11px] font-bold text-gray-500">Hold one of every card at the same time.</p>
          {absent.length > 0 && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded((now) => !now)} className="w-full cursor-pointer rounded-lg bg-gray-100 py-1.5 text-[11px] font-black text-gray-600 hover:bg-gray-200">
              {expanded ? "Hide missing cards ▴" : `Show ${absent.length} missing ${absent.length === 1 ? "card" : "cards"} ▾`}
            </button>
          )}
          {groups.length > 0 && (
            <div className="grid gap-3 pt-1.5 sm:grid-cols-2">
              {groups.map((group) => (
                <div key={group.name}>
                  <p className="mb-1 text-[11px] font-black text-gray-700">{group.name} <span className="font-bold text-gray-500">· {group.cards.length} missing</span></p>
                  <BonusGrid cards={group.cards} {...grid} />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <BonusGrid cards={set.cards} {...grid} />
          <Progress have={claimed ? set.cards.length : have} total={set.cards.length} />
        </>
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

export function PetBonusBoard({ view, recipes, owned, unlocked, claimed, busy, onMerge, onClaim }: {
  view: "merges" | "bonuses";
  recipes: PetBonusRecipe[];
  owned: Owned;
  unlocked: Set<string>;
  claimed: Set<number>;
  busy: boolean;
  onMerge: (key: string) => void;
  onClaim: (ids: number[]) => void;
}) {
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
  // Most progress first, which also puts claimable bonuses on top.
  const open = pets.filter((petNo) => !claimed.has(petNo)).sort((a, b) => progress(b) - progress(a) || byValue(a, b));
  const setReady = (set: PetBonusSet) => !claimed.has(set.id) && set.cards.every((card) => copiesOf(owned, card) > 0);
  const claimable = [...open.filter((petNo) => progress(petNo) === PET_VARIATION_COUNT), ...PET_SET_BONUSES.filter(setReady).map((set) => set.id)];
  const claim = (id: number) => onClaim([id]);
  const setsDone = PET_SET_BONUSES.filter((set) => claimed.has(set.id)).length;
  const done = pets.filter((petNo) => claimed.has(petNo)).sort(byValue);
  const stackGrid = "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4";

  return (
    <div className="space-y-4 p-3 sm:p-4">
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
              <div className="grid gap-3">
                {group.list.map((recipe) => (
                  <div key={recipe.key} className={`rounded-lg border p-2 ${recipe.ready ? "border-scarlet" : "border-gray-200"}`}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                      <p className="text-[11px] font-black text-gray-900">
                        {recipe.title} <span className="ml-1 font-bold text-gray-500">{recipe.have}/{recipe.cards.length}</span>
                      </p>
                      <p className="mt-0.5 text-[10px] font-bold text-gray-500">
                        Free merge · Raise {formatMoney(petTrainCostCents(recipe.result.petNo, recipe.result.variationNo))}
                      </p>
                      </div>
                      {recipe.ready ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onMerge(recipe.key)}
                          className="shrink-0 cursor-pointer rounded-lg bg-scarlet px-3 py-1.5 text-[11px] font-black text-white shadow-xs disabled:cursor-default disabled:opacity-40"
                        >
                          Pet merge
                        </button>
                      ) : (
                        <span className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[11px] font-black text-gray-500">{recipe.cards.length - recipe.have} more needed</span>
                      )}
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
          {claimable.length > 1 && (
            <button type="button" disabled={busy} onClick={() => onClaim(claimable)} className="w-full cursor-pointer rounded-lg bg-money py-2.5 text-xs font-black text-white shadow-xs disabled:cursor-default disabled:opacity-60">
              Claim all ({claimable.length}) · {formatMoney(claimable.reduce((sum, id) => sum + petCollectionBonusCents(id), 0))}
            </button>
          )}
          <div>
            <SubHeading>Set bonuses</SubHeading>
            <div className="space-y-2">
              {[...PET_SET_BONUSES].sort((a, b) => Number(setReady(b)) - Number(setReady(a)) || byValue(a.id, b.id)).map((set) => <SetBonus key={set.id} set={set} owned={owned} unlocked={unlocked} recipes={recipes} claimed={claimed.has(set.id)} busy={busy} onClaim={claim} />)}
            </div>
          </div>
          {open.length > 0 && (
            <div>
              <SubHeading>Unclaimed</SubHeading>
              <div className={stackGrid}>
                {open.map((petNo) => <BonusStack key={petNo} petNo={petNo} owned={owned} claimed={false} busy={busy} onClaim={claim} />)}
              </div>
            </div>
          )}
          {done.length > 0 && (
            <div>
              <SubHeading>Claimed</SubHeading>
              <div className={stackGrid}>
                {done.map((petNo) => <BonusStack key={petNo} petNo={petNo} owned={owned} claimed busy={busy} onClaim={claim} />)}
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
