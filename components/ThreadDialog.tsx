"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ActionMenu } from "@/components/ActionMenu";
import { PersonName } from "@/components/PersonName";
import ChatText from "@/components/ChatText";
import { COMMENT_PAGE, FitReplyTally, PageArrows, QuietReply, ReplyList, StampReactions, StepArrow, commentSlice, focusCommentWindow, newerCommentWindow, olderCommentWindow, pinCommentInView, postedStamp, repliesWithDonors, type CommentWindow } from "@/components/ReplyChat";
import type { ForwardKind } from "@/lib/forwardLink";
import type { PostDonor } from "@/lib/replyCharge";
import { lockPageScroll } from "@/lib/scrollLock";
import { THREAD_TEXT_PAGE, THREAD_TEXT_STEP, clipGraphemes, graphemeCount, olderThreadStart, takeGraphemes, threadTextEnd, newerThreadStart } from "@/lib/composer";

type ReactionLike = { username: string; reaction_type: string; created_at?: string | null };

export function FeedThreadPhoto({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <p className="px-6 py-10 text-center text-xs font-bold text-gray-500">This photo couldn&apos;t be shown.</p>;
  }
  return (
    <img
      src={src}
      alt=""
      className="mx-auto block h-auto max-h-96 w-full object-contain"
      onError={() => setFailed(true)}
    />
  );
}

export type ThreadComment = {
  id: string;
  username: string;
  content: string;
  created_at: string;
  parent_id?: string | null;
  likes: ReactionLike[];
  userReaction: string | null;
  earned?: number;
  replies?: ThreadComment[];
};

export type ThreadPost = {
  id: string;
  username: string;
  profile_username?: string;
  content: string;
  image_url: string | null;
  created_at: string;
  likes: ReactionLike[];
  userReaction: string | null;
  comments: ThreadComment[];
  donors?: PostDonor[];
  earned?: number;
};

function KeepReading({ direction, onClick, compact = false }: { direction: "up" | "down"; onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={`flex w-fit cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-[#a16207] hover:underline ${compact ? "mt-1 text-[11px]" : direction === "up" ? "mb-2 text-sm" : "mt-2 text-sm"}`}
    >
      Keep reading
      <StepArrow direction={direction} />
    </button>
  );
}

// Unopened cards show the first page only. Keep reading opens the thread; the 2,500-character steps happen inside it.
export function ThreadCardText({ text, emojiClassName, profileAuthor, onOpen }: { text: string; emojiClassName: string; profileAuthor?: string; onOpen: () => void }) {
  const clean = text.trim();
  const more = graphemeCount(clean) > THREAD_TEXT_PAGE;
  return (
    <>
      <ChatText text={more ? clipGraphemes(clean, THREAD_TEXT_PAGE) : clean} emojiClassName={emojiClassName} profileAuthor={profileAuthor} />
      {more ? <KeepReading direction="down" compact onClick={onOpen} /> : null}
    </>
  );
}

