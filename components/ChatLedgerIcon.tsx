import type { ReactNode } from "react";
import type { ChatItemKind, ChatLedgerMeta } from "@/lib/chatLedger";

const PATHS: Record<ChatItemKind | "message" | "media", string> = {
  video:
    "m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z",
  image:
    "m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z",
  voice:
    "M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z",
  file:
    "M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z",
  message:
    "M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z",
  media:
    "m18.375 12.739-7.693 7.693a4.5 4.5 0 0 1-6.364-6.364l10.94-10.94A3 3 0 1 1 19.5 7.372L8.552 18.32m.009-.01-.01.01m5.699-9.941-7.81 7.81a1.5 1.5 0 0 0 2.112 2.13",
};

export function ChatKindGlyph({ kind, className = "w-4 h-4", strokeWidth = 2 }: { kind: keyof typeof PATHS; className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={PATHS[kind]} />
    </svg>
  );
}

const DONATE_PATH =
  "M12 20.5s-7-4.4-7-9.2A3.9 3.9 0 0 1 12 8.2a3.9 3.9 0 0 1 7 3.1c0 4.8-7 9.2-7 9.2Z";

export function DonateGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={DONATE_PATH} />
    </svg>
  );
}

export function DonateLedgerIcon({ direction }: { direction: "sent" | "received" }) {
  const sent = direction === "sent";
  return (
    <DirectionIcon direction={direction}>
      <div title={sent ? "Donation sent" : "Donation received"} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        <DonateGlyph />
      </div>
    </DirectionIcon>
  );
}

const GIFT_PATH =
  "M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7";

export function DirectionIcon({ direction, children }: { direction: "sent" | "received"; children: ReactNode }) {
  const sent = direction === "sent";
  return (
    <div className="relative shrink-0">
      {children}
      <span
        title={sent ? "Sent" : "Received"}
        className={`absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white text-white ${sent ? "bg-scarlet" : "bg-money"}`}
      >
        <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="3.5" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d={sent ? "M7 17 17 7M9 7h8v8" : "M17 7 7 17M15 17H7V9"} />
        </svg>
      </span>
    </div>
  );
}

const PHONE_PATH =
  "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z";

export function CallLedgerIcon({ kind, direction }: { kind: "video" | "voice"; direction: "sent" | "received" }) {
  return (
    <DirectionIcon direction={direction}>
      <div title={kind === "video" ? "Video call" : "Voice call"} className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shadow-2xs">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d={kind === "video" ? PATHS.video : PHONE_PATH} />
        </svg>
      </div>
    </DirectionIcon>
  );
}

const ROOM_PATH = "M5.25 9h13.5m-13.5 6h13.5m-7.5-12.75l-3 18.5m7.5-18.5l-3 18.5";

export function RoomLedgerIcon() {
  return (
    <DirectionIcon direction="sent">
      <div title="Social room message" className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shadow-2xs">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d={ROOM_PATH} />
        </svg>
      </div>
    </DirectionIcon>
  );
}

const THREAD_PATH =
  "M6 3.75h12A2.25 2.25 0 0 1 20.25 6v12A2.25 2.25 0 0 1 18 20.25H6A2.25 2.25 0 0 1 3.75 18V6A2.25 2.25 0 0 1 6 3.75ZM7.5 8.25h9M7.5 12h9M7.5 15.75h5.25";

const REFUND_PATH = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 1 1 0 11H11";

export function RefundGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={REFUND_PATH} />
    </svg>
  );
}

export function RefundLedgerIcon({ direction }: { direction: "sent" | "received" }) {
  const sent = direction === "sent";
  return (
    <DirectionIcon direction={direction}>
      <div title={sent ? "Refund sent" : "Refund received"} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        <RefundGlyph />
      </div>
    </DirectionIcon>
  );
}

const FORWARD_PATH = "M4 8h11M11 4l4 4-4 4M4 16h11M11 12l4 4-4 4";

export function ForwardGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={FORWARD_PATH} />
    </svg>
  );
}

export function ForwardLedgerIcon({ direction }: { direction: "sent" | "received" }) {
  const sent = direction === "sent";
  return (
    <DirectionIcon direction={direction}>
      <div title={sent ? "Forward sent" : "Forward received"} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        <ForwardGlyph />
      </div>
    </DirectionIcon>
  );
}

export function ReplyLedgerIcon({ kind, direction }: { kind: "thread" | "photo"; direction: "sent" | "received" }) {
  const received = direction === "received";
  const title = kind === "photo"
    ? received ? "Gallery comment received" : "Gallery comment sent"
    : received ? "Thread comment received" : "Thread comment sent";
  return (
    <DirectionIcon direction={direction}>
      <div title={title} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        {kind === "photo" ? (
          <ChatKindGlyph kind="image" />
        ) : (
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d={THREAD_PATH} />
          </svg>
        )}
      </div>
    </DirectionIcon>
  );
}

export function ScriptureLedgerIcon() {
  return (
    <DirectionIcon direction="received">
      <div title="Scripture" className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaeaea] text-gray-800 shadow-2xs">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 4v16" />
          <path d="M7 8h10" />
        </svg>
      </div>
    </DirectionIcon>
  );
}

export function GiftLedgerIcon({ direction }: { direction: "sent" | "received" }) {
  return (
    <DirectionIcon direction={direction}>
      <div title={direction === "sent" ? "Gift sent" : "Gift received"} className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shadow-2xs">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d={GIFT_PATH} />
        </svg>
      </div>
    </DirectionIcon>
  );
}

export default function ChatLedgerIcon({ meta, direction }: { meta: Pick<ChatLedgerMeta, "w" | "n" | "e" | "i">; direction: "sent" | "received" }) {
  const kinds = Array.from(new Set(meta.i.map((item) => item.k)));
  const glyph: keyof typeof PATHS =
    kinds.length === 0 || meta.w > 0 || meta.n > 0 || !!meta.e ? "message" : kinds.length === 1 && (kinds[0] === "image" || kinds[0] === "voice") ? kinds[0] : "media";
  const label = glyph === "message" ? "Text message" : glyph === "image" ? "Photo" : glyph === "voice" ? "Voice note" : "Attachments";
  return (
    <DirectionIcon direction={direction}>
      <div title={label} className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shadow-2xs">
        <ChatKindGlyph kind={glyph} />
      </div>
    </DirectionIcon>
  );
}
