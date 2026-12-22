"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import GalleryPhotoDialog, { type GalleryPhotoView } from "@/components/GalleryPhotoDialog";
import ThreadDialog, { type ThreadPost } from "@/components/ThreadDialog";
import { atName, isAdminUsername } from "@/components/AdminBadge";
import { createClient } from "@/lib/supabase/client";
import { findInComments, mapCommentTree } from "@/lib/commentTree";
import { loadForwardPhoto, loadForwardThread } from "@/lib/forwardView";
import type { ForwardLink } from "@/lib/forwardLink";
import { isHiddenThought, pushAlert } from "@/lib/socialUpgrade";
import { aimDebit, commentDeletePrompt, debitSeen, donationRefundPrompt, donationTargetId, refundDonation, removePhotoComment, removeReply, sendReply, setOneReaction, showDebit, toggleDonationReaction } from "@/lib/replyCharge";
import { RefundGlyph } from "@/components/ChatLedgerIcon";
import { sameReaction, withReaction } from "@/lib/reactions";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { addThreadImageToGallery } from "@/lib/profileGallery";

export default function ForwardPreview({
  link,
  username,
  onClose,
  messageId,
}: {
  link: ForwardLink;
  username: string;
  onClose: () => void;
  messageId?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [photo, setPhoto] = useState<GalleryPhotoView | null>(null);
  const [thread, setThread] = useState<ThreadPost | null>(null);
  const [missing, setMissing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [authorTheme, setAuthorTheme] = useState<string | null>(null);
  const [threadInGallery, setThreadInGallery] = useState(false);

  const reload = useCallback(async () => {
    if (link.kind === "photo") {
      const next = await loadForwardPhoto(supabase, link.username, link.id, username);
      setPhoto(next);
      setMissing(!next);
      return;
    }
    const next = await loadForwardThread(supabase, link.username, link.id, username);
    setThread(next);
    setMissing(!next);
  }, [link.id, link.kind, link.username, supabase, username]);

  useEffect(() => {
    const refresh = () => {
      void reload();
    };
    window.addEventListener("deez-donated", refresh);
    return () => window.removeEventListener("deez-donated", refresh);
  }, [reload]);

  useEffect(() => {
    let stopped = false;
    setPhoto(null);
    setThread(null);
    setThreadInGallery(false);
    setMissing(false);
    void (async () => {
      const { data, error } = messageId
        ? await supabase.rpc("credit_room_forward_view", { p_message_id: messageId })
        : await supabase.rpc("credit_forward_view", { p_kind: link.kind, p_target: link.id });
      if (error && /credit|fund/i.test(error.message)) {
        if (!stopped) openCreditNotice(error.message);
        if (!stopped) setMissing(true);
        return;
      }
      const paid = Number(data?.cents) || 0;
      if (!stopped && paid > 0) showDebit(paid);
      if (stopped) return;
      if (link.kind === "photo") {
        const next = await loadForwardPhoto(supabase, link.username, link.id, username);
        if (stopped) return;
        setPhoto(next);
        setMissing(!next);
        if (next) {
          const { data: row } = await supabase.from("profiles").select("theme").ilike("username", next.username).maybeSingle();
          if (!stopped) setAuthorTheme(row?.theme || "gold");
        }
      } else {
        const next = await loadForwardThread(supabase, link.username, link.id, username);
        if (stopped) return;
        setThread(next);
        setMissing(!next);
        if (next) {
          const { data: row } = await supabase.from("profiles").select("theme").ilike("username", next.username).maybeSingle();
          if (!stopped) setAuthorTheme(row?.theme || "gold");
          if (next.image_url && next.username.toLowerCase() === username.toLowerCase()) {
            const { data: saved } = await supabase
              .from("profile_gallery")
              .select("id")
              .eq("source_post_id", next.id)
              .ilike("profile_username", next.profile_username || next.username)
              .limit(1);
            if (!stopped) setThreadInGallery(Boolean(saved?.length));
          }
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [link.id, link.kind, link.username, messageId, supabase, username]);

  const canDelete = (author: string) => {
    if (isAdminUsername(username) || author.toLowerCase() === username.toLowerCase()) return true;
    const owners = [photo?.username, photo?.profile_username, thread?.username].filter(Boolean) as string[];
    return owners.some((name) => name.toLowerCase() === username.toLowerCase());
  };

  const pendingDonor = confirmDelete && donationTargetId(confirmDelete)
    ? (photo?.donors || thread?.donors || []).find((item) => `donation:${item.id}` === confirmDelete)
    : null;
  const pendingComment = confirmDelete
    ? (photo ? findInComments(photo.comments, confirmDelete) : undefined) || (thread ? findInComments(thread.comments, confirmDelete) : undefined) || null
    : null;
  const forwardDelete = {
    prompt: pendingDonor
      ? donationRefundPrompt(pendingDonor, link.kind === "photo" ? "photo" : "thread")
      : commentDeletePrompt(
          pendingComment || { username, earned: 0 },
          username,
          [photo?.username, photo?.profile_username, thread?.username].some((name) => name?.toLowerCase() === username.toLowerCase()) && !isAdminUsername(username),
          isAdminUsername(username)
        ),
  };

  if (!photo && !thread && !missing) {
    return createPortal(
      <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/80 p-4">
        <p className="text-sm font-bold text-white">Opening...</p>
      </div>,
      document.body
    );
  }

  if (missing) {
    return createPortal(
      <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/80 p-4">
        <div className="w-full max-w-sm overflow-hidden rounded-xl bg-white shadow-2xl">
          <div className="bg-black p-4 font-bold text-white">Unavailable</div>
          <div className="h-1 bg-brand" />
          <div className="space-y-4 p-5">
            <p className="text-xs text-gray-700">
              {link.kind === "photo" ? "That photo is no longer on this profile." : "That thread is no longer on this profile."}
            </p>
            <button type="button" onClick={onClose} className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900">
              Close
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return (
    <>
      {photo && (
        <GalleryPhotoDialog
          photo={photo}
          focusCommentId={link.commentId}
          username={username}
          onClose={onClose}
          onReact={(emoji) => {
            const removing = sameReaction(photo.userReaction, emoji);
            setPhoto((current) => (current ? withReaction(current, username, emoji) : current));
            void (async () => {
              if (removing) {
                await supabase.from("gallery_likes").delete().eq("gallery_id", photo.id).eq("username", username);
              } else {
                const { error } = await supabase.from("gallery_likes").upsert(
                  { gallery_id: photo.id, username, reaction_type: emoji },
                  { onConflict: "gallery_id,username" }
                );
                if (!error) {
                  pushAlert(supabase, photo.profile_username || photo.username, `${atName(username)} reacted to your photo`, username);
                  pushAlert(supabase, photo.username, `${atName(username)} reacted to your photo`, username);
                }
              }
              await reload();
            })();
          }}
          onReactComment={(commentId, emoji) => {
            const donor = (photo.donors || []).find((item) => `donation:${item.id}` === commentId);
            const comment = findInComments(photo.comments, commentId);
            setPhoto((current) => current ? {
              ...current,
              comments: mapCommentTree(current.comments, commentId, (item) => withReaction(item, username, emoji)),
              donors: (current.donors || []).map((item) => (`donation:${item.id}` === commentId ? withReaction(item, username, emoji) : item)),
            } : current);
            void (async () => {
              if (donationTargetId(commentId)) {
                const step = await toggleDonationReaction(supabase, commentId, username, emoji, donor?.userReaction || null);
                if (step === "added" && donor) pushAlert(supabase, donor.username, `${atName(username)} reacted to your photo comment`, username);
              } else {
                const step = await setOneReaction(supabase, "post_likes", "post_id", commentId, username, emoji, comment?.userReaction || null);
                if (step === "added") pushAlert(supabase, comment?.username, `${atName(username)} reacted to your photo comment`, username);
              }
              await reload();
            })();
          }}
          onSubmit={async (text) => {
            const comment = text.trim();
            if (!comment) return false;
            const result = await sendReply(supabase, "photo", photo.id, comment, username);
            if ("error" in result) {
              if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
              else openSiteNotice("Comment not sent", result.error);
              return false;
            }
            pushAlert(supabase, photo.profile_username || photo.username, `${atName(username)} commented on your photo`, username);
            pushAlert(supabase, photo.username, `${atName(username)} commented on your photo`, username);
            await reload();
            return result.cents;
          }}
          onReply={async (commentId, text) => {
            const result = await sendReply(supabase, "photo", photo.id, text, username, commentId);
            if ("error" in result) {
              if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
              else openSiteNotice("Reply not sent", result.error);
              return false;
            }
            const parent = findInComments(photo.comments, commentId);
            pushAlert(supabase, parent?.username, `${atName(username)} replied to your comment`, username);
            const owner = photo.profile_username || photo.username;
            if (parent?.username.toLowerCase() !== owner.toLowerCase()) {
              pushAlert(supabase, owner, `${atName(username)} replied on your photo`, username);
            }
            if (parent?.username.toLowerCase() !== photo.username.toLowerCase() && photo.username.toLowerCase() !== owner.toLowerCase()) {
              pushAlert(supabase, photo.username, `${atName(username)} replied on your photo`, username);
            }
            await reload();
            return result.cents;
          }}
          authorTheme={authorTheme}
          canDelete={(comment) => canDelete(comment.username)}
          onDeleteComment={(commentId) => setConfirmDelete(commentId)}
          onDonated={() => void reload()}
        />
      )}
      {thread && !isHiddenThought(thread.content) && (
        <ThreadDialog
          post={thread}
          focusCommentId={link.commentId}
          username={username}
          onClose={onClose}
          onReact={(emoji) => {
            const removing = sameReaction(thread.userReaction, emoji);
            setThread((current) => (current ? withReaction(current, username, emoji) : current));
            void (async () => {
              if (removing) {
                await supabase.from("post_likes").delete().eq("post_id", thread.id).eq("username", username);
              } else {
                const { error } = await supabase.from("post_likes").upsert(
                  { post_id: thread.id, username, reaction_type: emoji },
                  { onConflict: "post_id,username" }
                );
                if (!error) pushAlert(supabase, thread.username, `${atName(username)} reacted to your post`, username);
              }
              await reload();
            })();
          }}
          onReactComment={(commentId, emoji) => {
            const donor = (thread.donors || []).find((item) => `donation:${item.id}` === commentId);
            const comment = findInComments(thread.comments, commentId);
            setThread((current) => current ? {
              ...current,
              comments: mapCommentTree(current.comments, commentId, (item) => withReaction(item, username, emoji)),
              donors: (current.donors || []).map((item) => (`donation:${item.id}` === commentId ? withReaction(item, username, emoji) : item)),
            } : current);
            void (async () => {
              if (donationTargetId(commentId)) {
                const step = await toggleDonationReaction(supabase, commentId, username, emoji, donor?.userReaction || null);
                if (step === "added" && donor) pushAlert(supabase, donor.username, `${atName(username)} reacted to your comment`, username);
              } else {
                const step = await setOneReaction(supabase, "comment_likes", "comment_id", commentId, username, emoji, comment?.userReaction || null);
                if (step === "added") pushAlert(supabase, comment?.username, `${atName(username)} reacted to your comment`, username);
              }
              await reload();
            })();
          }}
          onSubmit={async (text) => {
            const comment = text.trim();
            if (!comment) return false;
            const result = await sendReply(supabase, "thread", thread.id, comment, username);
            if ("error" in result) {
              if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
              else openSiteNotice("Comment not sent", result.error);
              return false;
            }
            pushAlert(supabase, thread.username, `${atName(username)} replied to your post`, username);
            await reload();
            return result.cents;
          }}
          onReply={async (commentId, text) => {
            const result = await sendReply(supabase, "thread", thread.id, text, username, commentId);
            if ("error" in result) {
              if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
              else openSiteNotice("Reply not sent", result.error);
              return false;
            }
            const parent = findInComments(thread.comments, commentId);
            pushAlert(supabase, parent?.username, `${atName(username)} replied to your comment`, username);
            if (parent?.username.toLowerCase() !== thread.username.toLowerCase()) {
              pushAlert(supabase, thread.username, `${atName(username)} replied on your thread`, username);
            }
            await reload();
            return result.cents;
          }}
          authorTheme={authorTheme}
          canDeleteComment={(comment) => canDelete(comment.username)}
          onDeleteComment={(commentId) => setConfirmDelete(commentId)}
          onAddToGallery={
            thread.image_url && thread.username.toLowerCase() === username.toLowerCase()
              ? () => {
                  void (async () => {
                    try {
                      const result = await addThreadImageToGallery(supabase, thread.id, username);
                      setThreadInGallery(true);
                      openSiteNotice(
                        result === "added" ? "Added to your gallery" : "In your gallery",
                        result === "added" ? "The photo is in your gallery." : "That photo is already in your gallery."
                      );
                    } catch (err) {
                      openSiteNotice("Photo not added", err instanceof Error ? err.message : "That photo was not added.");
                    }
                  })();
                }
              : undefined
          }
          inGallery={threadInGallery}
          onDonated={() => void reload()}
        />
      )}
      {confirmDelete &&
        createPortal(
          <div className="fixed inset-0 z-[530] flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl">
              <div className="bg-black p-4 font-bold text-white">{forwardDelete.prompt.title}</div>
              <div className="h-1 bg-brand" />
              <div className="space-y-4 p-5">
                <p className="text-xs font-medium leading-relaxed text-gray-700">{forwardDelete.prompt.message}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(null)}
                    className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async (event) => {
                      aimDebit(event.currentTarget);
                      const id = confirmDelete;
                      const photoComment = link.kind === "photo";
                      setConfirmDelete(null);
                      if (id && donationTargetId(id)) {
                        const result = await refundDonation(supabase, id);
                        if ("error" in result) {
                          if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
                          else openSiteNotice("Couldn't refund", result.error);
                          return;
                        }
                        if (result.charged) showDebit(result.cents);
                        await debitSeen();
                        await reload();
                        return;
                      }
                      if (photoComment) {
                        const result = await removePhotoComment(supabase, id);
                        if ("error" in result) {
                          if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
                          else openSiteNotice("Couldn't delete", result.error);
                          return;
                        }
                        if (result.charged) showDebit(result.cents);
                        await debitSeen();
                        await reload();
                        return;
                      }
                      const result = await removeReply(supabase, id);
                      if ("error" in result) {
                        if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
                        else openSiteNotice("Couldn't remove", result.error);
                      } else {
                        if (result.charged) showDebit(result.cents);
                        await debitSeen();
                        await reload();
                      }
                    }}
                    className={`flex w-1/2 cursor-pointer items-center justify-center gap-1.5 rounded py-2 text-xs font-bold ${forwardDelete.prompt.refund ? "bg-brand text-gray-900" : "bg-scarlet text-white"}`}
                  >
                    {forwardDelete.prompt.refund && <RefundGlyph className="h-3.5 w-3.5" />}
                    {forwardDelete.prompt.label}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
