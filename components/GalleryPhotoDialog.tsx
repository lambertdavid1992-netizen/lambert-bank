"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ActionMenu, threadCardClickBlocked } from "@/components/ActionMenu";
import { closeOpenActionMenu } from "@/lib/clickGuard";
import { PersonName } from "@/components/PersonName";
import { FitReplyTally, PageArrows, QuietReply, ReplyList, StampReactions, commentSlice, focusCommentWindow, newerCommentWindow, olderCommentWindow, pinCommentInView, postedStamp, repliesWithDonors, type CommentWindow } from "@/components/ReplyChat";
import type { ForwardKind } from "@/lib/forwardLink";
import type { PostDonor } from "@/lib/replyCharge";
import { lockPageScroll } from "@/lib/scrollLock";

export function galleryGridClass(count: number) {
  if (count <= 1) return "grid w-full max-w-60 grid-cols-1 items-start gap-3";
  if (count === 2) return "grid w-full max-w-lg grid-cols-2 items-start gap-3";
  return "grid w-full grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-4";
}

export type ReactionLike = {
  username: string;
  reaction_type: string;
  created_at?: string | null;
};

export type GalleryPhotoComment = {
  id: string;
  username: string;
  content: string;
  created_at: string;
  parent_id?: string | null;
  likes: ReactionLike[];
  userReaction: string | null;
  earned?: number;
  replies?: GalleryPhotoComment[];
};

export type GalleryPhotoView = {
  id: string;
  username: string;
  profile_username?: string;
  image_url: string;
  likes: ReactionLike[];
  userReaction: string | null;
  comments: GalleryPhotoComment[];
  donors?: PostDonor[];
  earned?: number;
  created_at?: string;
};

export function ProfileMark({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`pointer-events-none absolute top-2 left-2 z-10 flex items-center justify-center bg-white text-gray-900 shadow ${
        compact ? "h-4 w-4 rounded border border-gray-300" : "h-8 w-8 rounded-md"
      }`}
      title="Profile photo"
      aria-label="Profile photo"
    >
      <svg viewBox="0 0 24 24" className={compact ? "h-3 w-3" : "h-5 w-5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="3" />
        <path d="M5 19c.6-2.6 3-4 7-4s6.4 1.4 7 4" />
      </svg>
    </span>
  );
}

