/** Count badge styled like the unread Messages badge. */
export function PetBadge({ count, className = "" }: { count: number; className?: string }) {
  if (count < 1) return null;
  return (
    <span className={`inline-flex h-4 min-w-4 shrink-0 animate-pulse items-center justify-center rounded-full bg-scarlet px-1 text-[9px] font-bold leading-none text-white shadow-xs ${className}`}>
      {count}
    </span>
  );
}
