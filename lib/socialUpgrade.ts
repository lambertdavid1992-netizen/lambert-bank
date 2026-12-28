import { parseForwardLink } from "@/lib/forwardLink";
import { formatMoney } from "@/lib/money";
import { utcStamp } from "@/lib/utc";

export const CARD_PREFIX = "DEEZCARD|";
export const GIFT_PREFIX = "DEEZGIFT|";
export const STORY_PREFIX = "DEEZSTORY|";
/** @deprecated Removed — DMs use per-character pricing only. Kept as 0 for any leftover imports. */
export const STRANGER_MESSAGE_CENTS = 0;
export const MESSAGE_CHAR_LIMIT = 25000;
export const THREAD_POST_CHAR_LIMIT = 50000;

export function messageChars(text: string): number {
  return Array.from(text).length;
}

// Must match deez_text_units() in supabase/server-pricing.sql character for character.
const PICTOGRAPHS = String.raw`\u{1F000}-\u{1F1E5}\u{1F200}-\u{1F3FA}\u{1F400}-\u{1FAFF}\u2600-\u27BF\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u231A\u231B\u23E9-\u23F3\u23F8-\u23FA\u2934\u2935\u3030\u303D\u3297\u3299\u203C\u2049\u2139\u2194-\u2199\u21A9\u21AA\u2328\u23CF\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE`;
const EMOJI_MODIFIERS = /[\uFE0E\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/gu;
const JOINED_PICTOGRAPHS = new RegExp(String.raw`\u200D[${PICTOGRAPHS}]`, "gu");
const PICTOGRAPH = new RegExp(`[${PICTOGRAPHS}]`, "gu");
const FLAG_LETTER = /[\u{1F1E6}-\u{1F1FF}]/gu;

export function messageTextUnits(text: string): { chars: number; emojis: number } {
  const plain = text.replaceAll("\u2060", "").replace(EMOJI_MODIFIERS, "").replace(JOINED_PICTOGRAPHS, "").replace(/\u200D/g, "");
  const pictographs = plain.match(PICTOGRAPH)?.length || 0;
  const flagLetters = plain.match(FLAG_LETTER)?.length || 0;
  const chars = messageChars(plain.replace(PICTOGRAPH, "").replace(FLAG_LETTER, ""));
  return { chars, emojis: pictographs + Math.ceil(flagLetters / 2) };
}

// $0.0025 per character and $0.01 per emoji, rounded to the nearest cent (halves up), minimum $0.01 for any text.
// A forwarded gallery photo is a flat $0.25. Must match deez_text_cents().
export function canDirectMessage(from: string, to: string) {
  const sender = from.trim().toLowerCase();
  const recipient = to.trim().toLowerCase();
  if (!sender || !recipient || sender !== recipient) return Boolean(sender && recipient);
  return sender === "kingdavid";
}

export function messageTextCents(text: string): number {
  if (parseForwardLink(text)?.kind === "photo") return 25;
  const { chars, emojis } = messageTextUnits(text);
  const quarters = chars + emojis * 4;
  return quarters > 0 ? Math.max(1, Math.round(quarters / 4)) : 0;
}
// Rooms charge per character at the room's rate in cents (emojis count as four), rounded to the nearest cent, minimum $0.01.
// Must match deez_room_text_cents() in supabase/room-pricing.sql.
export function roomTextCents(text: string, rateCents: number): number {
  const { chars, emojis } = messageTextUnits(text);
  const units = chars + emojis * 4;
  return units > 0 ? Math.max(1, Math.round(units * rateCents)) : 0;
}

export const ROOM_TXN_PREFIX = "Room message in #";
export const LEGACY_ROOM_TXN_PREFIX = "Chat Fee: ";

export const VIDEO_INVITE_CENTS = 200;
export type CallKind = "video" | "voice";
export const CALL_CENTS_PER_SECOND: Record<CallKind, number> = { video: 2, voice: 1 };
export const CALL_BLOCK_SECONDS = 30;
export const CALL_BLOCK_CENTS: Record<CallKind, number> = {
  video: CALL_CENTS_PER_SECOND.video * CALL_BLOCK_SECONDS,
  voice: CALL_CENTS_PER_SECOND.voice * CALL_BLOCK_SECONDS,
};
export const CALL_MAX_SECONDS = 3600;
export const CALL_PREFIX = "DEEZCALL|";
export const BOOST_CENTS = 1000;
export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

export interface Gift {
  id: string;
  name: string;
  cents: number;
  mark: string;
}

export const GIFTS: Gift[] = [
  { id: "wink", name: "Wink", cents: 25, mark: "😉" },
  { id: "sun", name: "Sun", cents: 50, mark: "☀️" },
  { id: "kiss", name: "Kiss", cents: 75, mark: "💋" },
  { id: "rose", name: "Rose", cents: 100, mark: "🌹" },
  { id: "heart", name: "Heart", cents: 150, mark: "❤️" },
  { id: "star", name: "Star", cents: 200, mark: "⭐" },
  { id: "coffee", name: "Coffee", cents: 250, mark: "☕" },
  { id: "fire", name: "Fire", cents: 300, mark: "🔥" },
  { id: "cake", name: "Cake", cents: 400, mark: "🎂" },
  { id: "cat", name: "Cat", cents: 500, mark: "🐱" },
  { id: "chocolate", name: "Chocolate", cents: 600, mark: "🍫" },
  { id: "sausagedog", name: "Doggy", cents: 700, mark: "/gifts/sausagedog.svg" },
  { id: "cookie", name: "Cookie", cents: 800, mark: "🍪" },
  { id: "icecream", name: "Ice Cream", cents: 1000, mark: "🍦" },
  { id: "donut", name: "Donut", cents: 1200, mark: "🍩" },
  { id: "pizza", name: "Pizza", cents: 1500, mark: "🍕" },
  { id: "rooster", name: "Rooster", cents: 2000, mark: "🐓" },
  { id: "teddy", name: "Teddy", cents: 2500, mark: "🧸" },
  { id: "balloon", name: "Balloon", cents: 3000, mark: "🎈" },
  { id: "bouquet", name: "Bouquet", cents: 4000, mark: "💐" },
  { id: "perfume", name: "Perfume", cents: 5000, mark: "/gifts/perfume.svg" },
  { id: "champagne", name: "Champagne", cents: 7500, mark: "🍾" },
  { id: "watch", name: "Watch", cents: 10000, mark: "⌚" },
  { id: "headphones", name: "Headphones", cents: 15000, mark: "🎧" },
  { id: "crown", name: "Crown", cents: 20000, mark: "👑" },
  { id: "diamond", name: "Diamond", cents: 25000, mark: "💎" },
  { id: "ring", name: "Ring", cents: 30000, mark: "💍" },
  { id: "lipstick", name: "Lipstick", cents: 40000, mark: "💄" },
  { id: "heels", name: "Heels", cents: 50000, mark: "👠" },
  { id: "guitar", name: "Guitar", cents: 75000, mark: "🎸" },
  { id: "lonewolf", name: "Lone Wolf", cents: 100000, mark: "🐺" },
  { id: "camera", name: "Camera", cents: 125000, mark: "📷" },
  { id: "bicycle", name: "Bicycle", cents: 150000, mark: "🚲" },
  { id: "motorcycle", name: "Motorcycle", cents: 200000, mark: "🏍️" },
  { id: "car", name: "Car", cents: 250000, mark: "🚗" },
  { id: "sportscar", name: "Sports Car", cents: 300000, mark: "🏎️" },
  { id: "yacht", name: "Yacht", cents: 350000, mark: "🛥️" },
  { id: "helicopter", name: "Helicopter", cents: 400000, mark: "🚁" },
  { id: "jet", name: "Jet", cents: 450000, mark: "✈️" },
  { id: "rocket", name: "Rocket", cents: 500000, mark: "🚀" },
  { id: "island", name: "Island", cents: 550000, mark: "🏝️" },
  { id: "castle", name: "Castle", cents: 600000, mark: "🏰" },
  { id: "palace", name: "Palace", cents: 650000, mark: "🏯" },
  { id: "trophy", name: "Trophy", cents: 700000, mark: "🏆" },
  { id: "gold", name: "Gold", cents: 750000, mark: "🥇" },
  { id: "treasure", name: "Treasure", cents: 800000, mark: "💰" },
  { id: "lion", name: "Lion", cents: 850000, mark: "🦁" },
  { id: "unicorn", name: "Unicorn", cents: 900000, mark: "🦄" },
  { id: "dragon", name: "Dragon", cents: 950000, mark: "🐉" },
  { id: "galaxy", name: "Galaxy", cents: 975000, mark: "🌌" },
  { id: "planet", name: "Planet", cents: 1000000, mark: "🪐" },
  { id: "comet", name: "Comet", cents: 1500000, mark: "☄️" },
  { id: "fortune", name: "Fortune", cents: 2000000, mark: "💠" },
  { id: "nuke", name: "Nuke", cents: 10000000, mark: "☢️" },
  { id: "supernova", name: "Supernova", cents: 50000000, mark: "💥" },
  { id: "bodybag", name: "Bodybag", cents: 100000000, mark: "/gifts/bodybag.svg" },
  { id: "elon", name: "Elon", cents: 1000000000, mark: "/gifts/elon.svg" },
];

export const INTEREST_CHOICES = [
  "Music",
  "Travel",
  "Food",
  "Fitness",
  "Movies",
  "Faith",
  "Gaming",
  "Outdoors",
  "Art",
  "Languages",
];

export interface PublicCard {
  bio: string;
  lookingFor: string;
  interests: string[];
  favourites: string[];
  blocks: string[];
  likes: string[];
  photoVerified: boolean;
  boostedUntil: string | null;
  lastSeen: string | null;
  stories: { text: string; at: string }[];
}

export const emptyCard = (): PublicCard => ({
  bio: "",
  lookingFor: "",
  interests: [],
  favourites: [],
  blocks: [],
  likes: [],
  photoVerified: false,
  boostedUntil: null,
  lastSeen: null,
  stories: [],
});

export function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - born.getUTCFullYear();
  const month = today.getUTCMonth() - born.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < born.getUTCDate())) age -= 1;
  return age;
}

