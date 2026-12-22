import { nestByParent } from "@/lib/commentTree";
import { loadCommentCents, loadDonors, loadReplyTotals, type PostDonor } from "@/lib/replyCharge";

/** First screen of a wall, then each Older threads tap. A thread can carry a photo and comments, so 10 keeps that first load light. */
export const THREAD_PAGE = 10;

export type ThreadCursor = { created_at: string; id: string };

type ThreadRow = {
  id: string;
  username: string;
  profile_username: string;
  content: string;
  image_url: string | null;
  created_at: string;
};

type LikeRow = { username: string; reaction_type: string; created_at?: string | null; post_id?: string; comment_id?: string };

export type WallThread = {
  id: string;
  username: string;
  profile_username: string;
  content: string;
  image_url: string | null;
  created_at: string;
  likes: { username: string; reaction_type: string }[];
  userReaction: string | null;
  donors?: PostDonor[];
  comments: {
    id: string;
    post_id: string;
    username: string;
    content: string;
    created_at: string;
    parent_id?: string | null;
    likes: { comment_id: string; username: string; reaction_type: string }[];
    userReaction: string | null;
    earned?: number;
    replies?: WallThread["comments"];
  }[];
  earned?: number;
};

type Client = { from: (table: string) => any };

export async function fetchThreadRows(supabase: Client, profileUser: string, before: ThreadCursor | null) {
  let query = supabase
    .from("posts")
    .select("id, username, profile_username, content, image_url, created_at")
    .ilike("profile_username", profileUser)
    .not("content", "like", "DEEZ%")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(THREAD_PAGE + 1);
  if (before) {
    const at = before.created_at;
    query = query.or(`created_at.lt."${at}",and(created_at.eq."${at}",id.lt.${before.id})`);
  }
  const { data, error } = await query;
  if (error) throw error;
  const found = (data || []) as ThreadRow[];
  const hasOlder = found.length > THREAD_PAGE;
  return { rows: hasOlder ? found.slice(0, THREAD_PAGE) : found, hasOlder };
}

export async function hydrateThreads(supabase: Client, rows: ThreadRow[], activeUser: string): Promise<WallThread[]> {
  if (!rows.length) return [];
  const postIds = rows.map((row) => row.id);
  const { data: likesData } = await supabase
    .from("post_likes")
    .select("post_id, username, reaction_type")
    .in("post_id", postIds);
  const withParent = await supabase
    .from("post_comments")
    .select("id, post_id, username, content, created_at, parent_id")
    .in("post_id", postIds)
    .order("created_at", { ascending: true });
  const commentsData = withParent.error
    ? (
        await supabase
          .from("post_comments")
          .select("id, post_id, username, content, created_at")
          .in("post_id", postIds)
          .order("created_at", { ascending: true })
      ).data
    : withParent.data;
  const commentIds = (commentsData || []).map((comment: { id: string }) => comment.id);
  const { data: commentLikesData } = await supabase
    .from("comment_likes")
    .select("comment_id, username, reaction_type, created_at")
    .in("comment_id", commentIds.length > 0 ? commentIds : ["none"])
    .order("created_at", { ascending: true });
  const viewer = activeUser.toLowerCase();
  const authors: Record<string, string> = {};
  for (const row of rows) authors[row.id] = row.username;
  const totals = await loadReplyTotals(supabase, postIds, authors);
  const donors = await loadDonors(supabase, postIds, activeUser);
  const commentCents = await loadCommentCents(supabase, commentIds);
  return rows.map((post) => {
    const postLikes = ((likesData || []) as LikeRow[]).filter((like) => like.post_id === post.id);
    const flat = ((commentsData || []) as { id: string; post_id: string; username: string; content: string; created_at: string; parent_id?: string | null }[])
      .filter((comment) => comment.post_id === post.id)
      .map((comment) => {
        const likes = ((commentLikesData || []) as LikeRow[])
          .filter((like) => like.comment_id === comment.id)
          .map((like) => ({
            comment_id: comment.id,
            username: like.username,
            reaction_type: like.reaction_type,
            created_at: like.created_at,
          }));
        const mine = likes.find((like) => like.username.toLowerCase() === viewer);
        return {
          ...comment,
          parent_id: comment.parent_id || null,
          likes,
          userReaction: mine ? mine.reaction_type : null,
          earned: commentCents[comment.id] || 0,
        };
      });
    const comments = nestByParent(flat, 2);
    const mine = postLikes.find((like) => like.username.toLowerCase() === viewer);
    return {
      ...post,
      image_url: post.image_url || null,
      likes: postLikes,
      userReaction: mine ? mine.reaction_type : null,
      comments,
      donors: donors[post.id] || [],
      earned: totals[post.id] || 0,
    };
  });
}

export function threadCursor(rows: { created_at: string; id: string }[]): ThreadCursor | null {
  const last = rows[rows.length - 1];
  return last ? { created_at: last.created_at, id: last.id } : null;
}
