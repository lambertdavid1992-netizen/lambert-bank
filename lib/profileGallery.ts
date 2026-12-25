import type { GalleryPhotoComment } from "@/components/GalleryPhotoDialog";
import { MEDIA_BUCKET, prepareUploadImage } from "@/lib/imageUtils";
import { nestByParent } from "@/lib/commentTree";
import { parsePhotoComment, parsePhotoReply, PHOTO_COMMENT_PREFIX, PHOTO_REPLY_PREFIX } from "@/lib/socialUpgrade";
import { loadCommentCents, loadDonors, loadReplyTotals, type PostDonor } from "@/lib/replyCharge";

export type ProfileGalleryItem = {
  id: string;
  profile_username: string;
  image_url: string;
  created_at: string;
  username: string;
  /** Thread this photo was copied from. Empty for a photo uploaded straight to the gallery. */
  source_post_id?: string | null;
  likes: { gallery_id: string; username: string; reaction_type: string }[];
  userReaction: string | null;
  comments: GalleryPhotoComment[];
  donors?: PostDonor[];
  earned?: number;
};

export const GALLERY_PHOTO_LIMIT = 50;

export function pinProfilePhoto<T extends { id: string; image_url: string }>(items: T[], photoUrl: string | null | undefined): T[] {
  if (!photoUrl) return items;
  const index = items.findIndex((item) => item.image_url === photoUrl);
  if (index === 0) return items;
  if (index > 0) return [items[index], ...items.slice(0, index), ...items.slice(index + 1)];
  return items;
}

/** Keep one row when the same photo was saved twice. The oldest copy stays. */
export function uniqueGalleryPhotos<T extends { id: string; image_url: string; created_at?: string }>(items: T[]): T[] {
  const keep = new Map<string, T>();
  for (const item of items) {
    const key = item.image_url || item.id;
    const prev = keep.get(key);
    if (!prev) {
      keep.set(key, item);
      continue;
    }
    const prevTime = prev.created_at || "";
    const nextTime = item.created_at || "";
    if (nextTime < prevTime || (nextTime === prevTime && item.id < prev.id)) keep.set(key, item);
  }
  return items.filter((item) => keep.get(item.image_url || item.id)?.id === item.id);
}

const profilePhotoEnsure = new Map<string, Promise<boolean>>();

async function ensureProfilePhotoRow(
  supabase: { rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }> },
  username: string
) {
  if (!supabase.rpc) return false;
  const key = username.toLowerCase();
  const pending = profilePhotoEnsure.get(key);
  if (pending) return pending;
  const run = Promise.resolve(supabase.rpc("ensure_profile_photo", { p_username: username }))
    .then(({ error }) => !error)
    .catch(() => false)
    .finally(() => {
      profilePhotoEnsure.delete(key);
    });
  profilePhotoEnsure.set(key, run);
  return run;
}