export function isAtLeast18(dob?: string | null): boolean {
  const age = ageFromDob(dob);
  return age !== null && age >= 18;
}

export function formatCredit(cents: number): string {
  return formatMoney(cents);
}

export type CallStatus = "request" | "accept" | "decline" | "missed" | "busy" | "cancel" | "end";

export type ParsedCall = {
  id: string;
  status: CallStatus;
  kind: CallKind;
  seconds?: number;
  cents?: number;
  senderTxn?: string;
  recipientTxn?: string;
};

const CALL_STATUSES: CallStatus[] = ["request", "accept", "decline", "missed", "busy", "cancel", "end"];

export function parseCall(content: string): ParsedCall | null {
  if (!content.startsWith(CALL_PREFIX)) return null;
  const [, id, status, kind, seconds, cents, senderTxn, recipientTxn] = content.split("|");
  if (!id || !CALL_STATUSES.includes(status as CallStatus)) return null;
  return {
    id,
    status: status as CallStatus,
    kind: kind === "voice" ? "voice" : "video",
    seconds: seconds ? Number(seconds) || 0 : undefined,
    cents: cents ? Number(cents) || 0 : undefined,
    senderTxn: senderTxn || undefined,
    recipientTxn: recipientTxn || undefined,
  };
}

export function callEndMessage(id: string, kind: CallKind, seconds: number, cents: number, ids: { sender: string; recipient: string }) {
  return `${CALL_PREFIX}${id}|end|${kind}|${seconds}|${cents}|${ids.sender}|${ids.recipient}`;
}

