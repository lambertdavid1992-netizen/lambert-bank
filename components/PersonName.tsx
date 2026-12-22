"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Handle from "@/components/AdminBadge";
import { closeOpenActionMenu, controlClickClaimed, pinPageTop, pressControlAction } from "@/lib/clickGuard";
import { openDonateDialog } from "@/components/DonateDialog";
import { openPayDialog } from "@/components/PaySomeone";
import type { ForwardKind } from "@/lib/forwardLink";

export function PersonName({
  username,
  light = false,
  align = "start",
  mid = false,
  large = false,
  fit = false,
  tight = false,
  link = "profile",
  donate,
  onNavigate,
}: {
  username: string;
  light?: boolean;
  align?: "start" | "end";
  mid?: boolean;
  large?: boolean;
  fit?: boolean;
  tight?: boolean;
  /** profile: open their page. pay: open Pay. none: the name is not a link. */
  link?: "profile" | "pay" | "none";
  /** Author of this photo or thread: the name opens Donate for that post. */
  donate?: { kind: ForwardKind; targetId: string };
  /** Runs before the profile opens, so a thread or photo dialog can close. */
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const end = align === "end";
  const className = `inline-flex items-center font-black leading-none ${link === "none" ? "" : "hover:underline underline-offset-2"} ${fit ? "w-max whitespace-nowrap text-[22px]" : `min-w-0 max-w-full truncate ${tight ? "" : "pb-[3px]"}`} ${fit ? "" : large ? "text-3xl" : mid ? "text-sm" : "text-[11px]"} ${
    end ? "justify-end text-right" : "justify-start text-left"
  } ${light ? "text-white" : "text-gray-900"}`;
  const name = <Handle name={username} />;
  const profileHref = `/user/${encodeURIComponent(username)}`;
  const openProfile = () => {
    onNavigate?.();
    router.push(profileHref);
    pinPageTop();
  };
  if (donate) {
    const donateTo = () => openDonateDialog({ kind: donate.kind, targetId: donate.targetId, authorUsername: username });
    return (
      <button
        type="button"
        title={`Donate to @${username}`}
        onPointerDown={(event) => {
          event.stopPropagation();
          pressControlAction(donateTo);
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (controlClickClaimed()) return;
          closeOpenActionMenu();
          donateTo();
        }}
        className={`cursor-pointer ${className}`}
      >
        {name}
      </button>
    );
  }
  if (link === "none") return <span className={className}>{name}</span>;
  if (link === "pay") {
    const pay = () => openPayDialog(username);
    return (
      <button
        type="button"
        title={`Pay @${username}`}
        onPointerDown={(event) => {
          event.stopPropagation();
          pressControlAction(pay);
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (controlClickClaimed()) return;
          closeOpenActionMenu();
          pay();
        }}
        className={`cursor-pointer ${className}`}
      >
        {name}
      </button>
    );
  }
  return (
    <Link
      href={profileHref}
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
      className={className}
    >
      {name}
    </Link>
  );
}

export function PhotoByline({ username }: { username: string }) {
  const router = useRouter();
  const href = `/user/${encodeURIComponent(username)}`;
  const openProfile = () => {
    router.push(href);
    pinPageTop();
  };
  return (
    <span className="pointer-events-auto flex max-w-full flex-wrap items-center justify-end gap-x-1 text-right" onClick={(event) => event.stopPropagation()}>
      <span className="text-[10px] font-bold leading-tight text-white">By</span>
      <Link
        href={href}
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
        className="min-w-0 text-right text-[11px] font-black leading-tight text-white [overflow-wrap:anywhere] hover:underline"
      >
        <Handle name={username} />
      </Link>
    </span>
  );
}
