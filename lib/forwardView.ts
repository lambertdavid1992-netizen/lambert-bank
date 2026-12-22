import type { GalleryPhotoView } from "@/components/GalleryPhotoDialog";
import type { ThreadPost } from "@/components/ThreadDialog";
import { nestByParent } from "@/lib/commentTree";
import { parsePhotoComment, parsePhotoReply, PHOTO_COMMENT_PREFIX, PHOTO_REPLY_PREFIX, isHiddenThought } from "@/lib/socialUpgrade";
import { loadCommentCents, loadDonors, loadReplyTotals } from "@/lib/replyCharge";

type Db = { from: (table: string) => any };

export async function loadForwardPhoto(
  supabase: Db,
  profileUsername: string,
  photoId: string,
  activeUser: string
): Promise<GalleryPhotoView | null> {
  const { data, error } = await supabase.from("profile_gallery").select("*").eq("id", photoId).maybeSingle();
  if (error || !data) return null;
  const owner = String(data.profile_username || "").toLowerCase();
  const uploader = String(data.username || "").toLowerCase();
  const asked = profileUsername.toLowerCase();
  if (owner !== asked && uploader !== asked) return null;

  const { data: likes } = await supabase
    .from("gallery_likes")
    .select("gallery_id, username, reaction_type")
    .eq("gallery_id", photoId);
  const { data: commentRows } = await supabase
    .from("posts")
    .select("id, username, content, created_at")
    .ilike("profile_username", data.profile_username)
    .like("content", `${PHOTO_COMMENT_PREFIX}${photoId}|%`)
    .order("created_at", { ascending: true });
  const { data: replyRows } = await supabase
    .from("posts")
    .select("id, username, content, created_at")
    .ilike("profile_username", data.profile_username)
    .like("content", `${PHOTO_REPLY_PREFIX}${photoId}|%`)
    .order("created_at", { ascending: true });
  const commentIds = [...(commentRows || []), ...(replyRows || [])].map((row: { id: string }) => row.id);
  const { data: commentLikes } = await supabase
    .from("post_likes")
    .select("post_id, username, reaction_type, created_at")
    .in("post_id", commentIds.length > 0 ? commentIds : ["none"])
    .order("created_at", { ascending: true });
  const active = activeUser.toLowerCase();
  const commentCents = await loadCommentCents(supabase, commentIds);
  const photoLikes = likes || [];
  const mine = photoLikes.find((like: { username: string }) => like.username.toLowerCase() === active);
  const packed = (row: { id: string; username: string; content: string; created_at: string }, text: string, parentId: string | null) => {
    const rowLikes = (commentLikes || []).filter((like: { post_id: string }) => like.post_id === row.id);
    const myLike = rowLikes.find((like: { username: string }) => like.username.toLowerCase() === active);
    return {
      id: row.id,
      username: row.username,
      content: text,
      created_at: row.created_at,
      parent_id: parentId,
      likes: rowLikes,
      userReaction: myLike ? myLike.reaction_type : null,
      earned: commentCents[row.id] || 0,
    };
  };
  const comments = nestByParent(
    [
      ...(commentRows || []).flatMap((row: { id: string; username: string; content: string; created_at: string }) => {
        const parsed = parsePhotoComment(row.content);
        return parsed && parsed.galleryId === photoId ? [packed(row, parsed.text, null)] : [];
      }),
      ...(replyRows || []).flatMap((row: { id: string; username: string; content: string; created_at: string }) => {
        const parsed = parsePhotoReply(row.content);
        return parsed && parsed.galleryId === photoId ? [packed(row, parsed.text, parsed.parentId)] : [];
      }),
    ],
    2
  );

  const totals = await loadReplyTotals(supabase, [photoId], { [photoId]: data.username });
  const donors = await loadDonors(supabase, [photoId], activeUser);
  return {
    id: data.id,
    username: data.username,
    profile_username: data.profile_username,
    image_url: data.image_url,
    created_at: data.created_at,
    earned: totals[photoId] || 0,
    donors: donors[photoId] || [],
    likes: photoLikes,
    userReaction: mine ? mine.reaction_type : null,
    comments,
  };
}

export async function loadForwardThread(
  supabase: Db,
  profileUsername: string,
  threadId: string,
  activeUser: string
): Promise<ThreadPost | null> {
  const { data, error } = await supabase.from("posts").select("*").eq("id", threadId).maybeSingle();
  if (error || !data || isHiddenThought(data.content)) return null;
  if (String(data.profile_username || "").toLowerCase() !== profileUsername.toLowerCase()) return null;

  const { data: likes } = await supabase
    .from("post_likes")
    .select("post_id, username, reaction_type")
    .eq("post_id", threadId);
  const withParent = await supabase
    .from("post_comments")
    .select("id, post_id, username, content, created_at, parent_id")
    .eq("post_id", threadId)
    .order("created_at", { ascending: true });
  const commentRows = withParent.error
    ? (
        await supabase
          .from("post_comments")
          .select("id, post_id, username, content, created_at")
          .eq("post_id", threadId)
          .order("created_at", { ascending: true })
      ).data
    : withParent.data;
  const commentIds = (commentRows || []).map((row: { id: string }) => row.id);
  const { data: commentLikes } = await supabase
    .from("comment_likes")
    .select("comment_id, username, reaction_type, created_at")
    .in("comment_id", commentIds.length > 0 ? commentIds : ["none"])
    .order("created_at", { ascending: true });
  const active = activeUser.toLowerCase();
  const commentCents = await loadCommentCents(supabase, commentIds);
  const postLikes = likes || [];
  const mine = postLikes.find((like: { username: string }) => like.username.toLowerCase() === active);
  const comments = nestByParent(
    ((commentRows || []) as { id: string; username: string; content: string; created_at: string; parent_id?: string | null }[]).map((row) => {
      const rowLikes = (commentLikes || []).filter((like: { comment_id: string }) => like.comment_id === row.id);
      const myLike = rowLikes.find((like: { username: string }) => like.username.toLowerCase() === active);
      return {
        id: row.id,
        username: row.username,
        content: row.content,
        created_at: row.created_at,
        parent_id: row.parent_id || null,
        likes: rowLikes,
        userReaction: myLike ? myLike.reaction_type : null,
        earned: commentCents[row.id] || 0,
      };
    }),
    2
  );

  const totals = await loadReplyTotals(supabase, [threadId], { [threadId]: data.username });
  const donors = await loadDonors(supabase, [threadId], activeUser);
  return {
    id: data.id,
    username: data.username,
    profile_username: data.profile_username,
    content: data.content || "",
    earned: totals[threadId] || 0,
    donors: donors[threadId] || [],
    image_url: data.image_url || null,
    created_at: data.created_at,
    likes: postLikes,
    userReaction: mine ? mine.reaction_type : null,
    comments,
  };
}
