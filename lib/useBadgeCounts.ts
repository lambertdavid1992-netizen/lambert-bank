"use client";

import { useCallback, useEffect, useState } from "react";
import { onPageVisible, pageIsVisible } from "@/lib/liveVisibility";

type BadgeClient = {
  from: (table: string) => any;
  channel: (name: string) => any;
  removeChannel: (channel: any) => void;
};

type BadgeSnapshot = { friends: number; messages: number };

type Listener = (snap: BadgeSnapshot) => void;

/** One Realtime subscription per username — shared by Sidebar + Navbar. */
const stores = new Map<
  string,
  {
    snap: BadgeSnapshot;
    listeners: Set<Listener>;
    clients: number;
    channel: any | null;
    supabase: BadgeClient | null;
    refresh: () => Promise<void>;
  }
>();

function getStore(username: string) {
  const key = username.toLowerCase();
  let store = stores.get(key);
  if (!store) {
    store = {
      snap: { friends: 0, messages: 0 },
      listeners: new Set(),
      clients: 0,
      channel: null,
      supabase: null,
      refresh: async () => {},
    };
    stores.set(key, store);
  }
  return store;
}

function publish(username: string, snap: BadgeSnapshot) {
  const store = getStore(username);
  store.snap = snap;
  store.listeners.forEach((listener) => listener(snap));
}

async function pullCounts(supabase: BadgeClient, username: string) {
  const [{ count: friendCount, error: friendError }, { count: msgCount, error: msgError }] = await Promise.all([
    supabase
      .from("friendships")
      .select("*", { count: "exact", head: true })
      .eq("receiver_username", username)
      .eq("status", "pending"),
    supabase
      .from("messages")
      .select("*", { count: "exact", head: true })
      .eq("recipient_username", username)
      .eq("is_read", false),
  ]);

  publish(username, {
    friends: !friendError && friendCount !== null ? friendCount : getStore(username).snap.friends,
    messages: !msgError && msgCount !== null ? msgCount : getStore(username).snap.messages,
  });
}

function ensureChannel(supabase: BadgeClient, username: string) {
  const store = getStore(username);
  store.supabase = supabase;
  store.refresh = () => pullCounts(supabase, username);
  if (store.channel) return;

  if (!pageIsVisible()) return;

  const me = username.toLowerCase();
  const refreshIfMine = (payload: {
    new?: { receiver_username?: string; sender_username?: string };
    old?: { receiver_username?: string; sender_username?: string };
  }) => {
    const row = payload.new || payload.old;
    if (row?.receiver_username?.toLowerCase() === me || row?.sender_username?.toLowerCase() === me) {
      void store.refresh();
    }
  };
  store.channel = supabase
    .channel(`badge-counts-shared-${me}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `recipient_username=eq.${username}` },
      (payload: { new?: { recipient_username?: string; is_read?: boolean } }) => {
        if (payload.new?.recipient_username?.toLowerCase() === me && !payload.new.is_read) {
          publish(username, { ...store.snap, messages: store.snap.messages + 1 });
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: `recipient_username=eq.${username}` },
      () => {
        void store.refresh();
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: `sender_username=eq.${username}` },
      () => {
        void store.refresh();
      }
    )
    .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `receiver_username=eq.${username}` }, refreshIfMine)
    .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `sender_username=eq.${username}` }, refreshIfMine)
    .subscribe();
}

function releaseChannel(username: string) {
  const store = getStore(username);
  if (store.clients > 0 || !store.channel || !store.supabase) return;
  store.supabase.removeChannel(store.channel);
  store.channel = null;
  store.supabase = null;
}

/** Friend-request + unread-message badges via shared Realtime (no polling). */
export function useBadgeCounts(currentUsername: string, supabase: BadgeClient, _channelKey?: string) {
  const [snap, setSnap] = useState<BadgeSnapshot>(() =>
    currentUsername ? getStore(currentUsername).snap : { friends: 0, messages: 0 }
  );

  const refreshBadges = useCallback(async () => {
    if (!currentUsername) return;
    await pullCounts(supabase, currentUsername);
  }, [currentUsername, supabase]);

  const setUnreadMessagesCount = useCallback(
    (value: number | ((prev: number) => number)) => {
      if (!currentUsername) return;
      const store = getStore(currentUsername);
      const next = typeof value === "function" ? value(store.snap.messages) : value;
      publish(currentUsername, { ...store.snap, messages: next });
    },
    [currentUsername]
  );

  useEffect(() => {
    if (!currentUsername) return;
    const store = getStore(currentUsername);
    const onSnap: Listener = (next) => setSnap(next);
    store.listeners.add(onSnap);
    store.clients += 1;
    ensureChannel(supabase, currentUsername);
    setSnap(store.snap);
    void store.refresh();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        ensureChannel(supabase, currentUsername);
        void store.refresh();
        return;
      }
      if (store.channel && store.supabase) {
        store.supabase.removeChannel(store.channel);
        store.channel = null;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    const offVisible = onPageVisible(() => {
      ensureChannel(supabase, currentUsername);
      void store.refresh();
    });
    window.addEventListener("deez-badges", store.refresh);

    return () => {
      store.listeners.delete(onSnap);
      store.clients -= 1;
      document.removeEventListener("visibilitychange", onVisible);
      offVisible();
      window.removeEventListener("deez-badges", store.refresh);
      releaseChannel(currentUsername);
    };
  }, [currentUsername, supabase]);

  return {
    friendRequestsCount: snap.friends,
    unreadMessagesCount: snap.messages,
    setUnreadMessagesCount,
    refreshBadges,
  };
}
