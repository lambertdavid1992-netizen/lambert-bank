export const MONEY_RANKS = [
  { name: "Rosanite", minCents: 1, amount: "$0.01", fill: "#f9a8d4", facet: "#fff1f7", ink: "#9d174d", ring: "#d39aae" },
  { name: "Onyx", minCents: 100, amount: "$1", fill: "#18181b", facet: "#d4d4d8", ink: "#18181b", ring: "#8b8b94" },
  { name: "Amethyst", minCents: 1_000, amount: "$10", fill: "#4c1d95", facet: "#ddd6fe", ink: "#3b0764", ring: "#b48fe0" },
  { name: "Topaz", minCents: 10_000, amount: "$100", fill: "#f59e0b", facet: "#fef3c7", ink: "#b45309", ring: "#e1a548" },
  { name: "Opal", minCents: 100_000, amount: "$1,000", fill: "#c084fc", facet: "#ffffff", ink: "#6b21a8", ring: "#c084fc" },
  { name: "Sapphire", minCents: 1_000_000, amount: "$10,000", fill: "#1e3a8a", facet: "#dbeafe", ink: "#172554", ring: "#4e71c0" },
  { name: "Emerald", minCents: 10_000_000, amount: "$100,000", fill: "#1f7a4d", facet: "#d1fae5", ink: "#14532d", ring: "#5ba97e" },
  { name: "Ruby", minCents: 100_000_000, amount: "$1,000,000", fill: "#9f1239", facet: "#fecdd3", ink: "#881337", ring: "#e8231c" },
  { name: "Tanzanite", minCents: 1_000_000_000, amount: "$10,000,000", fill: "#7e22ce", facet: "#f3e8ff", ink: "#581c87", ring: "#7270d6" },
  { name: "Diamond", minCents: 10_000_000_000, amount: "$100,000,000", fill: "#f8fafc", facet: "#e0f2fe", ink: "#334155", ring: "#a6b6c5" },
  { name: "Jade", minCents: 100_000_000_000, amount: "$1,000,000,000", fill: "#14532d", facet: "#bbf7d0", ink: "#052e16", ring: "#7cc576" },
] as const;

export type MoneyRank = (typeof MONEY_RANKS)[number];

/** Gem art is transparent. The query avoids a cached copy that still has a white square. */
export function moneyGemSrc(name: string) {
  return `/badges/money/${name.toLowerCase()}.png?v=2`;
}

// Keep in sync with the --gem-gradient values in app/globals.css.
export const GEM_GRADIENTS: Partial<Record<MoneyRank["name"], string>> = {
  Topaz: "linear-gradient(135deg, #f6c77a, #e1a548, #fde68a, #c9782a, #e1a548, #f6c77a)",
  Opal: "linear-gradient(135deg, #f9a8d4, #c4b5fd, #7dd3fc, #86efac, #fde68a, #f9a8d4)",
  Sapphire: "linear-gradient(135deg, #7b9be0, #4e71c0, #a5c0f5, #2c4487, #4e71c0, #7b9be0)",
  Emerald: "linear-gradient(135deg, #7cc79c, #3f9a68, #a7e3c0, #196b43, #3f9a68, #7cc79c)",
  Ruby: "linear-gradient(135deg, #ff5a45, #e8231c, #ff8f7d, #b8101a, #e8231c, #ff5a45)",
  Tanzanite: "linear-gradient(135deg, #9593ea, #7270d6, #c0bdf7, #5550b8, #7270d6, #9593ea)",
  Diamond: "linear-gradient(135deg, #94a3b8, #e2e8f0, #7dd3fc, #f8fafc, #a5b4fc, #bae6fd, #94a3b8)",
  Jade: "linear-gradient(135deg, #d4ecc0, #7cc576, #eef7e4, #4fa553, #a9d99a, #d4ecc0)",
};

// A $0 balance has no gem; Rosanite starts at the first cent.
export function moneyRankFor(cents: number): MoneyRank | null {
  return [...MONEY_RANKS].reverse().find((rank) => cents >= rank.minCents) ?? null;
}
