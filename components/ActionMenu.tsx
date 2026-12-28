"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DonateGlyph, RefundGlyph } from "@/components/ChatLedgerIcon";
import { DonateDialog } from "@/components/DonateDialog";
import { ForwardDialog } from "@/components/ForwardLink";
import { openPayDialog } from "@/components/PaySomeone";
import { openSiteNotice } from "@/components/SiteNotice";
import { armReactionClickBlock, closeOtherActionMenus, registerOpenMenu, releaseReactionClickBlock, takeMenuId, unregisterOpenMenu } from "@/lib/clickGuard";
import { forwardPath, type ForwardKind } from "@/lib/forwardLink";

let blockCardClick = false;
let blockTimer = 0;

/** True for the click that opened a menu, so the post underneath does not open. */
export function threadCardClickBlocked() {
  return blockCardClick;
}

function holdCardClick() {
  blockCardClick = true;
  window.clearTimeout(blockTimer);
  blockTimer = window.setTimeout(() => {
    blockCardClick = false;
  }, 0);
}

function swallowNextClick() {
  armReactionClickBlock();
  const block = (click: Event) => {
    const target = click.target instanceof Element ? click.target : null;
    const opensReactions = Boolean(target?.closest("[data-reply-open]"));
    const passes = Boolean(target?.closest("a, button, [data-menu-pass]"));
    if (!opensReactions || passes) {
      finish();
      return;
    }
    click.stopPropagation();
    click.preventDefault();
    finish();
  };
  const finish = () => {
    releaseReactionClickBlock();
    document.removeEventListener("click", block, true);
    window.clearTimeout(timer);
  };
  document.addEventListener("click", block, true);
  const timer = window.setTimeout(finish, 700);
}

function swallowAnyClick() {
  let timer = window.setTimeout(() => finish(), 1500);
  const finish = () => {
    document.removeEventListener("click", block, true);
    document.removeEventListener("pointerup", release, true);
    document.removeEventListener("pointercancel", finish, true);
    window.clearTimeout(timer);
  };
  const block = (click: Event) => {
    click.stopPropagation();
    click.preventDefault();
    finish();
  };
  const release = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(finish, 400);
  };
  document.addEventListener("click", block, true);
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", finish, true);
}

export type ItemForward = {
  kind: ForwardKind;
  profileUsername: string;
  itemId: string;
  senderUsername: string;
  authorUsername?: string;
};

export type ItemDonate = {
  kind: ForwardKind;
  targetId: string;
  authorUsername: string;
};

export function menuBox(button: HTMLButtonElement, menuWidth: number, menuHeight: number) {
  const rect = button.getBoundingClientRect();
  const viewWidth = document.documentElement.clientWidth;
  const viewHeight = window.innerHeight;
  const openUp = rect.bottom + menuHeight > viewHeight - 8 && rect.top > menuHeight;
  let left = rect.right - menuWidth;
  if (left < 8) left = 8;
  if (left + menuWidth > viewWidth - 8) left = Math.max(8, viewWidth - menuWidth - 8);
  return {
    top: openUp ? rect.top - menuHeight + 1 : rect.bottom - 1,
    left,
    up: openUp,
  };
}

function StrokeIcon({ className = "h-3 w-3 shrink-0", children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function CopyMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <rect x="8" y="8" width="12" height="12" rx="1.5" />
      <path d="M6 16H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </StrokeIcon>
  );
}

export function ShareMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M12 16V4" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
    </StrokeIcon>
  );
}

export function ForwardMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M4 8h11" />
      <path d="m11 4 4 4-4 4" />
      <path d="M4 16h11" />
      <path d="m11 12 4 4-4 4" />
    </StrokeIcon>
  );
}

export function GalleryMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <rect x="4" y="5" width="16" height="14" rx="1.5" />
      <circle cx="9" cy="10" r="1.2" />
      <path d="m4 16 4.5-4 3 3 2.5-2.5L20 16" />
    </StrokeIcon>
  );
}

export function TrashMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6 7l1 13a1 1 0 0 0 1 .9h8a1 1 0 0 0 1-.9L18 7" />
      <path d="M10 11v6M14 11v6" />
    </StrokeIcon>
  );
}

