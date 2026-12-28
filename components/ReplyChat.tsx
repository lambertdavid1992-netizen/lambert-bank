"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { CopyMenuIcon, FacebookMenuIcon, ForwardMenuIcon, LinkMenuIcon, ShareMenuIcon, TrashMenuIcon, WhatsAppMenuIcon, menuBox, type ItemForward } from "@/components/ActionMenu";
import { DonateGlyph, RefundGlyph } from "@/components/ChatLedgerIcon";
import { DonateDialog } from "@/components/DonateDialog";
import { ForwardDialog } from "@/components/ForwardLink";
import { openPayDialog } from "@/components/PaySomeone";
import { removalNotice } from "@/lib/removalNotice";
import RemovedIcon from "@/components/RemovedIcon";
import { PersonName } from "@/components/PersonName";
import { Emoji } from "@/components/Emoji";
import ChatText from "@/components/ChatText";
import MessageReactions from "@/components/MessageReactions";
import type { ReactionLike } from "@/components/GalleryPhotoDialog";
import { CHAT_EMOJIS } from "@/lib/chatEmojis";
import { reactionTotals, sameReaction, SITE_REACTION_EMOJIS } from "@/lib/reactions";
import { applyComposerEmoticon, applyComposerLinks, backspaceComposerChip, imagifyComposerEmojis, insertComposerEmoji, readComposer, renderComposer, revertComposerEmoticon } from "@/lib/composer";
import { REPLY_MARK } from "@/lib/webLinks";
import type { ForwardKind } from "@/lib/forwardLink";
import { DONATION_COMMENT_PREFIX, type PostDonor } from "@/lib/replyCharge";
import { canDirectMessage, formatCredit, loadCard, MESSAGE_CHAR_LIMIT, messageChars, messageTextCents, parseCall, parseGift, pushAlert, stamp } from "@/lib/socialUpgrade";
import { utcDateTime } from "@/lib/utc";
import { parsePetTradeMessage, petNameOnlyLabel } from "@/lib/pets";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog, PetTradeHandIcon } from "@/components/PetTradeDialog";
import { atName } from "@/components/AdminBadge";
import { compressImageFile } from "@/lib/imageUtils";
import { watchWhenVisible } from "@/lib/liveVisibility";
import { compressVideoFile } from "@/lib/compressVideo";
import GiftPicker from "@/components/GiftPicker";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { forwardPath } from "@/lib/forwardLink";
import { createClient } from "@/lib/supabase/client";
import { playMoneySound } from "@/lib/moneySounds";
import { armReactionClickBlock, closeOpenActionMenu, closeOtherActionMenus, pinPageTop, registerOpenMenu, takeMenuId, takeReactionClickBlock, unregisterOpenMenu } from "@/lib/clickGuard";
import { usesTouchMenus } from "@/lib/menuGestures";

export function StepArrow({ direction }: { direction: "up" | "down" }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[1.05em] w-[1.05em] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {direction === "up" ? (
        <>
          <path d="M12 19V5" />
          <path d="M6 11l6-6 6 6" />
        </>
      ) : (
        <>
          <path d="M12 5v14" />
          <path d="M6 13l6 6 6-6" />
        </>
      )}
    </svg>
  );
}

export function MessagesIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
    </svg>
  );
}

export function PageArrows({ direction }: { direction: "up" | "down" }) {
  return (
    <svg viewBox="0 0 29 24" className="h-[0.64em] w-[0.77em] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {direction === "up" ? (
        <>
          <path d="M7 19V5" />
          <path d="M1 11l6-6 6 6" />
          <path d="M22 19V5" />
          <path d="M16 11l6-6 6 6" />
        </>
      ) : (
        <>
          <path d="M7 5v14" />
          <path d="M1 13l6 6 6-6" />
          <path d="M22 5v14" />
          <path d="M16 13l6 6 6-6" />
        </>
      )}
    </svg>
  );
}

export type ReplyItem = {
  id: string;
  username: string;
  content: string;
  created_at: string;
  likes: ReactionLike[];
  userReaction: string | null;
  earned?: number;
  donation?: boolean;
  replies?: ReplyItem[];
};

export const COMMENT_PAGE = 20;

/** null follows the newest page. A set window keeps one shared comment from the page you left. */
export type CommentWindow = { start: number; end: number } | null;

export function commentSlice(total: number, window: CommentWindow) {
  if (total <= 0) return { start: 0, end: 0 };
  if (!window) {
    const start = Math.max(0, total - COMMENT_PAGE);
    return { start, end: total };
  }
  const start = Math.max(0, Math.min(window.start, total));
  const end = Math.max(start, Math.min(window.end, total));
  return { start, end };
}

/** Older page: step back by one page, keeping this page's first comment in the new set of 20. */
export function olderCommentWindow(total: number, start: number): CommentWindow {
  if (start <= 0) return { start: 0, end: Math.min(COMMENT_PAGE, total) };
  const shift = Math.min(COMMENT_PAGE - 1, start);
  const nextStart = start - shift;
  const nextEnd = Math.min(total, nextStart + COMMENT_PAGE);
  const latestStart = Math.max(0, total - COMMENT_PAGE);
  if (nextStart === latestStart && nextEnd === total) return null;
  return { start: nextStart, end: nextEnd };
}

/** Newer page: step forward only as far as the comments still hidden, keeping this page's last comment in the new set of 20. */
export function newerCommentWindow(total: number, start: number, end: number): CommentWindow {
  const remaining = total - end;
  if (remaining <= 0) return null;
  const shift = Math.min(COMMENT_PAGE - 1, remaining);
  const nextStart = start + shift;
  const nextEnd = Math.min(total, nextStart + COMMENT_PAGE);
  const latestStart = Math.max(0, total - COMMENT_PAGE);
  if (nextStart === latestStart && nextEnd === total) return null;
  return { start: nextStart, end: nextEnd };
}

