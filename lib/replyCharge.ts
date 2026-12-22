import { atName } from "@/components/AdminBadge";
import { playMoneySound } from "@/lib/moneySounds";
import { sameReaction } from "@/lib/reactions";
import { formatCredit, stamp } from "@/lib/socialUpgrade";

type Db = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

export async function loadReplyTotals(
  supabase: { from: (table: string) => any },
  ids: string[],
  authorByTarget?: Record<string, string>
) {
  const totals: Record<string, number> = {};
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return totals;
  const { data, error } = await supabase
    .from("reply_earnings")
    .select("target_id, cents, comment_id, author_username, removed_refunded")
    .in("target_id", unique);
  if (error || !data) return totals;
  for (const row of data as { target_id: string; cents: number; comment_id?: string; author_username?: string }[]) {
    if (String(row.comment_id || "").startsWith("view:") && authorByTarget) {
      const owner = authorByTarget[row.target_id];
      if (owner && String(row.author_username || "").toLowerCase() !== owner.toLowerCase()) continue;
    }
    if ((row as { removed_refunded?: boolean }).removed_refunded) continue;
    totals[row.target_id] = (totals[row.target_id] || 0) + (Number(row.cents) || 0);
  }
  return totals;
}

export type PostDonor = {
  id: string;
  username: string;
  cents: number;
  created_at: string;
  likes: { username: string; reaction_type: string; created_at?: string | null }[];
  userReaction: string | null;
  removedRole?: "author" | "moderator" | "user" | null;
  removedRefunded?: boolean;
};

export const DONATION_COMMENT_PREFIX = "donation:";

export function donationTargetId(commentId: string): string | null {
  return commentId.startsWith(DONATION_COMMENT_PREFIX) ? commentId.slice(DONATION_COMMENT_PREFIX.length) : null;
}

/** Donations on a gallery photo or thread, newest first, with the same reactions as a comment. */
export async function loadDonors(supabase: { from: (table: string) => any }, ids: string[], activeUser = "") {
  const donors: Record<string, PostDonor[]> = {};
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return donors;
  const { data, error } = await supabase
    .from("reply_earnings")
    .select("id, target_id, replier_username, cents, created_at, comment_id, removed_role, removed_refunded")
    .in("target_id", unique)
    .like("comment_id", "donate:%")
    .order("created_at", { ascending: false });
  if (error || !data) return donors;
  const rows = (data as { id: string; target_id: string; replier_username: string; cents: number; created_at: string; comment_id?: string; removed_role?: "author" | "moderator" | "user" | null; removed_refunded?: boolean }[])
    .filter((row) => String(row.comment_id || "").startsWith("donate:"));
  const likeIds = rows.map((row) => row.id);
  const { data: likeRows } = likeIds.length
    ? await supabase.from("donation_likes").select("donation_id, username, reaction_type, created_at").in("donation_id", likeIds)
    : { data: [] };
  const viewer = activeUser.toLowerCase();
  for (const row of rows) {
    const likes = ((likeRows || []) as { donation_id: string; username: string; reaction_type: string; created_at?: string }[])
      .filter((like) => like.donation_id === row.id)
      .map((like) => ({ username: like.username, reaction_type: like.reaction_type, created_at: like.created_at }));
    const mine = likes.find((like) => like.username.toLowerCase() === viewer);
    const list = donors[row.target_id] || [];
    list.push({
      id: row.id,
      username: row.replier_username,
      cents: Number(row.cents) || 0,
      created_at: row.created_at,
      likes,
      userReaction: mine ? mine.reaction_type : null,
      removedRole: row.removed_role || null,
      removedRefunded: Boolean(row.removed_refunded),
    });
    donors[row.target_id] = list;
  }
  return donors;
}

/** The same reaction comes off. A different reaction replaces the one already there. */
export async function setOneReaction(
  supabase: { from: (table: string) => any },
  table: "comment_likes" | "post_likes" | "donation_likes",
  column: "comment_id" | "post_id" | "donation_id",
  id: string,
  username: string,
  emoji: string,
  existing: string | null
): Promise<"added" | "removed"> {
  if (sameReaction(existing, emoji)) {
    await supabase.from(table).delete().eq(column, id).eq("username", username);
    return "removed";
  }
  await supabase.from(table).upsert(
    { [column]: id, username, reaction_type: emoji, created_at: new Date().toISOString() },
    { onConflict: `${column},username` }
  );
  return "added";
}

