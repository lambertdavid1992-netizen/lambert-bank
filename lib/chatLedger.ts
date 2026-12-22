import { parseCall, parseGift, type CallKind } from "@/lib/socialUpgrade";

export type ChatItemKind = "video" | "image" | "voice" | "file";

export type ChatLedgerItem = { k: ChatItemKind; n: string; c: number };

export type ChatLedgerMeta = {
  s: string;
  r: string;
  w: number;
  n: number;
  e?: number;
  tc: number;
  c: number;
  p?: number;
  i: ChatLedgerItem[];
  opened?: boolean;
};

export type ChatLedgerEntry = ChatLedgerMeta & {
  direction: "sent" | "received";
  counterpart: string;
};

export const CHAT_KIND_LABEL: Record<ChatItemKind, [string, string]> = {
  video: ["video", "videos"],
  image: ["photo", "photos"],
  voice: ["voice note", "voice notes"],
  file: ["document", "documents"],
};

export function readLedgerMeta(content: string): ChatLedgerMeta | null {
  if (!content?.startsWith("[CHAT]")) return null;
  try {
    const data = JSON.parse(content.slice("[CHAT]".length));
    const x = data?.x;
    if (!x || typeof x.s !== "string" || typeof x.r !== "string") return null;
    return {
      s: x.s,
      r: x.r,
      w: Number(x.w) || 0,
      n: Number(x.n) || 0,
      e: Number(x.e) || 0,
      tc: Number(x.tc ?? x.w) || 0,
      c: Number(x.c) || 0,
      p: Number(x.p) || 0,
      i: Array.isArray(x.i) ? x.i : [],
    };
  } catch {
    return null;
  }
}

export function chatTextLabel(meta: Pick<ChatLedgerMeta, "w" | "n" | "e">) {
  const parts: string[] = [];
  if (meta.n) parts.push(`${meta.n.toLocaleString()} ${meta.n === 1 ? "character" : "characters"}`);
  if (meta.e) parts.push(`${meta.e} ${meta.e === 1 ? "emoji" : "emojis"}`);
  if (parts.length) return parts.join(" & ");
  if (meta.w) return `${meta.w} ${meta.w === 1 ? "word" : "words"}`;
  return "";
}

export function summarizeChat(meta: Pick<ChatLedgerMeta, "w" | "n" | "e" | "i" | "opened" | "p">): string {
  if (meta.opened) return `Opened ${summarizeChat({ ...meta, opened: false })}`;
  const counts = new Map<ChatItemKind, number>();
  for (const item of meta.i) counts.set(item.k, (counts.get(item.k) || 0) + 1);
  const parts: string[] = [];
  (["video", "image", "voice", "file"] as ChatItemKind[]).forEach((kind) => {
    const count = counts.get(kind);
    if (count) parts.push(`${count} ${CHAT_KIND_LABEL[kind][count === 1 ? 0 : 1]}`);
  });
  const text = chatTextLabel(meta);
  if (text) parts.push(text);
  if (!parts.length) return "Message";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} & ${parts[parts.length - 1]}`;
}

export type GiftLedgerEntry = {
  direction: "sent" | "received";
  counterpart: string;
  name: string;
  cents: number;
  giftId: string;
};

export async function loadGiftLedger(supabase: any, username: string): Promise<Record<string, GiftLedgerEntry>> {
  const { data } = await supabase
    .from("messages")
    .select("sender_username, recipient_username, content")
    .or(`sender_username.eq.${username},recipient_username.eq.${username}`)
    .like("content", "DEEZGIFT|%|%|%|TXN-%");
  const map: Record<string, GiftLedgerEntry> = {};
  const me = username.toLowerCase();
  for (const row of data || []) {
    const gift = parseGift(row.content || "");
    if (!gift?.senderTxn) continue;
    const base = { name: gift.name, cents: gift.cents, giftId: gift.id };
    if (row.sender_username?.toLowerCase() === me) {
      map[gift.senderTxn] = { ...base, direction: "sent", counterpart: row.recipient_username };
    }
    if (gift.recipientTxn && row.recipient_username?.toLowerCase() === me) {
      map[gift.recipientTxn] = { ...base, direction: "received", counterpart: row.sender_username };
    }
  }
  return map;
}

export type CallLedgerEntry = {
  direction: "sent" | "received";
  counterpart: string;
  kind: CallKind;
  seconds: number;
  cents: number;
};

export async function loadCallLedger(supabase: any, username: string): Promise<Record<string, CallLedgerEntry>> {
  const { data } = await supabase
    .from("messages")
    .select("sender_username, recipient_username, content")
    .or(`sender_username.eq.${username},recipient_username.eq.${username}`)
    .like("content", "DEEZCALL|%|end|%");
  const map: Record<string, CallLedgerEntry> = {};
  const me = username.toLowerCase();
  for (const row of data || []) {
    const call = parseCall(row.content || "");
    if (call?.status !== "end" || !call.senderTxn || !call.recipientTxn) continue;
    const base = { kind: call.kind, seconds: call.seconds || 0, cents: call.cents || 0 };
    if (row.sender_username?.toLowerCase() === me) {
      map[call.senderTxn] = { ...base, direction: "sent", counterpart: row.recipient_username };
    }
    if (row.recipient_username?.toLowerCase() === me) {
      map[call.recipientTxn] = { ...base, direction: "received", counterpart: row.sender_username };
    }
  }
  return map;
}

export async function loadChatLedger(supabase: any, username: string): Promise<Record<string, ChatLedgerEntry>> {
  const { data } = await supabase
    .from("messages")
    .select("sender_username, recipient_username, content")
    .or(`sender_username.eq.${username},recipient_username.eq.${username}`)
    .like("content", '[CHAT]%"x":%');
  const map: Record<string, ChatLedgerEntry> = {};
  const me = username.toLowerCase();
  for (const row of data || []) {
    const meta = readLedgerMeta(row.content);
    if (!meta) continue;
    if (row.sender_username?.toLowerCase() === me) {
      map[meta.s] = { ...meta, direction: "sent", counterpart: row.recipient_username };
    }
    if (row.recipient_username?.toLowerCase() === me) {
      map[meta.r] = { ...meta, direction: "received", counterpart: row.sender_username };
    }
    for (const open of readOpenedFiles(row.content)) {
      const base = { s: open.s, r: open.r, w: 0, n: 0, tc: 0, c: open.c, i: [open.item], opened: true };
      if (row.recipient_username?.toLowerCase() === me) {
        map[open.s] = { ...base, direction: "sent", counterpart: row.sender_username };
      }
      if (row.sender_username?.toLowerCase() === me) {
        map[open.r] = { ...base, direction: "received", counterpart: row.recipient_username };
      }
    }
  }
  return map;
}

// Files the receiver paid to open. The receiver's debit is "os" and the sender's credit is "or".
function readOpenedFiles(content: string): { s: string; r: string; c: number; item: ChatLedgerItem }[] {
  try {
    const data = JSON.parse(content.slice("[CHAT]".length));
    const files: any[] = Array.isArray(data?.f) ? data.f : [];
    return files
      .filter((file) => typeof file?.os === "string" && typeof file?.or === "string")
      .map((file) => {
        const mime = String(file.m || "");
        const k: ChatItemKind = file.v ? "voice" : mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "image" : "file";
        const c = Number(file.oc) || 0;
        return { s: file.os, r: file.or, c, item: { k, n: String(file.n || "file"), c } };
      });
  } catch {
    return [];
  }
}
