"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PetTradeFace, petCopyLabel } from "@/components/PetCollectionArt";
import { PetDetailDialog, petCardDetail } from "@/components/PetDetailDialog";
import { PetWorthPair } from "@/components/PetWorth";
import { fetchPetCards, syncPetClock, usePetCardList, usePetClock, type PetCardQuery } from "@/lib/petCards";
import { petCardAt, petCardNames, petCardsTotal, petGrownSince, petGrowthRate, petKindCode, petSearchFilter, type PetCard } from "@/lib/petGrowth";
import { holdPetPagePlay } from "@/lib/petPlayHold";
import { normalizePetEconomy, petLostBonuses, petRaiseCostCents, petVariationTotal, type PetEconomyState } from "@/lib/pets";
import { cleanTextFilterInput } from "@/lib/search";
import { createClient } from "@/lib/supabase/client";

const PAGE = 40;
/** The server takes up to this many cards at once. */
const LIMIT = 1000;
const GRID = "grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(9rem,45%),12rem))] gap-3";
const FIELD = "min-w-0 rounded border border-gray-300 bg-white px-2 py-1.5 text-xs font-semibold text-gray-900 focus:border-brand focus:outline-none";
const CHIP = "cursor-pointer rounded bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-800 disabled:cursor-default disabled:opacity-50";

const SORTS = { pet: "Sort by pet", high: "Highest value", low: "Lowest value", old: "Most days held", new: "Fewest days held" };
type Sort = keyof typeof SORTS;

/** Just enough about a chosen card to total it up. */
type Chosen = { id: number; petNo: number; variation: number; cents: number; points: number; at: number };

function chosenAt(card: Chosen, now: number) {
  if (!card.at || now <= card.at) return card;
  const rate = petGrowthRate(card.petNo, card.variation);
  return {
    points: card.points + petGrownSince(petVariationTotal(card.petNo, card.variation) * rate, card.at, now),
    cents: card.cents + petGrownSince(petRaiseCostCents(card.petNo, card.variation) * rate, card.at, now),
  };
}

/** Tracks which cards are chosen. With a pet given, only that one card is used. */
export function usePetCardPick(petNo?: number, variation?: number, card?: number) {
  const supabase = useMemo(() => createClient(), []);
  const now = usePetClock();
  const [economy, setEconomy] = useState<PetEconomyState | null>(null);
  const [single, setSingle] = useState<PetCard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [picked, setPicked] = useState<Map<number, Chosen>>(new Map());
  const [capped, setCapped] = useState(false);

  useEffect(() => holdPetPagePlay(), []);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ data, error }, page] = await Promise.all([
        supabase.rpc("deez_pet_state"),
        petNo && variation ? fetchPetCards(supabase, { p_kinds: [petKindCode(petNo, variation)], p_ids: card ? [card] : null }, 0, 1).catch(() => null) : null,
      ]);
      if (!alive || error) return;
      setEconomy(normalizePetEconomy(data));
      setSingle(page?.cards[0] ?? null);
      setLoaded(true);
    })();
    return () => { alive = false; };
  }, [supabase, petNo, variation, card]);

  const one = useMemo(() => (single ? petCardAt(single, now) : undefined), [single, now]);
  const chosen = useMemo<Chosen[]>(() => (one ? [{ ...one, at: 0 }] : [...picked.values()]), [one, picked]);
  const total = useMemo(() => petCardsTotal(chosen.map((item) => chosenAt(item, now))), [chosen, now]);
  const ids = useMemo(() => chosen.map((item) => item.id), [chosen]);
  const lost = useMemo(
    () => (economy ? petLostBonuses(economy.collection, economy.claimed, chosen.map((item) => ({ pet_no: item.petNo, variation: item.variation, copies: 1 }))) : []),
    [economy, chosen],
  );

  const toggle = (item: PetCard) => {
    const next = new Map(picked);
    if (!next.delete(item.id)) {
      if (next.size >= LIMIT) return setCapped(true);
      next.set(item.id, { id: item.id, petNo: item.petNo, variation: item.variation, cents: item.cents, points: item.points, at: now });
    }
    setCapped(false);
    setPicked(next);
  };

  const addAll = async (mode: "all" | "spares", filter: PetCardQuery) => {
    const { data, error } = await supabase.rpc("deez_pet_pick", { p_mode: mode, p_kinds: filter.p_kinds ?? null, p_search: filter.p_search ?? "", p_match: filter.p_match ?? null, p_have: ids });
    if (error) return error.message;
    const result = data as { now: number; capped: boolean; picks: [number, number, number, number][] };
    syncPetClock(result.now);
    setPicked((current) => {
      const next = new Map(current);
      for (const [id, kind, cents, points] of result.picks) {
        next.set(Number(id), { id: Number(id), petNo: Math.floor(kind / 10), variation: kind % 10, cents: Number(cents), points: Number(points), at: Number(result.now) });
      }
      return next;
    });
    setCapped(Boolean(result.capped));
    return result.picks.length ? "" : mode === "spares" ? "No duplicates left to select." : "Everything shown is already selected.";
  };

  const clear = () => { setPicked(new Map()); setCapped(false); };

  return { supabase, loaded, collection: economy?.collection ?? [], one, picked, toggle, addAll, clear, capped, ids, total, cents: Math.round(total.cents), lost };
}

type Pick = ReturnType<typeof usePetCardPick>;