function ThreadReading({ text, emojiClassName, profileAuthor, scrollerRef }: { text: string; emojiClassName: string; profileAuthor?: string; scrollerRef: RefObject<HTMLDivElement | null> }) {
  const total = graphemeCount(text);
  const [textStart, setTextStart] = useState(0);
  const reveal = useRef(false);
  const held = useRef<{ at: number; offset: number } | null>(null);
  const end = threadTextEnd(total, textStart);
  const long = total > THREAD_TEXT_PAGE;
  const hasAbove = long && textStart > 0;
  const hasBelow = long && end < total;
  const downAt = hasBelow ? textStart + Math.min(THREAD_TEXT_STEP, total - end) : textStart;
  const anchorAt = held.current?.at;
  const marks = [...new Set([textStart, downAt, anchorAt].filter((at): at is number => at != null && at >= textStart && at < end))].sort((a, b) => a - b);
  const pieces: { at: number; text: string }[] = [];
  marks.forEach((at, index) => {
    const next = marks[index + 1] ?? end;
    pieces.push({ at, text: takeGraphemes(text, at, next) });
  });
  if (!pieces.length) pieces.push({ at: textStart, text: takeGraphemes(text, textStart, end) });
  const remember = (at: number) => {
    const scroller = scrollerRef.current;
    const node = scroller?.querySelector(`[data-text-at="${at}"]`);
    if (!scroller || !(node instanceof HTMLElement)) {
      held.current = null;
      return;
    }
    held.current = { at, offset: node.getBoundingClientRect().top - scroller.getBoundingClientRect().top };
  };
  const showAbove = () => {
    if (!hasAbove) return;
    remember(textStart);
    reveal.current = true;
    setTextStart(olderThreadStart(textStart));
  };
  const showBelow = () => {
    if (!hasBelow) return;
    remember(downAt);
    reveal.current = true;
    setTextStart(newerThreadStart(total, textStart, end));
  };
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const kept = held.current;
    if (!reveal.current || !scroller || !kept) return;
    reveal.current = false;
    held.current = null;
    const node = scroller.querySelector(`[data-text-at="${kept.at}"]`);
    if (!(node instanceof HTMLElement)) return;
    const delta = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += delta - kept.offset;
  }, [textStart, scrollerRef]);
  return (
    <>
      {hasAbove ? <KeepReading direction="up" onClick={showAbove} /> : null}
      <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
        {pieces.map((piece) => (
          <span key={piece.at}>
            <span data-text-at={piece.at} className="inline-block w-0" />
            {piece.text ? <ChatText text={piece.text} emojiClassName={emojiClassName} profileAuthor={profileAuthor} /> : null}
          </span>
        ))}
      </div>
      {hasBelow ? <KeepReading direction="down" onClick={showBelow} /> : null}
    </>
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

export default function ThreadDialog({
  post,
  username,
  onClose,
  onReact,
  onReactComment,
  onReply,
  onSubmit,
  authorTheme,
  canDeleteComment,
  onDeleteComment,
  onDelete,
  onAddToGallery,
  inGallery = false,
  onDonated,
  atFirstComment = false,
  focusCommentId,
}: {
  post: ThreadPost;
  username: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReactComment: (commentId: string, emoji: string) => void;
  onReply?: (commentId: string, text: string) => Promise<boolean | number> | boolean | number;
  onSubmit: (text: string) => Promise<boolean | number> | boolean | number;
  authorTheme?: string | null;
  canDeleteComment?: (comment: ThreadComment) => boolean;
  onDeleteComment?: (commentId: string) => void;
  onDelete?: () => void;
  onAddToGallery?: () => void;
  inGallery?: boolean;
  onDonated?: () => void;
  /** Open with the oldest comment at the top of the thread. */
  atFirstComment?: boolean;
  focusCommentId?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [replying, setReplying] = useState(false);
  const orderedForFocus = repliesWithDonors(post.comments, post.donors);
  const focused = focusCommentId ? focusCommentWindow(orderedForFocus, focusCommentId) : null;
  const [commentWindow, setCommentWindow] = useState<CommentWindow>(focused || (atFirstComment ? { start: 0, end: COMMENT_PAGE } : null));
  const text = (post.content || "").trim();
  const poster = post.username.toLowerCase();
  const unlockScroll = useRef<(() => void) | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const commentsRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<"older" | "newer" | "latest" | "first" | null>(atFirstComment ? "first" : null);
  const anchorHold = useRef<{ id: string; offset: number } | null>(null);
  const orderedComments = repliesWithDonors(post.comments, post.donors);
  const totalComments = orderedComments.length;
  const { start, end } = commentSlice(totalComments, commentWindow);
  const visibleComments = orderedComments.slice(start, end);
  const hasOlderComments = start > 0;
  const hasNewerComments = end < totalComments;
  useEffect(() => {
    const next = focusCommentId ? focusCommentWindow(repliesWithDonors(post.comments, post.donors), focusCommentId) : null;
    setCommentWindow(next || (atFirstComment ? { start: 0, end: COMMENT_PAGE } : null));
    setFailed(false);
    anchorHold.current = null;
  }, [post.id, atFirstComment, focusCommentId, post.comments, post.donors]);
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
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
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
    if (mode === "first") {
      const first = comments.querySelector("[data-first-comment]");
      const target = first instanceof HTMLElement ? first : comments;
      scroller.scrollTop = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      return;
    }
    const top = comments.offsetTop;
    scroller.scrollTop = mode === "latest" ? Math.max(top, scroller.scrollHeight - scroller.clientHeight) : top;
  }, [start, end]);
  useLayoutEffect(() => {
    if (!focusCommentId || !scrollerRef.current) return;
    return pinCommentInView(scrollerRef.current, focusCommentId);
  }, [focusCommentId, start, end, post.comments]);
  const body = text ? (
    <div className="px-4 py-4 text-left text-base font-medium leading-8 text-gray-800">
      <ThreadReading key={post.id} text={text} emojiClassName="h-6 w-6" profileAuthor={post.username} scrollerRef={scrollerRef} />
    </div>
  ) : null;

  return createPortal(
    <div className="fixed inset-0 z-[400] flex items-center justify-center overscroll-none bg-black/80 p-3 font-sans antialiased sm:p-6">
      <div className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-start border-b-2 border-brand bg-white shadow-sm">
          <div className="min-w-0 flex-1 px-4 pb-2">
            <div className="flex h-11 items-center gap-3">
              <FittedName username={post.username} onOpenProfile={onClose} />
            </div>
            {postedStamp(post.created_at) && new Date(post.created_at).getFullYear() >= 2000 ? (
              <p className="font-mono text-sm leading-none text-gray-400">{postedStamp(post.created_at)}</p>
            ) : null}
          </div>
          <div className="flex shrink-0">
            <ActionMenu
              size="close"
              donate={username.toLowerCase() === post.username.toLowerCase() ? undefined : { kind: "thread", targetId: post.id, authorUsername: post.username }}
              onDonated={onDonated}
              deleteLabel="Delete thread"
              onDelete={onDelete}
              onAddToGallery={post.image_url ? onAddToGallery : undefined}
              inGallery={Boolean(post.image_url && inGallery)}
              copyText={text}
              forward={{
                kind: "thread",
                profileUsername: post.profile_username || post.username,
                itemId: post.id,
                senderUsername: username,
                authorUsername: post.username,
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
          {post.image_url ? (
            <>
              {body}
              <div className="relative bg-white">
                {failed ? (
                  <p className="px-6 py-16 text-center text-sm font-bold text-gray-600">This photo couldn&apos;t be shown.</p>
                ) : (
                  <img
                    src={post.image_url}
                    alt=""
                    className="mx-auto block h-auto w-full bg-white"
                    onError={() => setFailed(true)}
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-3">
                  <FitReplyTally cents={post.earned} size={16} />
                </div>
              </div>
            </>
          ) : (
            <div className={`relative bg-white ${text ? "" : "min-h-16"}`}>
              {text ? (
                <div className="px-4 pt-4 pb-10 text-left text-base font-medium leading-8 text-gray-800">
                  <ThreadReading key={post.id} text={text} emojiClassName="h-6 w-6" profileAuthor={post.username} scrollerRef={scrollerRef} />
                </div>
              ) : null}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-3">
                <FitReplyTally cents={post.earned} size={16} />
              </div>
            </div>
          )}
          <div ref={commentsRef} className="border-t-2 border-brand px-4 pt-3">
            <StampReactions
              likes={post.likes}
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
                  author={post.username}
                  authorTheme={authorTheme}
                  viewer={username}
                  onReact={onReactComment}
                  canDelete={canDeleteComment}
                  onDelete={onDeleteComment}
                  roomy
                  earnedOn={{ kind: "thread", id: post.id }}
                  forward={{
                    kind: "thread",
                    profileUsername: post.profile_username || post.username,
                    itemId: post.id,
                    senderUsername: username,
                    authorUsername: post.username,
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
            paying={username.toLowerCase() !== poster}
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