export async function loadProfileGallery(
  supabase: {
    from: (table: string) => any;
    rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
  },
  profileUser: string,
  activeUser: string,
  ensure = true
): Promise<ProfileGalleryItem[] | null> {
  const { data, error } = await supabase
    .from("profile_gallery")
    .select("*")
    .ilike("profile_username", profileUser)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching gallery items:", error);
    return null;
  }
  if (!data) return [];
  const rows = uniqueGalleryPhotos(data as ProfileGalleryItem[]);

  const galleryIds = rows.map((img: { id: string }) => img.id);
  const { data: galleryLikesData } = await supabase
    .from("gallery_likes")
    .select("gallery_id, username, reaction_type")
    .in("gallery_id", galleryIds.length > 0 ? galleryIds : ["none"]);

  const { data: photoCommentRows } = await supabase
    .from("posts")
    .select("id, username, content, created_at")
    .ilike("profile_username", profileUser)
    .like("content", `${PHOTO_COMMENT_PREFIX}%`)
    .order("created_at", { ascending: true });
  const { data: photoReplyRows } = await supabase
    .from("posts")
    .select("id, username, content, created_at")
    .ilike("profile_username", profileUser)
    .like("content", `${PHOTO_REPLY_PREFIX}%`)
    .order("created_at", { ascending: true });

  const commentIds = [...(photoCommentRows || []), ...(photoReplyRows || [])].map((row: { id: string }) => row.id);
  const commentCents = await loadCommentCents(supabase, commentIds);
  const { data: commentLikesData } = await supabase
    .from("post_likes")
    .select("post_id, username, reaction_type, created_at")
    .in("post_id", commentIds.length > 0 ? commentIds : ["none"])
    .order("created_at", { ascending: true });

  const active = activeUser.toLowerCase();
  const authors: Record<string, string> = {};
  for (const item of rows as { id: string; username: string }[]) authors[item.id] = item.username;
  const galleryIdList = rows.map((item: { id: string }) => item.id);
  const totals = await loadReplyTotals(supabase, galleryIdList, authors);
  const donors = await loadDonors(supabase, galleryIdList, activeUser);
  const built = rows.map((item: ProfileGalleryItem) => {
    const itemLikes = (galleryLikesData || []).filter(
      (like: { gallery_id: string }) => like.gallery_id === item.id
    );
    const userItemLike = itemLikes.find(
      (like: { username: string }) => like.username.toLowerCase() === active
    );
    const commentFrom = (row: { id: string; username: string; content: string; created_at: string }, text: string, parentId: string | null) => {
      const likes = (commentLikesData || []).filter((like: { post_id: string }) => like.post_id === row.id);
      const mine = likes.find((like: { username: string }) => like.username.toLowerCase() === active);
      return {
        id: row.id,
        username: row.username,
        content: text,
        created_at: row.created_at,
        parent_id: parentId,
        likes,
        userReaction: mine ? mine.reaction_type : null,
        earned: commentCents[row.id] || 0,
      };
    };
    const tops = (photoCommentRows || [])
      .map((row: { id: string; username: string; content: string; created_at: string }) => {
        const parsed = parsePhotoComment(row.content);
        if (!parsed || parsed.galleryId !== item.id) return null;
        return commentFrom(row, parsed.text, null);
      })
      .filter((row: GalleryPhotoComment | null): row is GalleryPhotoComment => Boolean(row));
    const nested = (photoReplyRows || [])
      .map((row: { id: string; username: string; content: string; created_at: string }) => {
        const parsed = parsePhotoReply(row.content);
        if (!parsed || parsed.galleryId !== item.id) return null;
        return commentFrom(row, parsed.text, parsed.parentId);
      })
      .filter((row: GalleryPhotoComment | null): row is GalleryPhotoComment => Boolean(row));
    const comments = nestByParent([...tops, ...nested], 2);

    return {
      ...item,
      likes: itemLikes,
      userReaction: userItemLike ? userItemLike.reaction_type : null,
      comments,
      donors: donors[item.id] || [],
      earned: totals[item.id] || 0,
    };
  });

  const { data: owner } = await supabase
    .from("profiles")
    .select("username, photo_url")
    .ilike("username", profileUser)
    .maybeSingle();
  const photoUrl = owner?.photo_url as string | null | undefined;
  if (!photoUrl) return built;
  if (built.some((item: ProfileGalleryItem) => item.image_url === photoUrl)) return pinProfilePhoto(built, photoUrl);

  if (ensure && supabase.rpc) {
    const saved = await ensureProfilePhotoRow(supabase, owner?.username || profileUser);
    if (saved) {
      const again = await loadProfileGallery(supabase, profileUser, activeUser, false);
      if (again?.some((item) => item.image_url === photoUrl)) return pinProfilePhoto(again, photoUrl);
    }
  }
  const name = owner?.username || profileUser;
  return [
    {
      id: "avatar",
      profile_username: name,
      image_url: photoUrl,
      created_at: new Date(0).toISOString(),
      username: name,
      likes: [],
      userReaction: null,
      comments: [],
      earned: 0,
    },
    ...built,
  ];
}

async function displayBlob(file: File): Promise<{ body: Blob; contentType: string; extension: string }> {
  return prepareUploadImage(file, 2048);
}

let galleryUploadQueue: Promise<void> = Promise.resolve();

