"use client";

import { Emoji } from "@/components/Emoji";
import { reactionEmoji, SITE_REACTIONS } from "@/lib/reactions";

type Like = { username: string; reaction_type: string };

export default function MessageReactions({
  likes,
  username,
  onSelect,
  align = "start",
  fit = false,
  compact = false,
  locked = false,
  icons = "small",
}: {
  likes: Like[];
  username: string;
  onSelect: (emoji: string) => void;
  align?: "start" | "end";
  fit?: boolean;
  compact?: boolean;
  locked?: boolean;
  icons?: "small" | "card" | "open" | "gallery";
}) {
  const counts = new Map<string, number>();
  for (const like of likes) {
    const emoji = reactionEmoji(like.reaction_type);
    if (!emoji) continue;
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
  }
  const mine = reactionEmoji(
    likes.find((like) => like.username.toLowerCase() === username.toLowerCase())?.reaction_type
  );
  const extras = [...counts.keys()].filter((emoji) => !SITE_REACTIONS.some((item) => item.emoji === emoji));
  const card = icons === "card";

  return (
    <div
      className={
        card
          ? "flex w-full min-w-0 flex-nowrap items-center"
          : `min-w-0 max-w-full items-center ${
              locked
                ? "pointer-events-none flex w-full flex-nowrap items-center gap-0"
                : compact
                  ? "flex w-full flex-nowrap items-center justify-start gap-0.5"
                  : `flex flex-nowrap items-center ${fit ? "inline-flex w-fit gap-1" : "w-full"}`
            } ${align === "end" ? "justify-end" : ""}`
      }
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {[...SITE_REACTIONS.map((item) => item.emoji), ...extras].map((emoji) => {
        const count = counts.get(emoji) || 0;
        const active = mine === emoji;
        const label = SITE_REACTIONS.find((item) => item.emoji === emoji)?.label || "Reaction";
        return (
          <button
            key={emoji}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSelect(emoji);
            }}
            title={label}
            aria-label={label}
            aria-pressed={active}
            tabIndex={locked ? -1 : undefined}
            className={`flex min-w-0 items-center justify-center ${
              card
                ? "basis-0 flex-1 cursor-pointer touch-manipulation gap-px overflow-hidden px-px"
                : `px-px ${locked ? "flex-1 gap-0" : "cursor-pointer touch-manipulation gap-0.5 shrink-0"} ${fit || compact ? "" : "flex-1"}`
            } ${count > 0 ? "opacity-100" : "opacity-40 grayscale"} ${!locked ? "hover:grayscale-0 hover:opacity-90" : ""} ${active ? "opacity-100 grayscale-0" : ""}`}
          >
            <Emoji
              emoji={emoji}
              className={
                card
                  ? "h-3.5 w-3.5 min-h-0 min-w-0 max-w-full shrink"
                  : `${icons === "gallery" ? "h-6 w-6" : icons === "open" ? "h-5 w-5" : locked || compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5"} shrink-0`
              }
            />
            <span className={`font-bold ${card ? "min-w-0 shrink truncate leading-none" : ""} ${icons === "gallery" ? "text-sm" : icons === "open" ? "text-xs" : icons === "card" ? "text-[10px]" : locked || compact ? "text-[8px] leading-none" : "text-[9px]"} ${count > 0 ? "text-gray-700" : "text-gray-400"}`}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