export function repliesWithDonors<T extends ReplyItem>(comments: T[], donors?: PostDonor[]): ReplyItem[] {
  const gifts = (donors || []).map((donor) => ({
    id: `${DONATION_COMMENT_PREFIX}${donor.id}`,
    username: donor.username,
    content: donor.removedRole
      ? `DEEZREMOVED|${donor.removedRole}|${donor.cents}|${donor.removedRefunded ? "1" : "0"}`
      : `donated ${formatCredit(donor.cents)}`,
    created_at: donor.created_at,
    likes: donor.likes,
    userReaction: donor.userReaction,
    earned: donor.cents,
    donation: true,
  }));
  return [...comments, ...gifts].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

const removedPattern = /DEEZREMOVED\|(author|moderator|user)\|(\d+)\|([01])/;

function removedComment(content: string) {
  const match = removedPattern.exec(content);
  if (!match) return null;
  const role = match[1] as "author" | "moderator" | "user";
  return { cents: Number(match[2]) || 0, refunded: match[3] === "1", role };
}

function containsComment(items: ReplyItem[] | undefined, id: string): boolean {
  for (const item of items || []) {
    if (item.id === id || containsComment(item.replies, id)) return true;
  }
  return false;
}

export function focusCommentWindow(comments: ReplyItem[], focusId: string): CommentWindow | null {
  const index = comments.findIndex((item) => item.id === focusId || containsComment(item.replies, focusId));
  if (index < 0) return null;
  return { start: index, end: Math.min(comments.length, index + COMMENT_PAGE) };
}

/** Keep looking until nested reply lists have opened, then put that comment at the top of the scroller. */
export function pinCommentInView(scroller: HTMLElement, commentId: string) {
  let frames = 0;
  let raf = 0;
  const place = () => {
    const node = scroller.querySelector(`[data-comment-id="${CSS.escape(commentId)}"]`);
    if (node instanceof HTMLElement) {
      scroller.scrollTop = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      return;
    }
    if (frames++ < 90) raf = requestAnimationFrame(place);
  };
  place();
  return () => cancelAnimationFrame(raf);
}

function pointBox(x: number, y: number, menuWidth: number, menuHeight: number) {
  const viewWidth = document.documentElement.clientWidth;
  const viewHeight = window.innerHeight;
  let left = x;
  let top = y;
  if (left + menuWidth > viewWidth - 8) left = Math.max(8, viewWidth - menuWidth - 8);
  const up = top + menuHeight > viewHeight - 8 && y > menuHeight;
  if (up) top = Math.max(8, y - menuHeight);
  return { top, left, up };
}

export function postedStamp(isoString: string) {
  return utcDateTime(isoString);
}

export function TrashButton({
  label,
  onClick,
  className = "",
}: {
  label: string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`pointer-events-auto inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-scarlet-dark bg-scarlet text-white shadow-inner ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h16" />
        <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        <path d="M6 7l1 13a1 1 0 0 0 1 .9h8a1 1 0 0 0 1-.9L18 7" />
        <path d="M10 11v6M14 11v6" />
      </svg>
    </button>
  );
}

export function StampReactions({
  stamp,
  likes,
  username,
  onSelect,
  earned,
  locked = false,
  wide = false,
  capped = false,
  steady = false,
  icons = "small",
  yours = false,
}: {
  stamp?: string;
  likes: ReactionLike[];
  username: string;
  onSelect: (emoji: string) => void;
  earned?: number | null;
  locked?: boolean;
  wide?: boolean;
  capped?: boolean;
  steady?: boolean;
  icons?: "small" | "card" | "open" | "gallery";
  yours?: boolean;
}) {
  const counted = typeof earned === "number";
  const reacted = yours && likes.some((like) => like.username.toLowerCase() === username.toLowerCase() && like.reaction_type);
  return (
    <div className={steady ? "mt-1 w-[22ch] max-w-full text-sm" : wide || counted || capped ? "mt-1 w-full min-w-0" : "mt-0.5 max-w-full"}>
      {(stamp || counted) && (
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          {stamp ? <span className={`min-w-0 truncate font-mono leading-none text-gray-400 ${steady ? "text-sm" : icons === "open" || icons === "gallery" ? "text-lg" : "text-[10px]"}`}>{stamp}</span> : <span className="min-w-0 flex-1" />}
          {counted && (
            <span className="w-[14ch] shrink-0 whitespace-nowrap text-right font-mono text-[10px] font-black leading-none text-money">
              Earned {formatCredit(earned || 0)}
            </span>
          )}
        </div>
      )}
      <div className={`max-w-full ${stamp || counted ? "mt-0.5" : ""} ${capped ? "w-1/2" : steady || wide || counted ? "w-full" : "w-[22ch]"} ${locked || counted ? "pointer-events-none" : ""}`}>
        <MessageReactions likes={likes} username={username} onSelect={onSelect} compact={icons !== "open" && icons !== "gallery"} locked={locked || counted} icons={icons} />
      </div>
      {reacted ? <p className="mt-1 text-[11px] font-semibold leading-none text-gray-600">You reacted!</p> : null}
    </div>
  );
}

export function ReplyTally({ cents, mid = false, large = false, className = "" }: { cents?: number; mid?: boolean; large?: boolean; className?: string }) {
  return (
    <span className={`whitespace-nowrap font-mono font-black leading-none text-money ${className || (large ? "text-3xl" : mid ? "text-sm" : "text-[11px]")}`}>Earned {formatCredit(cents || 0)}</span>
  );
}

export function FitReplyTally({ cents, size = 11 }: { cents?: number; size?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const label = `Earned ${formatCredit(cents || 0)}`;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (el.clientWidth < 8) return;
      let next = size;
      el.style.fontSize = `${next}px`;
      while (next > 6 && el.scrollWidth > el.clientWidth + 1) {
        next -= 0.5;
        el.style.fontSize = `${next}px`;
      }
    };
    fit();
    const target = el.parentElement ?? el;
    const observer = new ResizeObserver(fit);
    observer.observe(target);
    return () => observer.disconnect();
  }, [label, size]);
  return (
    <span
      ref={ref}
      style={{ fontSize: `${size}px` }}
      className="inline-block min-w-0 max-w-full overflow-hidden rounded bg-white px-1 py-0 text-right font-mono font-black leading-none whitespace-nowrap text-money shadow"
    >
      {label}
    </span>
  );
}

function ReplyChevrons({ direction }: { direction: "up" | "down" }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-2.5 w-2.5 shrink-0 ${direction === "up" ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 5l5 5 5-5" />
      <path d="M7 13l5 5 5-5" />
    </svg>
  );
}

function selectionChars(field: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || selection.isCollapsed) return 0;
  const range = selection.getRangeAt(0);
  if (!field.contains(range.commonAncestorContainer)) return 0;
  const holder = document.createElement("div");
  holder.appendChild(range.cloneContents());
  return messageChars(readComposer(holder));
}

function charsLeft(field: HTMLElement) {
  return MESSAGE_CHAR_LIMIT - (messageChars(readComposer(field)) - selectionChars(field));
}

function clipChars(text: string, max: number) {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, Math.max(0, max)).join("");
}

function placeCaretAtEnd(field: HTMLElement) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  const last = field.lastChild;
  if (last?.nodeType === Node.TEXT_NODE) range.setStart(last, last.textContent?.length ?? 0);
  else if (last) range.setStartAfter(last);
  else range.setStart(field, 0);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

let openPointMenu: { close: () => void } | null = null;
let rightClickCloses = false;

function scrollOrigin(node: HTMLElement | null) {
  let x = window.scrollX;
  let y = window.scrollY;
  let current = node?.parentElement ?? null;
  while (current) {
    const style = getComputedStyle(current);
    if (/(auto|scroll|overlay)/.test(style.overflowY)) y += current.scrollTop;
    if (/(auto|scroll|overlay)/.test(style.overflowX)) x += current.scrollLeft;
    current = current.parentElement;
  }
  return { x, y };
}

function scrollParent(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement || null;
  while (current) {
    const style = getComputedStyle(current);
    if (/(auto|scroll)/.test(style.overflowY) && current.scrollHeight > current.clientHeight + 1) return current;
    current = current.parentElement;
  }
  return null;
}

function BareIcon({
  label,
  onClick,
  children,
  pressed = false,
  danger = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  pressed?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed || undefined}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={`group flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full leading-none transition-colors duration-150 ${
        danger
          ? "text-scarlet hover:bg-red-50 hover:text-scarlet-dark"
          : pressed
            ? "bg-amber-100 text-gray-950"
            : "text-gray-600 hover:bg-gray-100 hover:text-gray-950"
      }`}
    >
      <span className="transition-transform duration-150 group-hover:scale-110">{children}</span>
    </button>
  );
}

function CommentMenu({
  comment,
  nested,
  removed,
  canRemove,
  canRefund,
  showDonate,
  forward,
  onDelete,
  onDonate,
  onForward,
  onReply,
  onMessage,
  viewer = "",
  onClosed,
  openAt,
}: {
  comment: ReplyItem;
  nested: boolean;
  removed: boolean;
  canRemove: boolean;
  canRefund: boolean;
  showDonate: boolean;
  forward?: ItemForward;
  onDelete?: (commentId: string) => void;
  onDonate?: () => void;
  onForward?: (commentId: string) => void;
  onReply?: () => void;
  onMessage?: () => void;
  viewer?: string;
  onClosed?: () => void;
  openAt?: { x: number; y: number; n: number } | null;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useRef(0);
  if (menuId.current === 0) menuId.current = takeMenuId();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [step, setStep] = useState<"main" | "apps">("main");
  const [shareUrl, setShareUrl] = useState("");
  const [box, setBox] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const pointAnchor = useRef<{ x: number; y: number; scrollX: number; scrollY: number } | null>(null);
  const placed = useRef<{ top: number; left: number; up: boolean; scrollX: number; scrollY: number } | null>(null);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const canSend = Boolean(forward) && !removed && !comment.donation;
  const canCopy = !removed && !comment.donation;
  const canReply = Boolean(onReply) && !removed && !comment.donation;
  const canMessage = Boolean(onMessage) && !removed && !comment.donation;
  const canReport = Boolean(viewer) && !removed && !comment.donation;
  const show = canRemove || canRefund || showDonate || canSend || canCopy || canReply || canMessage || canReport;
  const finish = () => {
    setOpen(false);
    setPoint(null);
    closedRef.current?.();
  };
  useEffect(() => {
    if (!open) {
      unregisterOpenMenu(menuId.current);
      return;
    }
    registerOpenMenu(menuId.current, finish);
    return () => unregisterOpenMenu(menuId.current);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setPoint(null);
      closedRef.current?.();
      if (event.button !== 0) return;
      const pressed = event.target instanceof Element ? event.target : null;
      if (pressed?.closest("[data-reply-open]") && !pressed.closest("button, a")) armReactionClickBlock();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setPoint(null);
        closedRef.current?.();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useEffect(() => {
    if (!open || !point) return;
    const close = () => {
      setOpen(false);
      setPoint(null);
      closedRef.current?.();
    };
    openPointMenu = { close };
    return () => {
      if (openPointMenu?.close === close) openPointMenu = null;
    };
  }, [open, point]);
  useEffect(() => {
    if (!show || !openAt) {
      if (!openAt) {
        pointAnchor.current = null;
        placed.current = null;
      }
      return;
    }
    const origin = scrollOrigin(buttonRef.current);
    pointAnchor.current = { x: openAt.x, y: openAt.y, scrollX: origin.x, scrollY: origin.y };
    placed.current = null;
    closeOtherActionMenus(menuId.current);
    setPoint({ x: openAt.x, y: openAt.y });
    setStep("main");
    setOpen(true);
  }, [openAt, show]);
  useLayoutEffect(() => {
    if (!open) return;
    const width = menuRef.current?.offsetWidth || 148;
    const height = menuRef.current?.offsetHeight || 28;
    let next: { top: number; left: number; up: boolean } | null = null;
    if (point && pointAnchor.current) {
      const origin = scrollOrigin(buttonRef.current);
      const held = pointAnchor.current;
      const x = held.x - (origin.x - held.scrollX);
      const y = held.y - (origin.y - held.scrollY);
      next = pointBox(x, y, width, Math.max(28, height));
      placed.current = { ...next, scrollX: origin.x, scrollY: origin.y };
    } else if (buttonRef.current) {
      next = menuBox(buttonRef.current, width, Math.max(28, height));
      placed.current = null;
    }
    if (!next) return;
    setBox((current) => (current && current.top === next.top && current.left === next.left && current.up === next.up ? current : next));
  }, [open, step, point, canMessage]);
  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (point && placed.current) {
        const now = scrollOrigin(buttonRef.current);
        const held = placed.current;
        const top = held.top - (now.y - held.scrollY);
        const left = held.left - (now.x - held.scrollX);
        setBox((current) => (current && current.top === top && current.left === left && current.up === held.up ? current : { top, left, up: held.up }));
        return;
      }
      const button = buttonRef.current;
      if (!button || point) return;
      const width = menuRef.current?.offsetWidth || 148;
      const height = menuRef.current?.offsetHeight || 28;
      const next = menuBox(button, width, Math.max(28, height));
      setBox((current) => (current && current.top === next.top && current.left === next.left && current.up === next.up ? current : next));
    };
    const openedAt = Date.now();
    const dismiss = () => {
      if (Date.now() - openedAt < 300) return;
      setOpen(false);
      setPoint(null);
      closedRef.current?.();
    };
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", place);
    };
  }, [open, step, point]);
  if (!show) return null;
  const close = () => finish();
  const copyText = async (value: string, title: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      openSiteNotice(title, message);
    } catch {
      openSiteNotice(title, "Copy did not work. Try again.");
    }
  };
  const shareLink = async (path: string) => {
    const url = new URL(path, window.location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ url });
        close();
        return;
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") {
          close();
          return;
        }
      }
    }
    setShareUrl(url);
    setStep("apps");
  };
  const row = "flex w-full cursor-pointer items-center gap-1.5 px-2 py-1 text-left text-[10px] font-bold";
  const item = `${row} text-gray-900 hover:bg-gray-50`;
  const danger = `${row} text-scarlet-dark hover:bg-scarlet-50`;
  const glyph = "h-3 w-3 shrink-0";
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title="More"
        aria-label="More"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(event) => {
          event.stopPropagation();
          setPoint(null);
          setStep("main");
          setOpen((current) => {
            const next = !current;
            if (next) closeOtherActionMenus(menuId.current);
            return next;
          });
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (comment.donation) {
            if (open) finish();
            openPointMenu?.close();
            closeOpenActionMenu();
            return;
          }
          if (open) {
            finish();
            return;
          }
          const origin = scrollOrigin(buttonRef.current);
          pointAnchor.current = { x: event.clientX, y: event.clientY, scrollX: origin.x, scrollY: origin.y };
          placed.current = null;
          closeOtherActionMenus(menuId.current);
          setPoint({ x: event.clientX, y: event.clientY });
          setStep("main");
          setOpen(true);
        }}
        className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full leading-none text-gray-600 hover:bg-gray-100 hover:text-gray-950 ${open && !point ? "bg-gray-100 text-gray-950" : ""}`}
      >
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={box ? { top: box.top, left: box.left } : { top: 0, left: 0, visibility: "hidden" }}
          className={`fixed z-[530] w-max overflow-hidden border border-gray-200 bg-white text-left shadow-lg ${box?.up ? "rounded-t-md" : "rounded-b-md"}`}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            finish();
          }}
        >
          {step === "main" && (
            <>
              {canReply && (
                <button type="button" role="menuitem" className={item} onClick={() => { close(); onReply?.(); }}>
                  <svg viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 10 4 15l5 5" />
                    <path d="M4 15h8a8 8 0 0 0 8-8v-2" />
                  </svg>
                  Reply
                </button>
              )}
              {canMessage && (
                <button type="button" role="menuitem" className={item} onClick={() => { close(); onMessage?.(); }}>
                  <MessagesIcon className={glyph} />
                  Message
                </button>
              )}
              {showDonate && <button type="button" role="menuitem" className={item} onClick={() => { close(); onDonate?.(); }}><DonateGlyph className={glyph} />Donate</button>}
              {canCopy && (
                <button type="button" role="menuitem" className={item} onClick={() => { close(); void copyText(comment.content.replace(/\u2060/g, ""), "Copied", "The comment is copied."); }}><CopyMenuIcon className={glyph} />Copy</button>
              )}
              {canSend && forward && <button type="button" role="menuitem" className={item} onClick={() => void shareLink(forwardPath(forward.kind, forward.profileUsername, forward.itemId, comment.id))}><ShareMenuIcon className={glyph} />Share</button>}
              {canSend && <button type="button" role="menuitem" className={item} onClick={() => { close(); onForward?.(comment.id); }}><ForwardMenuIcon className={glyph} />Forward</button>}
              {canReport && (
                <button type="button" role="menuitem" className={item} onClick={() => { close(); setReporting(true); }}>
                  <svg viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 21V4" />
                    <path d="M5 4h9.5l-1.6 3.2L14.5 11H5" />
                  </svg>
                  Report
                </button>
              )}
              {canRemove && <button type="button" role="menuitem" className={danger} onClick={() => { close(); onDelete?.(comment.id); }}><TrashMenuIcon className={glyph} />Delete</button>}
              {canRefund && <button type="button" role="menuitem" className={item} onClick={() => { close(); onDelete?.(comment.id); }}><RefundGlyph className={glyph} />Refund</button>}
            </>
          )}
          {step === "apps" && (
            <>
              <button type="button" role="menuitem" className={item} onClick={() => { close(); void copyText(shareUrl, "Link copied", "The link is copied."); }}><LinkMenuIcon className={glyph} />Copy link</button>
              <a role="menuitem" className={item} href={`https://wa.me/?text=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" onClick={close}><WhatsAppMenuIcon className={glyph} />WhatsApp</a>
              <a role="menuitem" className={item} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" onClick={close}><FacebookMenuIcon className={glyph} />Facebook</a>
            </>
          )}
        </div>,
        document.body
      )}
      {reporting && viewer && (
        <ReportToAdmin
          viewer={viewer}
          username={comment.username}
          kind={nested ? "reply" : "comment"}
          quote={comment.content}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}

export function ReportToAdmin({
  viewer,
  username,
  kind,
  quote,
  onClose,
}: {
  viewer: string;
  username: string;
  kind: string;
  quote: string;
  onClose: () => void;
}) {
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  if (!supabaseRef.current) supabaseRef.current = createClient();
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(false);
  const send = async () => {
    const text = reason.trim();
    if (!text) return;
    const snippet = quote.replace(/\u2060/g, "").replace(/\s+/g, " ").trim().slice(0, 180);
    const { error } = await supabaseRef.current!.from("messages").insert({
      sender_username: viewer,
      recipient_username: "KingDavid",
      content: `Report ${kind} by ${atName(username)}: ${text}${snippet ? ` — ${snippet}` : ""}`,
      is_read: false,
      reactions: {},
    });
    if (error) {
      openSiteNotice("Report not sent", error.message);
      return;
    }
    setSent(true);
  };
  return createPortal(
    <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base">{sent ? "Report sent" : "Report"}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="space-y-4 p-5">
          {sent ? (
            <p className="text-xs font-medium leading-relaxed text-gray-700">Your report about this {kind} by {atName(username)} was sent to the admin.</p>
          ) : (
            <>
              <p className="text-xs font-medium leading-relaxed text-gray-700">Tell the admin what happened with this {kind} by {atName(username)}.</p>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={4}
                placeholder="Report reason"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-900 outline-none focus:border-brand"
              />
            </>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={`${sent ? "w-full" : "w-1/2"} cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100`}>
              {sent ? "Close" : "Cancel"}
            </button>
            {!sent && (
              <button type="button" onClick={() => void send()} disabled={!reason.trim()} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-50">
                Send report
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function ReplyBubble({
  comment,
  author,
  viewer,
  roomy,
  earnedOn,
  forward,
  onOpenProfile,
  canDelete,
  onDelete,
  onOpenMenu,
  onToggleReply,
  onMessage,
  messageIcon = false,
  replying = false,
  nested = false,
}: {
  comment: ReplyItem;
  author: string;
  viewer: string;
  roomy: boolean;
  earnedOn?: { kind: ForwardKind; id: string };
  forward?: ItemForward;
  onOpenProfile?: () => void;
  canDelete?: (comment: ReplyItem) => boolean;
  onDelete?: (commentId: string) => void;
  onOpenMenu: (id: string, event: { clientX: number; clientY: number; target: EventTarget | null; stopPropagation: () => void }) => void;
  onToggleReply?: () => void;
  onMessage?: () => void;
  messageIcon?: boolean;
  replying?: boolean;
  nested?: boolean;
}) {
  const authorKey = author.toLowerCase();
  const byAuthor = !comment.donation && comment.username.toLowerCase() === authorKey;
  const contributed = comment.earned || 0;
  const removed = removedComment(comment.content);
  const viewerKey = viewer.toLowerCase();
  const canRemove = !removed && !comment.donation && Boolean(onDelete && canDelete?.(comment));
  const canRefund = !removed && Boolean(comment.donation && onDelete && viewerKey === authorKey);
  const donateTarget = !removed && !comment.donation && byAuthor && earnedOn && viewerKey !== authorKey ? { kind: earnedOn.kind, targetId: earnedOn.id, authorUsername: comment.username } : undefined;
  const totals = reactionTotals(comment.likes);
  const [donating, setDonating] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [forwardCommentId, setForwardCommentId] = useState("");
  const showReply = Boolean(onToggleReply) && !removed && !comment.donation;
  const showMessage = Boolean(onMessage) && !removed && !comment.donation && canDirectMessage(viewer, comment.username);
  const payName = !removed && !comment.donation && !byAuthor && comment.username.toLowerCase() !== viewerKey ? comment.username : undefined;
  const glyph = "h-3.5 w-3.5";
  const showEarned = removed ? !byAuthor : !byAuthor || Boolean(comment.donation);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; n: number } | null>(null);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const swallowClick = useRef(false);
  const lastTap = useRef(0);
  const longPress = useRef(false);
  const openMenuAt = (x: number, y: number) => setMenuAt({ x, y, n: Date.now() });
  const clearPress = () => {
    if (!press.current) return;
    window.clearTimeout(press.current.timer);
    press.current = null;
  };
  const openReactions = (event: { clientX: number; clientY: number; target: EventTarget | null; stopPropagation: () => void }) => {
    onOpenMenu(comment.id, event);
  };
  return (
    <>
    <div className="relative isolate flex w-full min-w-0 justify-start">
      <div
        data-reply-open=""
        onPointerDown={(event) => {
          if (event.button === 2) {
            if (comment.donation) return;
            const target = event.target instanceof Element ? event.target : null;
            rightClickCloses = target?.closest("button, a") ? false : openPointMenu !== null;
            return;
          }
          if (event.button !== 0) return;
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest("button, a") || removed) return;
          if (!usesTouchMenus()) return;
          longPress.current = false;
          const timer = window.setTimeout(() => {
            swallowClick.current = true;
            longPress.current = true;
            lastTap.current = 0;
            openReactions(event);
            press.current = null;
          }, 500);
          press.current = { x: event.clientX, y: event.clientY, timer };
        }}
        onPointerMove={(event) => {
          const held = press.current;
          if (!held) return;
          if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 8) clearPress();
        }}
        onPointerUp={(event) => {
          const held = Boolean(press.current);
          clearPress();
          if (!usesTouchMenus() || !held || longPress.current || removed || comment.donation) {
            longPress.current = false;
            return;
          }
          const now = Date.now();
          if (lastTap.current && now - lastTap.current <= 320) {
            lastTap.current = 0;
            swallowClick.current = true;
            openMenuAt(event.clientX, event.clientY);
            return;
          }
          lastTap.current = now;
        }}
        onPointerCancel={clearPress}
        onContextMenu={(event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest("button, a")) return;
          event.preventDefault();
          event.stopPropagation();
          if (comment.donation) {
            rightClickCloses = false;
            openPointMenu?.close();
            closeOpenActionMenu();
            setMenuAt(null);
            return;
          }
          clearPress();
          const closing = rightClickCloses;
          rightClickCloses = false;
          if (closing) {
            openPointMenu?.close();
            setMenuAt(null);
            return;
          }
          if (removed) return;
          if (usesTouchMenus()) {
            swallowClick.current = true;
            longPress.current = true;
            lastTap.current = 0;
            openReactions(event);
            return;
          }
          openMenuAt(event.clientX, event.clientY);
        }}
        onClick={(event) => {
          const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
          if (target?.closest("button, a, [data-chat-action]")) return;
          if (swallowClick.current) {
            swallowClick.current = false;
            event.stopPropagation();
            event.preventDefault();
            return;
          }
          if (usesTouchMenus()) {
            event.stopPropagation();
            return;
          }
          onOpenMenu(comment.id, event);
        }}
        className={`w-full min-w-0 cursor-pointer touch-manipulation rounded-2xl rounded-bl-xs border px-3 py-1.5 text-left text-gray-900 shadow-2xs ${roomy && !nested ? "text-sm" : "text-xs"} ${
          byAuthor ? "border-amber-300 bg-amber-50" : "border-gray-200 bg-white"
        }`}
      >
        <div className="min-w-0 text-left">
          <div className="flex items-end gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-0.5">
              <div className="min-w-0">
                <PersonName username={comment.username} mid={roomy && !nested} tight onNavigate={onOpenProfile} />
              </div>
              {payName && (
                <BareIcon label="Pay" onClick={() => openPayDialog(payName)}>
                  <span className="text-[13px] font-bold leading-none">⇄</span>
                </BareIcon>
              )}
            </div>
            <CommentMenu
              comment={comment}
              nested={nested}
              removed={Boolean(removed)}
              canRemove={canRemove}
              canRefund={canRefund}
              showDonate={Boolean(donateTarget)}
              forward={forward}
              onDelete={onDelete}
              onDonate={() => setDonating(true)}
              onForward={(commentId) => {
                setForwardCommentId(commentId);
                setForwarding(true);
              }}
              onReply={showReply ? onToggleReply : undefined}
              onMessage={showMessage ? () => onMessage?.() : undefined}
              viewer={viewer}
              onClosed={() => setMenuAt(null)}
              openAt={menuAt}
            />
          </div>
          <div className="mt-0.5 whitespace-pre-wrap break-words text-base font-medium leading-8 [overflow-wrap:anywhere]">
            {removed ? (
              <p className="flex items-center gap-1.5 text-xs font-medium italic leading-tight text-gray-500">
                <RemovedIcon />
                {removalNotice(removed.role, viewer, removed.role === "author" ? author : comment.username)}
              </p>
            ) : (
              <ChatText
                text={comment.content}
                emojiClassName="h-6 w-6"
                mentionTo="profile"
                donateAuthor={earnedOn && viewer.toLowerCase() !== authorKey ? { username: author, kind: earnedOn.kind, targetId: earnedOn.id } : undefined}
              />
            )}
          </div>
          <div className="mt-0 flex min-w-0 items-center justify-between gap-1.5">
            <span className="min-w-0 truncate font-mono text-[10px] leading-none text-gray-400">{postedStamp(comment.created_at)}</span>
            {(showEarned || showReply || (messageIcon && showMessage)) && (
              <div className="flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
                {showEarned && (removed ? (
                  <span className={`whitespace-nowrap font-mono text-[10px] font-black leading-none ${removed.refunded ? "text-gray-400 line-through" : "text-money"}`}>
                    Earned {formatCredit(removed.cents)}
                  </span>
                ) : (
                  <ReplyTally cents={contributed} className="text-[10px]" />
                ))}
                {showReply && (
                  <BareIcon label="Reply" pressed={replying} onClick={() => onToggleReply?.()}>
                    <svg viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 10 4 15l5 5" />
                      <path d="M4 15h8a8 8 0 0 0 8-8v-2" />
                    </svg>
                  </BareIcon>
                )}
                {messageIcon && showMessage && (
                  <BareIcon label={`Message ${comment.username}`} onClick={() => onMessage?.()}>
                    <MessagesIcon className={glyph} />
                  </BareIcon>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {totals.length > 0 && (
        <div
          data-reply-open=""
          onClick={(event) => {
            event.stopPropagation();
            if (swallowClick.current) {
              swallowClick.current = false;
              return;
            }
            if (usesTouchMenus()) return;
            onOpenMenu(comment.id, event);
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
            if (event.button !== 0 || !usesTouchMenus()) return;
            longPress.current = false;
            const timer = window.setTimeout(() => {
              swallowClick.current = true;
              longPress.current = true;
              lastTap.current = 0;
              onOpenMenu(comment.id, event);
              press.current = null;
            }, 500);
            press.current = { x: event.clientX, y: event.clientY, timer };
          }}
          onPointerMove={(event) => {
            const held = press.current;
            if (!held) return;
            if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 8) clearPress();
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            const held = Boolean(press.current);
            clearPress();
            if (!usesTouchMenus() || !held || longPress.current) {
              longPress.current = false;
              return;
            }
            const now = Date.now();
            if (lastTap.current && now - lastTap.current <= 320) {
              lastTap.current = 0;
              swallowClick.current = true;
              openMenuAt(event.clientX, event.clientY);
              return;
            }
            lastTap.current = now;
          }}
          onPointerCancel={clearPress}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            clearPress();
            if (usesTouchMenus()) {
              swallowClick.current = true;
              onOpenMenu(comment.id, event);
              return;
            }
            openMenuAt(event.clientX, event.clientY);
          }}
          title={comment.userReaction ? "You reacted" : undefined}
          className={`absolute -bottom-1.5 left-3 z-10 flex cursor-pointer items-center gap-0.5 rounded-full border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] shadow-sm ${comment.userReaction ? "outline outline-1 outline-offset-1 outline-money-200" : ""}`}
        >
          {totals.map((item) => (
            <span key={item.emoji} className="flex items-center gap-0.5">
              <Emoji emoji={item.emoji} className="h-3.5 w-3.5" />
              {item.count > 1 && <span className="text-[9px] font-bold text-gray-500">{item.count}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
    {donateTarget && (
      <DonateDialog
        open={donating}
        onClose={() => setDonating(false)}
        kind={donateTarget.kind}
        targetId={donateTarget.targetId}
        authorUsername={donateTarget.authorUsername}
      />
    )}
    {forward && (
      <ForwardDialog
        open={forwarding}
        onClose={() => setForwarding(false)}
        kind={forward.kind}
        itemId={forward.itemId}
        senderUsername={forward.senderUsername}
        authorUsername={forward.authorUsername}
        commentId={forwardCommentId}
      />
    )}
    </>
  );
}

function afterReaction(comment: ReplyItem | undefined, edge: "mt" | "mb" | "pt") {
  const wide = Boolean(comment && reactionTotals(comment.likes).length > 0);
  if (edge === "mt") return wide ? "mt-[11px]" : "mt-[5px]";
  if (edge === "pt") return wide ? "pt-[11px]" : "pt-[5px]";
  return wide ? "mb-[11px]" : "mb-[5px]";
}

function replyThread(comment: ReplyItem | undefined, depth: number, replyTargetId?: string) {
  return Boolean(comment && depth > 1 && !comment.donation && ((comment.replies?.length || 0) > 0 || replyTargetId === comment.id));
}

function ReplyBox({
  draftRef,
  mentionKey,
  mention,
  paying,
  onSubmit,
}: {
  draftRef: { current: string };
  mentionKey: string | null;
  mention: string;
  paying: boolean;
  onSubmit: (text: string) => Promise<boolean | number> | boolean | number;
}) {
  const [value, setValue] = useState(draftRef.current);
  const seen = useRef<string | null>(null);
  if (mentionKey !== seen.current) {
    seen.current = mentionKey;
    if (mention) {
      setValue((current) => {
        const next = current.startsWith(mention) ? current : `${mention}${current.replace(/^\u2060?@[A-Za-z0-9]+ /, "")}`;
        draftRef.current = next;
        return next;
      });
    }
  }
  return (
    <ReplyComposer
      value={value}
      onChange={(next) => {
        draftRef.current = next;
        setValue(next);
      }}
      placeholder="Write a reply"
      paying={paying}
      onSubmit={async () => {
        const text = value.trim();
        if (!text) return false;
        const outcome = await onSubmit(text);
        if (outcome !== false) {
          draftRef.current = "";
          setValue("");
        }
        return outcome;
      }}
    />
  );
}

function CommentReplies({
  comment,
  author,
  viewer,
  roomy,
  earnedOn,
  forward,
  onOpenProfile,
  canDelete,
  onDelete,
  onOpenMenu,
  onReply,
  replyTarget,
  onReplyTarget,
  depth,
  envelope = false,
  onOpenMessage,
  focusId,
}: {
  comment: ReplyItem;
  author: string;
  viewer: string;
  roomy: boolean;
  earnedOn?: { kind: ForwardKind; id: string };
  forward?: ItemForward;
  onOpenProfile?: () => void;
  canDelete?: (comment: ReplyItem) => boolean;
  onDelete?: (commentId: string) => void;
  onOpenMenu: (id: string, event: { clientX: number; clientY: number; target: EventTarget | null; stopPropagation: () => void }) => void;
  onReply?: (parentId: string, text: string) => Promise<boolean | number> | boolean | number;
  replyTarget: { place: "parent" | "reply"; username: string; id: string } | null;
  onReplyTarget: (next: { place: "parent" | "reply"; username: string; id: string } | null) => void;
  depth: number;
  envelope?: boolean;
  onOpenMessage?: (username: string) => void;
  focusId?: string;
}) {
  const replies = [...(comment.replies || [])].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const total = replies.length;
  const focusIndex = focusId ? replies.findIndex((reply) => reply.id === focusId || containsComment(reply.replies, focusId)) : -1;
  const [open, setOpen] = useState(focusIndex >= 0);
  const draftRef = useRef("");
  const mentionKey = replyTarget ? `${replyTarget.id}:${replyTarget.username}` : null;
  const ownsComposer = Boolean(replyTarget && (replyTarget.id === comment.id || (depth <= 1 && replies.some((reply) => reply.id === replyTarget.id))));
  const mention = ownsComposer && replyTarget ? `${REPLY_MARK}@${replyTarget.username} ` : "";
  const [replyWindow, setReplyWindow] = useState<CommentWindow>(focusIndex >= 0 ? { start: focusIndex, end: Math.min(total, focusIndex + COMMENT_PAGE) } : null);
  useEffect(() => {
    if (focusIndex < 0) return;
    setOpen(true);
    setReplyWindow({ start: focusIndex, end: Math.min(total, focusIndex + COMMENT_PAGE) });
  }, [focusIndex, total]);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<"older" | "newer" | "latest" | null>(null);
  const anchorHold = useRef<{ id: string; offset: number } | null>(null);
  const { start, end } = commentSlice(total, replyWindow);
  const visible = replies.slice(start, end);
  const hasOlder = start > 0;
  const hasNewer = end < total;
  const removed = removedComment(comment.content);
  const canAnswer = Boolean(onReply) && !removed;
  const clearance = reactionTotals(comment.likes).length > 0;
  const lastReply = visible[visible.length - 1];
  const lastCarries = replyThread(lastReply, depth, replyTarget?.id);
  const replyTrail = !open || total === 0 ? "mb-[5px]" : hasNewer ? "mb-1" : lastCarries ? "" : afterReaction(lastReply, "mb");
  const newerLift = hasNewer && !lastCarries ? (lastReply && reactionTotals(lastReply.likes).length > 0 ? "mt-2.5" : "mt-1") : "";
  useEffect(() => {
    if (!replyTarget) return;
    const root = composerRef.current;
    const field = root?.querySelector("[contenteditable]");
    if (!(field instanceof HTMLElement)) return;
    field.focus({ preventScroll: true });
    placeCaretAtEnd(field);
    root?.scrollIntoView({ block: "nearest" });
  }, [replyTarget, open, start, end]);
  const rememberAnchor = (id: string) => {
    const scroller = scrollParent(listRef.current);
    const node = listRef.current?.querySelector(`[data-comment-id="${CSS.escape(id)}"]`);
    if (!scroller || !(node instanceof HTMLElement)) {
      anchorHold.current = null;
      return;
    }
    anchorHold.current = { id, offset: node.getBoundingClientRect().top - scroller.getBoundingClientRect().top };
  };
  const showOlder = () => {
    if (!hasOlder) return;
    const anchor = visible[0];
    if (anchor) rememberAnchor(anchor.id);
    reveal.current = "older";
    setReplyWindow(olderCommentWindow(total, start));
  };
  const showNewer = () => {
    if (!hasNewer) return;
    const anchor = visible[visible.length - 1];
    if (anchor) rememberAnchor(anchor.id);
    reveal.current = "newer";
    setReplyWindow(newerCommentWindow(total, start, end));
  };
  useLayoutEffect(() => {
    const mode = reveal.current;
    if (!mode) return;
    if (mode === "latest") {
      reveal.current = null;
      const nodes = listRef.current?.querySelectorAll(":scope > [data-comment-id]");
      const last = nodes?.[nodes.length - 1];
      if (last instanceof HTMLElement) last.scrollIntoView({ block: "nearest" });
      return;
    }
    const scroller = scrollParent(listRef.current);
    if (!scroller) return;
    const held = anchorHold.current;
    reveal.current = null;
    anchorHold.current = null;
    if ((mode === "older" || mode === "newer") && held) {
      const node = listRef.current?.querySelector(`[data-comment-id="${CSS.escape(held.id)}"]`);
      if (node instanceof HTMLElement) {
        const delta = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scroller.scrollTop += delta - held.offset;
      }
    }
  }, [start, end, open]);
  const submitReply = async (text: string) => {
    if (!text.trim() || !onReply) return false;
    const outcome = await onReply(comment.id, text.trim());
    if (outcome === false) return false;
    onReplyTarget(null);
    setOpen(true);
    reveal.current = "latest";
    setReplyWindow(null);
    return outcome;
  };
  const composer = onReply ? (
    <ReplyBox
      draftRef={draftRef}
      mentionKey={ownsComposer ? mentionKey : null}
      mention={mention}
      paying={viewer.toLowerCase() !== author.toLowerCase()}
      onSubmit={submitReply}
    />
  ) : null;
  const answering = replyTarget?.id === comment.id;
  if (comment.donation || total === 0 && !answering || !canAnswer && total === 0) return null;
  return (
    <div className={`relative ${afterReaction(clearance ? comment : undefined, "pt")} ${replyTrail}`}>
      {answering && composer && <div ref={composerRef} className={total > 0 ? "mb-0.5" : ""}>{composer}</div>}
      {total > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Hide replies" : `${total} ${total === 1 ? "reply" : "replies"}`}
          title={open ? "Hide replies" : "Show replies"}
          onClick={(event) => {
            event.stopPropagation();
            if (open && replyTarget && replyTarget.id !== comment.id) onReplyTarget(null);
            setOpen((current) => !current);
          }}
          className={`flex w-fit cursor-pointer items-center gap-0.5 p-0 font-semibold leading-none text-[#a16207] hover:underline ${open ? "h-2.5" : "text-xs"}`}
        >
          <ReplyChevrons direction={open ? "up" : "down"} />
          {open ? null : `${total} ${total === 1 ? "reply" : "replies"}`}
        </button>
      )}
      {open && total > 0 && (
        <div ref={listRef} className="ml-4 mt-0.5 border-l-2 border-amber-200 pl-2.5 sm:ml-6">
          {hasOlder && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showOlder();
              }}
              aria-label="Older replies"
              title="Older replies"
              className="mb-0.5 flex w-fit cursor-pointer items-center text-[#a16207] hover:opacity-70"
            >
              <PageArrows direction="up" />
            </button>
          )}
          {visible.map((reply, index) => {
            const previous = index > 0 ? visible[index - 1] : undefined;
            const lift = !previous || replyThread(previous, depth, replyTarget?.id) ? "" : afterReaction(previous, "mt");
            return (
            <div key={reply.id} data-comment-id={reply.id} className={lift}>
              <ReplyBubble
                comment={reply}
                author={author}
                viewer={viewer}
                roomy={roomy}
                earnedOn={earnedOn}
                forward={forward}
                onOpenProfile={onOpenProfile}
                canDelete={canDelete}
                onDelete={onDelete}
                onOpenMenu={onOpenMenu}
                onToggleReply={
                  envelope
                    ? undefined
                    : canAnswer
                      ? () => {
                          if (replyTarget?.id === reply.id) {
                            onReplyTarget(null);
                            return;
                          }
                          setOpen(true);
                          onReplyTarget({ place: "reply", username: reply.username, id: reply.id });
                        }
                      : undefined
                }
                onMessage={onOpenMessage ? () => onOpenMessage(reply.username) : undefined}
                messageIcon={envelope}
                replying={replyTarget?.id === reply.id}
                nested
              />
              {depth > 1 ? (
                <CommentReplies
                  comment={reply}
                  author={author}
                  viewer={viewer}
                  roomy={roomy}
                  earnedOn={earnedOn}
                  forward={forward}
                  onOpenProfile={onOpenProfile}
                  canDelete={canDelete}
                  onDelete={onDelete}
                  onOpenMenu={onOpenMenu}
                  onReply={onReply}
                  replyTarget={replyTarget}
                  onReplyTarget={onReplyTarget}
                  depth={depth - 1}
                  envelope
                  onOpenMessage={onOpenMessage}
                  focusId={focusId}
                />
              ) : (
                !envelope && replyTarget?.id === reply.id && composer && <div ref={composerRef} className={afterReaction(reply, "mt")}>{composer}</div>
              )}
            </div>
          );
          })}
          {hasNewer && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showNewer();
              }}
              aria-label="Newer replies"
              title="Newer replies"
              className={`${newerLift}${lastCarries ? " -mt-px" : ""} flex w-fit cursor-pointer items-center text-[#a16207] hover:opacity-70`}
            >
              <PageArrows direction="down" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CommentEntry({
  comment,
  first,
  onReply,
  replyDepth,
  onOpenMessage,
  focusId,
  replyTarget,
  onReplyTarget,
  ...bubbleProps
}: {
  comment: ReplyItem;
  first: boolean;
  onReply?: (parentId: string, text: string) => Promise<boolean | number> | boolean | number;
  replyDepth: number;
  onOpenMessage?: (username: string) => void;
  focusId?: string;
  replyTarget: { place: "parent" | "reply"; username: string; id: string } | null;
  onReplyTarget: (next: { place: "parent" | "reply"; username: string; id: string } | null) => void;
} & Omit<Parameters<typeof ReplyBubble>[0], "comment" | "onToggleReply" | "onMessage" | "replying" | "nested">) {
  const removed = removedComment(comment.content);
  const canAnswer = Boolean(onReply) && !removed && !comment.donation;
  const carries = !comment.donation && ((comment.replies?.length || 0) > 0 || (canAnswer && replyTarget?.id === comment.id));
  return (
    <div data-comment-id={comment.id} data-first-comment={first ? "" : undefined} className={`w-full min-w-0 ${carries ? "" : afterReaction(comment, "mb")}`}>
      <ReplyBubble
        comment={comment}
        {...bubbleProps}
        replying={replyTarget?.id === comment.id && replyTarget.place === "parent"}
        onToggleReply={
          canAnswer
            ? () => onReplyTarget(replyTarget?.id === comment.id && replyTarget.place === "parent" ? null : { place: "parent", username: comment.username, id: comment.id })
            : undefined
        }
        onMessage={onOpenMessage ? () => onOpenMessage(comment.username) : undefined}
      />
      <CommentReplies comment={comment} {...bubbleProps} onReply={onReply} replyTarget={replyTarget} onReplyTarget={onReplyTarget} depth={replyDepth} onOpenMessage={onOpenMessage} focusId={focusId} />
    </div>
  );
}

