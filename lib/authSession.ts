import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { signedOutMarkPresent } from "@/lib/leaveAccount";

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function authCookiePresent() {
  try {
    return /(?:^|;\s*)sb-[^=]*auth-token(?:\.\d+)?=/.test(document.cookie);
  } catch {
    return false;
  }
}

async function sessionFromClient(supabase: SupabaseClient): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

/**
 * Reads the saved login. Token refresh, cookie writes, and a second tab
 * can hide the session for a moment, so a missing first read is retried
 * before the page treats the person as signed out.
 */
export async function readSession(supabase: SupabaseClient): Promise<Session | null> {
  if (signedOutMarkPresent()) {
    try {
      await supabase.auth.signOut();
    } catch {
      /* ignore */
    }
    return null;
  }

  const first = await sessionFromClient(supabase);
  if (first) return first;

  const waits = authCookiePresent() ? [120, 250, 500, 900] : [150, 350];
  for (const wait of waits) {
    await sleep(wait);
    const session = await sessionFromClient(supabase);
    if (session) return session;
  }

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
    const timer = window.setTimeout(() => {
      void sessionFromClient(supabase).then((session) => finish(session));
    }, authCookiePresent() ? 2500 : 1200);
    const { data: auth } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        finish(session);
        return;
      }
      if (event === "SIGNED_OUT" && !authCookiePresent()) finish(null);
    });
    subscription = auth.subscription;
  });
}
