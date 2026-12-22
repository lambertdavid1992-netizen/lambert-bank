/** The reaction set used on messages. Profiles, galleries, and rooms use this same set. */
export const SITE_REACTIONS = [
  { type: "❤️", emoji: "❤️", label: "Heart" },
  { type: "👍", emoji: "👍", label: "Thumbs" },
  { type: "😂", emoji: "😂", label: "Laugh" },
  { type: "😮", emoji: "😮", label: "Shock" },
  { type: "😢", emoji: "😢", label: "Cry" },
  { type: "😡", emoji: "😡", label: "Anger" },
  { type: "🔥", emoji: "🔥", label: "Fire" },
] as const;

export type SiteReactionType = (typeof SITE_REACTIONS)[number]["type"];

/** Chat menus store the emoji character itself. */
export const SITE_REACTION_EMOJIS = SITE_REACTIONS.map((item) => item.emoji);

const LEGACY_REACTION_EMOJI: Record<string, string> = {
  love: "❤️",
  like: "👍",
  haha: "😂",
  wow: "😮",
  sad: "😢",
  angry: "😡",
  fire: "🔥",
};

/** Older profile reactions were stored as words. Messages store the emoji. */
export function reactionEmoji(type: string | null | undefined): string | null {
  if (!type) return null;
  return LEGACY_REACTION_EMOJI[type] || type;
}

function reactionKey(value: string) {
  return value.replace(/\uFE0F/g, "");
}

export function sameReaction(stored: string | null | undefined, emoji: string): boolean {
  const current = reactionEmoji(stored);
  if (!current) return false;
  return reactionKey(current) === reactionKey(emoji);
}

type ReactionLike = { username: string; reaction_type: string; created_at?: string | null };

/** One chip per emoji, in the order that emoji was first added. Matching emoji share one number. */
export function reactionTotals(likes: ReactionLike[]): { emoji: string; count: number }[] {
  const first = new Map<string, number>();
  const counts = new Map<string, number>();
  likes.forEach((like, index) => {
    const emoji = reactionEmoji(like.reaction_type);
    if (!emoji) return;
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
    const parsed = like.created_at ? Date.parse(like.created_at) : NaN;
    const at = Number.isFinite(parsed) ? parsed : index;
    const prev = first.get(emoji);
    if (prev === undefined || at < prev) first.set(emoji, at);
  });
  return [...counts.keys()]
    .sort((a, b) => (first.get(a) || 0) - (first.get(b) || 0))
    .map((emoji) => ({ emoji, count: counts.get(emoji) || 0 }));
}

/** Updates the viewer's reaction in the list already on screen. */
export function withReaction<T extends { likes: ReactionLike[]; userReaction: string | null }>(
  item: T,
  username: string,
  emoji: string
): T {
  const mine = username.toLowerCase();
  const current = item.likes.find((like) => like.username.toLowerCase() === mine);
  const rest = item.likes.filter((like) => like.username.toLowerCase() !== mine);
  if (current && sameReaction(current.reaction_type, emoji)) {
    return { ...item, likes: rest, userReaction: null };
  }
  const stamped = new Date().toISOString();
  const next = current
    ? { ...current, reaction_type: emoji, created_at: stamped }
    : ({ username, reaction_type: emoji, created_at: stamped } as T["likes"][number]);
  return { ...item, likes: [...rest, next], userReaction: emoji };
}

export const MESSAGE_REACTION_ORDER = "__order";

/** Message chips follow the order each emoji was first used. The same emoji is shown once. */
export function clickedReactionOrder(reactions: Record<string, string> | null | undefined): { emoji: string; count: number }[] {
  const counts = new Map<string, number>();
  const seen: string[] = [];
  for (const [user, emoji] of Object.entries(reactions || {})) {
    if (user === MESSAGE_REACTION_ORDER || !emoji) continue;
    if (!counts.has(emoji)) seen.push(emoji);
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
  }
  const stored = (reactions?.[MESSAGE_REACTION_ORDER] || "")
    .split("\n")
    .filter((emoji) => counts.has(emoji));
  const order = stored.length ? [...stored, ...seen.filter((emoji) => !stored.includes(emoji))] : seen;
  return order.map((emoji) => ({ emoji, count: counts.get(emoji) || 0 }));
}

/** Saves a message reaction and remembers the order emojis were first clicked. */
export function applyMessageReaction(
  existing: Record<string, string> | null | undefined,
  username: string,
  emoji: string
): Record<string, string> {
  const reactions: Record<string, string> = {};
  const previous = (existing?.[MESSAGE_REACTION_ORDER] || "").split("\n").filter(Boolean);
  for (const [user, value] of Object.entries(existing || {})) {
    if (user === MESSAGE_REACTION_ORDER || !value) continue;
    reactions[user] = value;
  }
  if (reactions[username] === emoji) delete reactions[username];
  else reactions[username] = emoji;

  const stillUsed = new Set(Object.values(reactions));
  const order = previous.filter((item) => stillUsed.has(item));
  if (stillUsed.has(emoji) && !order.includes(emoji)) order.push(emoji);
  for (const value of stillUsed) {
    if (!order.includes(value)) order.push(value);
  }
  if (order.length) reactions[MESSAGE_REACTION_ORDER] = order.join("\n");
  return reactions;
}
