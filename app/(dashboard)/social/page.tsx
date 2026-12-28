"use client";

import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { LiveText, useLiveText } from "@/lib/liveText";
import { createPortal } from "react-dom";
import Handle, { atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import Wordmark from "@/components/Wordmark";
import { openPayDialog } from "@/components/PaySomeone";
import { ageFromDob, formatCredit, roomTextCents } from "@/lib/socialUpgrade";
import { utcStamp } from "@/lib/utc";
import { playMoneySound } from "@/lib/moneySounds";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { Emoji } from "@/components/Emoji";
import { MESSAGE_REACTION_ORDER, sameReaction, SITE_REACTION_EMOJIS } from "@/lib/reactions";
import { armReactionToggle, takeReactionToggle } from "@/lib/clickGuard";
import { usesTouchMenus } from "@/lib/menuGestures";
import ChatText from "@/components/ChatText";
import ForwardPreview from "@/components/ForwardPreview";
import { ForwardedMessage } from "@/components/ForwardLink";
import { forwardLabel, parseForwardLink } from "@/lib/forwardLink";
import { bubbleStyle, readTheme } from "@/lib/theme";
import {
  applyComposerEmoticon,
  applyComposerLinks,
  backspaceComposerChip,
  imagifyComposerEmojis,
  insertComposerEmoji,
  readComposer,
  renderComposer,
  revertComposerEmoticon,
} from "@/lib/composer";
import { CHAT_EMOJIS } from "@/lib/chatEmojis";
import { isRemovedMarker, removedLine } from "@/lib/removalNotice";
import { readSession } from "@/lib/authSession";
import RemovedIcon from "@/components/RemovedIcon";
import { CopyMenuIcon, TrashMenuIcon } from "@/components/ActionMenu";
import { ReportToAdmin } from "@/components/ReplyChat";
import { PetTradeDialog, PetTradeHandIcon } from "@/components/PetTradeDialog";
import { PetTradeCard } from "@/components/PetTradeCard";
import { parsePetTradeMessage } from "@/lib/pets";

interface Message {
  id: string;
  sender_username: string;
  content: string;
  created_at: string;
  reactions?: Record<string, string>;
  bubble_theme?: string | null;
}

interface Room {
  id: string;
  name: string;
  type: string;
  fee_cents: number;
  char_rate_cents: number | null;
}

const rateOf = (room: Room | null) => Number(room?.char_rate_cents ?? 0.25);
const rateLabel = (room: Room | null) => `$${(rateOf(room) / 100).toString()}/char`;
const ROOM_HISTORY_MS = 24 * 60 * 60 * 1000;

function roomCutoff() {
  return new Date(Date.now() - ROOM_HISTORY_MS).toISOString();
}

function withinRoomHistory(createdAt: string) {
  const sent = new Date(createdAt).getTime();
  return !Number.isNaN(sent) && sent >= Date.now() - ROOM_HISTORY_MS;
}

interface RoomPerson {
  username: string;
  first_name?: string | null;
  last_name?: string | null;
  gender?: string | null;
  dob?: string | null;
  country?: string | null;
}

interface ConfirmModalState {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => Promise<void> | void;
}


type RoomReply = { id: string; sender: string; text: string };

const ReplyIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

function parseRoomContent(content: string): { text: string; reply?: RoomReply } {
  if (!content?.startsWith("DEEZRPLY|")) return { text: content || "" };
  const split = content.indexOf("\n");
  if (split < 0) return { text: content };
  const header = content.slice(0, split).split("|");
  const id = header[1] || "";
  const sender = header[2] || "";
  const preview = header.slice(3).join("|");
  return {
    text: content.slice(split + 1),
    reply: id ? { id, sender, text: preview } : undefined,
  };
}

export default function ChatHubPage() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [username, setUsername] = useState<string>("KingDavid");
  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [isApproved, setIsApproved] = useState<boolean>(true);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [people, setPeople] = useState<RoomPerson[]>([]);
  const [visitorName, setVisitorName] = useState("");
  const visitorProfile = useRef<RoomPerson | null>(null);
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const roomText = useLiveText();
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showPets, setShowPets] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const inputBarRef = useRef<HTMLFormElement>(null);
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const [debitFloats, setDebitFloats] = useState<{ id: number; text: string; left: number; top: number }[]>([]);
  const autoEmojiRef = useRef<{ img: HTMLElement; token: string } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingRoomScroll = useRef("");

  // Click & Hold / Tap reaction menu state
  const [reactionMenuState, setReactionMenuState] = useState<{
    msgId: string;
    x: number;
    y: number;
  } | null>(null);
  const [replyTo, setReplyTo] = useState<RoomReply | null>(null);
  const [openedForward, setOpenedForward] = useState<{ kind: "thread" | "photo"; username: string; id: string; messageId: string } | null>(null);
  const messagesPaneRef = useRef<HTMLDivElement>(null);
  const reactionBarRef = useRef<HTMLDivElement>(null);
  const [actionMenu, setActionMenu] = useState<{ msgId: string; x: number; y: number } | null>(null);
  const [reportTarget, setReportTarget] = useState<{ username: string; quote: string } | null>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const [actionNudge, setActionNudge] = useState(0);
  const actionOpen = useRef(false);
  const reactionOpen = useRef(false);
  const rightClickCloses = useRef(false);
  const reactionWasOpen = useRef(false);
  const swallowClick = useRef(false);
  const pressRef = useRef<{ x: number; y: number; timer: number } | null>(null);
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const longPressRef = useRef(false);
  reactionOpen.current = reactionMenuState !== null;

  // Custom Unified Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const stampRoomPresence = useCallback(async (roomId: string, name: string) => {
    if (!roomId || !name) return;
    await supabase.from("room_presence").upsert(
      { username: name, room_id: roomId, seen_at: new Date().toISOString() },
      { onConflict: "username" }
    );
  }, [supabase]);

  const fetchMessages = useCallback(async (roomId: string) => {
    void supabase.rpc("purge_expired_room_messages");
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("room_id", roomId)
      .gte("created_at", roomCutoff())
      .order("created_at", { ascending: true });

    if (!error && data) {
      setMessages(data.filter((row) => withinRoomHistory(row.created_at)));
      pendingRoomScroll.current = roomId;
    }
  }, [supabase]);

  const confirmClearRoomChat = () => {
    if (username !== "KingDavid") {
      openSiteNotice("Admin only", "Unauthorized: Only KingDavid (Administrator) can clear room histories.");
      return;
    }
    if (!currentRoom) return;

    setConfirmModal({
      isOpen: true,
      title: "Clear Room History",
      message: `Are you sure you want to permanently delete all messages in "${currentRoom.name}"? This action cannot be undone.`,
      onConfirm: async () => {
        const { error } = await supabase
          .from("messages")
          .delete()
          .eq("room_id", currentRoom.id);

        if (error) {
          openSiteNotice("Couldn't clear chat", "Failed to clear chat history: " + error.message);
        } else {
          setMessages([]);
        }
      },
    });
  };

  useEffect(() => {
    async function initChat() {
      const session = await readSession(supabase);
      if (!session) {
        router.push("/login");
        return;
      }

      const email = session.user.email || "";
      let resolved = "";
      if (email.toLowerCase() === "admin@admin.com") {
        resolved = "KingDavid";
        setUsername("KingDavid");
        setCurrentUsername("KingDavid");
        setIsApproved(true);
      } else {
        const { data: profile } = await supabase
          .from("profiles")
          .select("username, is_approved")
          .eq("user_id", session.user.id)
          .single();

        if (profile) {
          resolved = profile.username;
          setUsername(profile.username);
          setCurrentUsername(profile.username);
          setIsApproved(true);
        } else {
          console.error("Profile missing for signed-in user");
          return;
        }
      }

      const { data: me } = await supabase
        .from("profiles")
        .select("username, first_name, last_name, gender, dob, country")
        .ilike("username", resolved)
        .maybeSingle();
      visitorProfile.current = me || { username: resolved };
      setVisitorName(resolved);

      const { data: roomData } = await supabase
        .from("rooms")
        .select("*")
        .order("char_rate_cents", { ascending: true });

      if (roomData && roomData.length > 0) {
        setRooms(roomData);
        setCurrentRoom(roomData[0]);
        await stampRoomPresence(roomData[0].id, resolved);
        await fetchMessages(roomData[0].id);
      }
      setLoading(false);
    }

    initChat();
  }, [router, supabase, fetchMessages, stampRoomPresence]);

  useEffect(() => {
    if (!currentRoom || !visitorName) return;
    closeActionMenu();

    setPeople([]);
    void stampRoomPresence(currentRoom.id, visitorName).then(() => fetchMessages(currentRoom.id));
    const presenceTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void stampRoomPresence(currentRoom.id, visitorName);
    }, 60000);

    const channel = supabase
      .channel(`room-live-${currentRoom.id}`, {
        config: { presence: { key: visitorName } },
      })
      .on("presence", { event: "sync" }, () => {
        const present = new Map<string, RoomPerson>();
        Object.values(channel.presenceState()).forEach((presences) => {
          (presences as unknown as RoomPerson[]).forEach((person) => {
            if (person.username) present.set(person.username, person);
          });
        });
        setPeople(
          [...present.values()].sort((a, b) => a.username.localeCompare(b.username))
        );
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${currentRoom.id}` },
        (payload) => {
          setMessages((prev) => {
            const incoming = payload.new as Message;
            if (!withinRoomHistory(incoming.created_at) || prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${currentRoom.id}` },
        (payload) => {
          setMessages((prev) => prev.map((m) => (m.id === payload.new.id ? (payload.new as Message) : m)));
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${currentRoom.id}` },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
        }
      )
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        const me = visitorProfile.current;
        await channel.track({
          username: visitorName,
          first_name: me?.first_name ?? null,
          last_name: me?.last_name ?? null,
          gender: me?.gender ?? null,
          dob: me?.dob ?? null,
          country: me?.country ?? null,
        });
      });

    return () => {
      window.clearInterval(presenceTimer);
      supabase.removeChannel(channel);
      void supabase.from("room_presence").delete().eq("username", visitorName);
    };
  }, [currentRoom, visitorName, supabase, fetchMessages, stampRoomPresence]);

  useLayoutEffect(() => {
    const pane = messagesPaneRef.current;
    const roomId = pendingRoomScroll.current;
    if (!pane || !roomId || roomId !== currentRoom?.id) return;
    pendingRoomScroll.current = "";
    pane.scrollTop = pane.scrollHeight;
  }, [messages, currentRoom, loading]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMessages((prev) => {
        const next = prev.filter((message) => withinRoomHistory(message.created_at));
        return next.length === prev.length ? prev : next;
      });
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const insertEmoji = (emoji: string) => {
    const field = inputRef.current;
    if (!field) return;
    insertComposerEmoji(field, emoji);
    roomText.set(readComposer(field));
  };

  const showDebitFloat = (cents: number) => {
    playMoneySound(cents, "debit");
    const bar = inputBarRef.current?.getBoundingClientRect();
    const button = sendButtonRef.current?.getBoundingClientRect();
    if (!bar || !button) return;
    const id = Date.now() + Math.random();
    setDebitFloats((current) => [
      ...current,
      { id, text: `-${formatCredit(cents)}`, left: button.left - bar.left + button.width / 2, top: button.top - bar.top },
    ]);
    window.setTimeout(() => setDebitFloats((current) => current.filter((item) => item.id !== id)), 1900);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = roomText.get().trim();
    if (!content || !currentRoom) return;

    const feeCents = roomTextCents(content, rateOf(currentRoom));
    const replying = replyTo;
    roomText.set("");
    inputRef.current?.replaceChildren();
    autoEmojiRef.current = null;
    setShowEmojiPicker(false);
    setReactionMenuState(null);
    if (replying) setReplyTo(null);

    const timeSlice = Date.now().toString().slice(-6);
    const rand = Math.floor(1000 + Math.random() * 9000);
    const txnId = `TXN-CHAT-${timeSlice}-${rand}`;

    const timestampStr = utcStamp();

    try {
      const { error } = await supabase.rpc("send_chat_message", {
        p_username: username,
        p_room_id: currentRoom.id,
        p_content: content,
        p_timestamp_str: timestampStr,
        p_txn_id: txnId,
        p_theme: readTheme(),
        ...(replying
          ? {
              p_reply_to: replying.id,
              p_reply_sender: replying.sender,
              p_reply_text: replying.text,
            }
          : {}),
      });

      if (error) {
        roomText.set(content);
        if (inputRef.current) renderComposer(inputRef.current, content);
        if (replying) setReplyTo(replying);
        if (/credit/i.test(error.message)) openCreditNotice(error.message);
        else openSiteNotice("Something went wrong", error.message);
      } else {
        if (feeCents > 0) showDebitFloat(feeCents);
        window.dispatchEvent(new CustomEvent("deez-paid"));
      }
    } catch (err) {
      console.error("Failed to send message:", err);
    }
  };

  const closeActionMenu = () => {
    actionOpen.current = false;
    setActionMenu(null);
  };

  const openActionMenu = (msgId: string, x: number, y: number) => {
    actionOpen.current = true;
    setReactionMenuState(null);
    setActionMenu({ msgId, x, y });
  };

  const clearPress = () => {
    if (!pressRef.current) return;
    window.clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };

  const roomRemoved = (content: string) => content === "DEEZREMOVED" || content.startsWith("DEEZREMOVED|");

  const roomCopyText = (msg: Message) => {
    if (roomRemoved(msg.content)) return "";
    const parsed = parseRoomContent(msg.content);
    return isRemovedMarker(parsed.text) ? "" : parsed.text;
  };

  const canRemoveRoomMessage = (msg: Message) =>
    !roomRemoved(msg.content) &&
    (msg.sender_username.toLowerCase() === username.toLowerCase() || username === "KingDavid");

  const confirmRemoveRoomMessage = (msg: Message) => {
    closeActionMenu();
    setConfirmModal({
      isOpen: true,
      title: "Remove message?",
      message: "It stays in this room as removed. Any charges are not refunded.",
      onConfirm: async () => {
        const { error } = await supabase.rpc("remove_room_message", { p_message_id: msg.id });
        if (error) {
          openSiteNotice("Message not removed", error.message || "Try again.");
          return;
        }
        setReplyTo((current) => (current?.id === msg.id ? null : current));
        const marker = username === "KingDavid" && msg.sender_username.toLowerCase() !== username.toLowerCase() ? "DEEZREMOVED|moderator" : "DEEZREMOVED";
        setMessages((prev) => prev.map((row) => (row.id === msg.id ? { ...row, content: marker, reactions: {} } : row)));
      },
    });
  };

  const startReply = (msg: Message) => {
    const parsed = parseRoomContent(msg.content);
    setReactionMenuState(null);
    closeActionMenu();
    setShowEmojiPicker(false);
    const linked = parseForwardLink(parsed.text);
    setReplyTo({ id: msg.id, sender: msg.sender_username, text: (linked ? forwardLabel(linked.kind) : parsed.text).slice(0, 120) });
    inputRef.current?.focus();
  };

  const jumpToMessage = (id: string) => {
    const pane = messagesPaneRef.current;
    const node = pane?.querySelector(`[data-msg-id="${id}"]`);
    if (!(pane && node instanceof HTMLElement)) return;
    const top = node.offsetTop - pane.clientHeight / 2 + node.clientHeight / 2;
    pane.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };

  const handleReaction = async (messageId: string, emoji: string, existingReactions?: Record<string, string>) => {
    if (!currentUsername) return;
    const reactions = { ...(existingReactions || {}) };

    if (reactions[currentUsername] === emoji) {
      delete reactions[currentUsername];
    } else {
      reactions[currentUsername] = emoji;
    }

    const { error } = await supabase
      .from("messages")
      .update({ reactions })
      .eq("id", messageId);

    if (error) {
      console.error("Failed to update reaction:", error);
    }
    setReactionMenuState(null);
  };

  const [reactionNudge, setReactionNudge] = useState(0);
  useLayoutEffect(() => {
    const node = reactionBarRef.current;
    if (!node || !reactionMenuState) return;
    const width = node.offsetWidth;
    const x = reactionMenuState.x;
    const left = Math.max(8, Math.min(x - width / 2, window.innerWidth - width - 8));
    const nudge = Math.round(left - (x - width / 2));
    setReactionNudge((current) => (current === nudge ? current : nudge));
  }, [reactionMenuState]);

  useEffect(() => {
    if (!reactionMenuState) return;
    const openedAt = Date.now();
    const close = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (reactionBarRef.current?.contains(target)) return;
      armReactionToggle();
      setReactionMenuState(null);
    };
    const closeOnScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && reactionBarRef.current?.contains(target)) return;
      if (Date.now() - openedAt < 300) return;
      setReactionMenuState(null);
    };
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("wheel", closeOnScroll, { passive: true });
    window.addEventListener("touchmove", closeOnScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", close, true);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("wheel", closeOnScroll);
      window.removeEventListener("touchmove", closeOnScroll);
    };
  }, [reactionMenuState]);

  useLayoutEffect(() => {
    const node = actionMenuRef.current;
    if (!node || !actionMenu) return;
    const width = node.offsetWidth;
    const left = Math.max(8, Math.min(actionMenu.x - width / 2, window.innerWidth - width - 8));
    const nudge = Math.round(left - (actionMenu.x - width / 2));
    setActionNudge((current) => (current === nudge ? current : nudge));
  }, [actionMenu]);

  useEffect(() => {
    if (!actionMenu) return;
    const openedAt = Date.now();
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (actionMenuRef.current?.contains(target)) return;
      closeActionMenu();
      if (event.button !== 0) return;
      const pressed = event.target instanceof Element ? event.target : null;
      if (pressed?.closest("[data-social-bubble]") && !pressed.closest("button, a, [data-chat-action]")) armReactionToggle();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeActionMenu();
    };
    const dismiss = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && actionMenuRef.current?.contains(target)) return;
      if (Date.now() - openedAt < 300) return;
      closeActionMenu();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("wheel", dismiss, { passive: true });
    window.addEventListener("touchmove", dismiss, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("wheel", dismiss);
      window.removeEventListener("touchmove", dismiss);
    };
  }, [actionMenu]);

  const handleBubbleClick = (msgId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (takeReactionToggle()) return;
    if (usesTouchMenus()) return;
    if (reactionMenuState?.msgId === msgId) {
      setReactionMenuState(null);
      return;
    }
    setReactionMenuState({
      msgId,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const handleBubblePointerDown = (msgId: string, event: React.PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("button, a, [data-chat-action]")) return;
    if (event.button === 2) {
      reactionWasOpen.current = reactionOpen.current;
      rightClickCloses.current = actionOpen.current;
      return;
    }
    if (event.button !== 0) return;
    if (!usesTouchMenus()) return;
    longPressRef.current = false;
    const timer = window.setTimeout(() => {
      swallowClick.current = true;
      longPressRef.current = true;
      lastTapRef.current = null;
      setReactionMenuState({ msgId, x: event.clientX, y: event.clientY });
      pressRef.current = null;
    }, 500);
    pressRef.current = { x: event.clientX, y: event.clientY, timer };
  };

  const handleBubblePointerMove = (event: React.PointerEvent) => {
    const held = pressRef.current;
    if (!held) return;
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 8) clearPress();
  };

  const handleBubblePointerUp = (msgId: string, event: React.PointerEvent) => {
    const held = Boolean(pressRef.current);
    clearPress();
    if (!usesTouchMenus() || !held || longPressRef.current) {
      longPressRef.current = false;
      return;
    }
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && last.id === msgId && now - last.at <= 320) {
      lastTapRef.current = null;
      swallowClick.current = true;
      openActionMenu(msgId, event.clientX, event.clientY);
      return;
    }
    lastTapRef.current = { id: msgId, at: now };
  };

  const handleBubbleContextMenu = (msgId: string, event: React.MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("button, a, [data-chat-action]")) return;
    event.preventDefault();
    clearPress();
    if (reactionWasOpen.current) {
      reactionWasOpen.current = false;
      setReactionMenuState(null);
      return;
    }
    if (rightClickCloses.current) {
      rightClickCloses.current = false;
      closeActionMenu();
      return;
    }
    if (usesTouchMenus()) {
      swallowClick.current = true;
      longPressRef.current = true;
      lastTapRef.current = null;
      setReactionMenuState({ msgId, x: event.clientX, y: event.clientY });
      return;
    }
    openActionMenu(msgId, event.clientX, event.clientY);
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-xs font-semibold text-gray-500">
        Loading <Wordmark chatsClassName="text-gray-900" />...
      </div>
    );
  }

  const currentRate = rateLabel(currentRoom);

  return (
    <div>
      <div className="flex h-[calc(var(--vv-height,100dvh)-var(--nav-h,5rem)-1.5rem)] min-h-[26rem] flex-col gap-3 sm:h-[calc(var(--vv-height,100dvh)-var(--nav-h,5rem)-3rem)]">
        <div role="tablist" aria-label="Social rooms" className="@container grid shrink-0 grid-cols-4 gap-1 overflow-hidden rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm sm:grid-cols-8">
          {rooms.map((room) => {
            const selected = currentRoom?.id === room.id;
            return (
              <button
                key={room.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setCurrentRoom(room)}
                className={`flex min-w-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-1 py-2 text-[clamp(8px,2.7cqw,13px)] font-bold transition sm:text-[clamp(8px,1.35cqw,13px)] ${
                  selected ? "bg-brand text-gray-900 shadow-sm" : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                #{room.name}
              </button>
            );
          })}
        </div>

      <div className="relative flex min-h-0 flex-1 gap-2 lg:gap-3">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="bg-gray-50 px-3 py-2.5 sm:px-5 sm:py-3 border-b border-gray-200 flex flex-wrap justify-between items-center gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-sm font-bold text-gray-900">{currentRoom?.name}</h3>
              <span className="text-[10px] text-money font-semibold bg-money-50 px-2 py-0.5 rounded border border-money-200">
                ● Live Feed ({currentRate}, emojis count as 4)
              </span>
              <span className="text-[10px] font-semibold text-gray-500">Messages last 24 hours.</span>
            </div>

            {username === "KingDavid" && currentRoom && (
              <button
                type="button"
                onClick={confirmClearRoomChat}
                className="text-[11px] bg-scarlet-50 hover:bg-scarlet-100 text-scarlet-dark font-bold px-2.5 py-1 rounded border border-scarlet-200 transition cursor-pointer"
                title="Purge all messages in this room"
              >
                <TrashMenuIcon className="mr-1 inline-block h-3.5 w-3.5 align-[-2px]" /> Clear Room Chat
              </button>
            )}
          </div>

          <div 
            ref={messagesPaneRef}
            onClick={() => reactionMenuState && setReactionMenuState(null)}
            className="relative min-h-0 flex-1 space-y-2 overflow-y-auto p-3 sm:p-4"
          >
            {messages.length === 0 ? (
              <p className="text-center text-xs text-gray-400 py-10">No messages from the last 24 hours. Say hello to start the conversation!</p>
            ) : (
              messages.map((msg) => {
                const isMe = msg.sender_username === username;
                const saved = bubbleStyle(msg.bubble_theme);
                const reactionsObj = msg.reactions || {};
                const parsed = parseRoomContent(msg.content);
                const petTrade = parsePetTradeMessage(msg.content);
                const linked = parseForwardLink(parsed.text);

                const counts: Record<string, number> = {};
                Object.entries(reactionsObj).forEach(([user, emoji]) => {
                  if (user === MESSAGE_REACTION_ORDER || !emoji) return;
                  counts[emoji] = (counts[emoji] || 0) + 1;
                });
                const stone = new Set<string>(SITE_REACTION_EMOJIS);
                const aggregatedPlaces = [
                  ...SITE_REACTION_EMOJIS.filter((emoji) => counts[emoji]),
                  ...Object.keys(counts).filter((emoji) => !stone.has(emoji)),
                ].map((emoji) => [emoji, counts[emoji]] as const);
                const reacted = Object.entries(reactionsObj).some(([user, emoji]) => user !== MESSAGE_REACTION_ORDER && emoji && user.toLowerCase() === username.toLowerCase());
                const removed = roomRemoved(msg.content);
                const quoteRemoved = parsed.reply ? removedLine(parsed.reply.text, username, parsed.reply.sender) : "";

                return (
                  <div key={msg.id} data-msg-id={msg.id} className={`flex w-full min-w-0 flex-col group ${isMe ? "items-end" : "items-start"}`}>
                    <div className="flex items-center space-x-2 px-1 mb-0.5">
                      <span className="text-[10px] font-bold text-gray-500"><Handle name={msg.sender_username} link /></span>
                    </div>

                    <div
                      data-social-bubble="1"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a, button, [data-chat-action]")) return;
                        handleBubbleClick(msg.id, e);
                      }}
                      onPointerDown={(event) => {
                        handleBubblePointerDown(msg.id, event);
                      }}
                      onPointerMove={handleBubblePointerMove}
                      onPointerUp={(event) => handleBubblePointerUp(msg.id, event)}
                      onPointerCancel={clearPress}
                      onContextMenu={(event) => {
                        handleBubbleContextMenu(msg.id, event);
                      }}
                      className={`relative w-fit min-w-0 max-w-full cursor-pointer touch-manipulation sm:max-w-md ${aggregatedPlaces.length > 0 ? (petTrade ? "mb-5" : "mb-2.5") : "mb-0.5"}`}
                    >
                      <div
                        style={petTrade ? undefined : saved?.style}
                        className={petTrade ? "max-w-full min-w-0" : `max-w-full min-w-0 overflow-hidden p-3 rounded-2xl whitespace-pre-wrap break-words [overflow-wrap:anywhere] shadow-2xs ${isMe ? "rounded-br-xs" : "rounded-bl-xs"} ${
                          saved ? saved.emojiOutline : isMe ? "bg-brand text-gray-900" : "bg-gray-100 text-gray-900"
                        }`}
                      >
                        {petTrade ? (
                          <PetTradeCard
                            tradeId={petTrade.id}
                            viewer={username}
                            sender={msg.sender_username}
                            recipient=""
                            fallbackName={petTrade.name}
                            fallbackCents={petTrade.cents}
                            fallbackPetNo={petTrade.pet_no}
                            fallbackVariation={petTrade.variation}
                          />
                        ) : removed ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium italic leading-tight text-gray-600">
                            <RemovedIcon />
                            {removedLine(msg.content, username, msg.sender_username)}
                          </span>
                        ) : parsed.reply && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              jumpToMessage(parsed.reply!.id);
                            }}
                            className="mb-2 block w-full rounded-lg border-l-4 border-brand/80 bg-black/5 px-2 py-1 text-left"
                          >
                            <span className="block text-[10px] font-black opacity-80">
                              {parsed.reply.sender.toLowerCase() === username.toLowerCase() ? "You" : atName(parsed.reply.sender)}
                            </span>
                            <span className={`flex items-center gap-1 truncate text-[11px] ${quoteRemoved ? "italic opacity-70" : "opacity-90"}`}>
                              {quoteRemoved ? <RemovedIcon className="h-3 w-3 shrink-0" /> : null}
                              {quoteRemoved || (parseForwardLink(parsed.reply.text) ? forwardLabel(parseForwardLink(parsed.reply.text)!.kind) : parsed.reply.text)}
                            </span>
                          </button>
                        )}
                        {petTrade || removed ? null : linked ? (
                          <ForwardedMessage {...linked} onOpen={() => setOpenedForward({ ...linked, messageId: msg.id })} />
                        ) : (
                          <div className="text-base font-medium leading-8">
                            <ChatText text={parsed.text} emojiClassName="h-6 w-6" animated />
                          </div>
                        )}
                      </div>

                      {aggregatedPlaces.length > 0 && (
                        <div title={reacted ? "You reacted" : undefined} className={`absolute z-10 flex items-center gap-0.5 rounded-full border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] shadow-sm ${petTrade ? "-bottom-3.5" : "-bottom-1.5"} ${isMe ? "right-3" : "left-3"} ${reacted ? "outline outline-1 outline-offset-1 outline-money-200" : ""}`}>
                          {aggregatedPlaces.map(([emoji, count], idx) => (
                            <span key={idx} className="flex items-center gap-0.5">
                              <Emoji emoji={emoji} className="h-3.5 w-3.5" />
                              {count > 1 && <span className="text-[9px] font-bold text-gray-500">{count}</span>}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {reactionMenuState && (
              <div
                className="absolute inset-0 z-[190]"
                onClick={() => setReactionMenuState(null)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setReactionMenuState(null);
                }}
              />
            )}

            {reactionMenuState && createPortal(
              <div
                style={{
                  position: "fixed",
                  top: `${reactionMenuState.y - 6}px`,
                  left: `${reactionMenuState.x}px`,
                  transform: `translate(calc(-50% + ${reactionNudge}px), -100%)`,
                }}
                ref={reactionBarRef}
                className="z-[200] flex w-max flex-nowrap items-center gap-0.5 rounded-full border border-gray-200 bg-white px-1.5 py-1 shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                {SITE_REACTION_EMOJIS.map((emoji) => {
                  const targetMsg = messages.find((m) => m.id === reactionMenuState.msgId);
                  const mine = Object.entries(targetMsg?.reactions || {}).find(
                    ([user, value]) => user !== MESSAGE_REACTION_ORDER && value && user.toLowerCase() === username.toLowerCase()
                  )?.[1];
                  const on = sameReaction(mine, emoji);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      title={emoji}
                      aria-pressed={on}
                      onClick={() => handleReaction(reactionMenuState.msgId, emoji, targetMsg?.reactions)}
                      className={`cursor-pointer rounded-full px-1 transition-transform hover:scale-125 ${on ? "scale-110 bg-money-50 outline outline-1 outline-offset-1 outline-money-200" : ""}`}
                    >
                      <Emoji emoji={emoji} className="h-5 w-5" animated />
                    </button>
                  );
                })}
              </div>,
              document.body
            )}

            {actionMenu && (() => {
              const target = messages.find((m) => m.id === actionMenu.msgId);
              if (!target) return null;
              const copyText = roomCopyText(target);
              return createPortal(
                <div
                  ref={actionMenuRef}
                  style={{
                    position: "fixed",
                    top: `${actionMenu.y - 6}px`,
                    left: `${actionMenu.x}px`,
                    transform: `translate(calc(-50% + ${actionNudge}px), -100%)`,
                  }}
                  className="z-[210] flex w-max shrink-0 divide-x divide-brand-deep overflow-hidden rounded-md border border-gray-300 bg-brand shadow-xl"
                  onClick={(event) => event.stopPropagation()}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    closeActionMenu();
                  }}
                >
                  <button
                    type="button"
                    title="Reply"
                    aria-label="Reply"
                    onClick={() => startReply(target)}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                  >
                    <ReplyIcon />
                  </button>
                  {copyText && (
                    <button
                      type="button"
                      title="Copy text"
                      aria-label="Copy text"
                      onClick={() => {
                        closeActionMenu();
                        void navigator.clipboard?.writeText(copyText);
                      }}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                    >
                      <CopyMenuIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Report"
                    aria-label="Report"
                    onClick={() => {
                      closeActionMenu();
                      const parsed = parseRoomContent(target.content);
                      const quote = roomRemoved(target.content)
                        ? removedLine(target.content, username, target.sender_username)
                        : parsed.text;
                      setReportTarget({ username: target.sender_username, quote });
                    }}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 21V4" />
                      <path d="M5 4h9.5l-1.6 3.2L14.5 11H5" />
                    </svg>
                  </button>
                  {canRemoveRoomMessage(target) && (
                    <button
                      type="button"
                      title="Delete message"
                      aria-label="Delete message"
                      onClick={() => confirmRemoveRoomMessage(target)}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center bg-scarlet text-white transition hover:bg-scarlet-dark"
                    >
                      <TrashMenuIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>,
                document.body
              );
            })()}

            <div ref={messagesEndRef} />
          </div>

          {replyTo && (
            <div className="flex shrink-0 items-start gap-2 border-t border-gray-100 bg-amber-50 px-3 py-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand text-gray-900">
                <ReplyIcon />
              </span>
              <button type="button" onClick={() => jumpToMessage(replyTo.id)} className="min-w-0 flex-1 cursor-pointer text-left">
                <span className="block text-[10px] font-black text-amber-800">
                  Replying to {replyTo.sender.toLowerCase() === username.toLowerCase() ? "yourself" : <Handle name={replyTo.sender} link />}
                </span>
                <span className="block truncate text-xs text-gray-700">{replyTo.text}</span>
              </button>
              <button
                type="button"
                title="Cancel reply"
                aria-label="Cancel reply"
                onClick={() => setReplyTo(null)}
                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-200 hover:text-gray-900"
              >
                ✕
              </button>
            </div>
          )}

          <form
            ref={inputBarRef}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSendMessage();
            }}
            className="relative z-[50] flex shrink-0 items-end gap-1 border-t border-gray-200 bg-white p-2 sm:p-3"
          >
            {debitFloats.map((item) => (
              <span
                key={item.id}
                className="chat-debit-float text-outline-white pointer-events-none absolute z-[60] whitespace-nowrap font-mono text-sm font-black text-scarlet"
                style={{ left: item.left, top: item.top }}
              >
                {item.text}
              </span>
            ))}
            {showEmojiPicker && (
              <>
                <button
                  type="button"
                  aria-label="Close emoji"
                  className="fixed inset-0 z-40 cursor-default bg-transparent"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    setShowEmojiPicker(false);
                  }}
                />
                <div className="absolute bottom-full right-3 z-[60] mb-1 flex h-72 w-[min(calc(100%-1.5rem),20rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl pointer-events-auto">
                  <div className="flex shrink-0 items-center justify-between gap-2 bg-black px-3 py-2 text-white">
                    <p className="flex items-center gap-1.5 text-sm font-bold">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 text-brand" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
                      </svg>
                      Emoji
                    </p>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setShowEmojiPicker(false)}
                      aria-label="Close emoji"
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="grid min-h-0 flex-1 grid-cols-8 content-start gap-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-gray-50 p-2">
                    {CHAT_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertEmoji(emoji)}
                        className="group flex aspect-square w-full cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white shadow-2xs transition hover:border-brand hover:shadow-sm"
                        title={`Insert ${emoji}`}
                      >
                        <Emoji emoji={emoji} className="h-6 w-6 transition group-hover:scale-110" animated={false} />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="relative z-[55] flex min-h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
              <div className="relative max-h-24 min-h-8 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
                <LiveText store={roomText}>
                  {(text) => !text && (
                    <span className="pointer-events-none absolute left-3 top-1 truncate text-base font-medium leading-6 text-gray-400">
                      Message #{currentRoom?.name || "room"}...
                    </span>
                  )}
                </LiveText>
                <div
                  ref={inputRef}
                  contentEditable
                  spellCheck={false}
                  role="textbox"
                  aria-multiline="true"
                  aria-label={`Message #${currentRoom?.name || "room"} (${currentRate})`}
                  suppressContentEditableWarning
                  onInput={(event) => {
                    const native = event.nativeEvent as InputEvent;
                    if (native.isComposing) return;
                    imagifyComposerEmojis(event.currentTarget);
                    autoEmojiRef.current = native.inputType?.startsWith("insert") ? applyComposerEmoticon(event.currentTarget) : null;
                    applyComposerLinks(event.currentTarget);
                    roomText.set(readComposer(event.currentTarget));
                  }}
                  onCompositionEnd={(event) => {
                    imagifyComposerEmojis(event.currentTarget);
                    autoEmojiRef.current = applyComposerEmoticon(event.currentTarget);
                    applyComposerLinks(event.currentTarget);
                    roomText.set(readComposer(event.currentTarget));
                  }}
                  onPaste={(event) => {
                    event.preventDefault();
                    const pasted = event.clipboardData.getData("text/plain");
                    const selection = window.getSelection();
                    if (!pasted || !selection || !selection.rangeCount) return;
                    const range = selection.getRangeAt(0);
                    range.deleteContents();
                    range.insertNode(document.createTextNode(pasted));
                    range.collapse(false);
                    imagifyComposerEmojis(event.currentTarget);
                    applyComposerLinks(event.currentTarget);
                    roomText.set(readComposer(event.currentTarget));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Backspace" && backspaceComposerChip(event.currentTarget)) {
                      event.preventDefault();
                      roomText.set(readComposer(event.currentTarget));
                      return;
                    }
                    if (event.key === "Backspace" && autoEmojiRef.current) {
                      const made = autoEmojiRef.current;
                      autoEmojiRef.current = null;
                      if (revertComposerEmoticon(event.currentTarget, made)) {
                        event.preventDefault();
                        roomText.set(readComposer(event.currentTarget));
                        return;
                      }
                    }
                    const composing = event.nativeEvent.isComposing || event.keyCode === 229;
                    if (event.key === "Enter" && !event.shiftKey && !composing) {
                      event.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  className="box-border w-full whitespace-pre-wrap break-words px-3 py-1 text-base font-medium leading-6 text-gray-900 outline-none"
                />
              </div>
              <LiveText store={roomText}>
                {(text) => {
                  const draftCents = roomTextCents(text.trim(), rateOf(currentRoom));
                  if (draftCents <= 0 || !text.trim()) return null;
                  return (
                    <span className="flex h-8 shrink-0 items-center self-end pl-1 pr-2 font-mono text-[11px] font-bold leading-none text-scarlet">
                      -{formatCredit(draftCents)}
                    </span>
                  );
                }}
              </LiveText>
              <LiveText store={roomText}>
                {(text) => (
              <button
                ref={sendButtonRef}
                type="button"
                aria-label="Send"
                title={`Send (${currentRate}, emojis count as 4)`}
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  setShowEmojiPicker(false);
                  setReactionMenuState(null);
                  if (!text.trim()) return;
                  void handleSendMessage();
                }}
                disabled={!text.trim()}
                className="relative z-[70] flex min-h-8 shrink-0 cursor-pointer flex-col items-center justify-center self-stretch bg-brand px-2.5 text-gray-900 transition hover:bg-brand-hover disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3.4 20.4 21.85 12.5a.55.55 0 0 0 0-1L3.4 3.6a.55.55 0 0 0-.77.6L4.2 10.6l9.3 1.4-9.3 1.4-1.57 6.4a.55.55 0 0 0 .77.6Z" />
                </svg>
              </button>
                )}
              </LiveText>
            </div>
            <div className="relative z-[55] flex shrink-0 items-center self-center rounded-md border border-gray-300 bg-brand shadow-inner">
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setReactionMenuState(null);
                  setShowEmojiPicker((open) => !open);
                }}
                title="Insert emoji"
                aria-label="Insert emoji"
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-l-[5px] border-r border-brand-deep text-gray-900 transition hover:bg-brand-hover ${showEmojiPicker ? "bg-brand-hover" : ""}`}
              >
                <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
                </svg>
              </button>
              <button
                type="button"
                title="Trade a pet"
                aria-label="Trade a pet"
                onClick={() => {
                  setShowEmojiPicker(false);
                  setShowPets(true);
                }}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-r-[5px] text-gray-900 transition hover:bg-brand-hover"
              >
                <PetTradeHandIcon className="h-[58%] w-[58%]" />
              </button>
            </div>
          </form>
        </div>

        {!membersOpen && (
          <button
            type="button"
            onClick={() => setMembersOpen(true)}
            aria-expanded={false}
            aria-controls="room-members"
            title="Show members"
            className="flex w-8 shrink-0 cursor-pointer flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-gray-600 shadow-sm transition hover:bg-gray-50 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-black leading-none text-gray-900">{people.length}</span>
            <span className="text-[10px] font-bold uppercase tracking-wider [writing-mode:vertical-rl]">Members</span>
          </button>
        )}

        <aside
          id="room-members"
          className={`${membersOpen ? "absolute inset-y-0 right-0 z-30 flex w-[min(88%,18rem)] shadow-2xl" : "hidden"} min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm lg:static lg:z-auto lg:flex lg:w-60 lg:shrink-0 lg:shadow-sm xl:w-64`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-gray-200 bg-gray-50 px-3 py-2.5">
            <h2 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">In this room ({people.length})</h2>
            <button
              type="button"
              onClick={() => setMembersOpen(false)}
              aria-label="Hide members"
              title="Hide members"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-200 hover:text-gray-900 lg:hidden"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto">
            {people.length === 0 && <p className="px-3 py-3 text-[10px] text-gray-400">No one is in this room right now.</p>}
            {people.map((person) => {
              const female = person.gender?.toLowerCase() === "female";
              const age = ageFromDob(person.dob);
              const isSelf = person.username.toLowerCase() === visitorName.toLowerCase();
              return (
                <div key={person.username} className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => openPayDialog(person.username)}
                        title={`Pay ${atName(person.username)}`}
                        aria-label={`Pay ${atName(person.username)}`}
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-brand text-gray-900 shadow-inner transition hover:bg-brand-hover"
                      >
                        <span className="text-xs font-bold leading-none">⇄</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => router.push(`/user/${encodeURIComponent(person.username)}`)}
                      title={atName(person.username)}
                      className={`min-w-0 shrink cursor-pointer truncate rounded px-1.5 py-0.5 text-left font-black uppercase hover:underline ${
                        female ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"
                      }`}
                    >
                      <Handle name={person.username} />
                    </button>
                  </span>
                  <span className="shrink-0 text-gray-500">{age ?? "N/A"}</span>
                  <span className="min-w-0 flex-1 truncate text-gray-500" title={person.country || undefined}>
                    {person.country || "N/A"}
                  </span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
      </div>

      {reportTarget && (
        <ReportToAdmin
          viewer={username}
          username={reportTarget.username}
          kind="room message"
          quote={reportTarget.quote}
          onClose={() => setReportTarget(null)}
        />
      )}

      {openedForward && (
        <ForwardPreview
          link={openedForward}
          messageId={openedForward.messageId}
          username={username}
          onClose={() => setOpenedForward(null)}
        />
      )}

      {/* UNIFIED DESTRUCTIVE CONFIRMATION MODAL */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[250]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">{confirmModal.title}</h3>
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">{confirmModal.message}</p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmModal.onConfirm;
                    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                    if (action) await action();
                  }}
                  className="w-1/2 py-2 rounded text-xs font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showPets && currentUsername && (
        <PetTradeDialog viewer={currentUsername} roomId={currentRoom?.id} onClose={() => setShowPets(false)} />
      )}
    </div>
  );
}