"use client";

import { useEffect, useState } from "react";
import { onPageVisible } from "@/lib/liveVisibility";
import { petBadgeCounts } from "@/lib/petMerges";
import { normalizePetEconomy, PET_ECONOMY_EVENT, type PetEconomyState } from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";

export const PET_BADGE_EVENT = "deez-pet-badge";

let owner = "";
let count = 0;
let loading = false;
const listeners = new Set<(count: number) => void>();

function publish(me: string, state: PetEconomyState) {
  if (me !== owner) return;
  count = petBadgeCounts(state, me).total;
  listeners.forEach((listener) => listener(count));
}

async function load(me: string) {
  if (loading) return;
  loading = true;
  try {
    const { data, error } = await createClient().rpc("deez_pet_state");
    if (!error && data) publish(me, normalizePetEconomy(data));
  } finally {
    loading = false;
  }
}

/** Ready merges, claimable bonuses and incoming trades, shared by Sidebar and Navbar. */
export function usePetBadge(me: string) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!me) return;
    if (owner !== me) {
      owner = me;
      count = 0;
    }
    listeners.add(setShown);
    const refresh = () => void load(me);
    const onEconomy = (event: Event) => {
      const state = (event as CustomEvent<PetEconomyState>).detail;
      if (state) publish(me, state);
    };
    const onTrade = () => {
      // The Pets page reloads itself and publishes the result.
      if (window.location.pathname !== "/pets") refresh();
    };
    window.addEventListener(PET_ECONOMY_EVENT, onEconomy);
    window.addEventListener(PET_BADGE_EVENT, refresh);
    window.addEventListener("deez-pet-economy-refresh", onTrade);
    const offVisible = onPageVisible(refresh);
    refresh();
    return () => {
      listeners.delete(setShown);
      window.removeEventListener(PET_ECONOMY_EVENT, onEconomy);
      window.removeEventListener(PET_BADGE_EVENT, refresh);
      window.removeEventListener("deez-pet-economy-refresh", onTrade);
      offVisible();
    };
  }, [me]);

  return me ? shown : 0;
}