type DirectNote = { id: string; sender_username: string; content: string; created_at: string };

function directText(content: string): { text: string; note?: string } {
  if (content.startsWith("[CHAT]")) {
    try {
      const data = JSON.parse(content.slice("[CHAT]".length)) as { t?: string; f?: unknown[] };
      const files = Array.isArray(data.f) ? data.f.length : 0;
      return { text: String(data.t || ""), note: files ? (files === 1 ? "1 file" : `${files} files`) : undefined };
    } catch {
      return { text: "", note: "Message" };
    }
  }
  if (parseCall(content)) return { text: "", note: "Call" };
  const gift = parseGift(content);
  if (gift) return { text: "", note: gift.name };
  const trade = parsePetTradeMessage(content);
  if (trade) return { text: "", note: `Pet trade · ${petNameOnlyLabel(trade.name)}` };
  if (content.startsWith("DEEZ") || content.startsWith("[VIEW_ONCE")) return { text: "", note: "Message" };
  return { text: content };
}

export function MiniMessenger({ viewer, username, onClose }: { viewer: string; username: string; onClose: () => void }) {
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  if (!supabaseRef.current) supabaseRef.current = createClient();
  const supabase = supabaseRef.current;
  const [notes, setNotes] = useState<DirectNote[]>([]);
  const [blocked, setBlocked] = useState("");
  const [pending, setPending] = useState<{ id: string; file: File; cents: number; voice?: boolean }[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [showGifts, setShowGifts] = useState(false);
  const [showPets, setShowPets] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraNative, setCameraNative] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const voiceRecorder = useRef<MediaRecorder | null>(null);
  const voiceStream = useRef<MediaStream | null>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const cameraVideo = useRef<HTMLVideoElement | null>(null);
  const cameraRecorder = useRef<MediaRecorder | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoCaptureRef = useRef<HTMLInputElement>(null);
  const giftRef = useRef<HTMLButtonElement>(null);
  const mine = viewer.toLowerCase() === username.toLowerCase();
  const paying = !mine;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let gone = false;
    const load = async () => {
      const { data } = await supabase
        .from("messages")
        .select("id, sender_username, recipient_username, content, created_at")
        .or(`and(sender_username.eq.${viewer},recipient_username.eq.${username}),and(sender_username.eq.${username},recipient_username.eq.${viewer})`)
        .order("created_at", { ascending: false })
        .limit(40);
      if (gone) return;
      const rows = ((data || []) as DirectNote[]).slice().reverse();
      setNotes(rows);
      await supabase.from("messages").update({ is_read: true }).eq("sender_username", username).eq("recipient_username", viewer).eq("is_read", false);
    };
    setBlocked("");
    void load();
    const onNote = (payload: { new: DirectNote & { recipient_username?: string } }) => {
      const row = payload.new;
      const people = [row.sender_username, row.recipient_username].map((name) => name?.toLowerCase());
      if (!people.includes(viewer.toLowerCase()) || !people.includes(username.toLowerCase())) return;
      setNotes((current) => (current.some((item) => item.id === row.id) ? current : [...current, row]));
    };
    const stopLive = watchWhenVisible(() => {
      const channel = supabase
        .channel(`thread-dm-${viewer}-${username}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient_username=eq.${viewer}` }, onNote)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `sender_username=eq.${viewer}` }, onNote)
        .subscribe();
      return () => {
        void supabase.removeChannel(channel);
      };
    });
    return () => {
      gone = true;
      stopLive();
    };
  }, [supabase, username, viewer]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [notes]);

  useEffect(() => {
    if (!cameraOpen || cameraNative) return;
    let cancelled = false;
    setCameraReady(false);
    const start = async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err: unknown) {
        const name = err && typeof err === "object" && "name" in err ? String((err as { name?: string }).name) : "";
        if (name === "NotAllowedError" || name === "SecurityError") throw err;
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStream.current = stream;
      const video = cameraVideo.current;
      if (video) {
        video.srcObject = stream;
        void video.play().catch(() => {});
      }
      setCameraReady(true);
    };
    start().catch((err: unknown) => {
      if (cancelled) return;
      const name = err && typeof err === "object" && "name" in err ? String((err as { name?: string }).name) : "";
      setCameraError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Access to the camera was blocked. Allow the camera for this site in your browser settings, then try again."
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "No camera was found on this device."
            : name === "NotReadableError" || name === "AbortError"
              ? "The camera is being used by another app. Close that app and try again."
              : "The camera could not be started. Try again."
      );
    });
    return () => {
      cancelled = true;
      cameraStream.current?.getTracks().forEach((track) => track.stop());
      cameraStream.current = null;
    };
  }, [cameraOpen, cameraNative]);

  const queueFiles = (list: File[], voice = false) => {
    setShowAttach(false);
    const room = Math.max(0, 10 - pending.length);
    const chosen = list.slice(0, room);
    if (!chosen.length) return;
    const price = (file: File) => {
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      const video = !file.type.startsWith("audio/") && (file.type.startsWith("video/") || ["mp4", "mov", "webm", "m4v", "mkv", "avi"].includes(ext));
      const image = file.type.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"].includes(ext);
      if (voice) return 25;
      return video ? 125 : image ? 25 : 5;
    };
    setPending((current) => [
      ...current,
      ...chosen.map((file) => ({ id: `${Date.now()}-${file.name}-${Math.random().toString(36).slice(2)}`, file, cents: price(file), voice: voice || undefined })),
    ]);
  };
  const storeFile = async (file: File, voice?: boolean) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const image = file.type.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"].includes(ext);
    const video = !file.type.startsWith("audio/") && (file.type.startsWith("video/") || ["mp4", "mov", "webm", "m4v", "mkv", "avi"].includes(ext));
    let payload: Blob = image ? await compressImageFile(file, { maxSizeMB: 1.5, maxWidthOrHeight: 1920 }) : file;
    let mime = payload.type || file.type || "application/octet-stream";
    if (video && file.size > 25 * 1024 * 1024) {
      const compressed = await compressVideoFile(file, 20 * 1024 * 1024);
      if (!compressed || compressed.size > 25 * 1024 * 1024) throw new Error(`${file.name} exceeds the 25 MB limit.`);
      payload = compressed;
      mime = compressed.type || "video/webm";
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user.id) throw new Error("Sign in again to send files.");
    const path = `chat-view-once/${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
    const body = new Blob([await payload.arrayBuffer()], { type: image ? payload.type || "image/webp" : "image/webp" });
    const { error } = await supabase.storage.from("chat-files").upload(path, body, { contentType: body.type, upsert: false });
    if (error) throw error;
    return { n: file.name.replace(/[^\w.\- ]+/g, "").trim() || "file", m: mime, b: payload.size, p: path, v: voice ? 1 : undefined };
  };
  const send = async (typed: string) => {
    const text = typed.trim();
    if (!canDirectMessage(viewer, username)) {
      openSiteNotice("Message not sent", "You can only message someone else.");
      return false;
    }
    if (!text && pending.length === 0) return false;
    const [card, theirs] = await Promise.all([loadCard(supabase, viewer), loadCard(supabase, username)]);
    const stopped =
      card.blocks.some((name) => name.toLowerCase() === username.toLowerCase()) ||
      theirs.blocks.some((name) => name.toLowerCase() === viewer.toLowerCase());
    if (stopped) {
      setBlocked(theirs.blocks.some((name) => name.toLowerCase() === viewer.toLowerCase()) ? `${username} has blocked you.` : "Unblock them before sending a message.");
      return false;
    }
    const files = [];
    setBusy(true);
    try {
      for (const item of pending) files.push(await storeFile(item.file, item.voice));
    } catch (err) {
      setBusy(false);
      openSiteNotice("File not sent", err instanceof Error ? err.message : "That file could not be sent.");
      return false;
    }
    const { data, error } = await supabase.rpc("send_direct_message", {
      p_recipient: username,
      p_text: text,
      p_files: files,
      p_timestamp_str: stamp(),
    });
    setBusy(false);
    if (error) {
      if (/credit|fund/i.test(error.message)) openCreditNotice(error.message);
      else openSiteNotice("Message not sent", error.message || "Your message could not be sent. Try again.");
      return false;
    }
    setPending([]);
    setShowAttach(false);
    setShowGifts(false);
    return Number(data?.cents) || 0;
  };
  const stopVoice = () => {
    voiceStream.current?.getTracks().forEach((track) => track.stop());
    voiceStream.current = null;
    voiceRecorder.current = null;
    setVoiceRecording(false);
    setVoiceSeconds(0);
    setVoiceOpen(false);
  };
  const startVoice = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      openSiteNotice("Voice note", "This browser cannot record audio.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      openSiteNotice("Voice note", "Allow the microphone for this site, then try again.");
      return;
    }
    voiceStream.current = stream;
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const started = Date.now();
    const tick = window.setInterval(() => {
      const seconds = Math.min(300, Math.floor((Date.now() - started) / 1000));
      setVoiceSeconds(seconds);
      if (seconds >= 300 && recorder.state === "recording") recorder.stop();
    }, 250);
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      window.clearInterval(tick);
      stream.getTracks().forEach((track) => track.stop());
      setVoiceRecording(false);
      setVoiceSeconds(0);
      setVoiceOpen(false);
      if (!chunks.length) return;
      const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
      const ext = type === "audio/mp4" ? "m4a" : "webm";
      queueFiles([new File([new Blob(chunks, { type })], `Voice note.${ext}`, { type })], true);
    };
    voiceRecorder.current = recorder;
    recorder.start();
    setVoiceRecording(true);
  };
  const closeCamera = () => {
    const recorder = cameraRecorder.current;
    cameraRecorder.current = null;
    if (recorder && recorder.state === "recording") recorder.stop();
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    cameraStream.current = null;
    setRecording(false);
    setCameraReady(false);
    setCameraOpen(false);
  };
  const openCamera = () => {
    setShowAttach(false);
    setCameraError("");
    setCameraNative(window.matchMedia("(pointer: coarse)").matches || !navigator.mediaDevices?.getUserMedia);
    setCameraOpen(true);
  };
  const takeCameraPhoto = () => {
    const video = cameraVideo.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      queueFiles([new File([blob], `Photo-${Date.now()}.jpg`, { type: "image/jpeg" })]);
      closeCamera();
    }, "image/jpeg", 0.92);
  };
  const toggleCameraRecord = () => {
    if (recording) {
      cameraRecorder.current?.stop();
      return;
    }
    const stream = cameraStream.current;
    if (!stream) return;
    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const autoStop = window.setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 180000);
    recorder.onstop = () => {
      window.clearTimeout(autoStop);
      const type = (mimeType || "video/webm").split(";")[0];
      const ext = type === "video/mp4" ? "mp4" : "webm";
      queueFiles([new File([new Blob(chunks, { type })], `Video-${Date.now()}.${ext}`, { type })]);
      cameraStream.current?.getTracks().forEach((track) => track.stop());
      cameraStream.current = null;
      cameraRecorder.current = null;
      setRecording(false);
      setCameraOpen(false);
    };
    cameraRecorder.current = recorder;
    recorder.start();
    setRecording(true);
  };
  const sendGift = async (gift: { id: string; name: string; cents: number }) => {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("send_gift", { p_recipient: username, p_gift_id: gift.id, p_timestamp_str: stamp() });
    setBusy(false);
    if (error) {
      if (/credit/i.test(error.message)) openCreditNotice(error.message);
      else openSiteNotice("Gift not sent", error.message);
      return;
    }
    window.dispatchEvent(new CustomEvent("deez-paid"));
    playMoneySound(Number(data?.cents) || gift.cents, "debit");
    pushAlert(supabase, username, `${viewer} sent ${gift.name}`, viewer);
    setShowGifts(false);
  };

  const allowed = canDirectMessage(viewer, username);
  useEffect(() => {
    if (!allowed) onClose();
  }, [allowed, onClose]);
  if (!allowed) return null;

  return createPortal(
    <div
      className="fixed bottom-0 right-3 z-[560] flex w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-t-xl border border-b-0 border-gray-300 bg-white shadow-2xl"
      style={{ height: "min(24rem, 100dvh)" }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 bg-brand px-3 py-2">
        <MessagesIcon className="h-4 w-4 shrink-0 text-gray-900" />
        <div className="min-w-0 flex-1">
          <PersonName username={username} mid />
        </div>
        <button type="button" aria-label="Close message" onClick={onClose} className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-gray-900 hover:bg-brand-hover">
          ×
        </button>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-gray-50 px-3 py-3">
        {notes.length === 0 && <p className="text-center text-xs font-semibold text-gray-400">No messages yet.</p>}
        {notes.map((note) => {
          const sent = note.sender_username.toLowerCase() === viewer.toLowerCase();
          const trade = parsePetTradeMessage(note.content);
          const body = directText(note.content);
          return (
            <div key={note.id} className={`flex w-full min-w-0 ${sent ? "justify-end" : "justify-start"}`}>
              {trade ? (
                <div className="min-w-0 max-w-[85%]">
                  <PetTradeCard
                    tradeId={trade.id}
                    viewer={viewer}
                    sender={note.sender_username}
                    recipient={sent ? username : viewer}
                    fallbackName={trade.name}
                    fallbackCents={trade.cents}
                    fallbackPetNo={trade.pet_no}
                    fallbackVariation={trade.variation}
                  />
                  <p className="mt-1 font-mono text-[10px] leading-none text-gray-400">{postedStamp(note.created_at)}</p>
                </div>
              ) : (
              <div className={`min-w-0 max-w-[85%] overflow-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-3 py-1.5 text-xs ${sent ? "rounded-br-sm bg-amber-100 text-gray-900" : "rounded-bl-sm border border-gray-200 bg-white text-gray-900"}`}>
                {body.text && <ChatText text={body.text} emojiClassName="h-4 w-4" />}
                {body.note && <p className={`italic text-gray-500 ${body.text ? "mt-1" : ""}`}>{body.note}</p>}
                <p className="mt-1 font-mono text-[10px] leading-none text-gray-400">{postedStamp(note.created_at)}</p>
              </div>
              )}
            </div>
          );
        })}
      </div>
      {(showAttach || showGifts) && (
        <button type="button" aria-label="Close menu" className="absolute inset-0 z-10 cursor-default" onClick={() => { setShowAttach(false); setShowGifts(false); }} />
      )}
      <div className="relative z-20 shrink-0 border-t border-gray-200 p-2">
        {showGifts && (
          <GiftPicker
            hideOverlay
            busy={busy}
            className="absolute bottom-full right-0 z-30 mb-1 w-[min(100%,22rem)]"
            onPick={(gift) => void sendGift(gift)}
            onClose={() => setShowGifts(false)}
          />
        )}
        {showAttach && (
          <div className="absolute bottom-full right-11 z-30 mb-1 flex w-8 flex-col divide-y divide-brand-deep overflow-hidden rounded-md border border-gray-300 bg-brand shadow-lg">
            <button type="button" title="Camera" aria-label="Camera" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 hover:bg-brand-hover" onClick={openCamera}>
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.6-2.5h7.2L17.2 7h2.3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z" /><circle cx="12" cy="13" r="3.5" /></svg>
            </button>
            <button type="button" title="Voice note" aria-label="Voice note" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 hover:bg-brand-hover" onClick={() => { setShowAttach(false); setVoiceOpen(true); }}>
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" /></svg>
            </button>
            <button type="button" title="Video" aria-label="Video" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 hover:bg-brand-hover" onClick={() => { setShowAttach(false); videoRef.current?.click(); }}>
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="2" /><path d="m15 10.5 6-3.5v10l-6-3.5" /></svg>
            </button>
            <button type="button" title="Photo" aria-label="Photo" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 hover:bg-brand-hover" onClick={() => { setShowAttach(false); imageRef.current?.click(); }}>
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5-9 9" /></svg>
            </button>
            <button type="button" title="File" aria-label="File" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 hover:bg-brand-hover" onClick={() => { setShowAttach(false); fileRef.current?.click(); }}>
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>
            </button>
          </div>
        )}
        {blocked && <p className="mb-2 text-xs font-semibold text-scarlet">{blocked}</p>}
        <input ref={imageRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={videoRef} type="file" accept="video/*" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={videoCaptureRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <QuietReply
          key={username}
          onSubmit={send}
          paying={paying}
          fileCents={paying ? pending.reduce((sum, item) => sum + item.cents, 0) : 0}
          allowEmpty={pending.length > 0 && !busy}
          placeholder="Write a message"
          head={pending.length > 0 ? (
            <div className="space-y-1 px-2 pt-1">
              {pending.map((item) => (
                <div key={item.id} className="flex items-center gap-1 rounded bg-white px-2 py-1 text-[10px] font-bold text-gray-900">
                  <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
                  {paying && <span className="font-mono text-scarlet">-{formatCredit(item.cents)}</span>}
                  <button type="button" aria-label={`Remove ${item.file.name}`} className="cursor-pointer text-gray-500" onClick={() => setPending((current) => current.filter((entry) => entry.id !== item.id))}>×</button>
                </div>
              ))}
            </div>
          ) : null}
          tools={
            <div className="flex shrink-0 items-center self-center rounded-md border border-gray-300 bg-brand shadow-inner">
              <button type="button" title="Attach a file. It is deleted after it is opened." aria-label="Attach a file" disabled={busy} onClick={() => { setShowAttach((open) => !open); setShowGifts(false); }} className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-l-[5px] border-r border-brand-deep text-gray-900 hover:bg-brand-hover ${showAttach ? "bg-brand-hover" : ""}`}>
                <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m20.5 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" /></svg>
              </button>
              <button ref={giftRef} type="button" title="Send a gift" aria-label="Send a gift" disabled={busy} onClick={() => { setShowGifts((open) => !open); setShowAttach(false); setShowPets(false); }} className={`flex h-8 w-8 cursor-pointer items-center justify-center border-r border-brand-deep text-gray-900 hover:bg-brand-hover ${showGifts ? "bg-brand-hover" : ""}`}>
                <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8Zm0 0h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8Z" /></svg>
              </button>
              <button type="button" title="Trade a pet" aria-label="Trade a pet" disabled={busy || mine} onClick={() => { setShowPets(true); setShowGifts(false); setShowAttach(false); }} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-r-[5px] text-gray-900 hover:bg-brand-hover disabled:opacity-50">
                <PetTradeHandIcon className="h-[58%] w-[58%]" />
              </button>
            </div>
          }
        />
      </div>
      {showPets && viewer && (
        <PetTradeDialog viewer={viewer} recipient={username} onClose={() => setShowPets(false)} />
      )}
      {cameraOpen && (
        <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base">Camera</h3>
              <button type="button" onClick={closeCamera} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-4">
              {cameraNative ? (
                <p className="text-xs text-gray-700">Your phone camera opens. Take a photo or record a video up to 3 minutes.</p>
              ) : cameraError ? (
                <p className="rounded-lg bg-scarlet-50 p-3 text-xs font-medium text-scarlet-dark">{cameraError}</p>
              ) : (
                <div className="relative">
                  <video ref={cameraVideo} autoPlay muted playsInline className="aspect-video w-full rounded-lg bg-black object-cover" />
                  {!cameraReady && <p className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">Starting camera... allow access if asked.</p>}
                  {recording && <span className="absolute left-2 top-2 rounded bg-scarlet px-1.5 py-0.5 text-[10px] font-black text-white">● REC</span>}
                </div>
              )}
              <p className="text-[11px] text-gray-600">Sending a photo costs $0.25 and a video $1.25, charged when you press Send. They pay $0.50 for a photo or $2.50 for a video to open it once.</p>
              {cameraNative || cameraError ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => { (cameraNative ? photoRef : imageRef).current?.click(); closeCamera(); }} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900">{cameraNative ? "Take photo" : "Choose photo"}</button>
                  <button type="button" onClick={() => { (cameraNative ? videoCaptureRef : videoRef).current?.click(); closeCamera(); }} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-bold text-gray-800">{cameraNative ? "Record video" : "Choose video"}</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button type="button" onClick={takeCameraPhoto} disabled={recording || !cameraReady} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 disabled:opacity-40">Take photo</button>
                  <button type="button" onClick={toggleCameraRecord} disabled={!cameraReady} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-bold text-gray-800 disabled:opacity-40">{recording ? "Stop video" : "Record video"}</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {voiceOpen && (
        <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base">Voice note</h3>
              <button type="button" onClick={stopVoice} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-4 text-center">
              <p className="font-mono text-2xl font-black text-gray-900">{Math.floor(voiceSeconds / 60)}:{String(voiceSeconds % 60).padStart(2, "0")}<span className="text-sm font-bold text-gray-400"> / 5:00</span></p>
              <p className="text-[11px] text-gray-600">Sending a voice note costs $0.25. They pay $0.50 to hear it once.</p>
              {voiceRecording ? (
                <button type="button" onClick={() => voiceRecorder.current?.stop()} className="w-full cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white">Stop and add to message</button>
              ) : (
                <button type="button" onClick={() => void startVoice()} className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900">Start recording</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

function flattenReplies(items: ReplyItem[]): ReplyItem[] {
  return items.flatMap((item) => [item, ...flattenReplies(item.replies || [])]);
}

export function ReplyList({
  comments,
  author,
  viewer,
  onReact,
  canDelete,
  onDelete,
  forward,
  roomy = false,
  earnedOn,
  onOpenProfile,
  onReply,
  replyDepth = 1,
  focusId,
  onReplyingChange,
}: {
  comments: ReplyItem[];
  author: string;
  authorTheme?: string | null;
  viewer: string;
  onReact: (commentId: string, emoji: string) => void;
  canDelete?: (comment: ReplyItem) => boolean;
  onDelete?: (commentId: string) => void;
  forward?: ItemForward;
  roomy?: boolean;
  earnedOn?: { kind: ForwardKind; id: string };
  onOpenProfile?: () => void;
  onReply?: (parentId: string, text: string) => Promise<boolean | number> | boolean | number;
  replyDepth?: number;
  focusId?: string;
  onReplyingChange?: (open: boolean) => void;
}) {
  const ordered = [...comments].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [messageTo, setMessageTo] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<{ place: "parent" | "reply"; username: string; id: string } | null>(null);
  const reportReplying = useRef(onReplyingChange);
  reportReplying.current = onReplyingChange;
  useEffect(() => {
    reportReplying.current?.(Boolean(replyTarget));
    return () => reportReplying.current?.(false);
  }, [replyTarget]);
  useEffect(() => {
    if (!replyTarget) return;
    if (!flattenReplies(comments).some((item) => item.id === replyTarget.id)) setReplyTarget(null);
  }, [comments, replyTarget]);
  const openMenu = (id: string, event: { clientX: number; clientY: number; target: EventTarget | null; stopPropagation: () => void }) => {
    const target = event.target as HTMLElement | null;
    if (takeReactionClickBlock() || target?.closest("button, a, [data-overlay]")) return;
    event.stopPropagation();
    setMenu((current) => (current?.id === id ? null : { id, x: event.clientX, y: event.clientY }));
  };
  useEffect(() => {
    if (!menu) return;
    const openedAt = Date.now();
    const dismiss = () => {
      if (Date.now() - openedAt < 300) return;
      setMenu(null);
    };
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("wheel", dismiss, { passive: true });
    window.addEventListener("touchmove", dismiss, { passive: true });
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("wheel", dismiss);
      window.removeEventListener("touchmove", dismiss);
    };
  }, [menu]);
  const chosen = menu ? flattenReplies(ordered).find((comment) => comment.id === menu.id) : null;
  const bubbleProps = {
    author,
    viewer,
    roomy,
    earnedOn,
    forward,
    onOpenProfile,
    canDelete,
    onDelete,
    onOpenMenu: openMenu,
  };
  return (
    <div>
      {ordered.map((comment, index) => (
        <CommentEntry
          key={comment.id}
          comment={comment}
          first={index === 0}
          onReply={onReply}
          replyDepth={replyDepth}
          onOpenMessage={viewer ? (name) => { if (canDirectMessage(viewer, name)) setMessageTo(name); } : undefined}
          focusId={focusId}
          replyTarget={replyTarget}
          onReplyTarget={setReplyTarget}
          {...bubbleProps}
        />
      ))}
      {menu && chosen && createPortal(
        <>
          <div
            className="fixed inset-0 z-[510]"
            onClick={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenu(null);
            }}
          />
          <div
            style={{
              position: "fixed",
              top: `${Math.max(20, menu.y - 50)}px`,
              left: `${Math.max(8, Math.min(window.innerWidth - 360, menu.x - 140))}px`,
            }}
            className="z-[520] flex max-w-[calc(100vw-1rem)] items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-1.5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenu(null);
            }}
          >
            {SITE_REACTION_EMOJIS.map((emoji) => {
              const on = sameReaction(chosen.userReaction, emoji);
              return (
                <button
                  key={emoji}
                  type="button"
                  title={emoji}
                  aria-pressed={on}
                  onClick={() => {
                    onReact(chosen.id, emoji);
                    setMenu(null);
                  }}
                  className={`cursor-pointer rounded-full px-1 transition-transform hover:scale-125 ${on ? "scale-110 bg-money-50 outline outline-1 outline-offset-1 outline-money-200" : ""}`}
                >
                  <Emoji emoji={emoji} className="h-6 w-6" animated />
                </button>
              );
            })}
          </div>
        </>,
        document.body
      )}
      {messageTo && viewer && (
        <MiniMessenger viewer={viewer} username={messageTo} onClose={() => setMessageTo(null)} />
      )}
    </div>
  );
}

export function ReplyComposer({
  value,
  onChange,
  onSubmit,
  paying,
  placeholder = "Write a comment",
  fileCents = 0,
  allowEmpty = false,
  tools,
  head,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => Promise<boolean | number> | boolean | number;
  paying: boolean;
  placeholder?: string;
  fileCents?: number;
  allowEmpty?: boolean;
  tools?: ReactNode;
  head?: ReactNode;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const autoEmojiRef = useRef<{ img: HTMLElement; token: string } | null>(null);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiBox, setEmojiBox] = useState<{ left: number; top: number } | null>(null);
  const [loss, setLoss] = useState<{ id: number; text: string; left: number; top: number } | null>(null);
  const cents = paying ? messageTextCents(value.trim()) + fileCents : 0;
  const ready = Boolean(value.trim()) || allowEmpty;
  const router = useRouter();
  const linkMentions = (field: HTMLElement) => {
    applyComposerLinks(field);
    field.querySelectorAll<HTMLElement>("[data-kind='reply']").forEach((node) => {
      if (node.dataset.profileLink === "1") return;
      node.dataset.profileLink = "1";
      node.classList.add("cursor-pointer");
      node.addEventListener("click", (event) => {
        const username = (node.dataset.label || "").replace(/^\u2060?@/, "");
        if (!/^[A-Za-z0-9]+$/.test(username)) return;
        event.preventDefault();
        event.stopPropagation();
        router.push(`/user/${encodeURIComponent(username)}`);
        pinPageTop();
      });
    });
  };

  useEffect(() => {
    const field = fieldRef.current;
    if (!field || readComposer(field) === value) return;
    renderComposer(field, value);
    linkMentions(field);
    field.focus({ preventScroll: true });
    placeCaretAtEnd(field);
  }, [value]);

  useEffect(() => {
    if (!emojiOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (emojiRef.current?.contains(target) || pickerRef.current?.contains(target)) return;
      setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [emojiOpen]);

  const publishField = (field: HTMLElement) => {
    const text = readComposer(field);
    if (messageChars(text) <= MESSAGE_CHAR_LIMIT) {
      onChange(text);
      return;
    }
    renderComposer(field, clipChars(text, MESSAGE_CHAR_LIMIT));
    linkMentions(field);
    placeCaretAtEnd(field);
    onChange(readComposer(field));
  };

  const insertEmoji = (emoji: string) => {
    const field = fieldRef.current;
    if (!field) return;
    if (messageChars(emoji) > charsLeft(field)) return;
    field.focus();
    insertComposerEmoji(field, emoji);
    publishField(field);
  };

  return (
    <>
      <form
        onClick={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!ready || sending) return;
          const quote = cents;
          setSending(true);
          let charged = 0;
          try {
            const outcome = await onSubmit();
            if (outcome === false) return;
            charged = typeof outcome === "number" ? outcome : quote;
          } finally {
            setSending(false);
          }
          if (charged <= 0) return;
          playMoneySound(charged, "debit");
          const rect = buttonRef.current?.getBoundingClientRect();
          if (rect) {
            const id = Date.now();
            setLoss({ id, text: `-${formatCredit(charged)}`, left: rect.left + rect.width / 2, top: rect.top });
            window.setTimeout(() => setLoss((current) => (current?.id === id ? null : current)), 1900);
          }
          window.dispatchEvent(new CustomEvent("deez-paid"));
        }}
        className="flex w-full min-w-0 items-end gap-1"
      >
        <div className="flex max-h-24 min-h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
          <div className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
          {head}
          {!value && (
            <span className="pointer-events-none absolute left-3 top-1 text-base font-medium leading-6 text-gray-400">{placeholder}</span>
          )}
          <div
            ref={fieldRef}
            contentEditable
            role="textbox"
            aria-multiline="true"
            aria-label={placeholder}
            spellCheck={false}
            suppressContentEditableWarning
            onBeforeInput={(event) => {
              const native = event.nativeEvent as InputEvent;
              const type = native.inputType || "";
              if (native.isComposing || type === "insertCompositionText" || type === "insertFromPaste" || type === "insertFromDrop") return;
              if (!type.startsWith("insert")) return;
              const field = event.currentTarget;
              const adding = type === "insertLineBreak" || type === "insertParagraph" ? "\n" : native.data || "";
              if (!adding) return;
              const room = charsLeft(field);
              if (messageChars(adding) <= room) return;
              event.preventDefault();
              const fit = clipChars(adding, room);
              if (!fit) return;
              const selection = window.getSelection();
              if (!selection || !selection.rangeCount) return;
              const range = selection.getRangeAt(0);
              range.deleteContents();
              const node = document.createTextNode(fit);
              range.insertNode(node);
              range.setStartAfter(node);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
              imagifyComposerEmojis(field);
              linkMentions(field);
              publishField(field);
            }}
            onInput={(event) => {
              const native = event.nativeEvent as InputEvent;
              if (native.isComposing) return;
              imagifyComposerEmojis(event.currentTarget);
              autoEmojiRef.current = native.inputType?.startsWith("insert") ? applyComposerEmoticon(event.currentTarget) : null;
              linkMentions(event.currentTarget);
              publishField(event.currentTarget);
            }}
            onCompositionEnd={(event) => {
              imagifyComposerEmojis(event.currentTarget);
              autoEmojiRef.current = applyComposerEmoticon(event.currentTarget);
              linkMentions(event.currentTarget);
              publishField(event.currentTarget);
            }}
            onPaste={(event) => {
              event.preventDefault();
              const field = event.currentTarget;
              const room = charsLeft(field);
              const pasted = clipChars(event.clipboardData.getData("text/plain"), room);
              if (!pasted) return;
              const selection = window.getSelection();
              if (!selection || !selection.rangeCount) return;
              const range = selection.getRangeAt(0);
              range.deleteContents();
              const node = document.createTextNode(pasted);
              range.insertNode(node);
              range.setStartAfter(node);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
              imagifyComposerEmojis(field);
              autoEmojiRef.current = applyComposerEmoticon(field);
              linkMentions(field);
              publishField(field);
            }}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && backspaceComposerChip(event.currentTarget)) {
                event.preventDefault();
                publishField(event.currentTarget);
                return;
              }
              if (event.key === "Backspace" && autoEmojiRef.current) {
                const made = autoEmojiRef.current;
                autoEmojiRef.current = null;
                if (revertComposerEmoticon(event.currentTarget, made)) {
                  event.preventDefault();
                  onChange(readComposer(event.currentTarget));
                  return;
                }
              }
              const touchKeyboard = window.matchMedia("(pointer: coarse)").matches;
              const composing = event.nativeEvent.isComposing || event.keyCode === 229;
              if (event.key === "Enter" && !event.shiftKey && !touchKeyboard && !composing) {
                event.preventDefault();
                event.currentTarget.closest("form")?.requestSubmit();
              }
            }}
            style={{ caretColor: "#171717" }}
            className="box-border min-h-8 w-full cursor-text whitespace-pre-wrap break-words bg-transparent px-3 py-1 text-base font-medium leading-6 text-gray-900 focus:outline-none"
          />
          </div>
          {cents > 0 && (
            <span className="flex h-8 shrink-0 items-center self-end pl-1 pr-2 font-mono text-[11px] font-bold leading-none text-scarlet">
              -{formatCredit(cents)}
            </span>
          )}
        <button
          ref={buttonRef}
          type="submit"
          disabled={!ready || sending}
          aria-label="Comment"
          title="Comment"
          className="flex min-h-8 shrink-0 cursor-pointer items-center justify-center self-stretch bg-brand px-2.5 text-gray-900 transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" aria-hidden="true">
            <path d="M3.4 20.4 21.85 12.5a.55.55 0 0 0 0-1L3.4 3.6a.55.55 0 0 0-.77.6L4.2 10.6l9.3 1.4-9.3 1.4-1.57 6.4a.55.55 0 0 0 .77.6Z" />
          </svg>
        </button>
        </div>
        <button
          ref={emojiRef}
          type="button"
          title="Insert emoji"
          aria-label="Insert emoji"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            const rect = emojiRef.current?.getBoundingClientRect();
            if (rect) setEmojiBox({ left: Math.max(8, rect.right - 256), top: rect.top - 8 });
            setEmojiOpen((open) => !open);
          }}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center self-center rounded-md border border-gray-300 bg-brand text-gray-900 shadow-inner hover:bg-brand-hover"
        >
          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" />
            <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
            <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
          </svg>
        </button>
        {tools}
      </form>
      {emojiOpen && emojiBox &&
        createPortal(
          <div
            ref={pickerRef}
            className="fixed z-[560] grid max-h-56 w-64 grid-cols-8 gap-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-xl"
            style={{ left: emojiBox.left, top: emojiBox.top, transform: "translateY(-100%)" }}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {CHAT_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded hover:bg-gray-100"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertEmoji(emoji)}
              >
                <Emoji emoji={emoji} className="h-5 w-5" animated={false} />
              </button>
            ))}
          </div>,
          document.body
        )}
      {loss &&
        createPortal(
          <span
            className="chat-debit-float text-outline-white pointer-events-none fixed z-[560] whitespace-nowrap font-mono text-sm font-black text-scarlet"
            style={{ left: loss.left, top: loss.top }}
          >
            {loss.text}
          </span>,
          document.body
        )}
    </>
  );
}

/** Keeps each keystroke inside the composer, so the page around it does not redraw on every letter. */
export function QuietReply({
  paying,
  onSubmit,
  onActivity,
  placeholder = "Write a comment",
  fileCents = 0,
  allowEmpty = false,
  tools,
  head,
}: {
  paying: boolean;
  onSubmit: (text: string) => Promise<boolean | number> | boolean | number;
  onActivity?: () => void;
  placeholder?: string;
  fileCents?: number;
  allowEmpty?: boolean;
  tools?: ReactNode;
  head?: ReactNode;
}) {
  const [value, setValue] = useState("");
  const moved = useRef(false);
  return (
    <ReplyComposer
      value={value}
      paying={paying}
      placeholder={placeholder}
      fileCents={fileCents}
      allowEmpty={allowEmpty}
      tools={tools}
      head={head}
      onChange={(next) => {
        setValue(next);
        if (!moved.current && next.trim()) {
          moved.current = true;
          onActivity?.();
        }
      }}
      onSubmit={async () => {
        const text = value.trim();
        if (!text && !allowEmpty) return false;
        const result = await onSubmit(text);
        if (result !== false) {
          setValue("");
          moved.current = false;
        }
        return result;
      }}
    />
  );
}
