import { MONEY_RANKS, moneyRankFor } from "@/lib/moneyRanks";

const GEM_SWATCHES: Record<string, string> = {
  rosanite: "#d39aae",
  onyx: "#8b8b94",
  amethyst: "#b48fe0",
  topaz: "#e1a548",
  opal: "#a8c8e4",
  sapphire: "#4e71c0",
  emerald: "#5ba97e",
  ruby: "#e8231c",
  tanzanite: "#7270d6",
  diamond: "#a6b6c5",
  jade: "#7cc576",
};

export const SITE_THEMES = [
  { id: "gold", label: "Original", swatch: "#e7b833", minCents: 0, gem: null as string | null, amount: "" },
  ...MONEY_RANKS.map((rank) => {
    const id = rank.name.toLowerCase();
    return { id, label: rank.name as string, swatch: GEM_SWATCHES[id], minCents: rank.minCents as number, gem: id as string | null, amount: rank.amount as string };
  }),
];

export type SiteTheme = string;

// Social room bubble colours, saved with each message (see supabase/room-bubble-theme.sql).
// Text colours are picked so every gradient stop keeps at least 5:1 contrast.
const DARK_INK = "#111827";
const LIGHT_INK = "#ffffff";
const BUBBLE_STYLES: Record<string, { background: string; color: string }> = {
  gold: { background: "linear-gradient(135deg, #f0c95a, #e7b833)", color: DARK_INK },
  rosanite: { background: "linear-gradient(135deg, #e5c2ce, #d39aae)", color: DARK_INK },
  onyx: { background: "linear-gradient(135deg, #3f3f46, #18181b)", color: LIGHT_INK },
  amethyst: { background: "linear-gradient(135deg, #d2bcec, #b48fe0)", color: DARK_INK },
  topaz: { background: "linear-gradient(135deg, #f6c77a, #e1a548, #fde68a)", color: DARK_INK },
  opal: { background: "linear-gradient(135deg, #f9a8d4, #c4b5fd, #7dd3fc, #86efac, #fde68a)", color: DARK_INK },
  sapphire: { background: "linear-gradient(135deg, #3d5ba4, #253974)", color: LIGHT_INK },
  emerald: { background: "linear-gradient(135deg, #196b43, #134f33)", color: LIGHT_INK },
  ruby: { background: "linear-gradient(135deg, #d01a1b, #9b0c16)", color: LIGHT_INK },
  tanzanite: { background: "linear-gradient(135deg, #6460c7, #453fa3)", color: LIGHT_INK },
  diamond: { background: "linear-gradient(135deg, #e2e8f0, #bae6fd, #f8fafc, #cbd5e1)", color: DARK_INK },
  jade: { background: "linear-gradient(135deg, #b0dcad, #7cc576, #d5ecd3)", color: DARK_INK },
};

// Saved bubble colours for a room message; null for messages sent before bubble themes existed.
// Emojis get an outline in the text colour so yellow smileys stay visible on gold and red hearts on ruby.
export function bubbleStyle(theme: string | null | undefined) {
  if (!theme) return null;
  const style = BUBBLE_STYLES[theme] ?? BUBBLE_STYLES.gold;
  return { style, emojiOutline: style.color === LIGHT_INK ? "emoji-outline-light" : "emoji-outline-dark" };
}

export const THEME_STORAGE_KEY = "deez-theme";

const CUSTOM_THEMES = SITE_THEMES.map((theme) => theme.id).filter((id) => id !== "gold");

// Login/registration always stay Original; account themes only apply after a full sign-in.
export const THEME_BOOT_SCRIPT = `try{var p=location.pathname;if(p==="/login"||p.indexOf("/login/")===0){delete document.documentElement.dataset.theme}else{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(${JSON.stringify(CUSTOM_THEMES)}.indexOf(t)>-1)document.documentElement.dataset.theme=t}}catch(e){}`;

function isSiteTheme(value: string | undefined | null): value is SiteTheme {
  return SITE_THEMES.some((theme) => theme.id === value);
}

// Original is always open; each gem theme needs that gem's balance.
export function isThemeUnlocked(theme: SiteTheme, balanceCents: number | null) {
  const entry = SITE_THEMES.find((item) => item.id === theme);
  if (!entry) return false;
  if (entry.minCents <= 0) return true;
  return balanceCents !== null && balanceCents >= entry.minCents;
}

export function visibleTheme(saved: string | null | undefined, balanceCents: number | null): SiteTheme {
  return isSiteTheme(saved) && isThemeUnlocked(saved, balanceCents) ? saved : "gold";
}

// The gem the balance currently qualifies for. Original when the balance has no gem.
export function gemThemeForBalance(cents: number): SiteTheme {
  const rank = moneyRankFor(cents);
  const id = rank ? rank.name.toLowerCase() : "gold";
  return isSiteTheme(id) ? id : "gold";
}

export function themeRank(theme: string | null | undefined) {
  const index = SITE_THEMES.findIndex((item) => item.id === theme);
  return index < 0 ? 0 : index;
}

export function readTheme(): SiteTheme {
  if (typeof document === "undefined") return "gold";
  const theme = document.documentElement.dataset.theme;
  return isSiteTheme(theme) ? theme : "gold";
}
function accountThemeKey(username: string) {
  return `${THEME_STORAGE_KEY}:${username.toLowerCase()}`;
}

export function cacheAccountTheme(username: string, theme: string | null | undefined) {
  if (!isSiteTheme(theme)) return;
  try {
    localStorage.setItem(accountThemeKey(username), theme);
  } catch {}
}

export function loadAccountTheme(username: string): SiteTheme {
  try {
    const saved = localStorage.getItem(accountThemeKey(username));
    return isSiteTheme(saved) ? saved : "gold";
  } catch {
    return "gold";
  }
}

export function showTheme(theme: SiteTheme) {
  if (theme === "gold") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "gold") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}

export function applyTheme(theme: SiteTheme, username?: string) {
  showTheme(theme);
  try {
    if (username) localStorage.setItem(accountThemeKey(username), theme);
  } catch {}
}
