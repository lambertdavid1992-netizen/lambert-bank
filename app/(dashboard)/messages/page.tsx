"use client";

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Suspense, startTransition } from "react";
import FastField from "@/components/FastField";
import { LiveText, useLiveText } from "@/lib/liveText";
import Handle, { atName } from "@/components/AdminBadge";
import { createPortal } from "react-dom";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter, useSearchParams } from "next/navigation";
import { compressImageFile, extractStoragePath } from "@/lib/imageUtils";
import {
  applyComposerEmoticon,
  applyComposerLinks,
  backspaceComposerChip,
  caretAtComposerStart,
  imagifyComposerEmojis,
  insertComposerEmoji,
  readComposer,
  renderComposer,
  revertComposerEmoticon,
} from "@/lib/composer";
import { compressVideoFile } from "@/lib/compressVideo";
import { Emoji, EmojiText } from "@/components/Emoji";
import { applyMessageReaction, clickedReactionOrder, MESSAGE_REACTION_ORDER, sameReaction, SITE_REACTION_EMOJIS } from "@/lib/reactions";
import { armReactionToggle, takeReactionToggle } from "@/lib/clickGuard";
import { usesTouchMenus } from "@/lib/menuGestures";
import ChatText from "@/components/ChatText";
import { ForwardedMessage } from "@/components/ForwardLink";
import ForwardPreview from "@/components/ForwardPreview";
import { forwardLabel, parseForwardLink, type ForwardLink } from "@/lib/forwardLink";
import PdfPages from "@/components/PdfPages";
import Wordmark from "@/components/Wordmark";
import { openPayDialog } from "@/components/PaySomeone";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import {
  MORE_MATCHES_HINT,
  SEARCHING_TEXT,
  SEARCH_RESULT_LIMIT,
  cleanUserSearchInput,
  moveHighlight,
  scrollHighlightIntoView,
  userSearchFilter,
  userSearchMissingText,
} from "@/lib/search";
import { announceCall, isCallInProgress, releaseCallSlot, tryClaimCallSlot } from "@/components/CallCenter";
import GiftPicker from "@/components/GiftPicker";
import { GiftBubble } from "@/components/GiftOpen";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog, PetTradeHandIcon } from "@/components/PetTradeDialog";
import { parsePetTradeMessage } from "@/lib/pets";
import { CHAT_EMOJIS } from "@/lib/chatEmojis";
import {
  CHAT_BACKGROUNDS,
  DEFAULT_CHAT_BACKGROUND,
  chatBackgroundLabel,
  chatBackgroundStyle,
  isChatBackgroundId,
  type ChatBackgroundId,
} from "@/lib/chatBackgrounds";
import { playMoneySound } from "@/lib/moneySounds";
import { bubbleStyle } from "@/lib/theme";
import { useSiteTheme } from "@/lib/useSiteTheme";
import { draftKey, loadDraftFiles, loadDraftText, saveDraftFiles, saveDraftText } from "@/lib/chatDrafts";
import { readSession } from "@/lib/authSession";
import {
  CALL_BLOCK_CENTS,
  CALL_BLOCK_SECONDS,
  CALL_CENTS_PER_SECOND,
  GIFTS,
  formatDuration,
  type CallKind,
  MESSAGE_CHAR_LIMIT,
  canDirectMessage,
  formatCredit,
  loadCard,
  messageChars,
  messageTextCents,
  parseCall,
  parseGift,
  patchCard,
  pushAlert,
  stamp,
} from "@/lib/socialUpgrade";
import type { ChatItemKind } from "@/lib/chatLedger";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { removalNotice, removedLine } from "@/lib/removalNotice";
import RemovedIcon from "@/components/RemovedIcon";
import { CopyMenuIcon, TrashMenuIcon } from "@/components/ActionMenu";
import { ReportToAdmin } from "@/components/ReplyChat";

const CHAT_FILES_BUCKET = "chat-files";
const CALL_RING_MS = 45000;

const ReplyIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

// Total paid to the sender for files the receiver has opened in this message.
const openedFileCents = (content: string) => {
  if (!content.startsWith("[CHAT]")) return 0;
  try {
    const files = JSON.parse(content.slice("[CHAT]".length))?.f;
    return Array.isArray(files) ? files.reduce((sum: number, file: any) => sum + (file?.os ? Number(file.oc) || 0 : 0), 0) : 0;
  } catch {
    return 0;
  }
};

function limitMessageText(value: string, limit: number) {
  const chars = Array.from(value);
  if (chars.length <= limit) return { text: value, truncated: false };
  return { text: chars.slice(0, Math.max(0, limit)).join(""), truncated: true };
}

function ComposerAttachment({ id, file, kind, onRemove }: { id: string; file: File; kind: "video" | "image" | "voice" | "file"; onRemove: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (kind === "file" || kind === "voice") return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, kind]);

  return (
    <div data-pending-id={id} className="box-border flex h-8 w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden border-b border-gray-200 bg-white px-2">
      {kind === "image" && url ? (
        <img src={url} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />
      ) : kind === "video" && url ? (
        <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="pointer-events-none h-6 w-6 shrink-0 rounded bg-black object-cover" />
      ) : (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-gray-100">
          <Emoji emoji={kind === "voice" ? "🎙️" : "📄"} className="h-4 w-4" />
        </span>
      )}
      <span className="block min-w-0 flex-1 truncate overflow-hidden text-ellipsis whitespace-nowrap text-[10px] font-bold text-gray-900" title={file.name}>{file.name}</span>
      <button type="button" aria-label={`Remove ${file.name}`} onClick={onRemove} className="shrink-0 cursor-pointer text-sm font-bold leading-none text-gray-500">×</button>
    </div>
  );
}

type ChatReply = { id: string; sender: string; text: string };

interface Message {
  id: string;
  sender_username: string;
  recipient_username: string;
  content: string;
  created_at: string;
  is_read?: boolean;
  reactions?: Record<string, string>;
}

interface MemberProfile {
  username: string;
  photo_url?: string;
  balance_cents?: number;
  first_name?: string | null;
  last_name?: string | null;
  unreadCount?: number;
  lastMessageAt?: string;
}


export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-xs font-semibold text-gray-500">Loading messages...</div>}>
      <MessagesPageContent />
    </Suspense>
  );
}