function More({ list }: { list: ReturnType<typeof usePetCardList> }) {
  if (list.error) return <p className="text-xs font-bold text-scarlet">{list.error}</p>;
  if (!list.ready) return <p className="text-xs font-bold text-gray-500">Loading pets...</p>;
  if (list.cards.length >= list.total) return null;
  return <button type="button" disabled={list.more} onClick={() => void list.loadMore()} className={`${CHIP} w-full`}>Show more ({list.total - list.cards.length} left)</button>;
}

const label = (card: PetCard) => card.nickname || petCardNames(card.petNo, card.variation).full;

/** Every card on its own. Tap to tick, with filters and shortcuts for choosing many. */
export function PetCardPicker({ pick, empty }: { pick: Pick; empty: string }) {
  const { supabase, collection, picked } = pick;
  const [search, setSearch] = useState("");
  const [pet, setPet] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState<Sort>("pet");
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState("");

  const named = useMemo(() => collection.map((row) => ({ code: petKindCode(row.pet_no, row.variation), copies: row.copies, ...petCardNames(row.pet_no, row.variation) })), [collection]);
  const pets = useMemo(() => [...new Set(named.map((row) => row.pet))], [named]);
  const kinds = useMemo(() => [...new Set(named.map((row) => row.kind))], [named]);
  const filter = useMemo<PetCardQuery>(() => ({
    ...petSearchFilter(collection, search),
    p_kinds: pet || kind ? named.filter((row) => (!pet || row.pet === pet) && (!kind || row.kind === kind)).map((row) => row.code) : null,
  }), [collection, named, pet, kind, search]);
  const load = useCallback((offset: number) => fetchPetCards(supabase, { ...filter, p_sort: sort }, offset, PAGE), [supabase, filter, sort]);
  const list = usePetCardList(named.length ? load : null, search ? 250 : 0);

  const change = (set: (value: string) => void, value: string) => { set(value); setNote(""); };
  const addAll = async (mode: "all" | "spares") => {
    setWorking(true);
    setNote(await pick.addAll(mode, filter));
    setWorking(false);
  };

  if (!pick.loaded) return <p className="text-xs font-bold text-gray-500">Loading pets...</p>;
  if (!named.length) return <p className="text-xs font-bold text-gray-500">{empty}</p>;

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input type="search" aria-label="Search pets" placeholder="Search pets" maxLength={40} value={search} onChange={(event) => change(setSearch, cleanTextFilterInput(event.target.value))} className={FIELD} />
        <select aria-label="Pet" value={pet} onChange={(event) => change(setPet, event.target.value)} className={FIELD}>
          <option value="">All pets</option>
          {pets.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Variation" value={kind} onChange={(event) => change(setKind, event.target.value)} className={FIELD}>
          <option value="">All variations</option>
          {kinds.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(event) => setSort(event.target.value as Sort)} className={FIELD}>
          {Object.entries(SORTS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={working || !list.total} onClick={() => void addAll("all")} className={CHIP}>Select all shown</button>
        <button type="button" disabled={working || !named.some((row) => row.copies > 1)} onClick={() => void addAll("spares")} className={CHIP}>Select duplicates</button>
        <button type="button" disabled={!picked.size} onClick={() => { pick.clear(); setNote(""); }} className={CHIP}>Clear</button>
        <span className="text-[11px] font-bold text-gray-500">{petCopyLabel(list.total)} shown</span>
        {note && <span role="status" className="text-[11px] font-bold text-gray-700">{note}</span>}
        {pick.capped && <span role="status" className="text-[11px] font-bold text-scarlet">You can choose up to 1,000 pets at a time.</span>}
      </div>
      {list.ready && !list.error && !list.total && <p className="text-xs font-bold text-gray-500">No pets match.</p>}
      <div className={GRID}>
        {list.cards.map((card) => {
          const on = picked.has(card.id);
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={on}
              aria-label={label(card)}
              onClick={() => pick.toggle(card)}
              className={`relative block min-w-0 cursor-pointer rounded-xl border-2 p-1 ${on ? "border-brand bg-brand/15" : "border-transparent bg-white"}`}
            >
              <PetTradeFace card={card} />
              <span aria-hidden="true" className={`absolute right-2 top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-xs font-black text-gray-900 shadow ${on ? "bg-brand" : "bg-black/40"}`}>
                {on && "✓"}
              </span>
            </button>
          );
        })}
      </div>
      <More list={list} />
    </>
  );
}

/** The chosen cards before confirming. Tap one for its details. */
export function PetCardReview({ pick }: { pick: Pick }) {
  const { supabase, ids } = pick;
  const [detail, setDetail] = useState<PetCard | null>(null);
  const load = useCallback((offset: number) => fetchPetCards(supabase, { p_ids: ids, p_sort: "pet" }, offset, PAGE), [supabase, ids]);
  const list = usePetCardList(load);
  return (
    <>
      <div className={GRID}>
        {list.cards.map((card) => (
          <button key={card.id} type="button" aria-label={label(card)} onClick={() => setDetail(card)} className="block min-w-0 cursor-pointer">
            <PetTradeFace card={card} />
          </button>
        ))}
      </div>
      <More list={list} />
      {detail && <PetDetailDialog pet={petCardDetail(detail)} onClose={() => setDetail(null)} />}
    </>
  );
}

export function PetCardTotals({ pick, label: text }: { pick: Pick; label: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-black text-gray-800">
      <span>{petCopyLabel(pick.ids.length)} · {text}</span>
      <PetWorthPair {...pick.total} />
    </div>
  );
}