export function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

export const GIFT_OPENED_SUFFIX = "|opened";

export function parseGift(
  content: string
): { id: string; cents: number; name: string; senderTxn?: string; recipientTxn?: string; opened: boolean } | null {
  if (!content.startsWith(GIFT_PREFIX)) return null;
  const [, id, cents, name, senderTxn, recipientTxn] = content.split("|");
  const amount = Number(cents);
  if (!id || !name || !Number.isFinite(amount)) return null;
  return {
    id,
    cents: amount,
    name,
    senderTxn: senderTxn || undefined,
    recipientTxn: recipientTxn && recipientTxn !== "opened" ? recipientTxn : undefined,
    opened: content.endsWith(GIFT_OPENED_SUFFIX),
  };
}

export function giftMessage(gift: { id: string; cents: number; name: string }, ids: { sender: string; recipient: string }) {
  return `${GIFT_PREFIX}${gift.id}|${gift.cents}|${gift.name}|${ids.sender}|${ids.recipient}`;
}

export function isHiddenThought(content?: string | null): boolean {
  if (!content) return false;
  return content.startsWith("DEEZ");
}

export const PHOTO_COMMENT_PREFIX = "DEEZPHOTO|";

export function parsePhotoComment(content: string): { galleryId: string; text: string } | null {
  if (!content.startsWith(PHOTO_COMMENT_PREFIX)) return null;
  const rest = content.slice(PHOTO_COMMENT_PREFIX.length);
  const split = rest.indexOf("|");
  if (split < 1) return null;
  return { galleryId: rest.slice(0, split), text: rest.slice(split + 1) };
}