function MessagesPageContent() {
  const router = useRouter();
  const myBubble = bubbleStyle(useSiteTheme())!;
  const supabase = useMemo(
    () =>
      createBrowserClient(
        "https://bucijzexpxsuxvsnwwyu.supabase.co",
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
      ),
    []
  );

  const [loading, setLoading] = useState<boolean>(true);
  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [isApproved, setIsApproved] = useState<boolean>(false);
  const [conversations, setConversations] = useState<MemberProfile[]>([]);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<MemberProfile[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchActive, setSearchActive] = useState(0);

  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
  const withParam = useSearchParams().get("with") || "";
  const requestedChat = useRef<string | undefined>(undefined);
  if (requestedChat.current === undefined) {
    requestedChat.current = withParam;
  }
  const [messages, setMessages] = useState<Message[]>([]);
  const [, setCallClock] = useState(0);

  const composerText = useLiveText();
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  // Keep the emoji grid mounted after first open so closing it (e.g. on send) stays cheap.
  const [emojiPickerReady, setEmojiPickerReady] = useState(false);
  const [showGifts, setShowGifts] = useState(false);
  const [showPets, setShowPets] = useState(false);
  const [friendBlocked, setFriendBlocked] = useState(false);
  const [translated, setTranslated] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const sendLockRef = useRef(false);
  const selectedFriendRef = useRef<string | null>(null);
  selectedFriendRef.current = selectedFriend;
  const currentUsernameRef = useRef(currentUsername);
  currentUsernameRef.current = currentUsername;
  const draftSaveTimer = useRef(0);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [uploadLabel, setUploadLabel] = useState("Sending file...");
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<{ id: string; file: File; cents: number; voice?: boolean }[]>([]);
  const [cameraError, setCameraError] = useState("");
  const [cameraNative, setCameraNative] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const [debitFloats, setDebitFloats] = useState<{ id: number; text: string; left: number; top: number }[]>([]);
  const [creditFloats, setCreditFloats] = useState<{ id: number; text: string; note: string; left: number; top: number }[]>([]);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const giftButtonRef = useRef<HTMLButtonElement>(null);
  const inputBarRef = useRef<HTMLDivElement>(null);

  // View-Once lightbox modal state
  const [selectedViewOnce, setSelectedViewOnce] = useState<{
    msg: Message;
    url: string;
    path?: string;
    playbackUrl?: string;
    fileBytes?: ArrayBuffer;
    mime?: string;
    name: string;
    kind: "image" | "video" | "audio" | "pdf";
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  // Click & Hold reaction menu state
  const [reactionEmojiOpen, setReactionEmojiOpen] = useState(false);
  const [reactionMenuState, setReactionMenuState] = useState<{
    msgId: string;
    x: number;
    y: number;
  } | null>(null);
  const reactionMenuRef = useRef<HTMLDivElement>(null);
  const reactionEmojiRef = useRef<HTMLDivElement>(null);
  const [actionMenu, setActionMenu] = useState<{ msgId: string; x: number; y: number } | null>(null);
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
  const [replyTo, setReplyTo] = useState<ChatReply | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Message | null>(null);
  const [reportTarget, setReportTarget] = useState<{ username: string; quote: string } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [flashMessageId, setFlashMessageId] = useState("");
  const [openedForward, setOpenedForward] = useState<ForwardLink | null>(null);

  // Refs for tracking emoji picker and file upload
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const otherInputRef = useRef<HTMLInputElement>(null);
  const photoCaptureRef = useRef<HTMLInputElement>(null);
  const videoCaptureRef = useRef<HTMLInputElement>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceKeepRef = useRef(true);

  // Modal state for wiping chat history
  const [showBlockedNotice, setShowBlockedNotice] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [showWipeModal, setShowWipeModal] = useState<boolean>(false);
  const [wipeTargetUser, setWipeTargetUser] = useState<string>("");

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const composerScrollRef = useRef<HTMLDivElement>(null);
  const [emojiAnchor, setEmojiAnchor] = useState<{ left: number; top: number; height: number } | null>(null);
  const emojiClickXRef = useRef(0);
  const wordLimitNoticeAt = useRef(0);
  const pendingCountRef = useRef(0);
  const draftReadyRef = useRef("");
  const autoEmojiRef = useRef<{ img: HTMLElement; token: string } | null>(null);
  const loadedChatRef = useRef("");
  const notifyWordLimit = () => {
    if (Date.now() - wordLimitNoticeAt.current < 4000) return;
    wordLimitNoticeAt.current = Date.now();
    openSiteNotice("Message limit reached", "A message can have up to 25,000 characters. Send this one, then continue in a new message.");
  };
  const rememberComposer = (text: string) => {
    composerText.set(text);
    window.clearTimeout(draftSaveTimer.current);
    draftSaveTimer.current = window.setTimeout(() => {
      const name = currentUsernameRef.current;
      const friend = selectedFriendRef.current;
      if (!name || !friend) return;
      const key = draftKey(name, friend);
      if (draftReadyRef.current !== key) return;
      saveDraftText(key, composerText.get());
    }, 400);
  };
  const enforceComposerLimit = (field: HTMLElement) => {
    const text = readComposer(field);
    const fit = limitMessageText(text, MESSAGE_CHAR_LIMIT);
    if (fit.truncated) {
      renderComposer(field, fit.text);
      notifyWordLimit();
    }
    rememberComposer(fit.text);
  };

  const placeEmojiPicker = useCallback(() => {
    const button = emojiButtonRef.current;
    if (!button) return;
    const width = Math.min(320, window.innerWidth - 16);
    const rect = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewTop = viewport ? viewport.offsetTop : 0;
    const navHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 0;
    const ceiling = window.innerWidth < 768 ? viewTop + navHeight + 4 : viewTop + 8;
    const floor = rect.top - 6;
    const height = Math.max(96, Math.min(288, floor - ceiling));
    const x = emojiClickXRef.current || rect.left;
    const left = Math.min(Math.max(8, x - width / 2), window.innerWidth - width - 8);
    setEmojiAnchor({ left, top: Math.max(ceiling, floor - height), height });
  }, []);
  const blockRead = useRef(0);

  const isKingDavid = currentUsername.toLowerCase() === "kingdavid";

  // Automatically reset message input text and collapse height whenever you switch chat threads
  useEffect(() => {
    window.clearTimeout(draftSaveTimer.current);
    composerText.set("");
    setPendingFiles([]);
    setShowEmojiPicker(false);
    if (composerRef.current) composerRef.current.replaceChildren();
    draftReadyRef.current = "";
    if (!currentUsername || !selectedFriend) return;
    const key = draftKey(currentUsername, selectedFriend);
    let cancelled = false;
    const text = loadDraftText(key);
    if (text && composerRef.current) {
      renderComposer(composerRef.current, text);
      composerText.set(text);
    }
    loadDraftFiles(key).then((files) => {
      if (cancelled) return;
      if (files.length) setPendingFiles(files);
      draftReadyRef.current = key;
    });
    return () => {
      cancelled = true;
    };
  }, [currentUsername, selectedFriend]);

  useEffect(() => {
    if (!selectedFriend) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("with") === selectedFriend) return;
    params.set("with", selectedFriend);
    window.history.replaceState(null, "", `/messages?${params.toString()}`);
  }, [selectedFriend]);

  useEffect(() => {
    if (!currentUsername || !selectedFriend) return;
    const key = draftKey(currentUsername, selectedFriend);
    if (draftReadyRef.current !== key) return;
    void saveDraftFiles(key, pendingFiles);
  }, [pendingFiles, currentUsername, selectedFriend]);

  useEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    const guard = (event: InputEvent) => {
      if (event.inputType === "deleteContentBackward" && pendingCountRef.current > 0 && caretAtComposerStart(field)) {
        event.preventDefault();
        setPendingFiles((current) => current.slice(0, -1));
        return;
      }
      if (!event.inputType.startsWith("insert") || !event.cancelable) return;
      const lineBreak = event.inputType === "insertParagraph" || event.inputType === "insertLineBreak";
      const added = lineBreak ? "\n" : event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
      const selection = window.getSelection();
      const replacing = selection && !selection.isCollapsed ? selection.toString() : "";
      const current = readComposer(field);
      const base = replacing ? current.replace(replacing, "") : current;
      if (messageChars(base + added) > MESSAGE_CHAR_LIMIT) {
        event.preventDefault();
        notifyWordLimit();
      }
    };
    field.addEventListener("beforeinput", guard);
    return () => field.removeEventListener("beforeinput", guard);
  }, [selectedFriend]);

  useEffect(() => {
    if (!currentUsername || !selectedFriend) return;
    const read = ++blockRead.current;
    loadCard(supabase, currentUsername).then((card) => {
      if (blockRead.current !== read) return;
      setFriendBlocked(card.blocks.some((name) => name.toLowerCase() === selectedFriend.toLowerCase()));
    });
  }, [currentUsername, selectedFriend, supabase]);

  // Global listener: closes emoji picker when clicking outside
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        showEmojiPicker &&
        emojiPickerRef.current &&
        !emojiPickerRef.current.contains(target) &&
        emojiButtonRef.current &&
        !emojiButtonRef.current.contains(target)
      ) {
        setShowEmojiPicker(false);
      }
    };

    document.addEventListener("mousedown", handleGlobalClick);
    document.addEventListener("touchstart", handleGlobalClick);

    return () => {
      document.removeEventListener("mousedown", handleGlobalClick);
      document.removeEventListener("touchstart", handleGlobalClick);
    };
  }, [showEmojiPicker]);

  useEffect(() => {
    if (!selectedFriend) return;
    const viewport = window.visualViewport;
    const pin = () => {
      if (window.innerWidth >= 768) return;
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      const scroller = document.scrollingElement;
      if (scroller && scroller.scrollTop !== 0) scroller.scrollTop = 0;
    };
    const pinSoon = () => {
      pin();
      requestAnimationFrame(pin);
      window.setTimeout(pin, 120);
      window.setTimeout(pin, 350);
    };
    viewport?.addEventListener("resize", pinSoon);
    viewport?.addEventListener("scroll", pin);
    window.addEventListener("scroll", pin);
    document.addEventListener("focusin", pinSoon);
    return () => {
      viewport?.removeEventListener("resize", pinSoon);
      viewport?.removeEventListener("scroll", pin);
      window.removeEventListener("scroll", pin);
      document.removeEventListener("focusin", pinSoon);
    };
  }, [selectedFriend]);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const viewport = window.visualViewport;
    const sync = () => placeEmojiPicker();
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [showEmojiPicker, placeEmojiPicker]);

  useEffect(() => {
    pendingCountRef.current = pendingFiles.length;
    const scroller = composerScrollRef.current;
    const id = pendingFiles[pendingFiles.length - 1]?.id;
    const node = id ? scroller?.querySelector(`[data-pending-id="${CSS.escape(id)}"]`) : null;
    if (!scroller || !(node instanceof HTMLElement)) return;
    const top = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTop = top;
  }, [pendingFiles]);

  // Helper function to sort conversations: unread first, then recent timestamp, then alphabetical
  const sortConversationsList = (list: MemberProfile[]) => {
    return [...list].sort((a, b) => {
      const unreadA = a.unreadCount || 0;
      const unreadB = b.unreadCount || 0;
      if (unreadA > 0 && unreadB === 0) return -1;
      if (unreadB > 0 && unreadA === 0) return 1;

      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      if (timeA !== timeB) {
        return timeB - timeA;
      }

      return a.username.localeCompare(b.username);
    });
  };

  const loadConversations = useCallback(
    async (username: string, approved: boolean) => {
      try {
        const contactSet = new Set<string>();
        const lastMessageMap: Record<string, string> = {};

        if (!approved) {
          contactSet.add("KingDavid");
        } else {
          const { data: msgHistory } = await supabase
            .from("messages")
            .select("sender_username, recipient_username, created_at")
            .or(`sender_username.eq.${username},recipient_username.eq.${username}`)
            .order("created_at", { ascending: false });

          msgHistory?.forEach((m) => {
            const partner =
              m.sender_username.toLowerCase() === username.toLowerCase()
                ? m.recipient_username
                : m.sender_username;
            contactSet.add(partner);
            if (!lastMessageMap[partner] || new Date(m.created_at) > new Date(lastMessageMap[partner])) {
              lastMessageMap[partner] = m.created_at;
            }
          });

          if (username.toLowerCase() !== "kingdavid") {
            const { data: friendships } = await supabase
              .from("friendships")
              .select("sender_username, receiver_username")
              .eq("status", "accepted")
              .or(`sender_username.eq.${username},receiver_username.eq.${username}`);

            friendships?.forEach((f) => {
              const friendName =
                f.sender_username.toLowerCase() === username.toLowerCase()
                  ? f.receiver_username
                  : f.sender_username;
              contactSet.add(friendName);
            });
          }
        }

        const usernames = Array.from(contactSet);
        if (usernames.length > 0) {
          const { data: profilesData } = await supabase
            .from("profiles")
            .select("username, photo_url, balance_cents")
            .in("username", usernames);

          const { data: unreadData } = await supabase
            .from("messages")
            .select("sender_username")
            .eq("recipient_username", username)
            .eq("is_read", false);

          const unreadMap: Record<string, number> = {};
          unreadData?.forEach((m) => {
            unreadMap[m.sender_username] = (unreadMap[m.sender_username] || 0) + 1;
          });

          if (profilesData) {
            const profilesWithDetails = profilesData.map((p) => ({
              ...p,
              unreadCount: unreadMap[p.username] || 0,
              lastMessageAt: lastMessageMap[p.username] || undefined,
            }));

            const requested = requestedChat.current || null;
            if (requested) requestedChat.current = "";
            const existingMap = new Map<string, MemberProfile>();
            profilesWithDetails.forEach((p) => {
              if (!canDirectMessage(username, p.username)) return;
              if (username.toLowerCase() === "kingdavid" && !lastMessageMap[p.username] && p.username.toLowerCase() !== requested?.toLowerCase()) {
                return;
              }
              existingMap.set(p.username.toLowerCase(), {
                ...p,
                unreadCount: p.unreadCount ?? 0,
                lastMessageAt: p.lastMessageAt,
              });
            });
            if (requested && !canDirectMessage(username, requested)) {
              openSiteNotice("Messages", "You can only message someone else.");
            } else if (requested && !existingMap.has(requested.toLowerCase())) {
              const { data: person } = await supabase
                .from("profiles")
                .select("username, photo_url, balance_cents")
                .ilike("username", requested)
                .maybeSingle();
              if (person?.username) {
                existingMap.set(person.username.toLowerCase(), { ...person, unreadCount: 0 });
              }
            }
            setConversations(sortConversationsList(Array.from(existingMap.values())));

            if (requested && canDirectMessage(username, requested)) {
              const match = Array.from(existingMap.values()).find((person) => person.username.toLowerCase() === requested.toLowerCase());
              setSelectedFriend(match?.username || requested);
            } else if (!selectedFriend && window.innerWidth >= 768 && profilesWithDetails.length > 0) {
              const activeWithMsgs = profilesWithDetails.filter((p) => lastMessageMap[p.username] && canDirectMessage(username, p.username));
              if (activeWithMsgs.length > 0) {
                setSelectedFriend(sortConversationsList(activeWithMsgs)[0].username);
              }
            }
          }
        } else {
          const requested = requestedChat.current || null;
          if (requested) requestedChat.current = "";
          if (!requested || !canDirectMessage(username, requested)) {
            if (requested) openSiteNotice("Messages", "You can only message someone else.");
            setConversations([]);
          } else {
            const { data: person } = await supabase
              .from("profiles")
              .select("username, photo_url, balance_cents")
              .ilike("username", requested)
              .maybeSingle();
            if (person?.username) {
              setConversations([{ ...person, unreadCount: 0 }]);
              setSelectedFriend(person.username);
            } else {
              setConversations([]);
              setSelectedFriend(requested);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load conversations:", err);
      }
    },
    [supabase, selectedFriend]
  );

  const lastWithParam = useRef(withParam);
  useEffect(() => {
    if (lastWithParam.current === withParam) return;
    lastWithParam.current = withParam;
    if (!withParam || !currentUsername) return;
    if (selectedFriendRef.current?.toLowerCase() === withParam.toLowerCase()) return;
    requestedChat.current = withParam;
    loadConversations(currentUsername, isApproved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withParam]);

  useEffect(() => {
    async function init() {
      try {
        const session = await readSession(supabase);
        if (!session) {
          router.push("/login");
          return;
        }

        let username = "";
        let approved = false;

        if (session.user.email?.toLowerCase() === "admin@admin.com") {
          username = "KingDavid";
          approved = true;
        } else {
          const { data: profile } = await supabase
            .from("profiles")
            .select("username, is_approved")
            .eq("user_id", session.user.id)
            .single();
          if (profile) {
            username = profile.username;
            approved = true;
          }
        }

        if (!username) {
          console.error("Profile missing for signed-in user");
          return;
        }
        setCurrentUsername(username);
        setIsApproved(approved);

        await loadConversations(username, approved);
      } catch (err) {
        console.error("Initialization failed:", err);
      } finally {
        setLoading(false);
      }
    }

    init();
  }, [router, supabase, loadConversations]);

  useEffect(() => {
    if (!isApproved) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const query = userSearchFilter(searchQuery);
    if (!query) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      const lookup = supabase
        .from("profiles")
        .select("username, photo_url, balance_cents, first_name, last_name");
      const scoped = currentUsername.toLowerCase() === "kingdavid" ? lookup : lookup.neq("username", currentUsername);
      const { data, error } = await scoped.or(query).order("username").limit(SEARCH_RESULT_LIMIT + 1);

      if (!error && data) {
        setSearchResults(data.slice(0, SEARCH_RESULT_LIMIT));
        setSearchHasMore(data.length > SEARCH_RESULT_LIMIT);
        setSearchActive(0);
      }
      setIsSearching(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, currentUsername, supabase, isApproved]);

  // Re-render when a ringing call request runs out, so its Accept button turns into "Unanswered".
  useEffect(() => {
    const now = Date.now();
    const answered = new Set(
      messages.map((m) => parseCall(m.content)).filter((c) => c && c.status !== "request").map((c) => c!.id)
    );
    const expiries = messages
      .filter((m) => {
        const call = parseCall(m.content);
        return call?.status === "request" && !answered.has(call.id);
      })
      .map((m) => new Date(m.created_at).getTime() + CALL_RING_MS - now)
      .filter((ms) => ms > 0);
    if (!expiries.length) return;
    const timer = window.setTimeout(() => setCallClock((tick) => tick + 1), Math.min(...expiries) + 250);
    return () => window.clearTimeout(timer);
  }, [messages]);

  const fetchMessages = useCallback(
    async (targetUser: string) => {
      if (!currentUsername || !targetUser) return;

      // Only clear when switching chats; refreshing the open chat keeps the list (and scroll position) in place.
      if (loadedChatRef.current.toLowerCase() !== targetUser.toLowerCase()) setMessages([]);
      loadedChatRef.current = targetUser;

      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(
          `and(sender_username.eq.${currentUsername},recipient_username.eq.${targetUser}),and(sender_username.eq.${targetUser},recipient_username.eq.${currentUsername})`
        )
        .order("created_at", { ascending: true });

      if (!error && data) {
        setMessages(data);

        await supabase
          .from("messages")
          .update({ is_read: true })
          .eq("sender_username", targetUser)
          .eq("recipient_username", currentUsername)
          .eq("is_read", false);

        setConversations((prev) =>
          sortConversationsList(
            prev.map((c) =>
              c.username.toLowerCase() === targetUser.toLowerCase() ? { ...c, unreadCount: 0 } : c
            )
          )
        );
      }
    },
    [currentUsername, supabase]
  );

  useEffect(() => {
    if (selectedFriend) {
      fetchMessages(selectedFriend);
    }
  }, [selectedFriend, fetchMessages]);

  useEffect(() => {
    if (!currentUsername) return;

    const channel = supabase
      .channel(`chat-global-${currentUsername}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
        },
        async (payload) => {
          if (payload.eventType === "DELETE") {
            setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
            await loadConversations(currentUsername, isApproved);
            return;
          }

          const msg = payload.new as Message;
          if (
            (msg.sender_username === currentUsername && msg.recipient_username === selectedFriend) ||
            (msg.sender_username === selectedFriend && msg.recipient_username === currentUsername)
          ) {
            if (payload.eventType === "INSERT") {
              setMessages((prev) => {
                if (prev.some((m) => m.id === msg.id)) return prev;
                return [...prev, msg];
              });
              if (msg.sender_username === selectedFriend) {
                await supabase.from("messages").update({ is_read: true }).eq("id", msg.id);
              }
            } else if (payload.eventType === "UPDATE") {
              if (msg.sender_username.toLowerCase() === currentUsername.toLowerCase()) {
                const before = messagesRef.current.find((m) => m.id === msg.id);
                const earned = openedFileCents(msg.content) - (before ? openedFileCents(before.content) : 0);
                if (before && earned > 0) {
                  window.requestAnimationFrame(() => showCreditFloat(earned, msg.id, `${atName(msg.recipient_username)} opened your file`));
                  window.dispatchEvent(new CustomEvent("deez-paid"));
                }
              }
              setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
            }
          }
          await loadConversations(currentUsername, isApproved);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUsername, selectedFriend, isApproved, loadConversations, supabase]);

  const seenMessageCount = useRef(0);
  const scrolledChatRef = useRef<{ chat: string; container: HTMLElement | null }>({ chat: "", container: null });
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const previousCount = seenMessageCount.current;
    seenMessageCount.current = messages.length;
    if (!messages.length) {
      scrolledChatRef.current = { chat: "", container: null };
      return;
    }
    const chat = (selectedFriend || "").toLowerCase();
    if (scrolledChatRef.current.chat !== chat || scrolledChatRef.current.container !== container) {
      scrolledChatRef.current = { chat, container };
      container.scrollTop = container.scrollHeight;
      return;
    }
    if (messages.length <= previousCount) return;
    // A new message: follow it only if it's mine or the reader was already near the bottom.
    const last = messages[messages.length - 1];
    const mine = last.sender_username.toLowerCase() === currentUsername.toLowerCase();
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 320;
    if (mine || nearBottom) container.scrollTop = container.scrollHeight;
  }, [messages, selectedFriend, currentUsername]);

  const showDebitFloat = (cents: number, anchor?: HTMLElement | null) => {
    playMoneySound(cents, "debit");
    const bar = inputBarRef.current?.getBoundingClientRect();
    const button = (anchor || sendButtonRef.current)?.getBoundingClientRect();
    if (!bar || !button) return;
    const id = Date.now() + Math.random();
    setDebitFloats((current) => [
      ...current,
      { id, text: `-${formatCredit(cents)}`, left: button.left - bar.left + button.width / 2, top: button.top - bar.top },
    ]);
    window.setTimeout(() => setDebitFloats((current) => current.filter((item) => item.id !== id)), 1900);
  };

  const showCreditFloat = (cents: number, messageId: string, note: string) => {
    const bubble = document.querySelector(`[data-message-id="${messageId}"]`)?.getBoundingClientRect();
    const chat = messagesContainerRef.current?.getBoundingClientRect();
    const visible = bubble && chat && bubble.bottom > chat.top && bubble.top < chat.bottom;
    const anchor = visible ? bubble : chat;
    if (!anchor) return;
    const id = Date.now() + Math.random();
    setCreditFloats((current) => [
      ...current,
      {
        id,
        text: `+${formatCredit(cents)}`,
        note,
        left: visible ? anchor.right - 48 : anchor.left + anchor.width / 2,
        top: visible ? Math.max(anchor.top, chat!.top + 24) + 8 : anchor.bottom - 48,
      },
    ]);
    window.setTimeout(() => setCreditFloats((current) => current.filter((item) => item.id !== id)), 2300);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sendLockRef.current) return;
    sendLockRef.current = true;
    setIsSubmitting(true);
    try {
      await sendMessageOnce();
    } finally {
      sendLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const sendMessageOnce = async () => {
    if (!selectedFriend || !currentUsername) return;

    const liveText = composerText.get();
    if (!liveText.trim() && pendingFiles.length === 0) return;
    if (!canDirectMessage(currentUsername, selectedFriend)) {
      openSiteNotice("Message not sent", "You can only message someone else.");
      return;
    }

    const content = liveText.trim();
    if (messageChars(content) > MESSAGE_CHAR_LIMIT) {
      notifyWordLimit();
      return;
    }

    // Clear the composer immediately so send feels instant even with the emoji panel open.
    const draftText = liveText;
    const draftFiles = [...pendingFiles];
    const messagingSelf = selectedFriend.toLowerCase() === currentUsername.toLowerCase();
    const estimate = messagingSelf
      ? 0
      : messageTextCents(content) + draftFiles.reduce((sum, item) => sum + item.cents, 0);
    const replying = replyTo;
    setShowEmojiPicker(false);
    setReactionMenuState(null);
    setShowGifts(false);
    setShowAttachMenu(false);
    setPendingFiles([]);
    composerText.set("");
    if (composerRef.current) composerRef.current.replaceChildren();

    const restoreDraft = (text: string, files: typeof draftFiles) => {
      if (selectedFriendRef.current !== selectedFriend) return;
      if (text && composerRef.current && !readComposer(composerRef.current)) {
        renderComposer(composerRef.current, text);
        composerText.set(text);
      }
      if (files.length) setPendingFiles((current) => [...files, ...current]);
    };

    const [mine, theirs] = await Promise.all([
      loadCard(supabase, currentUsername),
      loadCard(supabase, selectedFriend),
    ]);
    const blocked =
      mine.blocks.some((name) => name.toLowerCase() === selectedFriend.toLowerCase()) ||
      theirs.blocks.some((name) => name.toLowerCase() === currentUsername.toLowerCase());
    if (blocked) {
      restoreDraft(draftText, draftFiles);
      setShowBlockedNotice(true);
      return;
    }

    if (estimate > 0) {
      const { data: profile } = await supabase.from("profiles").select("balance_cents").ilike("username", currentUsername).maybeSingle();
      if (Number(profile?.balance_cents ?? 0) < estimate) {
        restoreDraft(draftText, draftFiles);
        openCreditNotice("Not enough credit in your balance.");
        return;
      }
    }

    const storedFiles: { n: string; m: string; b: number; p: string; v?: number }[] = [];
    const failedFiles: typeof draftFiles = [];
    if (draftFiles.length > 0) {
      setIsUploadingImage(true);
      for (const item of draftFiles) {
        try {
          storedFiles.push(await storeChatFile(item.file, item.voice));
        } catch (err: any) {
          failedFiles.push(item);
          const message = String(err?.message || "");
          openSiteNotice(/maximum allowed size/i.test(message) ? "Video too large" : "File not sent", message || `${item.file.name} could not be uploaded.`);
        }
      }
      setIsUploadingImage(false);
    }
    if (!content && storedFiles.length === 0) {
      restoreDraft(draftText, failedFiles);
      return;
    }

    const { data: sent, error } = await supabase.rpc("send_direct_message", {
      p_recipient: selectedFriend,
      p_text: content,
      p_files: storedFiles,
      p_timestamp_str: stamp(),
      ...(replying ? { p_reply_to: replying.id } : {}),
    });
    if (error) {
      const paths = storedFiles.map((file) => file.p);
      if (paths.length) void supabase.storage.from(CHAT_FILES_BUCKET).remove(paths);
      restoreDraft(draftText, draftFiles);
      if (/credit/i.test(error.message)) openCreditNotice(error.message);
      else openSiteNotice("Message not sent", error.message || "Your message could not be sent. Try again.");
      return;
    }
    restoreDraft("", failedFiles);
    if (replying) setReplyTo((current) => (current?.id === replying.id ? null : current));
    const charged = Number(sent?.cents) || 0;
    if (charged > 0) {
      window.dispatchEvent(new CustomEvent("deez-paid"));
      showDebitFloat(charged);
    }

    await loadConversations(currentUsername, isApproved);
  };

  const startCall = async (kind: CallKind) => {
    if (sendLockRef.current) return;
    sendLockRef.current = true;
    try {
      await startCallOnce(kind);
    } finally {
      sendLockRef.current = false;
    }
  };

  const startCallOnce = async (kind: CallKind) => {
    if (!selectedFriend) return;
    if (isCallInProgress() || !tryClaimCallSlot()) {
      openSiteNotice("Already on a call", "End or finish your current call before starting another.");
      return;
    }
    if (friendBlocked) {
      releaseCallSlot();
      openSiteNotice("Messaging is blocked", "Unblock this member before starting a call.");
      return;
    }
    // Block stacking unanswered rings to the same person while one is still live.
    const now = Date.now();
    const openRing = messages.some((msg) => {
      const call = parseCall(msg.content);
      if (!call || call.status !== "request") return false;
      if (msg.sender_username.toLowerCase() !== currentUsername.toLowerCase()) return false;
      if (msg.recipient_username.toLowerCase() !== selectedFriend.toLowerCase()) return false;
      if (now - new Date(msg.created_at).getTime() >= CALL_RING_MS) return false;
      return !messages.some((item) => {
        const reply = parseCall(item.content);
        return reply && reply.id === call.id && reply.status !== "request";
      });
    });
    if (openRing) {
      releaseCallSlot();
      openSiteNotice("Call already ringing", "Wait for this call to finish ringing before calling again.");
      return;
    }
    const theirs = await loadCard(supabase, selectedFriend);
    if (theirs.blocks.some((name) => String(name || "").toLowerCase() === currentUsername.toLowerCase())) {
      releaseCallSlot();
      openSiteNotice("Messaging is blocked", `${atName(selectedFriend)} has blocked you. You can still view their profile.`);
      return;
    }
    const { data: profile } = await supabase.from("profiles").select("balance_cents").ilike("username", currentUsername).maybeSingle();
    if (Number(profile?.balance_cents ?? 0) < CALL_CENTS_PER_SECOND[kind]) {
      releaseCallSlot();
      openCreditNotice(
        `You need at least ${formatCredit(CALL_CENTS_PER_SECOND[kind])} to start a ${kind} call. ${kind === "voice" ? "Voice" : "Video"} calls are paid ${formatCredit(CALL_BLOCK_CENTS[kind])} for every ${CALL_BLOCK_SECONDS} seconds.`
      );
      return;
    }
    const id = crypto.randomUUID();
    const { error } = await supabase.from("messages").insert({
      sender_username: currentUsername,
      recipient_username: selectedFriend,
      content: `DEEZCALL|${id}|request|${kind}`,
      is_read: false,
      reactions: {},
    });
    if (error) {
      releaseCallSlot();
      openSiteNotice("Something went wrong", error.message);
      return;
    }
    announceCall({ type: "outgoing", id, peer: selectedFriend, kind });
    await fetchMessages(selectedFriend);
  };

  const handleSendGift = async (giftId: string) => {
    if (sendLockRef.current) return;
    sendLockRef.current = true;
    setIsSubmitting(true);
    try {
      await sendGiftOnce(giftId);
    } finally {
      sendLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const sendGiftOnce = async (giftId: string) => {
    if (!selectedFriend || !currentUsername) return;
    const gift = GIFTS.find((item) => item.id === giftId);
    if (!gift) return;
    const { data: sent, error } = await supabase.rpc("send_gift", {
      p_recipient: selectedFriend,
      p_gift_id: gift.id,
      p_timestamp_str: stamp(),
    });
    if (error) {
      if (/credit/i.test(error.message)) openCreditNotice(error.message);
      else openSiteNotice("Gift not sent", error.message);
      return;
    }
    window.dispatchEvent(new CustomEvent("deez-paid"));
    showDebitFloat(Number(sent?.cents) || gift.cents, giftButtonRef.current);
    pushAlert(supabase, selectedFriend, `${atName(currentUsername)} sent ${gift.name}`, currentUsername);
    setShowGifts(false);
    await fetchMessages(selectedFriend);
  };

  const TRANSLATE_LANGUAGES = [
    { code: "", label: "Original" },
    { code: "tl", label: "Filipino" },
    { code: "ceb", label: "Cebuano" },
    { code: "es", label: "Spanish" },
    { code: "zh-CN", label: "Chinese" },
    { code: "fr", label: "French" },
    { code: "de", label: "German" },
    { code: "it", label: "Italian" },
    { code: "pt", label: "Portuguese" },
    { code: "ja", label: "Japanese" },
    { code: "ko", label: "Korean" },
    { code: "ar", label: "Arabic" },
    { code: "hi", label: "Hindi" },
    { code: "vi", label: "Vietnamese" },
    { code: "th", label: "Thai" },
    { code: "id", label: "Indonesian" },
  ];
  const [translateTo, setTranslateTo] = useState("");
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [chatMenuPanel, setChatMenuPanel] = useState<"main" | "themes" | "translate">("main");
  const [chatBackground, setChatBackground] = useState<ChatBackgroundId>(DEFAULT_CHAT_BACKGROUND);
  const [savingBackground, setSavingBackground] = useState(false);
  const chatMenuRef = useRef<HTMLDivElement>(null);
  const activeLanguage = TRANSLATE_LANGUAGES.find((language) => language.code === translateTo)?.label || "Original";
  const activeBackgroundLabel = chatBackgroundLabel(chatBackground);

  useEffect(() => {
    setShowChatMenu(false);
    setChatMenuPanel("main");
    setChatBackground(DEFAULT_CHAT_BACKGROUND);
  }, [selectedFriend]);

  useEffect(() => {
    if (!showChatMenu) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !chatMenuRef.current?.contains(event.target as Node)) {
        setShowChatMenu(false);
        setChatMenuPanel("main");
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [showChatMenu]);

  useEffect(() => {
    if (!currentUsername || !selectedFriend) return;
    const me = currentUsername.toLowerCase();
    const peer = selectedFriend.toLowerCase();
    const userLo = me <= peer ? me : peer;
    const userHi = me <= peer ? peer : me;
    let stopped = false;

    const applyTheme = (value: string | null | undefined) => {
      setChatBackground(isChatBackgroundId(value) ? value : DEFAULT_CHAT_BACKGROUND);
    };

    void (async () => {
      const { data } = await supabase
        .from("chat_backgrounds")
        .select("theme")
        .eq("user_lo", userLo)
        .eq("user_hi", userHi)
        .maybeSingle();
      if (!stopped) applyTheme(data?.theme);
    })();

    const channel = supabase
      .channel(`chat-bg-${userLo}-${userHi}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_backgrounds", filter: `user_lo=eq.${userLo}` },
        (payload: { new?: { user_hi?: string; theme?: string } }) => {
          if (stopped) return;
          if (String(payload.new?.user_hi || "").toLowerCase() !== userHi) return;
          applyTheme(payload.new?.theme);
        }
      )
      .subscribe();

    return () => {
      stopped = true;
      void supabase.removeChannel(channel);
    };
  }, [currentUsername, selectedFriend, supabase]);

  useEffect(() => {
    if (!translateTo) {
      setTranslated({});
      return;
    }
    let cancelled = false;
    async function run() {
      const next: Record<string, string> = {};
      for (const message of messages) {
        if (!message.content || message.content.startsWith("DEEZ") || message.content.startsWith("[VIEW_ONCE") || message.content.startsWith("[CHAT]")) {
          const bundleText = message.content?.startsWith("[CHAT]") ? parseChatPost(message.content)?.text : "";
          if (!bundleText) continue;
          try {
            const response = await fetch("/api/translate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: bundleText.slice(0, 450), target: translateTo }),
            });
            const body = await response.json();
            if (body?.text) next[message.id] = body.text;
          } catch {
            // Skip a message if the translator is unavailable.
          }
          continue;
        }
        try {
          const response = await fetch("/api/translate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: message.content.slice(0, 450), target: translateTo }),
          });
          const body = await response.json();
          if (body?.text) next[message.id] = body.text;
        } catch {
          // Skip a message if the translator is unavailable.
        }
      }
      if (!cancelled) setTranslated(next);
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [translateTo, messages]);

  const MB = 1024 * 1024;
  const FILE_LIMIT_BYTES = 25 * MB;
  const IMAGE_SOURCE_LIMIT_BYTES = 20 * MB;
  const IMAGE_STORED_BYTES = 1.5 * MB;
  const VIDEO_SOURCE_LIMIT_BYTES = 100 * MB;
  const VIDEO_MAX_SECONDS = 180;
  const MAX_FILES_PER_MESSAGE = 10;
  const MESSAGE_FILES_TOTAL_BYTES = 100 * MB;
  const BLOCKED_FILE_EXTENSIONS = new Set(["exe", "bat", "cmd", "com", "msi", "scr", "js", "jse", "vbs", "ps1", "sh", "dll", "apk", "jar", "hta", "reg"]);

  const fileExtension = (name: string) => name.split(".").pop()?.toLowerCase() || "";
  const isAudioFile = (file: File) => file.type.startsWith("audio/");
  const isVideoFile = (file: File) => !isAudioFile(file) && (file.type.startsWith("video/") || ["mp4", "mov", "webm", "m4v", "mkv", "avi"].includes(fileExtension(file.name)));
  const isImageFile = (file: File) => file.type.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"].includes(fileExtension(file.name));
  // Must match deez_file_open_cents() in supabase/chat-file-pricing.sql. Sending costs half; opening costs the full price.
  const fileOpenCents = (kind: ChatFile["kind"], voice?: boolean) =>
    voice ? 50 : kind === "video" ? 250 : kind === "image" ? 50 : 10;
  const filePriceCents = (file: File) => (isVideoFile(file) ? 125 : isImageFile(file) ? 25 : 5);
  const VOICE_NOTE_CENTS = 25;
  const VOICE_MAX_SECONDS = 300;
  const ledgerKind = (item: { file: File; voice?: boolean }): ChatItemKind =>
    item.voice ? "voice" : isVideoFile(item.file) ? "video" : isImageFile(item.file) ? "image" : "file";

  const formatFileSize = (bytes: number) => {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  type ChatFile = {
    name: string;
    mime: string;
    bytes: number;
    url: string;
    path?: string;
    openCents?: number;
    kind: "image" | "video" | "audio" | "file";
    voice?: boolean;
    openedBy?: string;
  };

  const fileKind = (mime: string, name: string): ChatFile["kind"] => {
    const type = (mime || "").toLowerCase();
    if (type.startsWith("audio/")) return "audio";
    if (type.startsWith("image/")) return "image";
    if (type.startsWith("video/")) return "video";
    const ext = name.split(".").pop()?.toLowerCase() || "";
    if (["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"].includes(ext)) return "image";
    if (["mp4", "mov", "webm", "m4v", "mkv", "avi"].includes(ext)) return "video";
    if (["mp3", "m4a", "wav", "ogg", "oga", "opus", "aac"].includes(ext)) return "audio";
    return "file";
  };

  const parseChatFile = (content: string): ChatFile | null => {
    if (content?.startsWith("[VIEW_ONCE_IMAGE]:")) {
      return { name: "Photo", mime: "image/webp", bytes: 0, url: content.slice("[VIEW_ONCE_IMAGE]:".length).trim(), kind: "image" };
    }
    if (!content?.startsWith("[VIEW_ONCE_FILE]:")) return null;
    const [name, mime, bytes, url] = content.slice("[VIEW_ONCE_FILE]:".length).split("|");
    if (!url) return null;
    const decoded = decodeURIComponent(name || "File");
    return { name: decoded, mime: mime || "application/octet-stream", bytes: Number(bytes) || 0, url, kind: fileKind(mime, decoded) };
  };

  const parseChatPost = (
    content: string
  ): { text: string; files: ChatFile[]; lost?: boolean; removed?: boolean; reply?: ChatReply } | null => {
    if (content?.startsWith("[CHAT]")) {
      try {
        const data = JSON.parse(content.slice("[CHAT]".length)) as {
          t?: string;
          f?: { n?: string; m?: string; b?: number; u?: string; p?: string; c?: number; o?: string; v?: number }[];
          x?: { i?: unknown[] };
          d?: number;
          r?: { i?: string; s?: string; t?: string };
        };
        if (data.d) return { text: "", files: [], removed: true };
        const reply = data.r?.i ? { id: data.r.i, sender: data.r.s || "", text: data.r.t || "" } : undefined;
        const files = (data.f || []).map((file) => {
          const name = file.n || "File";
          const kind: ChatFile["kind"] = file.v ? "audio" : fileKind(file.m || "", name);
          return {
            name,
            mime: file.m || "application/octet-stream",
            bytes: Number(file.b) || 0,
            url: file.u || "",
            path: file.p || undefined,
            openCents: file.p ? Number(file.c) || fileOpenCents(kind, Boolean(file.v)) : undefined,
            kind,
            voice: Boolean(file.v),
            openedBy: file.o || "",
          } as ChatFile;
        });
        return { text: data.t || "", files, reply, lost: !files.length && Array.isArray(data.x?.i) && data.x.i.length > 0 };
      } catch {
        return null;
      }
    }
    const legacy = parseChatFile(content);
    if (legacy) return { text: "", files: [legacy] };
    if (content?.startsWith("[VIEW_ONCE_OPENED]:")) {
      const body = content.replace("[VIEW_ONCE_OPENED]:", "");
      const [who, name] = body.split("|");
      const decoded = name ? decodeURIComponent(name) : "File";
      return { text: "", files: [{ name: decoded, mime: "", bytes: 0, url: "", kind: "file", openedBy: (who || "").trim() }] };
    }
    return null;
  };

  const chatFileEmoji = (file: ChatFile) =>
    file.kind === "audio" ? "🎙️" : file.kind === "video" ? "🎥" : file.kind === "image" ? "🖼️" : "📄";

  const chatFileUrls = (content: string) => parseChatPost(content)?.files.map((file) => file.url).filter(Boolean) || [];

  const estimatedStoredBytes = (file: File) =>
    isImageFile(file) ? Math.min(file.size, IMAGE_STORED_BYTES) : isVideoFile(file) ? Math.min(file.size, FILE_LIMIT_BYTES) : file.size;

  const videoDurationSeconds = (file: File) =>
    new Promise<number>((resolve) => {
      const probe = document.createElement("video");
      const url = URL.createObjectURL(file);
      const finish = (seconds: number) => {
        URL.revokeObjectURL(url);
        resolve(seconds);
      };
      probe.preload = "metadata";
      probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) ? probe.duration : 0);
      probe.onerror = () => finish(0);
      probe.src = url;
    });

  const queueFiles = async (list: File[], options: { voice?: boolean } = {}) => {
    setShowAttachMenu(false);
    const room = Math.max(0, MAX_FILES_PER_MESSAGE - pendingFiles.length);
    const chosen = list.slice(0, room);
    if (list.length > room) openSiteNotice("Too many files", `You can add up to ${MAX_FILES_PER_MESSAGE} files in one message.`);
    if (!chosen.length) return;
    const rejected = chosen.find((file) => BLOCKED_FILE_EXTENSIONS.has(fileExtension(file.name)));
    if (rejected) {
      openSiteNotice("File not allowed", `${rejected.name} is not a standard document, image, or video.`);
      return;
    }
    const bigImage = chosen.find((file) => isImageFile(file) && file.size > IMAGE_SOURCE_LIMIT_BYTES);
    if (bigImage) {
      openSiteNotice("Photo too large", `${bigImage.name} is over the 20 MB photo limit. Choose a smaller photo.`);
      return;
    }
    const bigFile = chosen.find((file) => !isImageFile(file) && !isVideoFile(file) && file.size > FILE_LIMIT_BYTES);
    if (bigFile) {
      openSiteNotice("File too large", `${bigFile.name} is over the 25 MB file limit. Choose a smaller file.`);
      return;
    }
    const hugeVideo = chosen.find((file) => isVideoFile(file) && file.size > VIDEO_SOURCE_LIMIT_BYTES);
    if (hugeVideo) {
      openSiteNotice("Video too large", `${hugeVideo.name} is over the 100 MB video limit. Choose a shorter video.`);
      return;
    }
    for (const file of chosen.filter(isVideoFile)) {
      const seconds = await videoDurationSeconds(file);
      if (seconds > VIDEO_MAX_SECONDS) {
        openSiteNotice("Video too long", `${file.name} is longer than 3 minutes. Choose a shorter video.`);
        return;
      }
    }
    const total = [...pendingFiles.map((item) => item.file), ...chosen].reduce((sum, file) => sum + estimatedStoredBytes(file), 0);
    if (total > MESSAGE_FILES_TOTAL_BYTES) {
      openSiteNotice("Message too large", "Attachments in one message can total up to 100 MB. Send some in a separate message.");
      return;
    }
    setPendingFiles((current) => [
      ...current,
      ...chosen.map((file) => ({
        id: `${Date.now()}-${file.name}-${Math.random().toString(36).slice(2)}`,
        file,
        cents: options.voice ? VOICE_NOTE_CENTS : filePriceCents(file),
        voice: options.voice || undefined,
      })),
    ]);
  };

  const closeCamera = () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state === "recording") recorder.stop();
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setRecording(false);
    setCameraReady(false);
    setCameraOpen(false);
  };

  const openCamera = () => {
    setShowAttachMenu(false);
    setCameraError("");
    setCameraNative(window.matchMedia("(pointer: coarse)").matches || !navigator.mediaDevices?.getUserMedia);
    setCameraOpen(true);
  };

  const attachCameraVideo = useCallback((element: HTMLVideoElement | null) => {
    cameraVideoRef.current = element;
    const stream = cameraStreamRef.current;
    if (element && stream && element.srcObject !== stream) {
      element.srcObject = stream;
      element.play().catch(() => {});
    }
  }, []);

  const mediaErrorText = (err: any, device: "camera" | "microphone") => {
    const name = err?.name || "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      return `Access to the ${device} was blocked. Allow the ${device} for this site in your browser settings (the icon beside the address bar), then try again.`;
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") return `No ${device} was found on this device.`;
    if (name === "NotReadableError" || name === "AbortError") return `The ${device} is being used by another app. Close that app and try again.`;
    return `The ${device} could not be started. Try again.`;
  };

  const takeCameraPhoto = () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      queueFiles([new File([blob], `Photo-${Date.now()}.jpg`, { type: "image/jpeg" })]);
      closeCamera();
    }, "image/jpeg", 0.92);
  };

  const toggleCameraRecord = () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    const stream = cameraStreamRef.current;
    if (!stream) return;
    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const autoStop = window.setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, VIDEO_MAX_SECONDS * 1000);
    recorder.onstop = () => {
      window.clearTimeout(autoStop);
      const type = (mimeType || "video/webm").split(";")[0];
      const ext = type === "video/mp4" ? "mp4" : "webm";
      queueFiles([new File([new Blob(chunks, { type })], `Video-${Date.now()}.${ext}`, { type })]);
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
      recorderRef.current = null;
      setRecording(false);
      setCameraOpen(false);
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
  };

  useEffect(() => {
    if (!cameraOpen || cameraNative) return;
    let cancelled = false;
    setCameraReady(false);
    const start = async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err: any) {
        if (err?.name === "NotAllowedError" || err?.name === "SecurityError") throw err;
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStreamRef.current = stream;
      attachCameraVideo(cameraVideoRef.current);
      setCameraReady(true);
    };
    start().catch((err) => {
      if (!cancelled) setCameraError(mediaErrorText(err, "camera"));
    });
    return () => {
      cancelled = true;
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    };
  }, [cameraOpen, cameraNative, attachCameraVideo]);

  const stopVoiceStream = () => {
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
    voiceStreamRef.current = null;
  };

  const closeVoice = () => {
    voiceKeepRef.current = false;
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
    voiceRecorderRef.current = null;
    stopVoiceStream();
    setVoiceRecording(false);
    setVoiceSeconds(0);
    setVoiceOpen(false);
  };

  const openVoice = () => {
    setShowAttachMenu(false);
    setVoiceError("");
    setVoiceSeconds(0);
    setVoiceOpen(true);
  };

  const startVoiceNote = async () => {
    setVoiceError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("This browser cannot record audio. Update your browser and try again.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      setVoiceError(mediaErrorText(err, "microphone"));
      return;
    }
    voiceStreamRef.current = stream;
    voiceKeepRef.current = true;
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    const tick = window.setInterval(() => {
      const seconds = Math.min(VOICE_MAX_SECONDS, Math.floor((Date.now() - startedAt) / 1000));
      setVoiceSeconds(seconds);
      if (seconds >= VOICE_MAX_SECONDS && recorder.state === "recording") recorder.stop();
    }, 250);
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      window.clearInterval(tick);
      stopVoiceStream();
      voiceRecorderRef.current = null;
      setVoiceRecording(false);
      setVoiceSeconds(0);
      setVoiceOpen(false);
      if (!voiceKeepRef.current || !chunks.length) return;
      const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
      const ext = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm";
      const label = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).replace(/:/g, ".");
      queueFiles([new File([new Blob(chunks, { type })], `Voice note ${label}.${ext}`, { type })], { voice: true });
    };
    voiceRecorderRef.current = recorder;
    recorder.start(1000);
    setVoiceRecording(true);
  };

  const finishVoiceNote = () => {
    voiceKeepRef.current = true;
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
  };

  const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  const storeChatFile = async (file: File, voice?: boolean) => {
    const image = isImageFile(file);
    const video = isVideoFile(file);
    let payload: Blob = image
      ? await compressImageFile(file, { maxSizeMB: IMAGE_STORED_BYTES / MB, maxWidthOrHeight: 1920 })
      : file;
    let mime = payload.type || file.type || "application/octet-stream";
    if (video && file.size > FILE_LIMIT_BYTES) {
      setUploadLabel("Compressing video...");
      const compressed = await compressVideoFile(file, 20 * 1024 * 1024);
      if (!compressed || compressed.size > FILE_LIMIT_BYTES) {
        throw new Error(`${file.name} exceeds the 25 MB limit. Choose a shorter video.`);
      }
      payload = compressed;
      mime = compressed.type || "video/webm";
    }
    if (payload.size > FILE_LIMIT_BYTES) {
      throw new Error(`${file.name} exceeds the 25 MB limit. Choose a smaller file.`);
    }
    setUploadLabel("Sending file...");
    const safeName = file.name.replace(/[^\w.\- ]+/g, "").trim() || "file";
    const storedType = image ? (payload.type || "image/webp") : "image/webp";
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user.id) throw new Error("Sign in again to send files.");
    const filePath = `chat-view-once/${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
    const body = new Blob([await payload.arrayBuffer()], { type: storedType });
    const { error: uploadError } = await supabase.storage
      .from(CHAT_FILES_BUCKET)
      .upload(filePath, body, { contentType: storedType, upsert: false });
    if (uploadError) throw uploadError;
    return { n: safeName, m: mime, b: payload.size, p: filePath, v: voice ? 1 : undefined };
  };

  const purgeOpenedFile = async (msg: Message, url: string, name: string, path?: string) => {
    if (path) {
      const { error } = await supabase.storage.from(CHAT_FILES_BUCKET).remove([path]);
      if (error) console.error("Storage purge error:", error);
      return;
    }
    try {
      const storagePath = extractStoragePath(url, "gallery");
      if (storagePath) await supabase.storage.from("gallery").remove([storagePath]);
    } catch (err) {
      console.error("Storage purge error:", err);
    }
    let openedMarker = `[VIEW_ONCE_OPENED]:${currentUsername}|${encodeURIComponent(name)}`;
    if (msg.content.startsWith("[CHAT]")) {
      const data = JSON.parse(msg.content.slice("[CHAT]".length)) as { f?: { u?: string; o?: string }[] };
      data.f = (data.f || []).map((file) => (file.u === url ? { ...file, u: undefined, o: currentUsername } : file));
      openedMarker = `[CHAT]${JSON.stringify(data)}`;
    }
    const { error } = await supabase.from("messages").update({ content: openedMarker, is_read: true }).eq("id", msg.id);
    if (!error) {
      setMessages((prev) => prev.map((item) => (item.id === msg.id ? { ...item, content: openedMarker, is_read: true } : item)));
    }
  };

  const mimeForName = (name: string, mime: string) => {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    const byExt: Record<string, string> = {
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      txt: "text/plain",
      csv: "text/csv",
      rtf: "application/rtf",
      zip: "application/zip",
      mp3: "audio/mpeg",
      wav: "audio/wav",
      mp4: "video/mp4",
      mov: "video/quicktime",
    };
    if (mime && mime !== "image/webp" && mime !== "application/octet-stream") return mime;
    return byExt[ext] || "application/octet-stream";
  };

  const saveFile = (bytes: ArrayBuffer, name: string, mime: string) => {
    const href = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const link = document.createElement("a");
    link.href = href;
    link.download = name || "file";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 4000);
  };

  const videoMimeFromBytes = (bytes: ArrayBuffer, fallback: string) => {
    const head = new Uint8Array(bytes.slice(0, 16));
    if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return "video/mp4";
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm";
    return fallback.startsWith("video/") && fallback !== "video/quicktime" ? fallback : "video/mp4";
  };

  const audioMimeFromBytes = (bytes: ArrayBuffer, fallback: string) => {
    const head = new Uint8Array(bytes.slice(0, 16));
    const text = new TextDecoder().decode(head.slice(0, 4));
    if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return "audio/mp4";
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "audio/webm";
    if (text === "OggS") return "audio/ogg";
    if (text === "RIFF") return "audio/wav";
    if (text.startsWith("ID3") || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return "audio/mpeg";
    return fallback.startsWith("audio/") ? fallback : "audio/mpeg";
  };

  const openingFileRef = useRef(false);

  const buyChatFile = async (msg: Message, path: string) => {
    const { data, error } = await supabase.rpc("open_chat_file", {
      p_message_id: msg.id,
      p_path: path,
      p_timestamp_str: stamp(),
    });
    if (error) {
      if (/credit/i.test(error.message)) openCreditNotice(error.message);
      else openSiteNotice("File not opened", error.message);
      return false;
    }
    const cents = Number(data?.cents) || 0;
    if (cents > 0) {
      window.dispatchEvent(new CustomEvent("deez-paid"));
      showDebitFloat(cents);
    }
    if (selectedFriend) void fetchMessages(selectedFriend);
    return true;
  };

  const downloadChatFile = async (path: string) => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data, error } = await supabase.storage.from(CHAT_FILES_BUCKET).download(path);
      if (data) return await data.arrayBuffer();
      lastError = error;
      await new Promise((resolve) => window.setTimeout(resolve, 800));
    }
    throw new Error((lastError as { message?: string })?.message || "Could not download that file. Try again.");
  };

  const openChatFile = async (msg: Message, file: ChatFile) => {
    if ((!file.url && !file.path) || file.openedBy || msg.sender_username.toLowerCase() === currentUsername.toLowerCase()) return;
    if (openingFileRef.current) return;
    if (!file.path && file.kind === "image") {
      setVideoFailed(false);
      setSelectedViewOnce({ msg, url: file.url, name: file.name, kind: "image" });
      return;
    }
    openingFileRef.current = true;
    try {
      let bytes: ArrayBuffer;
      if (file.path) {
        if (!(await buyChatFile(msg, file.path))) return;
        bytes = await downloadChatFile(file.path);
        if (file.kind === "image") {
          const playbackUrl = URL.createObjectURL(new Blob([bytes], { type: file.mime.startsWith("image/") ? file.mime : "image/webp" }));
          setVideoFailed(false);
          setSelectedViewOnce({ msg, url: playbackUrl, path: file.path, playbackUrl, name: file.name, kind: "image" });
          return;
        }
      } else {
        const response = await fetch(file.url);
        if (!response.ok) throw new Error("Could not open that file.");
        bytes = await response.arrayBuffer();
      }
      const mime = mimeForName(file.name, file.mime);
      const isPdf = mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") || (bytes.byteLength > 4 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-");
      if (file.kind === "audio" || mime.startsWith("audio/")) {
        const audioMime = audioMimeFromBytes(bytes, mime);
        const playbackUrl = URL.createObjectURL(new Blob([bytes], { type: audioMime }));
        setVideoFailed(false);
        setSelectedViewOnce({ msg, url: file.url, path: file.path, playbackUrl, fileBytes: bytes, mime: audioMime, name: file.name, kind: "audio" });
        return;
      }
      if (file.kind === "video" || mime.startsWith("video/")) {
        const videoMime = videoMimeFromBytes(bytes, mime);
        const playbackUrl = URL.createObjectURL(new Blob([bytes], { type: videoMime }));
        setVideoFailed(false);
        setSelectedViewOnce({ msg, url: file.url, path: file.path, playbackUrl, fileBytes: bytes, mime: videoMime, name: file.name, kind: "video" });
        return;
      }
      if (isPdf) {
        setSelectedViewOnce({ msg, url: file.url, path: file.path, fileBytes: bytes, mime: "application/pdf", name: file.name, kind: "pdf" });
        return;
      }
      saveFile(bytes, file.name, mime);
      await purgeOpenedFile(msg, file.url, file.name, file.path);
    } catch (err: any) {
      openSiteNotice("File not opened", err.message || "Try again.");
    } finally {
      openingFileRef.current = false;
    }
  };

  const handleCloseAndDeleteViewOnce = async () => {
    if (!selectedViewOnce) return;
    const { msg, url, name, playbackUrl, path } = selectedViewOnce;
    if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    setSelectedViewOnce(null);
    await purgeOpenedFile(msg, url, name, path);
  };

  const handleReaction = async (messageId: string, emoji: string, existingReactions?: Record<string, string>) => {
    if (!currentUsername) return;
    const reactions = applyMessageReaction(existingReactions, currentUsername, emoji);

    const { error } = await supabase.from("messages").update({ reactions }).eq("id", messageId);

    if (error) {
      console.error("Failed to update reaction:", error);
    }
    setReactionMenuState(null);
  };

  const reactionEmojiStyle = (x: number, y: number) => {
    const container = messagesContainerRef.current;
    const rect = container?.getBoundingClientRect();
    const menuLeft = rect && container
      ? rect.left + Math.max(8, Math.min(x - 140, container.clientWidth - 460))
      : x;
    const menuTop = rect && container ? rect.top + y - container.scrollTop - 48 : y;
    const panelHeight = 224;
    const openBelow = menuTop < panelHeight + 16;
    return {
      position: "fixed" as const,
      top: openBelow ? menuTop + 56 : menuTop - panelHeight - 8,
      left: Math.max(8, Math.min(menuLeft, window.innerWidth - 300)),
    };
  };

  const placeReactionMenu = (msgId: string, clientX: number, clientY: number) => {
    const container = messagesContainerRef.current;
    if (!container) {
      setReactionMenuState({ msgId, x: clientX, y: clientY });
      return;
    }
    const rect = container.getBoundingClientRect();
    setReactionMenuState({
      msgId,
      x: clientX - rect.left + container.scrollLeft,
      y: clientY - rect.top + container.scrollTop,
    });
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

  const handleBubbleClick = (msgId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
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
    placeReactionMenu(msgId, e.clientX, e.clientY);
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
      placeReactionMenu(msgId, event.clientX, event.clientY);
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
      placeReactionMenu(msgId, event.clientX, event.clientY);
      return;
    }
    openActionMenu(msgId, event.clientX, event.clientY);
  };

  const [reactionNudge, setReactionNudge] = useState(0);
  useLayoutEffect(() => {
    const node = reactionMenuRef.current;
    if (!node || !reactionMenuState) return;
    const width = node.offsetWidth;
    const container = messagesContainerRef.current;
    const rect = container?.getBoundingClientRect();
    const x = rect && container ? rect.left - container.scrollLeft + reactionMenuState.x : reactionMenuState.x;
    const left = Math.max(8, Math.min(x - width / 2, window.innerWidth - width - 8));
    const nudge = Math.round(left - (x - width / 2));
    setReactionNudge((current) => (current === nudge ? current : nudge));
  }, [reactionMenuState]);

  useEffect(() => {
    if (!reactionMenuState) {
      setReactionEmojiOpen(false);
      return;
    }
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (reactionMenuRef.current?.contains(target) || reactionEmojiRef.current?.contains(target)) return;
      armReactionToggle();
      setReactionMenuState(null);
    };
    const openedAt = Date.now();
    const closeOnScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (reactionMenuRef.current?.contains(target) || reactionEmojiRef.current?.contains(target))) return;
      if (Date.now() - openedAt < 300) return;
      setReactionMenuState(null);
    };
    document.addEventListener("pointerdown", close);
    const scroller = messagesContainerRef.current;
    scroller?.addEventListener("scroll", closeOnScroll, { passive: true });
    window.addEventListener("wheel", closeOnScroll, { passive: true });
    window.addEventListener("touchmove", closeOnScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", close);
      scroller?.removeEventListener("scroll", closeOnScroll);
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
      if (pressed?.closest("[data-message-bubble]") && !pressed.closest("button, a, [data-chat-action]")) armReactionToggle();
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

  useEffect(() => {
    setReplyTo(null);
    closeActionMenu();
  }, [selectedFriend]);

  const messagePreview = (msg: Message) => {
    if (parseGift(msg.content)) return "Gift";
    if (parsePetTradeMessage(msg.content)) return "Pet trade";
    if (parseCall(msg.content)) return "Call";
    const post = parseChatPost(msg.content);
    if (post?.removed) return removedLine("DEEZREMOVED", currentUsername, msg.sender_username);
    const linked = parseForwardLink(post?.text || msg.content);
    if (linked) return forwardLabel(linked.kind);
    if (post?.text) return post.text.slice(0, 120);
    if (post?.files.length) return post.files.length === 1 ? post.files[0].name : `${post.files.length} attachments`;
    return msg.content.slice(0, 120);
  };

  const canRemoveMessage = (msg: Message) =>
    msg.sender_username.toLowerCase() === currentUsername.toLowerCase() &&
    !msg.content.startsWith("DEEZ") &&
    !parseChatPost(msg.content)?.removed;

  const messageCopyText = (msg: Message) => {
    const post = parseChatPost(msg.content);
    if (post?.removed) return "";
    if (post?.text) return post.text;
    if (parseGift(msg.content) || parseCall(msg.content) || parsePetTradeMessage(msg.content)) return "";
    return msg.content.startsWith("DEEZ") ? "" : msg.content;
  };

  const startReply = (msg: Message) => {
    setReactionMenuState(null);
    closeActionMenu();
    setReplyTo({ id: msg.id, sender: msg.sender_username, text: messagePreview(msg) });
    window.requestAnimationFrame(() => composerRef.current?.focus());
  };

  const jumpToMessage = (id: string) => {
    const target = document.querySelector(`[data-message-id="${id}"]`);
    if (!target) {
      openSiteNotice("Message not found", "That message is no longer in this chat.");
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashMessageId(id);
    window.setTimeout(() => setFlashMessageId((current) => (current === id ? "" : current)), 1600);
  };

  const confirmRemoveMessage = async () => {
    const msg = removeTarget;
    if (!msg || removing) return;
    setRemoving(true);
    const files = parseChatPost(msg.content)?.files || [];
    const { error } = await supabase.rpc("remove_direct_message", { p_message_id: msg.id });
    setRemoving(false);
    if (error) {
      openSiteNotice("Message not removed", error.message || "Try again.");
      return;
    }
    setRemoveTarget(null);
    if (replyTo?.id === msg.id) setReplyTo(null);
    const privatePaths = files.map((file) => file.path).filter(Boolean) as string[];
    if (privatePaths.length) void supabase.storage.from(CHAT_FILES_BUCKET).remove(privatePaths);
    const galleryPaths = files.map((file) => (file.url ? extractStoragePath(file.url, "gallery") : null)).filter(Boolean) as string[];
    if (galleryPaths.length) void supabase.storage.from("gallery").remove(galleryPaths);
    if (selectedFriend) await fetchMessages(selectedFriend);
  };

  const handleSelectMember = (member: MemberProfile) => {
    setSelectedFriend(member.username);
    setSearchQuery("");

    setConversations((prev) => {
      if (prev.some((c) => c.username.toLowerCase() === member.username.toLowerCase())) {
        return prev;
      }
      return sortConversationsList([member, ...prev]);
    });
  };

  const handleWipeChatHistoryClick = (targetUser: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isKingDavid) {
      openSiteNotice("Admin only", "Only the administrator can wipe chat history.");
      return;
    }
    setWipeTargetUser(targetUser);
    setShowWipeModal(true);
  };

  const handleConfirmWipe = async () => {
    if (!isKingDavid || !wipeTargetUser) return;
    setShowWipeModal(false);

    if (selectedFriend?.toLowerCase() === wipeTargetUser.toLowerCase()) {
      setSelectedFriend(null);
      setMessages([]);
    }

    const { data: targetMessages } = await supabase
      .from("messages")
      .select("content")
      .or(
        `and(sender_username.eq.${currentUsername},recipient_username.eq.${wipeTargetUser}),and(sender_username.eq.${wipeTargetUser},recipient_username.eq.${currentUsername})`
      );

    if (targetMessages) {
      const filesToDelete = targetMessages
        .flatMap((m) => chatFileUrls(m.content))
        .map((url) => extractStoragePath(url, "gallery"))
        .filter(Boolean) as string[];

      if (filesToDelete.length > 0) {
        await supabase.storage.from("gallery").remove(filesToDelete);
      }
      const privateFiles = targetMessages.flatMap((m) => parseChatPost(m.content)?.files.map((file) => file.path).filter(Boolean) || []) as string[];
      if (privateFiles.length > 0) {
        await supabase.storage.from(CHAT_FILES_BUCKET).remove(privateFiles);
      }
    }

    const { error } = await supabase
      .from("messages")
      .delete()
      .or(
        `and(sender_username.eq.${currentUsername},recipient_username.eq.${wipeTargetUser}),and(sender_username.eq.${wipeTargetUser},recipient_username.eq.${currentUsername})`
      );

    if (error) {
      console.error("Failed to wipe chat history:", error);
      openSiteNotice("Couldn't clear chat", "Failed to wipe chat history.");
      return;
    }

    setSearchQuery("");
    setWipeTargetUser("");
    await loadConversations(currentUsername, isApproved);
  };

  if (loading) {
    return <div className="py-20 text-center text-xs font-semibold text-gray-500">Loading Messages...</div>;
  }

  const searchMode = Boolean(userSearchFilter(searchQuery) && isApproved);
  const displayList = searchMode ? searchResults : conversations;

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-4 h-[78vh]">
      {/* Conversations Sidebar */}
      <div
        className={`border-r border-gray-200 bg-gray-50/50 flex flex-col h-full overflow-hidden ${
          selectedFriend ? "hidden md:flex" : "flex"
        } md:col-span-1`}
      >
        <div className="p-3 border-b border-gray-200 space-y-2.5 bg-white shrink-0">
          <h2 className="text-sm font-black text-gray-900 uppercase tracking-wide px-1">Messages</h2>

          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-gray-400">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" />
                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.3-4.3" />
              </svg>
            </div>
            <FastField
              type="text"
              placeholder="Search any member..."
              value={searchQuery}
              clean={cleanUserSearchInput}
              onValue={setSearchQuery}
              onKeyDown={(e) => {
                if (!searchMode || isSearching) return;
                if (e.key === "Escape") {
                  setSearchQuery("");
                  return;
                }
                const next = moveHighlight(e.key, searchActive, searchResults.length);
                if (next !== null) {
                  e.preventDefault();
                  setSearchActive(next);
                  scrollHighlightIntoView("messages", next);
                } else if (e.key === "Enter" && searchResults[searchActive]) {
                  e.preventDefault();
                  handleSelectMember(searchResults[searchActive]);
                }
              }}
              className="w-full pl-8 pr-7 py-1.5 text-base md:text-xs bg-gray-100 border border-gray-200 rounded-lg focus:outline-none focus:border-brand focus:bg-white transition text-gray-900 font-medium placeholder:text-gray-400 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {searchQuery && isApproved && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-2 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div data-search-list="messages" className="overflow-y-auto flex-1 divide-y divide-gray-100">
          {isSearching ? (
            <div className="p-6 text-center text-xs text-gray-400">{SEARCHING_TEXT}</div>
          ) : displayList.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-500">{searchMode ? userSearchMissingText(searchQuery) : "No conversations found."}</div>
          ) : (
            displayList.map((member, index) => (
              <div
                key={member.username}
                data-search-index={searchMode ? index : undefined}
                onMouseEnter={() => searchMode && setSearchActive(index)}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectMember(member)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectMember(member);
                  }
                }}
                className={`w-full p-3.5 flex items-center justify-between text-left transition cursor-pointer group/item ${
                  selectedFriend === member.username
                    ? "bg-amber-50/80 border-l-4 border-brand"
                    : searchMode && index === searchActive
                      ? "bg-amber-50/60"
                      : "hover:bg-gray-100/60"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-9 h-9 rounded-full bg-gray-200 overflow-hidden shrink-0 border-2" style={gemBorderStyle(member.balance_cents)}>
                    {member.photo_url ? (
                      <img src={member.photo_url} alt={member.username} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-bold text-gray-600 text-xs">
                        {member.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 truncate">
                      <Handle name={member.username} />
                    </p>
                    <p className="text-[10px] text-gray-400 truncate">
                      {member.username.toLowerCase() === "kingdavid"
                        ? "Administrator"
                        : [member.first_name, member.last_name].filter(Boolean).join(" ") || "Direct Message"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-2">
                  {isKingDavid && (
                    <button
                      type="button"
                      onClick={(e) => handleWipeChatHistoryClick(member.username, e)}
                      title={`Wipe chat history with ${atName(member.username)}`}
                      className="w-5 h-5 rounded bg-scarlet-100 hover:bg-scarlet text-scarlet hover:text-white flex items-center justify-center transition cursor-pointer"
                    >
                      <TrashMenuIcon className="h-3 w-3" />
                    </button>
                  )}

                  {Boolean(member.unreadCount && member.unreadCount > 0) && (
                    <span className="w-4 h-4 bg-scarlet text-white rounded-full text-[9px] font-bold flex items-center justify-center shadow-xs animate-pulse">
                      {member.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
          {searchMode && !isSearching && searchHasMore && (
            <p className="p-3 text-center text-[10px] text-gray-400">{MORE_MATCHES_HINT}</p>
          )}
        </div>
      </div>

      {/* Active Chat Window */}
      <div
        className={`flex flex-col overflow-hidden bg-white ${
          !selectedFriend
            ? "hidden md:flex md:col-span-3 md:h-full"
            : "chat-mobile-frame fixed inset-x-0 bottom-0 top-[5rem] z-50 md:static md:inset-auto md:z-auto md:col-span-3 md:h-full"
        }`}
      >
        {selectedFriend ? (
          <>
            <div className="px-2 py-2 border-b border-gray-200 bg-white flex items-center gap-1.5 shadow-2xs shrink-0 min-w-0">
              <button
                type="button"
                onClick={() => {
                  requestedChat.current = "";
                  const params = new URLSearchParams(window.location.search);
                  if (params.has("with")) {
                    params.delete("with");
                    const next = params.toString();
                    window.history.replaceState(null, "", next ? `/messages?${next}` : "/messages");
                  }
                  setSelectedFriend(null);
                }}
                className="text-gray-600 hover:text-gray-900 p-1.5 rounded-lg hover:bg-gray-100 transition cursor-pointer flex items-center justify-center shrink-0 md:hidden"
                title="Back to conversations"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                </svg>
              </button>

              {selectedFriend.toLowerCase() !== currentUsername.toLowerCase() && (
                <button
                  type="button"
                  onClick={() => openPayDialog(selectedFriend)}
                  title={`Pay ${atName(selectedFriend)}`}
                  aria-label={`Pay ${atName(selectedFriend)}`}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-brand text-gray-900 shadow-inner transition hover:bg-brand-hover sm:h-7 sm:w-7"
                >
                  <span className="text-xs font-bold leading-none sm:text-sm">⇄</span>
                </button>
              )}
              <button type="button" onClick={() => router.push(`/user/${selectedFriend}`)} title={`View ${atName(selectedFriend)}'s profile`} className="min-w-0 truncate cursor-pointer text-left font-bold text-xs text-gray-900 hover:underline"><Handle name={selectedFriend} /></button>
              <div className="ml-auto flex items-center gap-1 shrink-0">
                {selectedFriend.toLowerCase() !== currentUsername.toLowerCase() && (
                  <div className="flex divide-x divide-brand-deep overflow-hidden rounded-md border border-gray-300 bg-brand shadow-inner">
                    <button
                      type="button"
                      title={`Voice call, ${formatCredit(CALL_CENTS_PER_SECOND.voice)} per second, paid by you`}
                      aria-label="Voice call"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                      onClick={() => startCall("voice")}
                    >
                      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      title={`Video call, ${formatCredit(CALL_CENTS_PER_SECOND.video)} per second, paid by you`}
                      aria-label="Video call"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                      onClick={() => startCall("video")}
                    >
                      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M15 10.5V6.75A2.25 2.25 0 0 0 12.75 4.5h-6A2.25 2.25 0 0 0 4.5 6.75v10.5A2.25 2.25 0 0 0 6.75 19.5h6A2.25 2.25 0 0 0 15 17.25V13.5l4.5 3.75v-10.5L15 10.5Z" />
                      </svg>
                    </button>
                  </div>
                )}
                <div ref={chatMenuRef} className="relative">
                  <button
                    type="button"
                    title="Chat options"
                    aria-label="Chat options"
                    aria-haspopup="menu"
                    aria-expanded={showChatMenu}
                    onClick={() => {
                      setShowChatMenu((open) => {
                        if (open) setChatMenuPanel("main");
                        return !open;
                      });
                    }}
                    className={`relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-gray-300 text-gray-900 shadow-inner transition hover:bg-brand-hover ${
                      showChatMenu ? "bg-brand-hover" : "bg-brand"
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="currentColor" aria-hidden="true">
                      <circle cx="12" cy="5" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="12" cy="19" r="1.8" />
                    </svg>
                  </button>
                  {showChatMenu && (
                    <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-36 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
                      {chatMenuPanel === "main" ? (
                        <div className="py-0.5">
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full cursor-pointer items-center justify-between gap-1.5 px-2 py-1.5 text-left text-[11px] font-bold text-gray-800 transition hover:bg-amber-50"
                            onClick={() => setChatMenuPanel("themes")}
                          >
                            <span className="min-w-0 leading-tight">Chat Theme</span>
                            <span className="max-w-[3.25rem] shrink-0 truncate text-[10px] font-semibold text-gray-400">{activeBackgroundLabel}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full cursor-pointer items-center justify-between gap-1.5 px-2 py-1.5 text-left text-[11px] font-bold text-gray-800 transition hover:bg-amber-50"
                            onClick={() => setChatMenuPanel("translate")}
                          >
                            <span>Translate</span>
                            <span className="max-w-[3.25rem] truncate text-[10px] font-semibold text-gray-400">{activeLanguage}</span>
                          </button>
                          {selectedFriend.toLowerCase() !== currentUsername.toLowerCase() && (
                            <button
                              type="button"
                              role="menuitem"
                              className={`flex w-full cursor-pointer items-center px-2 py-1.5 text-left text-[11px] font-bold transition ${
                                friendBlocked ? "bg-scarlet-50 text-scarlet-dark hover:bg-scarlet-100" : "text-gray-800 hover:bg-amber-50"
                              }`}
                              onClick={async () => {
                                if (selectedFriend.toLowerCase() === currentUsername.toLowerCase()) return;
                                const read = ++blockRead.current;
                                const nextBlocked = !friendBlocked;
                                setFriendBlocked(nextBlocked);
                                setShowChatMenu(false);
                                setChatMenuPanel("main");
                                const mine = await loadCard(supabase, currentUsername);
                                const blocks = nextBlocked
                                  ? [...mine.blocks.filter((name) => name.toLowerCase() !== selectedFriend.toLowerCase()), selectedFriend]
                                  : mine.blocks.filter((name) => name.toLowerCase() !== selectedFriend.toLowerCase());
                                const error = await patchCard(supabase, currentUsername, { blocks });
                                if (blockRead.current !== read) return;
                                if (error) {
                                  setFriendBlocked(!nextBlocked);
                                  openSiteNotice("Something went wrong", error);
                                }
                              }}
                            >
                              {friendBlocked ? "Unblock" : "Block"}
                            </button>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full cursor-pointer items-center px-2 py-1.5 text-left text-[11px] font-bold text-gray-800 transition hover:bg-amber-50"
                            onClick={() => {
                              setShowChatMenu(false);
                              setChatMenuPanel("main");
                              setReportReason("");
                              setReportSent(false);
                              setShowReport(true);
                            }}
                          >
                            Report
                          </button>
                        </div>
                      ) : chatMenuPanel === "themes" ? (
                        <>
                          <div className="flex items-center gap-1 bg-black px-1.5 py-1.5">
                            <button
                              type="button"
                              aria-label="Back to chat options"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-brand transition hover:bg-zinc-800"
                              onClick={() => setChatMenuPanel("main")}
                            >
                              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M15 19l-7-7 7-7" />
                              </svg>
                            </button>
                            <div className="min-w-0">
                              <p className="text-[9px] font-black uppercase tracking-widest text-brand">Chat Theme</p>
                              <p className="truncate text-[10px] text-zinc-400">Shared</p>
                            </div>
                          </div>
                          <div className="max-h-64 overflow-y-auto py-0.5">
                            {CHAT_BACKGROUNDS.map((theme) => {
                              const selected = theme.id === chatBackground;
                              return (
                                <button
                                  key={theme.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={selected}
                                  disabled={savingBackground}
                                  onClick={async () => {
                                    if (!selectedFriend || savingBackground) return;
                                    const previous = chatBackground;
                                    setChatBackground(theme.id);
                                    setSavingBackground(true);
                                    const { data, error } = await supabase.rpc("set_chat_background", {
                                      p_peer: selectedFriend,
                                      p_theme: theme.id,
                                    });
                                    setSavingBackground(false);
                                    if (error) {
                                      setChatBackground(previous);
                                      openSiteNotice("Background not saved", error.message);
                                      return;
                                    }
                                    if (isChatBackgroundId(data)) setChatBackground(data);
                                    setShowChatMenu(false);
                                    setChatMenuPanel("main");
                                  }}
                                  className={`flex w-full cursor-pointer items-center gap-1.5 px-2 py-1.5 text-left text-[11px] font-bold transition disabled:opacity-50 ${
                                    selected ? "bg-brand text-gray-900" : "text-gray-800 hover:bg-amber-50"
                                  }`}
                                >
                                  <span
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300 shadow-inner"
                                    style={{ backgroundImage: theme.swatch }}
                                    aria-hidden="true"
                                  />
                                  <span className="min-w-0 flex-1 truncate">{theme.label}</span>
                                  {selected && (
                                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="m5 12 5 5 9-10" />
                                    </svg>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1 bg-black px-1.5 py-1.5">
                            <button
                              type="button"
                              aria-label="Back to chat options"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-brand transition hover:bg-zinc-800"
                              onClick={() => setChatMenuPanel("main")}
                            >
                              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M15 19l-7-7 7-7" />
                              </svg>
                            </button>
                            <div className="min-w-0">
                              <p className="text-[9px] font-black uppercase tracking-widest text-brand">Translate</p>
                              <p className="truncate text-[10px] text-zinc-400">{translateTo ? `Showing ${activeLanguage}` : "Original messages"}</p>
                            </div>
                          </div>
                          <div className="max-h-64 overflow-y-auto py-0.5">
                            {TRANSLATE_LANGUAGES.map((language) => {
                              const selected = language.code === translateTo;
                              return (
                                <button
                                  key={language.label}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={selected}
                                  onClick={() => {
                                    setTranslateTo(language.code);
                                    setChatMenuPanel("main");
                                    setShowChatMenu(false);
                                  }}
                                  className={`flex w-full cursor-pointer items-center justify-between px-2 py-1.5 text-left text-[11px] font-bold transition ${
                                    selected ? "bg-brand text-gray-900" : "text-gray-800 hover:bg-amber-50"
                                  }`}
                                >
                                  {language.code ? language.label : "Original"}
                                  {selected && (
                                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="m5 12 5 5 9-10" />
                                    </svg>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Messages Scroll Area */}
            <div
              ref={messagesContainerRef}
              style={chatBackgroundStyle(chatBackground)}
              className="relative flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-4"
            >
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                  <p className="text-xs font-bold text-gray-800 mb-1">No messages yet with <Handle name={selectedFriend} /></p>
                  <p className="text-[11px] text-gray-400">Say hello or attach a file below.</p>
                </div>
              ) : (
                messages.map((msg) => {
                  const call = parseCall(msg.content);
                  if (call && call.status !== "request") return null;
                  const isMe = msg.sender_username.toLowerCase() === currentUsername.toLowerCase();
                  const gift = parseGift(msg.content);
                  const petTrade = parsePetTradeMessage(msg.content);
                  const callReplies = call
                    ? messages
                        .map((item) => ({ reply: parseCall(item.content), sender: item.sender_username.toLowerCase() }))
                        .filter(({ reply }) => reply?.id === call.id && reply.status !== "request")
                    : [];
                  const callAnswered = callReplies.some(({ reply }) => reply?.status === "accept");
                  const callRejected =
                    !callAnswered &&
                    callReplies.some(({ reply, sender }) => reply?.status === "decline" && sender === msg.recipient_username.toLowerCase());
                  const callBusy = !callAnswered && callReplies.some(({ reply }) => reply?.status === "busy");
                  const callCancelled =
                    !callAnswered &&
                    callReplies.some(({ reply, sender }) => reply?.status === "cancel" && sender === msg.sender_username.toLowerCase());
                  const callMissed = !callAnswered && !callCancelled && callReplies.some(({ reply }) => reply?.status === "missed");
                  const callRinging =
                    Boolean(call) && callReplies.length === 0 && Date.now() - new Date(msg.created_at).getTime() < CALL_RING_MS;
                  const callEnd = call
                    ? messages.map((item) => parseCall(item.content)).find((next) => next?.id === call.id && next.status === "end")
                    : undefined;
                  const callOutcome = callAnswered || callEnd
                    ? callEnd?.seconds
                      ? "Ended"
                      : "Answered"
                    : callCancelled
                      ? isMe
                        ? "You cancelled this call"
                        : `${atName(msg.sender_username)} cancelled this call`
                      : callRejected
                        ? isMe
                          ? `${atName(msg.recipient_username)} rejected your call`
                          : "You rejected this call"
                        : callBusy
                          ? isMe
                            ? `Unanswered · ${atName(msg.recipient_username)} was on another call`
                            : "Unanswered · you were on another call"
                          : callMissed || !callRinging
                            ? isMe
                              ? `Unanswered · ${atName(msg.recipient_username)} didn't pick up`
                              : "Unanswered · missed call"
                            : "";
                  const post = parseChatPost(msg.content);
                  const reactionsObj = msg.reactions || {};
                  const orderedReactions = clickedReactionOrder(reactionsObj);
                  const reacted = Object.entries(reactionsObj).some(([user, emoji]) => user !== MESSAGE_REACTION_ORDER && emoji && user.toLowerCase() === currentUsername.toLowerCase());

                  return (
                    <div
                      key={msg.id}
                      data-message-id={msg.id}
                      className={`flex w-full min-w-0 max-w-full flex-col relative rounded-2xl transition-colors duration-500 ${isMe ? "items-end" : "items-start"} ${
                        flashMessageId === msg.id ? "bg-amber-100/70" : ""
                      }`}
                    >
                      <div
                        data-message-bubble=""
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest("button, a, [data-chat-action]")) return;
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
                        className={`relative min-w-0 max-w-[min(80%,17rem)] touch-manipulation md:max-w-[15rem] ${orderedReactions.length > 0 ? (petTrade ? "mb-5" : "mb-2.5") : "mb-0.5"} ${call ? "" : "cursor-pointer"} ${post?.files.length ? "w-full" : "w-fit"}`}
                      >
                        {petTrade ? (
                          <PetTradeCard
                            tradeId={petTrade.id}
                            viewer={currentUsername}
                            sender={msg.sender_username}
                            recipient={msg.recipient_username}
                            fallbackName={petTrade.name}
                            fallbackCents={petTrade.cents}
                            fallbackPetNo={petTrade.pet_no}
                            fallbackVariation={petTrade.variation}
                          />
                        ) : gift ? (
                          <GiftBubble
                            gift={gift}
                            messageId={msg.id}
                            isMe={isMe}
                            sender={msg.sender_username}
                            recipient={msg.recipient_username}
                            onOpen={async () => {
                              const { error } = await supabase.rpc("deez_open_gift", { p_message_id: String(msg.id), p_timestamp_str: stamp() });
                              if (error) {
                                openSiteNotice("Gift", error.message);
                                return false;
                              }
                              window.dispatchEvent(new CustomEvent("deez-paid"));
                              return true;
                            }}
                            onCelebrated={() => showCreditFloat(gift.cents, msg.id, `Gift from ${atName(msg.sender_username)}`)}
                          />
                        ) : call?.status === "request" ? (
                          <div
                            style={isMe ? myBubble.style : undefined}
                            className={`min-w-0 max-w-full overflow-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-xs ${isMe ? myBubble.emojiOutline : "border bg-white text-gray-900 border-gray-200"}`}
                          >
                            <p className="font-black">{call.kind === "voice" ? "Voice call" : "Video call"}</p>
                            <p className="text-[10px] mt-0.5">{formatCredit(CALL_CENTS_PER_SECOND[call.kind])} per second, billed to <Handle name={msg.sender_username} /></p>
                            {callEnd?.seconds ? (
                              <p className="text-[10px] mt-1 font-bold">
                                {formatDuration(callEnd.seconds)} · {formatCredit(callEnd.cents || 0)}
                              </p>
                            ) : null}
                            {!isMe && callRinging && (
                              <button
                                type="button"
                                className="mt-2 px-3 py-1 rounded-lg bg-brand text-gray-900 font-bold cursor-pointer"
                                data-chat-action="1"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  announceCall({ type: "accept", id: call.id, peer: msg.sender_username, kind: call.kind });
                                }}
                              >
                                Accept
                              </button>
                            )}
                            {!callRinging && callOutcome && (
                              <p className={`text-[10px] mt-1 font-bold ${callAnswered || callEnd || callCancelled ? "" : "text-scarlet"}`}>
                                {callOutcome}
                              </p>
                            )}
                          </div>
                        ) : post?.removed ? (
                          <div
                            className={`flex items-center gap-1.5 rounded-2xl border border-dashed px-3 py-2 text-xs font-medium italic ${
                              isMe ? "border-gray-300 bg-gray-50 text-gray-500 rounded-br-xs" : "border-gray-300 bg-gray-50 text-gray-500 rounded-bl-xs"
                            }`}
                          >
                            <RemovedIcon />
                            {removalNotice("self", currentUsername, msg.sender_username)}
                          </div>
                        ) : post ? (
                          <div
                            style={isMe ? myBubble.style : undefined}
                            className={`min-w-0 overflow-hidden rounded-2xl text-[11px] shadow-2xs md:text-[10px] ${
                              isMe
                                ? `${myBubble.emojiOutline} rounded-br-xs`
                                : "border border-gray-200 bg-white text-gray-800 rounded-bl-xs"
                            }`}
                          >
                            {post.reply && (
                              <button
                                type="button"
                                data-chat-action="1"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  jumpToMessage(post.reply!.id);
                                }}
                                title="Go to the original message"
                                className={`mx-2 mt-2 block w-[calc(100%-1rem)] cursor-pointer rounded-lg border-l-4 px-2 py-1 text-left transition ${
                                  isMe ? "border-current/60 bg-current/10 hover:bg-current/15" : "border-brand bg-amber-50 hover:bg-amber-100"
                                }`}
                              >
                                <span className={`block text-[10px] font-black ${isMe ? "opacity-80" : "text-amber-800"}`}>
                                  {post.reply.sender.toLowerCase() === currentUsername.toLowerCase() ? "You" : <Handle name={post.reply.sender} />}
                                </span>
                                <span className={`flex items-center gap-1 line-clamp-2 break-words text-[11px] ${removedLine(post.reply.text, currentUsername, post.reply.sender) ? "italic opacity-70" : ""}`}>
                                  {removedLine(post.reply.text, currentUsername, post.reply.sender) ? <RemovedIcon className="h-3 w-3 shrink-0" /> : null}
                                  <EmojiText text={removedLine(post.reply.text, currentUsername, post.reply.sender) || post.reply.text} emojiClassName="h-4 w-4" links={false} />
                                </span>
                              </button>
                            )}
                            {post.files.map((file, index) => file.openedBy ? (
                              <div key={`${file.name}-${index}`} className={`flex min-w-0 items-center gap-1.5 px-2.5 py-1.5 ${index < post.files.length - 1 || post.text ? "border-b border-current/10" : ""}`}>
                                <Emoji emoji={chatFileEmoji(file)} className="h-4 w-4 shrink-0 opacity-75" />
                                <span className="min-w-0 flex-1 break-all text-[11px] font-medium italic" style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}>
                                  {file.openedBy.toLowerCase() === currentUsername.toLowerCase()
                                    ? `${file.name} opened by you`
                                    : `${file.name} opened by ${atName(file.openedBy)}`}
                                </span>
                              </div>
                            ) : (
                              <button
                                key={`${file.name}-${index}`}
                                type="button"
                                data-chat-action={isMe ? undefined : "1"}
                                onClick={(event) => {
                                  if (isMe) return;
                                  event.stopPropagation();
                                  void openChatFile(msg, file);
                                }}
                                className={`flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left md:gap-1.5 md:px-2.5 md:py-1.5 ${
                                  index < post.files.length - 1 || post.text ? "border-b border-current/10" : ""
                                } ${isMe ? "" : "cursor-pointer hover:bg-amber-50"}`}
                              >
                                <Emoji emoji={chatFileEmoji(file)} className="h-5 w-5 shrink-0 md:h-4 md:w-4" />
                                <span className="flex min-w-0 flex-1 flex-col overflow-hidden">
                                  <span className="flex min-w-0 items-start gap-1.5 font-bold">
                                    <span className="min-w-0 flex-1 break-all" style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}>{file.name}</span>
                                    <span
                                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                                        isMe ? "border border-current/40" : "bg-brand text-gray-900"
                                      }`}
                                    >
                                      {file.openCents ? `Open ${formatCredit(file.openCents)}` : "1 Open"}
                                    </span>
                                  </span>
                                  <span className={`text-[10px] ${isMe ? "opacity-75" : "font-medium text-amber-800"}`}>
                                    {formatFileSize(file.bytes)}
                                    {formatFileSize(file.bytes) ? " · " : ""}
                                    {isMe
                                      ? file.openCents
                                        ? `You earn ${formatCredit(file.openCents)} when ${atName(msg.recipient_username)} ${file.kind === "audio" ? "listens" : "opens it"}`
                                        : `Waiting for ${atName(msg.recipient_username)} to ${file.kind === "audio" ? "listen" : "open"}`
                                      : file.openCents
                                        ? `Tap to ${file.kind === "audio" ? "listen" : "open"} once for ${formatCredit(file.openCents)}, paid to ${atName(msg.sender_username)}.`
                                        : file.kind === "audio"
                                          ? "Tap to listen once. Removed from the server after that."
                                          : "Tap to open. Removed from the server after that."}
                                  </span>
                                </span>
                              </button>
                            ))}
                            {post.text ? (
                              parseForwardLink(post.text) ? (
                                <ForwardedMessage {...parseForwardLink(post.text)!} onOpen={setOpenedForward} />
                              ) : (
                              <div className="min-w-0 max-w-full overflow-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] px-3 py-2 text-base font-medium leading-8">
                                <ChatText text={post.text} emojiClassName="h-6 w-6" animated passive />
                                {translated[msg.id] && <p className="mt-1 text-base leading-8 opacity-80"><EmojiText text={translated[msg.id]} emojiClassName="h-6 w-6" animated /></p>}
                              </div>
                            ) ) : post.lost ? (
                              <div className="px-3 py-2 text-[11px] font-medium italic opacity-75">Attachments were not delivered.</div>
                            ) : null}
                          </div>
                        ) : (
                          <div
                            style={isMe ? myBubble.style : undefined}
                            className={`min-w-0 max-w-full overflow-hidden break-words whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-3 py-2 text-base font-medium leading-8 shadow-2xs ${
                              isMe
                                ? `${myBubble.emojiOutline} rounded-br-xs`
                                : "bg-white border border-gray-200 text-gray-800 rounded-bl-xs"
                            }`}
                          >
                            {parseForwardLink(msg.content) ? (
                              <ForwardedMessage {...parseForwardLink(msg.content)!} onOpen={setOpenedForward} />
                            ) : (
                              <ChatText text={msg.content} emojiClassName="h-6 w-6" animated passive />
                            )}
                            {translated[msg.id] && <p className="mt-1 text-base leading-8 opacity-80"><EmojiText text={translated[msg.id]} emojiClassName="h-6 w-6" animated /></p>}
                          </div>
                        )}

                        {orderedReactions.length > 0 && (
                          <div
                            title={reacted ? "You reacted" : undefined}
                            className={`absolute z-10 flex items-center gap-0.5 rounded-full border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] shadow-sm ${
                              petTrade ? "-bottom-3.5" : "-bottom-1.5"
                            } ${
                              isMe ? "right-3" : "left-3"
                            } ${reacted ? "outline outline-1 outline-offset-1 outline-money-200" : ""}`}
                          >
                            {orderedReactions.map(({ emoji, count }) => (
                              <span key={emoji} className="flex items-center gap-0.5">
                                <Emoji emoji={emoji} className="h-3.5 w-3.5" />
                                {count > 1 && <span className="text-[9px] font-bold text-gray-500">{count}</span>}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div
                        className={`flex items-center gap-2 px-1 text-[9px] text-gray-400 font-mono ${
                          isMe ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        <span>
                          {new Date(msg.created_at)
                            .toLocaleString("en-AU", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })
                            .toLowerCase()}
                        </span>
                        {isMe && (
                          <span className={`font-bold ${msg.is_read ? "text-black" : "text-gray-400"}`}>
                            {msg.is_read ? "Read" : "Sent"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {reactionMenuState && createPortal(
                <div
                  ref={reactionMenuRef}
                  style={(() => {
                    const container = messagesContainerRef.current;
                    const rect = container?.getBoundingClientRect();
                    const x = rect && container ? rect.left - container.scrollLeft + reactionMenuState.x : reactionMenuState.x;
                    const y = rect && container ? rect.top - container.scrollTop + reactionMenuState.y : reactionMenuState.y;
                    return {
                      position: "fixed" as const,
                      top: `${y - 6}px`,
                      left: `${x}px`,
                      transform: `translate(calc(-50% + ${reactionNudge}px), -100%)`,
                    };
                  })()}
                  className="z-[200] flex w-max flex-nowrap items-center gap-0.5 rounded-full border border-gray-200 bg-white px-1.5 py-1 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {reactionEmojiOpen &&
                    createPortal(
                      <div
                        ref={reactionEmojiRef}
                        style={reactionEmojiStyle(reactionMenuState.x, reactionMenuState.y)}
                        className="z-[500] h-56 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl"
                        onClick={(event) => event.stopPropagation()}
                        onWheel={(event) => event.stopPropagation()}
                        onTouchMove={(event) => event.stopPropagation()}
                      >
                        <div className="grid h-full grid-cols-8 content-start gap-1 overflow-y-auto overscroll-contain bg-gray-50 p-2">
                          {CHAT_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              title={`React with ${emoji}`}
                              onClick={() => {
                                const targetMsg = messages.find((m) => m.id === reactionMenuState.msgId);
                                handleReaction(reactionMenuState.msgId, emoji, targetMsg?.reactions);
                                setReactionEmojiOpen(false);
                              }}
                              className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white"
                            >
                              <Emoji emoji={emoji} className="h-5 w-5" animated={false} />
                            </button>
                          ))}
                        </div>
                      </div>,
                      document.body
                    )}
                  {SITE_REACTION_EMOJIS.map((emoji) => {
                    const targetMsg = messages.find((m) => m.id === reactionMenuState.msgId);
                    const mine = Object.entries(targetMsg?.reactions || {}).find(
                      ([user, value]) => user !== MESSAGE_REACTION_ORDER && value && user.toLowerCase() === currentUsername.toLowerCase()
                    )?.[1];
                    const on = sameReaction(mine, emoji);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        title={emoji}
                        aria-pressed={on}
                        onClick={() => {
                          handleReaction(reactionMenuState.msgId, emoji, targetMsg?.reactions);
                          setReactionEmojiOpen(false);
                        }}
                        className={`cursor-pointer rounded-full px-1 transition-transform hover:scale-125 ${on ? "scale-110 bg-money-50 outline outline-1 outline-offset-1 outline-money-200" : ""}`}
                      >
                        <Emoji emoji={emoji} className="h-5 w-5" animated />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    title="More emojis"
                    aria-label="More emojis"
                    aria-expanded={reactionEmojiOpen}
                    onClick={() => setReactionEmojiOpen((open) => !open)}
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 text-xs font-black leading-none text-gray-600 hover:bg-gray-50"
                  >
                    +
                  </button>
                </div>,
                document.body
              )}

              {actionMenu && (() => {
                const target = messages.find((m) => m.id === actionMenu.msgId);
                if (!target) return null;
                const copyText = messageCopyText(target);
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
                        setReportTarget({ username: target.sender_username, quote: messagePreview(target) });
                      }}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 21V4" />
                        <path d="M5 4h9.5l-1.6 3.2L14.5 11H5" />
                      </svg>
                    </button>
                    {canRemoveMessage(target) && (
                      <button
                        type="button"
                        title="Delete message"
                        aria-label="Delete message"
                        onClick={() => {
                          closeActionMenu();
                          setRemoveTarget(target);
                        }}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center bg-scarlet text-white transition hover:bg-scarlet-dark"
                      >
                        <TrashMenuIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>,
                  document.body
                );
              })()}

              {reportTarget && (
                <ReportToAdmin
                  viewer={currentUsername}
                  username={reportTarget.username}
                  kind="message"
                  quote={reportTarget.quote}
                  onClose={() => setReportTarget(null)}
                />
              )}

              {removeTarget &&
                createPortal(
                  <div className="fixed inset-0 z-[770] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={() => !removing && setRemoveTarget(null)}>
                    <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl" onClick={(event) => event.stopPropagation()}>
                      <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
                        <h3 className="text-base font-bold text-white">Remove message?</h3>
                        <button type="button" disabled={removing} onClick={() => setRemoveTarget(null)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
                      </div>
                      <div className="h-1 bg-brand" />
                      <div className="space-y-4 p-5">
                        <p className="line-clamp-3 rounded-lg border-l-4 border-brand bg-amber-50 px-2.5 py-1.5 text-xs text-gray-800">
                          {messagePreview(removeTarget)}
                        </p>
                        <p className="text-xs text-gray-600">
                          It stays in this chat as removed for you and <Handle name={removeTarget.recipient_username} />. Any charges are not refunded.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={removing}
                            onClick={() => setRemoveTarget(null)}
                            className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={removing}
                            onClick={() => void confirmRemoveMessage()}
                            className="w-1/2 cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white shadow transition hover:bg-scarlet-dark disabled:opacity-50"
                          >
                            {removing ? "Removing…" : "Remove"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
            </div>

            {/* Input Bar & Actions */}
            <div ref={inputBarRef} className="p-3 border-t border-gray-200 bg-white relative shrink-0">
              {creditFloats.length > 0 &&
                createPortal(
                  creditFloats.map((item) => (
                    <span
                      key={item.id}
                      className="chat-credit-float pointer-events-none fixed z-[750] flex flex-col items-center whitespace-nowrap"
                      style={{ left: item.left, top: item.top }}
                    >
                      <span className="font-mono text-lg font-black text-money" style={{ textShadow: "0 2px 4px rgba(0,0,0,0.15)" }}>
                        {item.text}
                      </span>
                      <span className="rounded-full bg-money-50 px-2 py-0.5 text-[10px] font-bold text-money shadow-sm">{item.note}</span>
                    </span>
                  )),
                  document.body
                )}
              {debitFloats.map((item) => (
                <span
                  key={item.id}
                  className="chat-debit-float text-outline-white pointer-events-none absolute z-[60] whitespace-nowrap font-mono text-sm font-black text-scarlet"
                  style={{ left: item.left, top: item.top }}
                >
                  {item.text}
                </span>
              ))}
              {emojiPickerReady && emojiAnchor && createPortal(
                <div
                  ref={emojiPickerRef}
                  style={{
                    position: "fixed",
                    zIndex: 600,
                    left: emojiAnchor.left,
                    top: emojiAnchor.top,
                    width: 320,
                    height: emojiAnchor.height,
                    display: showEmojiPicker ? "flex" : "none",
                  }}
                  aria-hidden={!showEmojiPicker}
                  className="flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
                >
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
                      onClick={() => {
                        const field = composerRef.current;
                        if (!field) return;
                        if (messageChars(readComposer(field)) >= MESSAGE_CHAR_LIMIT) {
                          notifyWordLimit();
                          return;
                        }
                        insertComposerEmoji(field, emoji);
                        enforceComposerLimit(field);
                        requestAnimationFrame(() => {
                          const composer = composerScrollRef.current;
                          if (composer) composer.scrollTop = composer.scrollHeight;
                          const thread = messagesContainerRef.current;
                          if (thread && thread.scrollTop < 48) thread.scrollTop = thread.scrollHeight;
                        });
                      }}
                      className="group flex aspect-square w-full cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white shadow-2xs transition hover:border-brand hover:shadow-sm"
                      title={`Insert ${emoji}`}
                    >
                      <Emoji emoji={emoji} className="h-6 w-6 transition group-hover:scale-110" animated={false} />
                    </button>
                  ))}
                  </div>
                </div>,
                document.body
              )}

              {showGifts && (
                <GiftPicker
                  className="absolute bottom-full right-3 mb-1 w-[min(calc(100%-1.5rem),22rem)]"
                  busy={isSubmitting}
                  onPick={(gift) => handleSendGift(gift.id)}
                  onClose={() => setShowGifts(false)}
                />
              )}

              {replyTo && (
                <div className="mb-2 flex items-start gap-2 rounded-lg border-l-4 border-brand bg-amber-50 px-2.5 py-1.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand text-gray-900">
                    <ReplyIcon />
                  </span>
                  <button type="button" onClick={() => jumpToMessage(replyTo.id)} className="min-w-0 flex-1 cursor-pointer text-left">
                    <span className="block text-[10px] font-black text-amber-800">
                      Replying to {replyTo.sender.toLowerCase() === currentUsername.toLowerCase() ? "yourself" : <Handle name={replyTo.sender} />}
                    </span>
                    <span className="block truncate text-xs text-gray-700">
                      <EmojiText text={replyTo.text} emojiClassName="h-4 w-4" links={false} />
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Cancel reply"
                    aria-label="Cancel reply"
                    onClick={() => setReplyTo(null)}
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-200 hover:text-gray-900"
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
              )}
              <form onSubmit={handleSendMessage} className="relative flex items-end gap-1 shrink-0">
                <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={videoInputRef} type="file" accept="video/*" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={otherInputRef} type="file" multiple className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={photoCaptureRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={videoCaptureRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={(event) => { queueFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <div className="flex max-h-24 min-h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
                  <div ref={composerScrollRef} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
                    {pendingFiles.map((item) => (
                      <ComposerAttachment
                        key={item.id}
                        id={item.id}
                        file={item.file}
                        kind={ledgerKind(item)}
                        onRemove={() => setPendingFiles((current) => current.filter((entry) => entry.id !== item.id))}
                      />
                    ))}
                    <div className="relative min-h-8">
                      <LiveText store={composerText}>
                        {(text) => !text && (
                          <span className="pointer-events-none absolute left-3 top-1 text-base font-medium leading-6 text-gray-400">
                            {isUploadingImage ? uploadLabel : `Message ${atName(selectedFriend)}...`}
                          </span>
                        )}
                      </LiveText>
                      <div
                        ref={composerRef}
                        contentEditable={!isUploadingImage}
                        spellCheck={false}
                        role="textbox"
                        aria-multiline="true"
                        enterKeyHint="enter"
                        aria-label={isUploadingImage ? uploadLabel : `Message ${atName(selectedFriend)}`}
                        suppressContentEditableWarning
                        onInput={(event) => {
                          const native = event.nativeEvent as InputEvent;
                          if (native.isComposing) return;
                          imagifyComposerEmojis(event.currentTarget);
                          autoEmojiRef.current = native.inputType?.startsWith("insert") ? applyComposerEmoticon(event.currentTarget) : null;
                          applyComposerLinks(event.currentTarget);
                          enforceComposerLimit(event.currentTarget);
                        }}
                        onCompositionEnd={(event) => {
                          imagifyComposerEmojis(event.currentTarget);
                          autoEmojiRef.current = applyComposerEmoticon(event.currentTarget);
                          applyComposerLinks(event.currentTarget);
                          enforceComposerLimit(event.currentTarget);
                        }}
                        onBlur={(event) => enforceComposerLimit(event.currentTarget)}
                        onPaste={(event) => {
                          event.preventDefault();
                          const field = event.currentTarget;
                          const pasted = event.clipboardData.getData("text/plain");
                          const room = MESSAGE_CHAR_LIMIT - messageChars(readComposer(field));
                          const fit = limitMessageText(pasted, Math.max(0, room));
                          if (fit.truncated) notifyWordLimit();
                          if (!fit.text) return;
                          const selection = window.getSelection();
                          if (!selection || !selection.rangeCount) return;
                          const range = selection.getRangeAt(0);
                          range.deleteContents();
                          range.insertNode(document.createTextNode(fit.text));
                          range.collapse(false);
                          imagifyComposerEmojis(field);
                          applyComposerLinks(field);
                          enforceComposerLimit(field);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Backspace" && backspaceComposerChip(event.currentTarget)) {
                            event.preventDefault();
                            enforceComposerLimit(event.currentTarget);
                            return;
                          }
                          if (event.key === "Backspace" && autoEmojiRef.current) {
                            const made = autoEmojiRef.current;
                            autoEmojiRef.current = null;
                            if (revertComposerEmoticon(event.currentTarget, made)) {
                              event.preventDefault();
                              enforceComposerLimit(event.currentTarget);
                              return;
                            }
                          }
                          // On phones, Return (and autocorrect or dictation that fires it) adds a new line; only the Send button sends.
                          const touchKeyboard = window.matchMedia("(pointer: coarse)").matches;
                          const composing = event.nativeEvent.isComposing || event.keyCode === 229;
                          if (event.key === "Enter" && !event.shiftKey && !touchKeyboard && !composing) {
                            event.preventDefault();
                            handleSendMessage();
                            return;
                          }
                          if (event.key === "Backspace" && pendingFiles.length > 0 && caretAtComposerStart(event.currentTarget)) {
                            event.preventDefault();
                            setPendingFiles((current) => current.slice(0, -1));
                          }
                        }}
                        className="box-border w-full whitespace-pre-wrap break-words bg-transparent px-3 py-1 text-base font-medium leading-6 text-gray-900 focus:outline-none"
                      />
                    </div>
                  </div>
                  <LiveText store={composerText}>
                    {(text) => {
                      const draftCents = messageTextCents(text.trim()) + pendingFiles.reduce((sum, item) => sum + item.cents, 0);
                      if (draftCents <= 0 || selectedFriend.toLowerCase() === currentUsername.toLowerCase()) return null;
                      return (
                        <span className="flex h-8 shrink-0 items-center self-end pl-1 pr-2 font-mono text-[11px] font-bold leading-none text-scarlet">
                          -{formatCredit(draftCents)}
                        </span>
                      );
                    }}
                  </LiveText>
                  <LiveText store={composerText}>
                    {(text) => (
                  <button
                    ref={sendButtonRef}
                    type="button"
                    aria-label="Send"
                    title="Send"
                    onMouseDown={(event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      event.stopPropagation();
                      // Hide panels without blocking send; the emoji grid stays mounted for a cheap close.
                      startTransition(() => {
                        setShowEmojiPicker(false);
                        setReactionMenuState(null);
                        setShowGifts(false);
                        setShowAttachMenu(false);
                      });
                      // Send on pointer-down so closing the emoji panel can't eat the click.
                      if ((!text.trim() && pendingFiles.length === 0) || isSubmitting || isUploadingImage) return;
                      void handleSendMessage();
                    }}
                    disabled={(!text.trim() && pendingFiles.length === 0) || isSubmitting || isUploadingImage}
                    className="relative z-[56] flex min-h-8 shrink-0 cursor-pointer flex-col items-center justify-center self-stretch bg-brand px-2.5 text-gray-900 transition hover:bg-brand-hover disabled:opacity-40"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3.4 20.4 21.85 12.5a.55.55 0 0 0 0-1L3.4 3.6a.55.55 0 0 0-.77.6L4.2 10.6l9.3 1.4-9.3 1.4-1.57 6.4a.55.55 0 0 0 .77.6Z" />
                    </svg>
                  </button>
                    )}
                  </LiveText>
                </div>
                <div className="relative flex shrink-0 items-center self-center rounded-md border border-gray-300 bg-brand shadow-inner">
                  <button
                    ref={emojiButtonRef}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      emojiClickXRef.current = event.clientX;
                      placeEmojiPicker();
                      setEmojiPickerReady(true);
                      setShowEmojiPicker((prev) => !prev);
                      setShowGifts(false);
                      setShowAttachMenu(false);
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
                    onClick={() => {
                      setShowAttachMenu((open) => !open);
                      setShowGifts(false);
                      setShowEmojiPicker(false);
                    }}
                    disabled={isUploadingImage}
                    title="Attach a file. It is deleted after it is opened."
                    aria-label="Attach a file"
                    className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-r border-brand-deep text-gray-900 transition hover:bg-brand-hover ${
                      showAttachMenu ? "bg-brand-hover" : ""
                    } ${isUploadingImage ? "opacity-50" : ""}`}
                  >
                    <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m20.5 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
                    </svg>
                  </button>
                  {showAttachMenu && (
                    <>
                      <button type="button" aria-label="Close attachments" className="fixed inset-0 z-40 cursor-default bg-transparent" onClick={() => setShowAttachMenu(false)} />
                      <div className="absolute bottom-full left-[1.9rem] z-50 mb-2 flex w-8 flex-col divide-y divide-brand-deep overflow-hidden rounded-md border border-gray-300 bg-brand shadow-lg">
                        <button type="button" title="Camera" aria-label="Camera" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover" onClick={openCamera}>
                          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.6-2.5h7.2L17.2 7h2.3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z" />
                            <circle cx="12" cy="13" r="3.5" />
                          </svg>
                        </button>
                        <button type="button" title="Voice note" aria-label="Voice note" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover" onClick={openVoice}>
                          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="9" y="3" width="6" height="11" rx="3" />
                            <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
                          </svg>
                        </button>
                        <button type="button" title="Video" aria-label="Video" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover" onClick={() => videoInputRef.current?.click()}>
                          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="6" width="12" height="12" rx="2" />
                            <path d="m15 10.5 6-3.5v10l-6-3.5" />
                          </svg>
                        </button>
                        <button type="button" title="Photo" aria-label="Photo" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover" onClick={() => imageInputRef.current?.click()}>
                          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="16" rx="2" />
                            <circle cx="8.5" cy="9.5" r="1.5" />
                            <path d="m21 16-5-5-9 9" />
                          </svg>
                        </button>
                        <button type="button" title="File" aria-label="File" className="flex h-8 w-8 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover" onClick={() => otherInputRef.current?.click()}>
                          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
                            <path d="M14 3v5h5M9 13h6M9 17h6" />
                          </svg>
                        </button>
                      </div>
                    </>
                  )}
                  <button
                    ref={giftButtonRef}
                    type="button"
                    onClick={() => {
                      setShowGifts((prev) => !prev);
                      setShowPets(false);
                      setShowEmojiPicker(false);
                      setShowAttachMenu(false);
                    }}
                    title="Send a gift"
                    aria-label="Send a gift"
                    className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-r border-brand-deep text-gray-900 transition hover:bg-brand-hover ${showGifts ? "bg-brand-hover" : ""}`}
                  >
                    <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="8" width="18" height="4" rx="1" />
                      <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8Zm0 0h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPets(true);
                      setShowGifts(false);
                      setShowEmojiPicker(false);
                      setShowAttachMenu(false);
                    }}
                    title="Trade a pet"
                    aria-label="Trade a pet"
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-r-[5px] text-gray-900 transition hover:bg-brand-hover"
                  >
                    <PetTradeHandIcon className="h-[58%] w-[58%]" />
                  </button>
                </div>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs text-gray-400">
            Select a conversation to begin messaging.
          </div>
        )}
      </div>

      {showPets && selectedFriend && currentUsername && (
        <PetTradeDialog
          viewer={currentUsername}
          recipient={selectedFriend}
          onClose={() => setShowPets(false)}
        />
      )}

      {openedForward && currentUsername && (
        <ForwardPreview link={openedForward} username={currentUsername} onClose={() => setOpenedForward(null)} />
      )}

      {/* VIEW-ONCE EPHEMERAL LIGHTBOX */}
      {selectedViewOnce && (
        <div className="fixed inset-0 bg-black flex flex-col items-center justify-between z-[300] p-3 sm:p-6">
          <div className="w-full max-w-2xl min-w-0 flex items-start justify-between gap-2 text-white border-b border-zinc-800 pb-3">
            <div className="flex w-0 min-w-0 flex-1 items-start gap-2 overflow-hidden">
              <Emoji emoji="🔥" className="h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="max-w-full overflow-hidden text-xs font-bold uppercase leading-snug break-all" style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}>
                  {selectedViewOnce.name}
                </p>
                <p className="text-[10px] text-zinc-300">from <Handle name={selectedViewOnce.msg.sender_username} /></p>
                <p className="text-[10px] text-zinc-400">
                  This file is deleted from the server when you close it.
                </p>
              </div>
            </div>
            <button
              onClick={handleCloseAndDeleteViewOnce}
              className="shrink-0 whitespace-nowrap px-2.5 py-1.5 bg-brand hover:bg-brand-hover text-gray-900 rounded-lg text-xs font-bold shadow transition cursor-pointer"
            >
              ✕ Close
            </button>
          </div>

          <div className="relative flex-1 flex flex-col items-center justify-center my-4 overflow-hidden w-full">
            {selectedViewOnce.kind === "video" ? (
              <div className="flex w-full flex-col items-center">
                <video
                  ref={videoRef}
                  src={selectedViewOnce.playbackUrl}
                  controls
                  playsInline
                  preload="auto"
                  onError={() => setVideoFailed(true)}
                  className="max-h-[70vh] max-w-[95vw] rounded-xl bg-black shadow-2xl"
                />
                {videoFailed ? (
                  <p className="mt-3 text-center text-xs text-white">This video could not play. Download it and open it on your phone.</p>
                ) : (
                  <button
                    type="button"
                    className="mt-3 rounded-lg bg-brand px-4 py-2 text-xs font-bold text-gray-900 cursor-pointer"
                    onClick={() => void videoRef.current?.play()}
                  >
                    Play
                  </button>
                )}
                {selectedViewOnce.fileBytes && (
                  <button
                    type="button"
                    className="mt-2 max-w-full break-all rounded-lg border border-zinc-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                    style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}
                    onClick={() => saveFile(selectedViewOnce.fileBytes!, selectedViewOnce.name, selectedViewOnce.mime || "video/mp4")}
                  >
                    Download {selectedViewOnce.name}
                  </button>
                )}
              </div>
            ) : selectedViewOnce.kind === "audio" ? (
              <div className="flex w-full max-w-md flex-col items-center gap-4">
                <Emoji emoji="🎙️" className="h-20 w-20" />
                <audio
                  src={selectedViewOnce.playbackUrl}
                  controls
                  autoPlay
                  preload="auto"
                  onError={() => setVideoFailed(true)}
                  className="w-full"
                />
                {videoFailed && <p className="text-center text-xs text-white">This voice note could not play in this browser. Download it to listen.</p>}
                {selectedViewOnce.fileBytes && (
                  <button
                    type="button"
                    className="max-w-full break-all rounded-lg border border-zinc-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                    style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}
                    onClick={() => saveFile(selectedViewOnce.fileBytes!, selectedViewOnce.name, selectedViewOnce.mime || "audio/webm")}
                  >
                    Download {selectedViewOnce.name}
                  </button>
                )}
              </div>
            ) : selectedViewOnce.kind === "pdf" && selectedViewOnce.fileBytes ? (
              <>
                <PdfPages data={selectedViewOnce.fileBytes} />
                <button
                  type="button"
                  className="mt-3 max-w-full break-all px-4 py-2 rounded-lg bg-brand text-gray-900 text-xs font-bold cursor-pointer" style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}
                  onClick={() => saveFile(selectedViewOnce.fileBytes!, selectedViewOnce.name, "application/pdf")}
                >
                  Download {selectedViewOnce.name}
                </button>
              </>
            ) : (
              <img
                src={selectedViewOnce.url}
                alt={selectedViewOnce.name}
                className="max-w-[95vw] max-h-[75vh] object-contain rounded-xl shadow-2xl"
              />
            )}
          </div>

          <div className="text-center text-zinc-500 text-[11px] font-mono">
            <Wordmark /> <span className="text-zinc-500">Ephemeral Messaging</span>
          </div>
        </div>
      )}

      {cameraOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base">Camera</h3>
              <button type="button" onClick={closeCamera} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-4">
              {cameraNative ? (
                <p className="text-xs text-gray-700">Your phone camera opens. Take a photo or record a video up to 3 minutes.</p>
              ) : cameraError ? (
                <p className="rounded-lg bg-scarlet-50 p-3 text-xs font-medium text-scarlet-dark">{cameraError}</p>
              ) : (
                <div className="relative">
                  <video ref={attachCameraVideo} autoPlay muted playsInline className="aspect-video w-full rounded-lg bg-black object-cover" />
                  {!cameraReady && <p className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">Starting camera... allow access if asked.</p>}
                  {recording && <span className="absolute left-2 top-2 rounded bg-scarlet px-1.5 py-0.5 text-[10px] font-black text-white">● REC</span>}
                </div>
              )}
              <p className="text-[11px] text-gray-600">Sending a photo costs $0.25 and a video $1.25, charged when you press Send. They pay you $0.50 for a photo or $2.50 for a video to open it once.</p>
              {cameraNative || cameraError ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => { (cameraNative ? photoCaptureRef : imageInputRef).current?.click(); closeCamera(); }} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900">{cameraNative ? "Take photo" : "Choose photo"}</button>
                  <button type="button" onClick={() => { (cameraNative ? videoCaptureRef : videoInputRef).current?.click(); closeCamera(); }} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-bold text-gray-800">{cameraNative ? "Record video" : "Choose video"}</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button type="button" onClick={takeCameraPhoto} disabled={recording || !cameraReady} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 disabled:opacity-40">Take photo</button>
                  <button type="button" onClick={toggleCameraRecord} disabled={!cameraReady} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-bold text-gray-800 disabled:opacity-40">{recording ? "Stop video" : "Record video"}</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {voiceOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base">Voice note</h3>
              <button type="button" onClick={closeVoice} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-4 text-center">
              <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${voiceRecording ? "animate-pulse bg-scarlet-100" : "bg-gray-100"}`}>
                <Emoji emoji="🎙️" className="h-9 w-9" />
              </div>
              <p className="font-mono text-2xl font-black text-gray-900">
                {formatClock(voiceSeconds)}
                <span className="text-sm font-bold text-gray-400"> / {formatClock(VOICE_MAX_SECONDS)}</span>
              </p>
              {voiceError && <p className="rounded-lg bg-scarlet-50 p-3 text-left text-xs font-medium text-scarlet-dark">{voiceError}</p>}
              <p className="text-[11px] text-gray-600">Sending a voice note costs $0.25, charged when you press Send. They pay you $0.50 to hear it once.</p>
              {voiceRecording ? (
                <button type="button" onClick={finishVoiceNote} className="w-full cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white">Stop and add to message</button>
              ) : (
                <button type="button" onClick={startVoiceNote} className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900">Start recording</button>
              )}
            </div>
          </div>
        </div>
      )}

      {showReport && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[300]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">{reportSent ? "Report sent" : "Report"}</h3>
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              {reportSent ? (
                <p className="text-xs text-gray-700 font-medium leading-relaxed">
                  Your report about <span className="font-bold"><Handle name={selectedFriend} /></span> was sent to the admin.
                </p>
              ) : (
                <>
                  <p className="text-xs text-gray-700 font-medium leading-relaxed">
                    Tell the admin what happened with <span className="font-bold"><Handle name={selectedFriend} /></span>.
                  </p>
                  <textarea
                    value={reportReason}
                    onChange={(event) => setReportReason(event.target.value)}
                    rows={4}
                    placeholder="Report reason"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-900 outline-none focus:border-brand"
                  />
                </>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowReport(false)}
                  className={`${reportSent ? "w-full" : "w-1/2"} py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700`}
                >
                  {reportSent ? "Close" : "Cancel"}
                </button>
                {!reportSent && (
                  <button
                    type="button"
                    onClick={async () => {
                      const reason = reportReason.trim();
                      if (!reason || !selectedFriend) return;
                      await supabase.from("messages").insert({
                        sender_username: currentUsername,
                        recipient_username: "KingDavid",
                        content: `Report @${selectedFriend}: ${reason}`,
                        is_read: false,
                        reactions: {},
                      });
                      setReportSent(true);
                    }}
                    className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer disabled:opacity-50"
                    disabled={!reportReason.trim()}
                  >
                    Send report
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showBlockedNotice && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[300]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">Messaging is blocked</h3>
              <button
                type="button"
                onClick={() => setShowBlockedNotice(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">
                You cannot send a message to <span className="font-bold"><Handle name={selectedFriend} /></span>. One of you has blocked the other.
              </p>
              <button
                type="button"
                onClick={() => setShowBlockedNotice(false)}
                className="w-full py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WIPE CHAT HISTORY CONFIRMATION MODAL */}
      {showWipeModal && isKingDavid && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[250]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden transition-all text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">Wipe Chat History</h3>
              <button
                onClick={() => setShowWipeModal(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">
                Are you sure you want to wipe all chat history with{" "}
                <span className="font-bold"><Handle name={wipeTargetUser} /></span>? This will permanently delete all messages and
                attached files.
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWipeModal(false)}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWipe}
                  className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Yes, Wipe
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}