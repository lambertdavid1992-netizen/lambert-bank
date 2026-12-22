// Typed website addresses, email addresses, and @usernames.

/** Theme wash for @username, websites, and emails. Amber follows the active site theme. */
export const typedLinkClass = "rounded-sm bg-amber-200 px-0.5 font-bold text-gray-950 hover:bg-amber-300";

const SCHEME = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const BARE =
  /(?<![\w@./])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|co|app|dev|me|tv|gg|uk|au|ca|nz|us|info|biz|xyz|online|site|store|shop|blog|news|live|chat|link|page|edu|gov|mil|ai|de|fr|jp|in|br|eu|ly|to|cc)(?![a-z0-9-])(?:\/[^\s<>"']*)?/gi;
const EMAIL =
  /(?<![A-Za-z0-9._%+-])((?:[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?)?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z]{2,})+)(?![A-Za-z0-9])/g;
const MENTION = /(?<![A-Za-z0-9@._%+-])@([A-Za-z0-9]+)(?!\.[A-Za-z0-9])/g;

/** Marks an @Username added by Reply, so it stays a profile link instead of a Pay button. */
export const REPLY_MARK = "\u2060";
const REPLY_MENTION = new RegExp(`${REPLY_MARK}@([A-Za-z0-9]+)(?!\\.[A-Za-z0-9])`, "g");

const MAILBOX: Record<string, string> = {
  "gmail.com": "https://mail.google.com",
  "googlemail.com": "https://mail.google.com",
  "hotmail.com": "https://outlook.live.com",
  "outlook.com": "https://outlook.live.com",
  "live.com": "https://outlook.live.com",
  "msn.com": "https://outlook.live.com",
  "yahoo.com": "https://mail.yahoo.com",
  "ymail.com": "https://mail.yahoo.com",
  "icloud.com": "https://www.icloud.com/mail",
  "me.com": "https://www.icloud.com/mail",
  "aol.com": "https://mail.aol.com",
  "proton.me": "https://mail.proton.me",
  "protonmail.com": "https://mail.proton.me",
};

export type WebLinkMatch = {
  start: number;
  end: number;
  label: string;
  href: string;
  /** Set when the address stays on DeezChats. */
  path: string | null;
  kind: "web" | "mail" | "mention" | "reply";
};

function trimTail(raw: string) {
  let value = raw;
  while (value.length > 0 && /[.,;:!?]$/.test(value)) value = value.slice(0, -1);
  while (value.endsWith(")") && (value.split("(").length - 1) < (value.split(")").length - 1)) value = value.slice(0, -1);
  while (value.endsWith("]") && (value.split("[").length - 1) < (value.split("]").length - 1)) value = value.slice(0, -1);
  return value;
}

function absoluteHref(label: string) {
  if (/^https?:\/\//i.test(label)) return label;
  return `https://${label}`;
}

function ownPath(href: string) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  const here = typeof window !== "undefined" ? window.location.hostname.replace(/^www\./i, "").toLowerCase() : "deezchats.com";
  if (host !== "deezchats.com" && host !== here) return null;
  return `${url.pathname}${url.search}${url.hash}` || "/";
}

function overlaps(found: WebLinkMatch[], start: number, end: number) {
  return found.some((item) => start < item.end && end > item.start);
}

function pushWeb(found: WebLinkMatch[], text: string, start: number, raw: string) {
  const label = trimTail(raw);
  if (label.length < 4 || !label.includes(".")) return;
  const end = start + label.length;
  if (overlaps(found, start, end)) return;
  const href = absoluteHref(label);
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    if (!url.hostname.includes(".")) return;
  } catch {
    return;
  }
  if (end > text.length || text.slice(start, end) !== label) return;
  found.push({ start, end, label, href, path: ownPath(href), kind: "web" });
}

function mailTarget(address: string) {
  const at = address.lastIndexOf("@");
  const local = address.slice(0, at);
  const domain = address.slice(at + 1).toLowerCase();
  if (local) return { href: `mailto:${local}@${domain}`, kind: "mail" as const, path: null };
  const site = MAILBOX[domain] || `https://${domain}`;
  return { href: site, kind: "web" as const, path: ownPath(site) };
}

export function findTypedTokens(text: string): WebLinkMatch[] {
  const found: WebLinkMatch[] = [];
  for (const match of text.matchAll(EMAIL)) {
    const label = match[1];
    const start = (match.index ?? 0) + match[0].indexOf(label);
    const target = mailTarget(label);
    if (overlaps(found, start, start + label.length)) continue;
    found.push({ start, end: start + label.length, label, href: target.href, path: target.path, kind: target.kind });
  }
  for (const match of text.matchAll(SCHEME)) {
    pushWeb(found, text, match.index ?? 0, match[0]);
  }
  for (const match of text.matchAll(BARE)) {
    pushWeb(found, text, match.index ?? 0, match[0]);
  }
  for (const match of text.matchAll(REPLY_MENTION)) {
    const label = match[0];
    const start = match.index ?? 0;
    const end = start + label.length;
    if (overlaps(found, start, end)) continue;
    const name = match[1];
    found.push({ start, end, label, href: `/user/${encodeURIComponent(name)}`, path: `/user/${encodeURIComponent(name)}`, kind: "reply" });
  }
  for (const match of text.matchAll(MENTION)) {
    const label = match[0];
    const start = match.index ?? 0;
    const end = start + label.length;
    if (overlaps(found, start, end)) continue;
    const name = match[1];
    found.push({ start, end, label, href: `/user/${encodeURIComponent(name)}`, path: `/user/${encodeURIComponent(name)}`, kind: "mention" });
  }
  found.sort((a, b) => a.start - b.start);
  return found;
}

export function findWebLinks(text: string): WebLinkMatch[] {
  return findTypedTokens(text).filter((item) => item.kind !== "mention");
}