/** A reply under a gallery comment. The text itself may contain pipes. */
export const PHOTO_REPLY_PREFIX = "DEEZPHOTOREPLY|";

export function parsePhotoReply(content: string): { galleryId: string; parentId: string; text: string } | null {
  if (!content.startsWith(PHOTO_REPLY_PREFIX)) return null;
  const rest = content.slice(PHOTO_REPLY_PREFIX.length);
  const gallerySplit = rest.indexOf("|");
  if (gallerySplit < 1) return null;
  const afterGallery = rest.slice(gallerySplit + 1);
  const parentSplit = afterGallery.indexOf("|");
  if (parentSplit < 1) return null;
  return {
    galleryId: rest.slice(0, gallerySplit),
    parentId: afterGallery.slice(0, parentSplit),
    text: afterGallery.slice(parentSplit + 1),
  };
}

const openAlertChannels = new Map<string, { channel: any; ready: Promise<void>; timer: number }>();

export function pushAlert(supabase: any, recipient?: string | null, text?: string, actor?: string) {
  const name = recipient?.trim().toLowerCase();
  if (!name || !text) return;
  if (actor && actor.trim().toLowerCase() === name) return;
  let inbox = openAlertChannels.get(name);
  if (!inbox) {
    const channel = supabase.channel(`deez-inbox-${name}`, { config: { broadcast: { self: false } } });
    const ready = new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 2500);
      channel.subscribe((status: string) => {
        if (status === "SUBSCRIBED") {
          window.clearTimeout(timer);
          resolve();
        }
      });
    });
    inbox = { channel, ready, timer: 0 };
    openAlertChannels.set(name, inbox);
  }
  window.clearTimeout(inbox.timer);
  inbox.timer = window.setTimeout(() => {
    const current = openAlertChannels.get(name);
    if (!current) return;
    supabase.removeChannel(current.channel);
    openAlertChannels.delete(name);
  }, 8000);
  const message = text;
  inbox.ready.then(() => inbox?.channel.send({ type: "broadcast", event: "alert", payload: { text: message } }));
}

export function isOnline(lastSeen?: string | null): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < ONLINE_WINDOW_MS;
}

export function isBoosted(until?: string | null): boolean {
  if (!until) return false;
  return new Date(until).getTime() > Date.now();
}

export function stamp(): string {
  return utcStamp();
}

