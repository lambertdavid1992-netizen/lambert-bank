import type { Session, SupabaseClient } from "@supabase/supabase-js";

/**
 * Reads the saved login without asking the server to refresh it.
 * A page that opens while the token is refreshing gets a second chance
 * before it is treated as signed out.
 */
export async function readSession(supabase: SupabaseClient): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;

  return await new Promise((resolve) => {
    let settled = false;
    let subscription: { unsubscribe: () => void } | null = null;
    const finish = (session: Session | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.setTimeout(() => subscription?.unsubscribe(), 0);
      resolve(session);
    };
    const timer = window.setTimeout(() => finish(null), 2000);
    const { data: auth } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "SIGNED_OUT") {
        finish(session);
      }
    });
    subscription = auth.subscription;
  });
}
