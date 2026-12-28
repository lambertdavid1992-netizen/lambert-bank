import type { SupabaseClient } from "@supabase/supabase-js";
import { rememberOwnProfileLogin } from "@/lib/signInReturn";
import { showTheme } from "@/lib/theme";

const SIGNED_OUT_KEY = "deez-signed-out";

export function markSignedOut() {
  try {
    sessionStorage.setItem(SIGNED_OUT_KEY, "1");
    localStorage.setItem(SIGNED_OUT_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearSignedOutMark() {
  try {
    sessionStorage.removeItem(SIGNED_OUT_KEY);
    localStorage.removeItem(SIGNED_OUT_KEY);
  } catch {
    /* ignore */
  }
}

export function signedOutMarkPresent() {
  try {
    return sessionStorage.getItem(SIGNED_OUT_KEY) === "1" || localStorage.getItem(SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Ends the login and leaves the signed-in pages so Back cannot reopen them. */
export async function leaveAccount(supabase: SupabaseClient) {
  markSignedOut();
  try {
    sessionStorage.removeItem("deezchats_active_token");
    localStorage.removeItem("deezchats_cached_session_ms");
  } catch {
    /* ignore */
  }
  rememberOwnProfileLogin();
  showTheme("gold");
  try {
    await supabase.auth.signOut();
  } catch {
    /* ignore */
  }
  window.location.replace("/login");
}