export function txnId(): string {
  return `TXN-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
}

async function latestCardRow(supabase: any, username: string): Promise<{ id: string; content: string } | null> {
  const { data } = await supabase
    .from("posts")
    .select("id, content")
    .eq("profile_username", username)
    .like("content", `${CARD_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

function blocksExceptSelf(username: string, blocks?: string[] | null): string[] {
  return (blocks || []).filter((name) => name.toLowerCase() !== username.toLowerCase());
}

async function readPresence(supabase: any, username: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("member_presence")
    .select("last_seen")
    .ilike("username", username)
    .maybeSingle();
  if (error || !data?.last_seen) return null;
  return String(data.last_seen);
}

async function writePresence(supabase: any, username: string, lastSeen: string): Promise<string | null> {
  const { error } = await supabase.from("member_presence").upsert(
    { username, last_seen: lastSeen },
    { onConflict: "username" }
  );
  return error ? error.message : null;
}

export async function loadCard(supabase: any, username: string): Promise<PublicCard> {
  const row = await latestCardRow(supabase, username);
  let card = emptyCard();
  if (row?.content) {
    try {
      card = { ...emptyCard(), ...JSON.parse(String(row.content).slice(CARD_PREFIX.length)) };
    } catch {
      card = emptyCard();
    }
  }
  card.blocks = blocksExceptSelf(username, card.blocks);
  const seen = await readPresence(supabase, username);
  if (seen) card.lastSeen = seen;
  return card;
}

function sameCard(saved: PublicCard, card: PublicCard): boolean {
  const left = { ...emptyCard(), ...saved, lastSeen: null };
  const right = { ...emptyCard(), ...card, lastSeen: null };
  return JSON.stringify(left) === JSON.stringify(right);
}

export async function saveCard(supabase: any, username: string, card: PublicCard): Promise<string | null> {
  card = { ...emptyCard(), ...card, blocks: blocksExceptSelf(username, card.blocks) };
  const content = CARD_PREFIX + JSON.stringify(card);
  const row = await latestCardRow(supabase, username);
  if (row?.id) {
    const { error } = await supabase.from("posts").update({ content }).eq("id", row.id);
    if (error) return error.message;
    if (sameCard(await loadCard(supabase, username), card)) return null;
  }
  const { error } = await supabase.from("posts").insert({
    profile_username: username,
    username,
    content,
    image_url: null,
  });
  if (error) return error.message;
  return sameCard(await loadCard(supabase, username), card) ? null : "Could not update that setting. Try again.";
}

const cardWrites = new Map<string, Promise<string | null>>();

export function patchCard(
  supabase: any,
  username: string,
  patch: Partial<PublicCard>,
): Promise<string | null> {
  const previous = cardWrites.get(username) ?? Promise.resolve(null);
  const write = previous.catch(() => null).then(async () => {
    const keys = Object.keys(patch);
    if (keys.length === 1 && keys[0] === "lastSeen" && patch.lastSeen) {
      return writePresence(supabase, username, patch.lastSeen);
    }
    const current = await loadCard(supabase, username);
    if (patch.lastSeen) {
      const presenceError = await writePresence(supabase, username, patch.lastSeen);
      if (presenceError) return presenceError;
    }
    return saveCard(supabase, username, { ...current, ...patch });
  });
  cardWrites.set(username, write);
  return write;
}

export async function transferCredit(
  supabase: any,
  senderId: string,
  senderUsername: string,
  recipientUsername: string,
  cents: number,
  ids?: { sender: string; recipient: string },
): Promise<string | null> {
  const amount = Math.round(Number(cents));
  if (!Number.isInteger(amount) || amount <= 0) {
    return "Enter a whole credit amount.";
  }
  const cleanRecipient = String(recipientUsername || "").trim().replace(/^@/, "");
  if (!cleanRecipient) return "Enter a recipient username.";
  if (cleanRecipient.toLowerCase() === String(senderUsername || "").trim().toLowerCase()) {
    return "You cannot send funds to your own account.";
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("user_id, balance_cents")
    .ilike("username", senderUsername)
    .maybeSingle();
  if ((profile?.balance_cents ?? 0) < amount) {
    return "Not enough credit in your balance.";
  }
  const { error } = await supabase.rpc("execute_secure_transfer", {
    p_sender_id: profile?.user_id || senderId,
    p_sender_username: senderUsername,
    p_recipient_username: cleanRecipient,
    p_amount_cents: amount,
    p_timestamp_str: stamp(),
    p_sender_txn_id: ids?.sender || txnId(),
    p_recip_txn_id: ids?.recipient || txnId(),
  });
  return error ? error.message : null;
}

export async function areFriends(supabase: any, a: string, b: string): Promise<boolean> {
  const { data } = await supabase
    .from("friendships")
    .select("sender_username, receiver_username, status")
    .eq("status", "accepted")
    .or(`sender_username.eq.${a},receiver_username.eq.${a}`);
  const other = b.toLowerCase();
  return Boolean(
    data?.some((row: { sender_username: string; receiver_username: string }) => {
      const names = [row.sender_username, row.receiver_username].map((name) => name.toLowerCase());
      return names.includes(a.toLowerCase()) && names.includes(other);
    }),
  );
}

export async function withPrivateInfo<T extends { id?: string }>(supabase: any, profile: T): Promise<T & { email?: string; address?: string }> {
  if (!profile?.id) return profile;
  const { data } = await supabase
    .from("profile_private")
    .select("email, address")
    .eq("profile_id", profile.id)
    .maybeSingle();
  return { ...profile, ...(data || {}) };
}
