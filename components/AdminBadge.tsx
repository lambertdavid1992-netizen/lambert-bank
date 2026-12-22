"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { closeOpenActionMenu, controlClickClaimed, pinPageTop, pressControlAction } from "@/lib/clickGuard";

export const ADMIN_USERNAME = "KingDavid";

/** Same outline crown as the admin capital injection row in transaction history. */
export const ADMIN_CROWN_PATH = "M3 18h18M4 18V11l4 3 4-6 4 6 4-3v7";

export function AdminCrownIcon({ className = "block h-full w-full" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={ADMIN_CROWN_PATH} />
    </svg>
  );
}

export function isAdminUsername(username: string | null | undefined) {
  return (username || "").trim().replace(/^@/, "").toLowerCase() === ADMIN_USERNAME.toLowerCase();
}

// Plain-text handle for notices, alerts and tooltips (no emoji — crown is only via AdminBadge/Handle).
export function atName(username: string | null | undefined) {
  const name = (username || "").replace(/^@/, "");
  return `@${name}`;
}

export function AdminBadge({ username, className = "" }: { username: string | null | undefined; className?: string }) {
  if (!isAdminUsername(username)) return null;
  return (
    <span
      title="Administrator"
      role="img"
      aria-label="Administrator"
      // Isolate from parent mono/tracking so the crown matches banner + messages everywhere.
      className={`ml-[0.2em] inline-flex h-[1.05em] w-[1.05em] shrink-0 items-center justify-center align-[-0.12em] font-sans font-normal tracking-normal not-italic ${className}`}
    >
      <AdminCrownIcon />
    </span>
  );
}

// "@username", with the shared admin crown after it.
export default function Handle({
  name,
  at = true,
  link = false,
}: {
  name: string | null | undefined;
  at?: boolean;
  link?: boolean;
}) {
  const router = useRouter();
  const clean = (name || "").replace(/^@/, "");
  const body = (
    <>
      {at ? "@" : ""}
      {clean}
      <AdminBadge username={clean} />
    </>
  );
  if (!link || !clean) return body;
  const href = `/user/${encodeURIComponent(clean)}`;
  const openProfile = () => {
    router.push(href);
    pinPageTop();
  };
  return (
    <Link
      href={href}
      className="hover:underline"
      onPointerDown={(event) => {
        event.stopPropagation();
        pressControlAction(openProfile);
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (controlClickClaimed()) return;
        closeOpenActionMenu();
        openProfile();
      }}
    >
      {body}
    </Link>
  );
}