export async function toggleDonationReaction(
  supabase: { from: (table: string) => any },
  commentId: string,
  username: string,
  emoji: string,
  existing: string | null
) {
  const donationId = donationTargetId(commentId);
  if (!donationId) return false;
  return setOneReaction(supabase, "donation_likes", "donation_id", donationId, username, emoji, existing);
}

/** Cents each comment added to its thread or photo. Missing table reads as no rows. */
export async function loadCommentCents(supabase: { from: (table: string) => any }, ids: string[]) {
  const totals: Record<string, number> = {};
  const unique = [...new Set(ids.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 100) {
    const slice = unique.slice(index, index + 100);
    const { data, error } = await supabase.from("reply_earnings").select("comment_id, cents").in("comment_id", slice);
    if (error || !data) continue;
    for (const row of data as { comment_id: string; cents: number }[]) {
      totals[row.comment_id] = (totals[row.comment_id] || 0) + (Number(row.cents) || 0);
    }
  }
  return totals;
}

function replyFunctionMissing(message: string) {
  return /schema cache|could not find the function/i.test(message);
}

async function sendReplyDirect(
  supabase: Db,
  kind: "thread" | "photo",
  targetId: string,
  text: string,
  username: string
): Promise<{ cents: number } | { error: string }> {
  if (kind === "thread") {
    const { error } = await supabase.from("post_comments").insert({
      post_id: targetId,
      username,
      content: text,
    });
    if (error) return { error: String(error.message || "Try again.") };
    return { cents: 0 };
  }
  const { data: photo, error: lookupError } = await supabase
    .from("profile_gallery")
    .select("profile_username")
    .eq("id", targetId)
    .maybeSingle();
  if (lookupError || !photo?.profile_username) return { error: "That photo could not be found." };
  const { error } = await supabase.from("posts").insert({
    profile_username: photo.profile_username,
    username,
    content: `DEEZPHOTO|${targetId}|${text}`,
    image_url: null,
  });
  if (error) return { error: String(error.message || "Try again.") };
  return { cents: 0 };
}

export async function sendReply(
  supabase: Db,
  kind: "thread" | "photo",
  targetId: string,
  text: string,
  username: string,
  parentId = ""
): Promise<{ cents: number } | { error: string }> {
  const { data, error } = await supabase.rpc("post_reply", {
    p_kind: kind,
    p_target: targetId,
    p_text: text,
    p_timestamp_str: stamp(),
    p_parent: parentId,
  });
  if (!error) return { cents: Number(data?.cents) || 0 };
  const message = String(error.message || "Try again.");
  if (parentId || !replyFunctionMissing(message)) return { error: message };
  return sendReplyDirect(supabase, kind, targetId, text, username);
}

export function commentDeletePrompt(
  comment: { username: string; earned?: number },
  viewer: string,
  refundOthers = false,
  moderator = false
) {
  const mine = comment.username.toLowerCase() === viewer.toLowerCase();
  const cents = comment.earned || 0;
  if (moderator && !mine) {
    return {
      title: "Remove comment",
      refund: false,
      label: "Remove",
      message: "This comment stays on the post, marked removed by a moderator. Nothing is refunded.",
    };
  }
  if (refundOthers && !mine && cents > 0) {
    return {
      title: "Refund and remove",
      refund: true,
      label: "Refund",
      message: `This comment stays, marked removed by the author. ${formatCredit(cents)} is refunded to ${atName(comment.username)} and taken from your balance and from this post’s Earned.`,
    };
  }
  if (mine && refundOthers) {
    return {
      title: "Remove comment",
      refund: false,
      label: "Remove",
      message: "This comment stays, marked removed by the author.",
    };
  }
  if (mine) {
    return {
      title: "Remove comment",
      refund: false,
      label: "Remove",
      message: "This comment stays, marked removed by you. What you paid is not refunded.",
    };
  }
  return {
    title: "Remove comment",
    refund: false,
    label: "Remove",
    message: "This comment stays on the post as removed.",
  };
}

let pendingAnchor: { left: number; top: number } | null = null;
let debitStarted = 0;

/** Remember the button the next red debit amount should rise from. */
export function aimDebit(target: HTMLElement | null) {
  if (!target) {
    pendingAnchor = null;
    return;
  }
  const rect = target.getBoundingClientRect();
  pendingAnchor = { left: rect.left + rect.width / 2, top: rect.top };
}

/** Debit sound and the rising red amount, from the button that was just clicked. */
export function showDebit(cents: number, anchor?: { left: number; top: number } | null) {
  const amount = Math.round(Number(cents) || 0);
  const from = anchor === undefined ? pendingAnchor : anchor;
  pendingAnchor = null;
  if (amount <= 0 || typeof document === "undefined") return;
  playMoneySound(amount, "debit");
  window.dispatchEvent(new CustomEvent("deez-paid"));
  const el = document.createElement("span");
  el.className = "chat-debit-float text-outline-white pointer-events-none fixed whitespace-nowrap font-mono text-sm font-black text-red-600";
  el.style.zIndex = "100002";
  el.style.left = from ? `${from.left}px` : "50%";
  el.style.top = from ? `${from.top}px` : "42%";
  el.textContent = `-${formatCredit(amount)}`;
  document.body.appendChild(el);
  debitStarted = Date.now();
  window.setTimeout(() => el.remove(), 1900);
}

/** Lets the red amount be seen before the dialog underneath it closes. */
export function debitSeen() {
  const started = debitStarted;
  debitStarted = 0;
  if (!started) return Promise.resolve();
  const wait = 700 - (Date.now() - started);
  if (wait <= 0) return Promise.resolve();
  return new Promise<void>((resolve) => window.setTimeout(resolve, wait));
}

export function donationRefundPrompt(donor: { username: string; cents: number }, place: "photo" | "thread") {
  const where = place === "photo" ? "photo’s" : "thread’s";
  return {
    title: "Refund donation",
    refund: true,
    label: "Refund",
    message: `This donation stays, marked removed by the author, with ${formatCredit(donor.cents)} struck through. That amount is returned to ${atName(donor.username)} and taken from your balance and from this ${where} Earned.`,
  };
}

export async function refundDonation(
  supabase: Db,
  commentId: string
): Promise<{ cents: number; refunded: boolean; charged: boolean } | { error: string }> {
  const donationId = donationTargetId(commentId);
  if (!donationId) return { error: "That donation could not be found." };
  const { data, error } = await supabase.rpc("refund_donation", {
    p_donation_id: donationId,
    p_timestamp_str: stamp(),
  });
  if (error) return { error: String(error.message || "Try again.") };
  return {
    cents: Number(data?.cents) || 0,
    refunded: Boolean(data?.refunded),
    charged: Boolean(data?.charged),
  };
}

export async function removeReply(
  supabase: Db,
  commentId: string
): Promise<{ cents: number; refunded: boolean; charged: boolean } | { error: string }> {
  const { data, error } = await supabase.rpc("remove_reply", {
    p_comment_id: commentId,
    p_timestamp_str: stamp(),
  });
  if (error) return { error: String(error.message || "Try again.") };
  return {
    cents: Number(data?.cents) || 0,
    refunded: Boolean(data?.refunded),
    charged: Boolean(data?.charged),
  };
}

export async function removePhotoComment(
  supabase: Db,
  commentId: string
): Promise<{ cents: number; refunded: boolean; charged: boolean } | { error: string }> {
  const { data, error } = await supabase.rpc("refund_photo_comment", {
    p_comment_id: commentId,
    p_timestamp_str: stamp(),
  });
  if (error) return { error: String(error.message || "Try again.") };
  return {
    cents: Number(data?.cents) || 0,
    refunded: Boolean(data?.refunded),
    charged: Boolean(data?.charged),
  };
}
