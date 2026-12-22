// Site-wide search rule: matches start at the first character and follow the typed text in order
// ("dav" finds David, "v" or "davd" do not). Case-insensitive.
//
// Pay Someone searches payment IDs only (letters and numbers). User searches (members, friends, messages)
// take "@id" for a payment ID only, or plain text that matches a payment ID or a real first, last or full name.

// The administrator is only ever found by payment ID, never by real name.
const ADMIN_PAYMENT_ID = "KingDavid";

// Most suggestions any search list shows. Queries fetch one extra row to know whether to show MORE_MATCHES_HINT.
export const SEARCH_RESULT_LIMIT = 8;
export const MORE_MATCHES_HINT = "More members match. Keep typing to narrow it down.";
export const SEARCHING_TEXT = "Searching members...";
export const PAYMENT_ID_MISSING = "Payment ID doesn't exist.";
export const USER_MISSING = "User doesn't exist.";

// Arrow-key movement through a suggestion list; null for any other key.
export function moveHighlight(key: string, index: number, count: number) {
  if (!count) return null;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  return null;
}

export function scrollHighlightIntoView(list: string, index: number) {
  requestAnimationFrame(() => {
    document.querySelector(`[data-search-list="${list}"] [data-search-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  });
}

// Payment IDs are letters and numbers only, so anything else is dropped before querying.
export function paymentIdPrefix(text: string) {
  return text.replace(/[^a-zA-Z0-9]/g, "");
}

// ilike pattern for a payment ID search, or "" when nothing searchable was typed.
export function paymentIdPattern(text: string) {
  const prefix = paymentIdPrefix(text);
  return prefix ? `${prefix}%` : "";
}

// What a user search box accepts as typed: letters, numbers and spaces, or a leading @ followed by a payment ID.
export function cleanUserSearchInput(text: string) {
  const kept = text.replace(/[^a-zA-Z0-9 @]/g, "").replace(/^ +/, "");
  if (kept.startsWith("@")) return "@" + kept.slice(1).replace(/[@ ]/g, "");
  return kept.replace(/@/g, "").replace(/ {2,}/g, " ");
}

export function cleanTextFilterInput(text: string) {
  return text.replace(/[^a-zA-Z0-9 ]/g, "").replace(/^ +/, "").replace(/ {2,}/g, " ");
}

type UserSearch = { byPaymentId: boolean; text: string };

export function parseUserSearch(typed: string): UserSearch {
  const clean = cleanUserSearchInput(typed);
  if (clean.startsWith("@")) return { byPaymentId: true, text: clean.slice(1) };
  return { byPaymentId: false, text: clean.trim() };
}

export function userSearchMissingText(typed: string) {
  return parseUserSearch(typed).byPaymentId ? PAYMENT_ID_MISSING : USER_MISSING;
}

// PostgREST or() filter for a user search, or "" when nothing searchable was typed.
export function userSearchFilter(typed: string) {
  const { byPaymentId, text } = parseUserSearch(typed);
  if (!text) return "";
  if (byPaymentId) return `username.ilike.${text}%`;
  const notAdmin = `username.not.ilike.${ADMIN_PAYMENT_ID}`;
  const parts = [`and(first_name.ilike."${text}%",${notAdmin})`, `and(last_name.ilike."${text}%",${notAdmin})`];
  if (!text.includes(" ")) parts.unshift(`username.ilike.${text}%`);
  const words = text.split(" ");
  for (let split = 1; split < words.length; split++) {
    parts.push(`and(first_name.ilike."${words.slice(0, split).join(" ")}",last_name.ilike."${words.slice(split).join(" ")}%",${notAdmin})`);
  }
  return parts.join(",");
}

type Searchable = { username: string; first_name?: string | null; last_name?: string | null };

// Same rule as userSearchFilter, for members already loaded in the browser.
export function userSearchMatches(member: Searchable, typed: string) {
  const { byPaymentId, text } = parseUserSearch(typed);
  if (!text) return false;
  const term = text.toLowerCase();
  const username = member.username.toLowerCase();
  if (byPaymentId || username === ADMIN_PAYMENT_ID.toLowerCase()) return !term.includes(" ") && username.startsWith(term);
  const first = (member.first_name || "").trim().toLowerCase();
  const last = (member.last_name || "").trim().toLowerCase();
  return (
    (!term.includes(" ") && username.startsWith(term)) ||
    first.startsWith(term) ||
    last.startsWith(term) ||
    `${first} ${last}`.startsWith(term)
  );
}

export function startsWithText(value: string | null | undefined, typed: string) {
  const term = typed.trim().toLowerCase();
  return !term || (value || "").trim().toLowerCase().startsWith(term);
}
