import { onPageVisible, pageIsVisible } from "@/lib/liveVisibility";

type ProfileClient = {
  channel: (name: string) => any;
  removeChannel: (channel: any) => void;
};

type ProfileRow = Record<string, unknown>;
type Listener = (row: ProfileRow) => void;

const stores = new Map<
  string,
  {
    listeners: Set<Listener>;
    clients: number;
    channel: any | null;
    supabase: ProfileClient | null;
  }
>();

function getStore(username: string) {
  const key = username.toLowerCase();
  let store = stores.get(key);
  if (!store) {
    store = { listeners: new Set(), clients: 0, channel: null, supabase: null };
    stores.set(key, store);
  }
  return store;
}

function startChannel(username: string) {
  const store = getStore(username);
  if (!store.supabase || store.channel || !pageIsVisible() || store.clients <= 0) return;
  store.channel = store.supabase
    .channel(`profile-live-${username.toLowerCase()}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "profiles", filter: `username=eq.${username}` },
      (payload: { new?: ProfileRow }) => {
        if (!payload.new) return;
        store.listeners.forEach((listener) => listener(payload.new as ProfileRow));
      }
    )
    .subscribe();
}

function stopChannel(username: string) {
  const store = getStore(username);
  if (!store.channel || !store.supabase) return;
  store.supabase.removeChannel(store.channel);
  store.channel = null;
}

if (typeof window !== "undefined") {
  onPageVisible(() => {
    stores.forEach((_, username) => startChannel(username));
  });
  document.addEventListener("visibilitychange", () => {
    if (pageIsVisible()) return;
    stores.forEach((_, username) => stopChannel(username));
  });
}

/** One shared profiles UPDATE subscription per username in this tab. */
export function subscribeProfileLive(supabase: ProfileClient, username: string, listener: Listener) {
  if (!username) return () => {};
  const store = getStore(username);
  store.supabase = supabase;
  store.listeners.add(listener);
  store.clients += 1;
  startChannel(username);
  return () => {
    store.listeners.delete(listener);
    store.clients -= 1;
    if (store.clients <= 0) {
      stopChannel(username);
      store.supabase = null;
    }
  };
}