export function LinkMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M9.5 14.5a4 4 0 0 0 5.7.4l2.2-2.2a4 4 0 0 0-5.6-5.6L10.6 8.3" />
      <path d="M14.5 9.5a4 4 0 0 0-5.7-.4L6.6 11.3a4 4 0 0 0 5.6 5.6l1.2-1.2" />
    </StrokeIcon>
  );
}

export function WhatsAppMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M7 17.5 8 14.8A6.2 6.2 0 1 1 9.4 16.2L7 17.5z" />
    </StrokeIcon>
  );
}

export function FacebookMenuIcon({ className }: { className?: string }) {
  return (
    <StrokeIcon className={className}>
      <path d="M14 8h-2a2 2 0 0 0-2 2v1H8" />
      <path d="M10 11h5.5" />
      <path d="M12 11v8" />
    </StrokeIcon>
  );
}

export function ActionMenu({
  payUsername,
  donate,
  onDonated,
  forward,
  copyText,
  onRefund,
  onDelete,
  deleteLabel = "Delete",
  onAddToGallery,
  inGallery = false,
  onSetProfile,
  onChangeProfile,
  size = "small",
  dock = false,
  faint = false,
  tone,
  cardMenu = false,
  choices,
}: {
  payUsername?: string;
  donate?: ItemDonate;
  onDonated?: () => void;
  forward?: ItemForward;
  /** Post text. Shown as Copy when it has words. */
  copyText?: string;
  onRefund?: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
  /** Copy this thread's photo into the owner's gallery. */
  onAddToGallery?: () => void;
  /** This thread's photo is already a gallery photo. */
  inGallery?: boolean;
  onSetProfile?: () => void;
  onChangeProfile?: () => void;
  size?: "small" | "mid" | "close";
  /** Hang the menu on the 3-dot instead of the page. */
  dock?: boolean;
  /** Faint outline, matching the opened gallery photo menu. */
  faint?: boolean;
  /** Text colour class for a borderless 3-dot sitting on a coloured bar. */
  tone?: string;
  /** Open from a right click or long press on the surrounding [data-card-menu] card. */
  cardMenu?: boolean;
  /** Extra rows for this menu, using the same look as the other 3-dot items. */
  choices?: { label: string; onClick: () => void; icon?: ReactNode }[];
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useRef(0);
  if (menuId.current === 0) menuId.current = takeMenuId();
  const [open, setOpen] = useState(false);
  const [donating, setDonating] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const trimmedCopy = copyText?.trim() || "";

  useLayoutEffect(() => {
    if (dock || !open || !buttonRef.current) return;
    const rows = shareUrl
      ? 3
      : Number(Boolean(payUsername)) + Number(Boolean(donate)) + Number(Boolean(trimmedCopy)) + Number(Boolean(forward)) * 2 + Number(Boolean(onRefund)) + Number(Boolean(onSetProfile)) + Number(Boolean(onChangeProfile)) + Number(Boolean(onAddToGallery || inGallery)) + Number(Boolean(onDelete)) + (choices?.length || 0);
    const height = menuRef.current?.offsetHeight || Math.max(28, 28 * rows);
    const width = menuRef.current?.offsetWidth || 120;
    const next = menuBox(buttonRef.current, width, Math.max(28, height));
    setBox((current) => (current && current.top === next.top && current.left === next.left && current.up === next.up ? current : next));
  }, [dock, open, box, payUsername, donate, onRefund, forward, onSetProfile, onChangeProfile, onAddToGallery, inGallery, onDelete, trimmedCopy, shareUrl, choices]);

  useEffect(() => {
    if (!open) {
      unregisterOpenMenu(menuId.current);
      return;
    }
    setShareUrl("");
    registerOpenMenu(menuId.current, () => setOpen(false));
    return () => unregisterOpenMenu(menuId.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      if (!cardMenu) swallowNextClick();
      else if (event.button === 0) swallowAnyClick();
    };
    const closeOnContext = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      if (buttonRef.current?.closest("[data-card-menu]")?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const dismiss = () => setOpen(false);
    document.addEventListener("pointerdown", close, cardMenu);
    if (cardMenu) {
      document.addEventListener("contextmenu", closeOnContext, true);
      window.addEventListener("wheel", dismiss, { passive: true });
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", close, cardMenu);
      document.removeEventListener("contextmenu", closeOnContext, true);
      window.removeEventListener("wheel", dismiss);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [open, cardMenu]);

  useEffect(() => {
    if (!cardMenu) return;
    const card = buttonRef.current?.closest<HTMLElement>("[data-card-menu]");
    if (!card) return;
    let timer = 0;
    let startX = 0;
    let startY = 0;
    let held = false;
    const show = () => {
      closeOtherActionMenus(menuId.current);
      setOpen(true);
    };
    const cancel = () => {
      window.clearTimeout(timer);
      timer = 0;
    };
    const onContext = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      event.preventDefault();
      cancel();
      show();
    };
    const onDown = (event: PointerEvent) => {
      held = false;
      cancel();
      if (event.pointerType !== "touch") return;
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      startX = event.clientX;
      startY = event.clientY;
      timer = window.setTimeout(() => {
        timer = 0;
        held = true;
        show();
      }, 500);
    };
    const onMove = (event: PointerEvent) => {
      if (timer && Math.hypot(event.clientX - startX, event.clientY - startY) > 10) cancel();
    };
    const onClick = (event: MouseEvent) => {
      if (!held) return;
      held = false;
      event.preventDefault();
      event.stopPropagation();
    };
    card.addEventListener("contextmenu", onContext);
    card.addEventListener("pointerdown", onDown);
    card.addEventListener("pointermove", onMove);
    card.addEventListener("pointerup", cancel);
    card.addEventListener("pointercancel", cancel);
    card.addEventListener("pointerleave", cancel);
    card.addEventListener("click", onClick, true);
    return () => {
      cancel();
      card.removeEventListener("contextmenu", onContext);
      card.removeEventListener("pointerdown", onDown);
      card.removeEventListener("pointermove", onMove);
      card.removeEventListener("pointerup", cancel);
      card.removeEventListener("pointercancel", cancel);
      card.removeEventListener("pointerleave", cancel);
      card.removeEventListener("click", onClick, true);
    };
  }, [cardMenu]);

  const row = size === "close" ? "py-2 text-sm" : "py-1 text-[10px]";
  const icon = size === "close" ? "h-4 w-4 shrink-0" : "h-3 w-3 shrink-0";
  const choose = (run: () => void) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    setOpen(false);
    run();
    window.setTimeout(releaseReactionClickBlock, 0);
  };
  const copyValue = async (value: string, title: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      openSiteNotice(title, message);
    } catch {
      openSiteNotice(title, "Copy did not work. Try again.");
    }
  };
  const shareMain = async () => {
    if (!forward) return;
    const url = new URL(forwardPath(forward.kind, forward.profileUsername, forward.itemId), window.location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ url });
        setOpen(false);
        return;
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") {
          setOpen(false);
          return;
        }
      }
    }
    setShareUrl(url);
  };
  const items = shareUrl ? (
    <>
      <button type="button" role="menuitem" onClick={choose(() => void copyValue(shareUrl, "Link copied", "The link is copied."))} className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}><LinkMenuIcon className={icon} />Copy link</button>
      <a role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" onClick={choose(() => undefined)} className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}><WhatsAppMenuIcon className={icon} />WhatsApp</a>
      <a role="menuitem" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" onClick={choose(() => undefined)} className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}><FacebookMenuIcon className={icon} />Facebook</a>
    </>
  ) : (
    <>
      {(choices ?? []).map((choice) => (
        <button
          key={choice.label}
          type="button"
          role="menuitem"
          onClick={choose(() => choice.onClick())}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          {choice.icon}
          {choice.label}
        </button>
      ))}
      {donate && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => setDonating(true))}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <DonateGlyph className={icon} />
          Donate
        </button>
      )}
      {payUsername && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => openPayDialog(payUsername))}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <span className={`shrink-0 font-bold leading-none ${size === "close" ? "text-sm" : "text-[11px]"}`} aria-hidden="true">⇄</span>
          Pay
        </button>
      )}
      {trimmedCopy && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => void copyValue(trimmedCopy, "Copied", "The post is copied."))}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <CopyMenuIcon className={icon} />
          Copy
        </button>
      )}
      {forward && (
        <button
          type="button"
          role="menuitem"
          onClick={(event) => {
            event.stopPropagation();
            void shareMain();
          }}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <ShareMenuIcon className={icon} />
          Share
        </button>
      )}
      {forward && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => setForwarding(true))}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <ForwardMenuIcon className={icon} />
          Forward
        </button>
      )}
      {onSetProfile && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => onSetProfile())}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="3" />
            <path d="M5 19c.6-2.6 3-4 7-4s6.4 1.4 7 4" />
          </svg>
          Set profile
        </button>
      )}
      {onChangeProfile && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => onChangeProfile())}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h3l1.5-2h7L17 7h3v12H4z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
          Change profile
        </button>
      )}
      {onRefund && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => onRefund())}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-gray-900 hover:bg-gray-50 ${row}`}
        >
          <RefundGlyph className={icon} />
          Refund
        </button>
      )}
      {(onAddToGallery || inGallery) && (
        <button
          type="button"
          role="menuitem"
          disabled={inGallery || !onAddToGallery}
          onClick={inGallery || !onAddToGallery ? undefined : choose(() => onAddToGallery())}
          className={`flex w-full items-center gap-1.5 px-2 text-left font-bold ${row} ${
            inGallery ? "cursor-default text-gray-400" : "cursor-pointer text-gray-900 hover:bg-gray-50"
          }`}
        >
          <GalleryMenuIcon className={icon} />
          {inGallery ? "In your gallery" : "Add to gallery"}
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          role="menuitem"
          onClick={choose(() => onDelete())}
          className={`flex w-full cursor-pointer items-center gap-1.5 px-2 text-left font-bold text-scarlet-dark hover:bg-scarlet-50 ${row}`}
        >
          <TrashMenuIcon className={icon} />
          {deleteLabel}
        </button>
      )}
    </>
  );

  return (
    <>
      <div className={dock ? "relative inline-block" : "contents"}>
      <button
        ref={buttonRef}
        type="button"
        title="More"
        aria-label="More"
        aria-expanded={open}
        aria-haspopup="menu"
        onPointerDown={(event) => {
          event.stopPropagation();
          holdCardClick();
          setPressed(true);
        }}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onClick={(event) => {
          event.stopPropagation();
          holdCardClick();
          setOpen((current) => {
            const next = !current;
            if (next) closeOtherActionMenus(menuId.current);
            return next;
          });
        }}
        className={
          tone
            ? `relative z-10 flex h-4 w-4 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded ${tone} transition-colors hover:bg-black/15 ${open || pressed ? "bg-black/15" : ""}`
            : size === "close"
            ? `relative z-10 flex h-11 w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center border-b border-l border-gray-200 bg-white text-gray-900 hover:bg-gray-100 ${open || pressed ? "bg-gray-100" : ""}`
            : size === "mid"
              ? `relative z-10 flex h-5 w-5 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded border ${faint ? "border-gray-200" : "border-gray-300"} bg-white text-gray-900 transition-colors hover:bg-gray-200 active:bg-gray-300 ${open || pressed ? "bg-gray-200" : ""}`
              : `relative z-10 flex h-4 w-4 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded border ${faint ? "border-gray-200" : "border-gray-300"} bg-white text-gray-900 transition-colors hover:bg-gray-200 active:bg-gray-300 ${open || pressed ? "bg-gray-200" : ""}`
        }
      >
        <svg viewBox="0 0 24 24" className={size === "close" ? "h-5 w-5" : size === "mid" ? "h-3.5 w-3.5" : "h-3 w-3"} fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </button>
      {dock && open && (
        <div
          ref={menuRef}
          role="menu"
          className="absolute top-full right-0 z-[480] -mt-px w-max overflow-hidden rounded-b-md border border-gray-200 bg-white text-left shadow-lg"
          onPointerDown={(event) => {
            event.stopPropagation();
            armReactionClickBlock();
            holdCardClick();
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {items}
        </div>
      )}
      {!dock && open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={box ? { top: box.top, left: box.left } : { top: 0, left: 0, visibility: "hidden" }}
            className={`fixed z-[480] w-max overflow-hidden border border-gray-200 bg-white text-left shadow-lg ${box?.up ? "rounded-t-md" : "rounded-b-md"}`}
            onPointerDown={(event) => {
              event.stopPropagation();
              armReactionClickBlock();
              holdCardClick();
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {items}
          </div>,
          document.body
        )}
      </div>
      {donate && (
        <DonateDialog
          open={donating}
          onClose={() => setDonating(false)}
          kind={donate.kind}
          targetId={donate.targetId}
          authorUsername={donate.authorUsername}
          onDonated={onDonated}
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
        />
      )}
    </>
  );
}
