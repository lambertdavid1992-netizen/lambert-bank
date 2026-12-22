"use client";

import { useEffect, useSyncExternalStore, type MouseEvent, type PointerEvent, type TouchEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EmojiText } from "@/components/Emoji";
import type { ForwardKind } from "@/lib/forwardLink";
import { AdminBadge } from "@/components/AdminBadge";
import { closeOpenActionMenu, controlClickClaimed, pinPageTop, pressControlAction } from "@/lib/clickGuard";
import { openPayDialog } from "@/components/PaySomeone";
import { typedLinkClass } from "@/lib/webLinks";

// An @username, not an email. A dot after the name (as in @gmail.com) keeps it an email.
const mentionPattern = /(?<![a-zA-Z0-9@._%+-])(\u2060)?@([a-zA-Z0-9]+)(?!\.[a-zA-Z0-9])/g;

// Lower-cased payment ID -> exact payment ID, or null when no such account exists. Shared by every chat on the page.
const known = new Map<string, string | null>();
const queued = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let flushTimer: number | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function flush() {
  flushTimer = undefined;
  const batch = [...queued].slice(0, 50);
  batch.forEach((id) => queued.delete(id));
  if (!batch.length) return;
  const { data, error } = await createClient()
    .from("profiles")
    .select("username")
    .or(batch.map((id) => `username.ilike.${id}`).join(","));
  if (error) {
    batch.forEach((id) => known.delete(id));
    return;
  }
  batch.forEach((id) => known.set(id, null));
  (data || []).forEach((row: { username: string }) => known.set(row.username.toLowerCase(), row.username));
  version++;
  listeners.forEach((listener) => listener());
  if (queued.size) flushTimer = window.setTimeout(flush, 0);
}

function lookUp(ids: string[]) {
  let added = false;
  for (const id of ids) {
    if (known.has(id)) continue;
    known.set(id, null);
    queued.add(id);
    added = true;
  }
  if (added && flushTimer === undefined) flushTimer = window.setTimeout(flush, 30);
}

// Chat message text. @Username opens Pay with that payment ID already filled in. Emails and websites are links too.
export default function ChatText({
  text,
  emojiClassName,
  animated = true,
  linkClassName = typedLinkClass,
}: {
  text: string;
  emojiClassName?: string;
  animated?: boolean;
  linkClassName?: string;
  donateAuthor?: { username: string; kind: ForwardKind; targetId: string };
  profileAuthor?: string;
  mentionTo?: "profile";
  passive?: boolean;
}) {
  const router = useRouter();
  useSyncExternalStore(subscribe, () => version, () => 0);
  const ids = [...text.matchAll(mentionPattern)].map((match) => match[2].toLowerCase());
  const idKey = ids.join(",");

  useEffect(() => {
    if (idKey) lookUp(idKey.split(","));
  }, [idKey]);

  if (!ids.length) return <EmojiText text={text} emojiClassName={emojiClassName} animated={animated} linkClassName={linkClassName} />;

  const pieces: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(mentionPattern)) {
    const start = match.index ?? 0;
    const reply = Boolean(match[1]);
    const paymentId = known.get(match[2].toLowerCase()) || match[2];
    const profileHref = `/user/${encodeURIComponent(paymentId)}`;
    const openMention = () => {
      if (reply) {
        router.push(profileHref);
        pinPageTop();
        return;
      }
      openPayDialog(paymentId);
    };
    if (start > last) pieces.push(<EmojiText key={`t${last}`} text={text.slice(last, start)} emojiClassName={emojiClassName} animated={animated} linkClassName={linkClassName} />);
    const mentionProps = {
      "data-chat-action": "1",
      onPointerDown: (event: PointerEvent) => {
        event.stopPropagation();
        pressControlAction(openMention);
      },
      onTouchStart: (event: TouchEvent) => event.stopPropagation(),
      onClick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (controlClickClaimed()) return;
        closeOpenActionMenu();
        openMention();
      },
      title: reply ? `@${paymentId}` : `Pay @${paymentId}`,
      className: reply ? `inline max-w-full cursor-pointer break-words [overflow-wrap:anywhere] ${linkClassName}` : "inline-flex max-w-full cursor-pointer items-center gap-0.5 align-middle [overflow-wrap:anywhere]",
    };
    const name = (
      <>
        @{paymentId}
        <AdminBadge username={paymentId} />
      </>
    );
    pieces.push(
      reply ? (
        <Link key={`m${start}`} href={profileHref} {...mentionProps}>
          {name}
        </Link>
      ) : (
        <button key={`m${start}`} type="button" {...mentionProps}>
          <span aria-hidden="true" className="inline-flex h-[1.15em] w-[1.15em] shrink-0 items-center justify-center rounded-full border border-gray-300 bg-brand align-[-0.12em] text-[0.7em] font-bold leading-none text-gray-900 shadow-inner">⇄</span>
          <span className={linkClassName}>{name}</span>
        </button>
      )
    );
    last = start + match[0].length;
  }
  if (last < text.length) pieces.push(<EmojiText key={`t${last}`} text={text.slice(last)} emojiClassName={emojiClassName} animated={animated} linkClassName={linkClassName} />);
  return <>{pieces}</>;
}
