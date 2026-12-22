"use client";

import { Emoji } from "@/components/Emoji";

/** Renders a gift mark: emoji, or an image path (e.g. perfume bottle SVG). */
export default function GiftMark({
  mark,
  className = "",
  animated = true,
  alt = "",
}: {
  mark: string;
  className?: string;
  animated?: boolean;
  alt?: string;
}) {
  if (mark.startsWith("/") || mark.startsWith("http")) {
    return <img src={mark} alt={alt || ""} className={`object-contain ${className}`} draggable={false} />;
  }
  return <Emoji emoji={mark} className={className} animated={animated} />;
}
