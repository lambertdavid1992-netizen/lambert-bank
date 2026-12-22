const OWN_PROFILE = "deez-own-profile";

/** The next sign-in opens that account's own profile, even if a previous page is still in the address. */
export function rememberOwnProfileLogin() {
  try {
    sessionStorage.setItem(OWN_PROFILE, "1");
  } catch {
    /* ignore */
  }
}

function takeOwnProfileLogin() {
  try {
    const own = sessionStorage.getItem(OWN_PROFILE) === "1";
    if (own) sessionStorage.removeItem(OWN_PROFILE);
    return own;
  } catch {
    return false;
  }
}

function ownProfilePending() {
  try {
    return sessionStorage.getItem(OWN_PROFILE) === "1";
  } catch {
    return false;
  }
}

/** After sign-in, a shared thread or photo still opens. A leftover profile page does not. */
export function signedInPath() {
  if (takeOwnProfileLogin()) return "/profile";
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") && /[?&](thread|photo)=/.test(next)) return next;
  return "/profile";
}

/** A logged-out visit keeps a share link. Logging out does not carry the previous account's page. */
export function loginRedirect(here: string) {
  if (here.startsWith("/login") || ownProfilePending()) return "/login";
  return `/login?next=${encodeURIComponent(here)}`;
}