/** One gallery upload at a time. Overlapping compression was failing the second photo. */
export function enqueueGalleryUpload(task: () => Promise<void>): Promise<void> {
  const run = galleryUploadQueue.then(task, task);
  galleryUploadQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Copy the bytes before the file input is cleared, so the next pick cannot cancel this one. */
export async function snapshotImageFile(file: File): Promise<File> {
  const bytes = await file.arrayBuffer();
  return new File([bytes], file.name || "photo.jpg", {
    type: file.type || "image/jpeg",
    lastModified: file.lastModified,
  });
}

function duplicateGalleryRow(error: { code?: string; message?: string } | null) {
  return error?.code === "23505" || /duplicate key|unique constraint/i.test(error?.message || "");
}

function galleryError(error: unknown, fallback: string) {
  if (error instanceof Error) return error;
  const message = error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message || "") : "";
  return new Error(message || fallback);
}

export async function uploadGalleryPhoto(
  supabase: { storage: { from: (bucket: string) => any }; from: (table: string) => any },
  file: File,
  profileUsername: string,
  username: string,
  sourcePostId?: string | null
): Promise<ProfileGalleryItem> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("File size exceeds 10MB limit. Please choose a smaller image.");
  }
  const prepared = await displayBlob(file);
  const filePath = `${profileUsername}/gallery/${crypto.randomUUID()}.${prepared.extension}`;
  const { error: uploadError } = await supabase.storage.from(MEDIA_BUCKET).upload(filePath, prepared.body, {
    contentType: prepared.contentType,
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const {
    data: { publicUrl },
  } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
  const { data, error } = await supabase
    .from("profile_gallery")
    .insert({
      profile_username: profileUsername,
      image_url: publicUrl,
      username,
      ...(sourcePostId ? { source_post_id: sourcePostId } : {}),
    })
    .select("*")
    .single();
  if (error || !data) {
    await supabase.storage.from(MEDIA_BUCKET).remove([filePath]);
    if (duplicateGalleryRow(error)) {
      const saved = new Error("That photo is already in your gallery.");
      saved.name = "GalleryAlreadySaved";
      throw saved;
    }
    throw error || new Error("The photo was not saved.");
  }
  return { ...data, likes: [], userReaction: null, comments: [] };
}

/** Copy a thread photo into the owner's gallery. The thread keeps its own file. */
export async function addThreadImageToGallery(
  supabase: { storage: { from: (bucket: string) => any }; from: (table: string) => any },
  postId: string,
  username: string
): Promise<"added" | "already"> {
  const { data: post, error: postError } = await supabase
    .from("posts")
    .select("id, username, profile_username, image_url")
    .eq("id", postId)
    .maybeSingle();
  if (postError) throw galleryError(postError, "That photo could not be copied.");
  if (!post?.image_url) throw new Error("That thread has no photo.");
  if (String(post.username || "").toLowerCase() !== username.toLowerCase()) {
    throw new Error("You can only add your own photos.");
  }
  const profileUsername = String(post.profile_username || post.username);

  const { data: existing, error: existingError } = await supabase
    .from("profile_gallery")
    .select("id")
    .ilike("profile_username", profileUsername)
    .eq("source_post_id", postId)
    .limit(1);
  if (existingError) throw galleryError(existingError, "That photo could not be copied.");
  if (existing?.length) return "already";

  const { count, error: countError } = await supabase
    .from("profile_gallery")
    .select("id", { count: "exact", head: true })
    .ilike("profile_username", profileUsername)
    .ilike("username", username);
  if (countError) throw galleryError(countError, "That photo could not be copied.");
  if ((count || 0) >= GALLERY_PHOTO_LIMIT) {
    throw new Error("You have reached the maximum limit of 50 uploaded pictures for this profile.");
  }

  const response = await fetch(post.image_url);
  if (!response.ok) throw new Error("That photo could not be copied.");
  const blob = await response.blob();
  if (blob.size < 32) throw new Error("That photo could not be copied.");
  const file = new File([blob], "thread-photo.jpg", { type: blob.type || "image/jpeg" });

  try {
    await uploadGalleryPhoto(supabase, file, profileUsername, username, postId);
  } catch (err) {
    if (err instanceof Error && err.name === "GalleryAlreadySaved") return "already";
    throw galleryError(err, "The photo was not saved.");
  }
  return "added";
}
