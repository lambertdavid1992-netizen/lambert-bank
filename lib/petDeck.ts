"use client";

// The collection deck: one page at a time from the server, with order, sorting and moves saved there.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fetchPetCards, useLiveCards, type PetCardPage } from "@/lib/petCards";
import { petSearchFilter, type PetCard } from "@/lib/petGrowth";
import type { PetCollectionState } from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";

export const DECK_PAGE_SIZE = 75;
const MOBILE_PAGE_SIZE = 50;
/** Same breakpoint as .pet-fan-deck in globals.css. */
const MOBILE = "(max-width: 639.98px)";

function watchMobile(change: () => void) {
  const query = window.matchMedia(MOBILE);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}
const pageSize = () => (window.matchMedia(MOBILE).matches ? MOBILE_PAGE_SIZE : DECK_PAGE_SIZE);
export type DeckDrop = "swap" | "before" | "after";

type Client = ReturnType<typeof createClient>;
const EMPTY: PetCardPage = { cards: [], total: 0, offset: 0 };

/** `active` is whether the deck is on screen. Neighbouring pages load ahead so turning is instant. */
export function usePetDeck(client: Client, collection: PetCollectionState[] | undefined, active: boolean, onError: (message: string) => void) {
  const size = useSyncExternalStore(watchMobile, pageSize, () => DECK_PAGE_SIZE);
  const [search, setSearchState] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [shown, setShown] = useState<{ key: string; data: PetCardPage } | null>(null);
  const cache = useRef(new Map<string, Promise<PetCardPage>>());
  const ready = useRef(new Map<string, PetCardPage>());
  const report = useRef(onError);
  useEffect(() => { report.current = onError; });

  // Only a change in what is owned reloads the deck.
  const owned = (collection ?? []).map((row) => `${row.pet_no}:${row.variation}:${row.copies}`).join(",");
  const filterKey = JSON.stringify(petSearchFilter(collection ?? [], term));
  const scope = `${owned}|${filterKey}|${version}|${size}`;

  useEffect(() => {
    const wait = window.setTimeout(() => setTerm(search.trim()), search ? 250 : 0);
    return () => window.clearTimeout(wait);
  }, [search]);

  const fetchPage = useCallback((n: number) => {
    const key = `${scope}|${n}`;
    let hit = cache.current.get(key);
    if (!hit) {
      hit = fetchPetCards(client, { ...JSON.parse(filterKey), p_sort: "deck" }, (n - 1) * size, size);
      cache.current.set(key, hit);
      hit.then((data) => ready.current.set(key, data), () => cache.current.delete(key));
    }
    return hit;
  }, [client, scope, filterKey, size]);

  useEffect(() => {
    cache.current.clear();
    ready.current.clear();
  }, [scope]);

  useEffect(() => {
    if (!active || !owned) return;
    let alive = true;
    fetchPage(page).then((data) => {
      if (!alive) return;
      const at = Math.floor(data.offset / size) + 1;
      setShown({ key: `${scope}|${at}`, data });
      if (at !== page) setPage(at);
      for (const n of [at + 1, at - 1]) {
        if (n >= 1 && (n - 1) * size < data.total) fetchPage(n).catch(() => {});
      }
    }, (error: Error) => alive && report.current(error.message));
    return () => { alive = false; };
  }, [active, owned, page, scope, fetchPage, size]);

  const data = owned && shown ? shown.data : EMPTY;
  const cards = useLiveCards(data.cards);
  const reload = () => setVersion((v) => v + 1);

  const setSearch = (text: string) => {
    setSearchState(text);
    if (!text) setTerm("");
    setPage(1);
  };

  /** Turns at once when the page is already here. */
  const turn = (n: number) => {
    const key = `${scope}|${n}`;
    const hit = ready.current.get(key);
    if (hit) setShown({ key, data: hit });
    setPage(n);
  };

  const patch = (change: (cards: PetCard[]) => PetCard[]) =>
    setShown((current) => current && { ...current, data: { ...current.data, cards: change(current.data.cards) } });

  const save = async (call: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await call;
    if (error) report.current(error.message);
    reload();
  };

  const move = (card: PetCard, target: number | null, mode: DeckDrop | "end") => {
    patch((list) => {
      const from = list.findIndex((item) => item.id === card.id);
      const to = list.findIndex((item) => item.id === target);
      if (mode === "swap") {
        if (to < 0) return list;
        const next = [...list];
        if (from >= 0) next[from] = list[to];
        next[to] = card;
        return next;
      }
      const rest = list.filter((item) => item.id !== card.id);
      const at = mode === "end" ? rest.length : rest.findIndex((item) => item.id === target) + (mode === "after" ? 1 : 0);
      rest.splice(Math.max(0, at), 0, card);
      return rest;
    });
    void save(client.rpc("deez_pet_move", { p_id: card.id, p_target: target, p_mode: mode }));
  };

  const reveal = (id: number) => {
    patch((list) => list.map((item) => (item.id === id ? { ...item, unseen: false } : item)));
    cache.current.clear();
    ready.current.clear();
    void client.rpc("deez_pet_reveal", { p_id: id });
  };

  const sort = async (how: string) => {
    setPage(1);
    await save(client.rpc("deez_pet_sort", { p_sort: how }));
  };

  return {
    cards,
    total: data.total,
    loaded: !owned || Boolean(shown),
    page: Math.floor(data.offset / size) + 1,
    pages: Math.max(1, Math.ceil(data.total / size)),
    search,
    searching: Boolean(term),
    setSearch,
    turn,
    move,
    reveal,
    sort,
    reload,
  };
}
