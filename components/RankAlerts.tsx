"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { useSessionTimer } from "@/components/SessionTimerProvider";
import { TIME_RANK_ZERO, loadTimeBadges, resolveTimeRank } from "@/components/ProfileRanks";
import { MONEY_RANKS, moneyRankFor } from "@/lib/moneyRanks";

type StoredRanks = { gem: string; time: string };

export default function RankAlerts({ username }: { username: string }) {
  const { accumulatedMs } = useSessionTimer();
  const balanceRef = useRef(0);
  const totalDaysRef = useRef(0);
  const checkRef = useRef<(balanceCents: number) => Promise<void>>(async () => {});
  totalDaysRef.current = Math.floor(accumulatedMs / 1000);

  const [supabase] = useState(() =>
    createBrowserClient(
      "https://bucijzexpxsuxvsnwwyu.supabase.co",
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
    )
  );

  useEffect(() => {
    if (!username) return;
    let stopped = false;
    const key = `deez-ranks-${username.toLowerCase()}`;

    // Gem levels and time ranks get the full-screen GemLevelUp celebration instead of a toast.
    const announce = (text: string, toast = true) => {
      if (toast) window.dispatchEvent(new CustomEvent("deez-alert", { detail: text }));
      supabase.from("posts").insert({
        profile_username: username,
        username,
        content: `DEEZRANK|${text}`,
        image_url: null,
      });
    };

    const check = async (balanceCents: number) => {
      const badges = await loadTimeBadges(supabase);
      if (stopped || !badges || badges.length === 0) return;

      const gem = moneyRankFor(balanceCents);
      const time = resolveTimeRank(badges, totalDaysRef.current);
      const timeTitle = time.badge?.title ?? TIME_RANK_ZERO.title;
      const next: StoredRanks = { gem: gem?.name ?? "None", time: timeTitle };
      const raw = localStorage.getItem(key);
      if (!raw) {
        // The clock reads a few seconds before the account's saved time loads. Recording that would celebrate every rank on a new device.
        if (totalDaysRef.current < 60) return;
        localStorage.setItem(key, JSON.stringify(next));
        return;
      }

      let prev: StoredRanks | null = null;
      try {
        prev = JSON.parse(raw) as StoredRanks;
      } catch {
        prev = null;
      }
      if (!prev?.gem || !prev.time) {
        localStorage.setItem(key, JSON.stringify(next));
        return;
      }

      const prevGem = MONEY_RANKS.findIndex((rank) => rank.name === prev.gem);
      const nextGem = MONEY_RANKS.findIndex((rank) => rank.name === next.gem);
      localStorage.setItem(key, JSON.stringify(next));
      if (gem && nextGem > prevGem) announce(`You reached the ${gem.name} gem · ${gem.amount}`, false);

      const prevTime = badges.findIndex((badge) => badge.title === prev.time);
      const nextTime = badges.findIndex((badge) => badge.title === next.time);
      if (time.badge && nextTime > prevTime) announce(`You reached #${nextTime + 1} ${time.badge.title}`, false);
    };

    checkRef.current = check;

    let liveBalance = false;
    const boot = async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("balance_cents")
        .ilike("username", username)
        .maybeSingle();
      if (stopped || liveBalance) return;
      balanceRef.current = Number(profile?.balance_cents) || 0;
      await check(balanceRef.current);
    };

    void boot();

    const channel = supabase
      .channel(`rank-alerts-${username}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `username=eq.${username}` },
        (payload: { new?: { balance_cents?: number | string } }) => {
          const cents = Number(payload.new?.balance_cents);
          if (!Number.isFinite(cents)) return;
          liveBalance = true;
          balanceRef.current = cents;
          void check(cents);
        }
      )
      .subscribe();

    const onPaid = () => void check(balanceRef.current);
    window.addEventListener("deez-paid", onPaid);

    return () => {
      stopped = true;
      window.removeEventListener("deez-paid", onPaid);
      supabase.removeChannel(channel);
    };
  }, [supabase, username]);

  // Time badges advance from the local session clock — cached catalog, no refetch of profiles.
  useEffect(() => {
    if (!username) return;
    void checkRef.current(balanceRef.current);
  }, [accumulatedMs, username]);

  return null;
}
