"use client";

// Loading pet cards from the server a page at a time, and the shared 30-second growth clock.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PET_STEP_SECONDS, petCardAt, petParseCards, petTradeCards, petTradeCount, type PetCard } from "@/lib/petGrowth";
import type { PetTradeItem } from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";

// ---------- Clock ----------

let skew = 0;
let beat = 0;
let timer = 0;
const listeners = new Set<() => void>();
const serverNow = () => Math.round(Date.now() / 1000 + skew);

function tick() {
  const next = Math.floor(serverNow() / PET_STEP_SECONDS) * PET_STEP_SECONDS;
  if (next === beat) return;
  beat = next;
  listeners.forEach((listen) => listen());
}

/** Keeps the display on server time, whatever the device clock says. */
export function syncPetClock(now: unknown) {
  const at = Number(now);
  if (at > 0) skew = at - Date.now() / 1000;
  tick();
}

function subscribe(listen: () => void) {
  listeners.add(listen);
  if (!timer) {
    tick();
    timer = window.setInterval(tick, 1000);
  }
  return () => {
    listeners.delete(listen);
    if (listeners.size) return;
    window.clearInterval(timer);
    timer = 0;
  };
}

/** Server time in seconds, advancing every 30 seconds. */
export function usePetClock() {
  return useSyncExternalStore(subscribe, () => beat, () => 0);
}

// ---------- Pages ----------

export type PetCardQuery = {
  p_sort?: "deck" | "pet" | "high" | "low" | "old" | "new" | "spare";
  p_kinds?: number[] | null;
  p_search?: string;
  p_match?: number[] | null;
  p_ids?: number[] | null;
};

type Client = ReturnType<typeof createClient>;
export type PetCardPage = { cards: PetCard[]; total: number; offset: number };

export function readPetCards(data: unknown): PetCardPage {
  const row = (data ?? {}) as { now?: number; total?: number; offset?: number; cards?: unknown };
  syncPetClock(row.now);
  const cards = petParseCards(row.cards);
  return { cards, total: Number(row.total ?? cards.length) || 0, offset: Number(row.offset) || 0 };
}

export async function fetchPetCards(client: Client, query: PetCardQuery, offset: number, limit: number) {
  const { data, error } = await client.rpc("deez_pet_cards", { ...query, p_offset: offset, p_limit: limit });
  if (error) throw new Error(error.message);
  return readPetCards(data);
}

export function useLiveCards(cards: PetCard[]) {
  const now = usePetClock();
  return useMemo(() => cards.map((card) => petCardAt(card, now)), [cards, now]);
}

/** A growing list of cards. `load` must be stable; a new one starts over. */
export function usePetCardList(load: ((offset: number) => Promise<PetCardPage>) | null, delay = 0) {
  const [list, setList] = useState<{ load: typeof load; cards: PetCard[]; total: number; error: string }>({ load: null, cards: [], total: 0, error: "" });
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!load) return;
    let alive = true;
    const wait = window.setTimeout(() => {
      load(0).then(
        (page) => alive && setList({ load, cards: page.cards, total: page.total, error: "" }),
        (error: Error) => alive && setList({ load, cards: [], total: 0, error: error.message }),
      );
    }, delay);
    return () => {
      alive = false;
      window.clearTimeout(wait);
    };
  }, [load, delay]);

  const ready = Boolean(load) && list.load === load;
  const loadMore = async () => {
    if (!load || !ready || more) return;
    setMore(true);
    try {
      const page = await load(list.cards.length);
      setList((current) => {
        if (current.load !== load) return current;
        const have = new Set(current.cards.map((card) => card.id));
        return { ...current, total: page.total, cards: [...current.cards, ...page.cards.filter((card) => !have.has(card.id))] };
      });
    } catch (error) {
      setList((current) => ({ ...current, error: (error as Error).message }));
    }
    setMore(false);
  };

  const cards = useLiveCards(list.cards);
  return { cards: load ? cards : [], total: list.total, ready, error: ready ? list.error : "", more, loadMore };
}

/** A trade's cards, starting with the few that came with it. */
export async function fetchTradeCards(client: Client, tradeId: string, items: PetTradeItem[], offset: number, limit = 40): Promise<PetCardPage> {
  const total = petTradeCount(items);
  const first = petTradeCards(items);
  if (!items.some((item) => item.tracked)) return { cards: first.slice(offset, offset + limit), total, offset };
  if (offset === 0 && (first.length >= total || first.length >= limit)) return { cards: first.slice(0, limit), total, offset };
  const { data, error } = await client.rpc("deez_pet_trade_cards", { p_id: tradeId, p_offset: offset, p_limit: limit });
  if (error) throw new Error(error.message);
  return { ...readPetCards(data), total, offset };
}