function FittedName({ username, donate, onOpenProfile }: { username: string; donate?: { kind: ForwardKind; targetId: string }; onOpenProfile?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    const link = root?.querySelector("a, button");
    if (!root || !(link instanceof HTMLElement)) return;
    const fit = () => {
      let size = 22;
      link.style.fontSize = `${size}px`;
      while (size > 13 && root.scrollWidth > root.clientWidth + 1) {
        size -= 1;
        link.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
  }, [username]);
  return (
    <div ref={ref} className="min-w-0 flex-1 overflow-hidden">
      <PersonName username={username} fit donate={donate} onNavigate={onOpenProfile} />
    </div>
  );
}

export function GalleryThumb({
  src,
  onOpen,
  overlay,
}: {
  src: string;
  onOpen: () => void;
  overlay?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="group relative w-full shrink-0 overflow-visible bg-gray-200" style={{ aspectRatio: "1 / 1" }}>
      {failed ? (
        <p className="flex h-full items-center justify-center px-3 text-center text-[11px] font-bold text-gray-600">
          This photo couldn&apos;t load.
        </p>
      ) : (
        <img
          src={src}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
      <button
        type="button"
        onClick={() => {
          if (threadCardClickBlocked()) return;
          closeOpenActionMenu();
          onOpen();
        }}
        className="absolute inset-0 cursor-pointer"
        aria-label="View photo"
      />
      <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center bg-black/40 text-xs font-bold text-white opacity-0 transition group-hover:opacity-100">
        Click to view
      </div>
      {overlay ? <div className="pointer-events-none absolute inset-0 z-10">{overlay}</div> : null}
    </div>
  );
}

export default function GalleryPhotoDialog({
  photo,
  username,
  onClose,
  onReact,
  onReactComment,
  onReply,
  onSubmit,
  authorTheme,
  canDelete,
  onDeleteComment,
  isProfilePhoto = false,
  onUseAsProfile,
  onChangeProfile,
  onDelete,
  onDonated,
  focusCommentId,
}: {
  photo: GalleryPhotoView;
  username: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReactComment: (commentId: string, emoji: string) => void;
  onReply?: (commentId: string, text: string) => Promise<boolean | number> | boolean | number;
  onSubmit: (text: string) => Promise<boolean | number> | boolean | number;
  authorTheme?: string | null;
  canDelete?: (comment: GalleryPhotoComment) => boolean;
  onDeleteComment?: (commentId: string) => void;
  isProfilePhoto?: boolean;
  onUseAsProfile?: () => void;
  onChangeProfile?: () => void;
  onDelete?: () => void;
  onDonated?: () => void;
  focusCommentId?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [replying, setReplying] = useState(false);
  const [commentWindow, setCommentWindow] = useState<CommentWindow>(focusCommentId ? focusCommentWindow(repliesWithDonors(photo.comments, photo.donors), focusCommentId) : null);
  const uploader = photo.username.toLowerCase();
  const unlockScroll = useRef<(() => void) | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const commentsRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<"older" | "newer" | "latest" | null>(null);
  const anchorHold = useRef<{ id: string; offset: number } | null>(null);
  const orderedComments = repliesWithDonors(photo.comments, photo.donors);
  const totalComments = orderedComments.length;
  const { start, end } = commentSlice(totalComments, commentWindow);
  const visibleComments = orderedComments.slice(start, end);
  const hasOlderComments = start > 0;
  const hasNewerComments = end < totalComments;
  useEffect(() => {
    setCommentWindow(focusCommentId ? focusCommentWindow(repliesWithDonors(photo.comments, photo.donors), focusCommentId) : null);
    setFailed(false);
    reveal.current = null;
    anchorHold.current = null;
  }, [photo.id, focusCommentId, photo.comments, photo.donors]);
  useEffect(() => {
    const release = lockPageScroll();
    unlockScroll.current = release;
    return () => {
      release();
      unlockScroll.current = null;
    };
  }, []);
  const close = () => {
    unlockScroll.current?.();
    unlockScroll.current = null;
    onClose();
  };
  const rememberAnchor = (id: string) => {
    const scroller = scrollerRef.current;
    const node = commentsRef.current?.querySelector(`[data-comment-id="${CSS.escape(id)}"]`);
    if (!scroller || !(node instanceof HTMLElement)) {
      anchorHold.current = null;
      return;
    }
    anchorHold.current = { id, offset: node.getBoundingClientRect().top - scroller.getBoundingClientRect().top };
  };
  const showOlder = () => {
    if (!hasOlderComments) return;
    const anchor = visibleComments[0];
    if (anchor) rememberAnchor(anchor.id);
    reveal.current = "older";
    setCommentWindow(olderCommentWindow(totalComments, start));
  };
  const showNewer = () => {
    if (!hasNewerComments) return;
    const anchor = visibleComments[visibleComments.length - 1];
    if (anchor) rememberAnchor(anchor.id);
    reveal.current = "newer";
    setCommentWindow(newerCommentWindow(totalComments, start, end));
  };
  const showLatest = () => {
    if (commentWindow == null) return;
    reveal.current = "latest";
    anchorHold.current = null;
    setCommentWindow(null);
  };
  useLayoutEffect(() => {
    const mode = reveal.current;
    const scroller = scrollerRef.current;
    const comments = commentsRef.current;
    if (!mode || !scroller || !comments) return;
    const held = anchorHold.current;
    reveal.current = null;
    anchorHold.current = null;
    if ((mode === "older" || mode === "newer") && held) {
      const node = comments.querySelector(`[data-comment-id="${CSS.escape(held.id)}"]`);
      if (node instanceof HTMLElement) {
        const delta = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scroller.scrollTop += delta - held.offset;
        return;
      }
    }
    const top = comments.offsetTop;
    scroller.scrollTop = mode === "latest" ? Math.max(top, scroller.scrollHeight - scroller.clientHeight) : top;
  }, [start, end]);
  useLayoutEffect(() => {
    if (!focusCommentId || !scrollerRef.current) return;
    return pinCommentInView(scrollerRef.current, focusCommentId);
  }, [focusCommentId, start, end, photo.comments]);
  return createPortal(
    <div className="fixed inset-0 z-[400] flex items-center justify-center overscroll-none bg-black/80 p-3 sm:p-6">
      <div className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-start border-b-2 border-brand bg-white shadow-sm">
          <div className="min-w-0 flex-1 px-4 pb-2">
            <div className="flex h-11 items-center gap-3">
              <FittedName username={photo.username} onOpenProfile={onClose} />
            </div>
            {postedStamp(photo.created_at || "") && new Date(photo.created_at || "").getFullYear() >= 2000 ? (
              <p className="font-mono text-sm leading-none text-gray-400">{postedStamp(photo.created_at || "")}</p>
            ) : null}
          </div>
          <div className="flex shrink-0">
            <ActionMenu
              size="close"
              donate={username.toLowerCase() === photo.username.toLowerCase() ? undefined : { kind: "photo", targetId: photo.id, authorUsername: photo.username }}
              onDonated={onDonated}
              deleteLabel="Delete photo"
              onSetProfile={!isProfilePhoto ? onUseAsProfile : undefined}
              onChangeProfile={isProfilePhoto ? onChangeProfile : undefined}
              onDelete={onDelete}
              forward={{
                kind: "photo",
                profileUsername: photo.profile_username || photo.username,
                itemId: photo.id,
                senderUsername: username,
                authorUsername: photo.username,
              }}
            />
            <button
              type="button"
              onClick={close}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-tr-xl border-b border-l border-gray-200 bg-white text-xl font-black leading-none text-gray-900"
              title="Close"
            >
              ✕
            </button>
          </div>
        </div>
        <div ref={scrollerRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]">
          <div className="relative bg-white">
            {failed ? (
              <p className="px-6 py-16 text-center text-sm font-bold text-gray-600">This photo couldn&apos;t be shown.</p>
            ) : (
              <img
                src={photo.image_url}
                alt=""
                className="mx-auto block h-auto w-full bg-white"
                onError={() => setFailed(true)}
              />
            )}
            {isProfilePhoto ? <ProfileMark /> : null}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-3">
              <FitReplyTally cents={photo.earned} size={16} />
            </div>
          </div>
          <div ref={commentsRef} className="border-t-2 border-brand px-4 pt-3">
            <StampReactions
              likes={photo.likes}
              username={username}
              onSelect={onReact}
              wide
              icons="gallery"
              yours
            />
            <p className="mt-3 mb-2 text-sm font-black uppercase tracking-wide text-gray-500">Comments ({totalComments})</p>
            {totalComments === 0 ? (
              <p className="text-sm text-gray-400">No comments yet.</p>
            ) : (
            <>
            {hasOlderComments && (
              <button
                type="button"
                onClick={showOlder}
                className="mb-0.5 flex w-fit cursor-pointer items-center gap-1 whitespace-nowrap text-sm font-semibold text-[#a16207] hover:underline"
              >
                Older comments
                <PageArrows direction="up" />
              </button>
            )}
            <ReplyList
              comments={visibleComments}
              author={photo.username}
              authorTheme={authorTheme}
              viewer={username}
              onReact={onReactComment}
              canDelete={canDelete}
              onDelete={onDeleteComment}
              roomy
              earnedOn={{ kind: "photo", id: photo.id }}
              forward={{
                kind: "photo",
                profileUsername: photo.profile_username || photo.username,
                itemId: photo.id,
                senderUsername: username,
                authorUsername: photo.username,
              }}
              onOpenProfile={onClose}
              onReply={onReply}
              replyDepth={2}
              focusId={focusCommentId}
              onReplyingChange={setReplying}
            />
            {hasNewerComments && (
              <button
                type="button"
                onClick={showNewer}
                className="-mt-px mb-0.5 flex w-fit cursor-pointer items-center gap-1 whitespace-nowrap text-sm font-semibold text-[#a16207] hover:underline"
              >
                Newer comments
                <PageArrows direction="down" />
              </button>
            )}
            </>
            )}
          </div>
        </div>
        {!replying && <div className="border-t border-gray-100 p-3">
          <QuietReply
            paying={username.toLowerCase() !== uploader}
            onActivity={showLatest}
            onSubmit={async (text) => {
              reveal.current = "latest";
              anchorHold.current = null;
              setCommentWindow(null);
              return onSubmit(text);
            }}
          />
        </div>}
      </div>
    </div>,
    document.body
  );
}
