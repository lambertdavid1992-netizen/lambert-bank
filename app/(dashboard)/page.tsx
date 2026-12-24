"use client";

import { Fragment, useState, useEffect, useMemo, useRef, useCallback } from "react";
import Handle, { ADMIN_CROWN_PATH, atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter, usePathname } from "next/navigation";
import { useSessionTimer } from "@/components/SessionTimerProvider";
import Wordmark from "@/components/Wordmark";
import { MONEY_RANKS, moneyGemSrc, moneyRankFor, type MoneyRank } from "@/lib/moneyRanks";
import { openPayDialog } from "@/components/PaySomeone";
import RecipientLookup from "@/components/RecipientLookup";
import FastField from "@/components/FastField";
import { ClaimFundsButton, DollarCircle, FIRST_TIME_RANK_SECONDS, FundsDialog, GemDialog, NO_GEM_SRC, TIME_RANK_ZERO, TimeRankDialog, resolveTimeRank, timeRankFloorSeconds, timeRankName } from "@/components/ProfileRanks";
import ChatLedgerIcon, { CallLedgerIcon, ChatKindGlyph, DirectionIcon, DonateLedgerIcon, ForwardLedgerIcon, GiftLedgerIcon, RefundGlyph, RefundLedgerIcon, ReplyLedgerIcon, RoomLedgerIcon, ScriptureLedgerIcon } from "@/components/ChatLedgerIcon";
import { PetCareLedgerIcon, PetTxnLedgerIcon, parsePetCareTxn, parsePetTxn } from "@/components/PetCareIcon";
import {
  CHAT_KIND_LABEL,
  loadCallLedger,
  loadChatLedger,
  loadGiftLedger,
  chatTextLabel,
  summarizeChat,
  type CallLedgerEntry,
  type ChatLedgerEntry,
  type GiftLedgerEntry,
} from "@/lib/chatLedger";
import { CALL_CENTS_PER_SECOND, LEGACY_ROOM_TXN_PREFIX, ROOM_TXN_PREFIX, formatDuration } from "@/lib/socialUpgrade";
import { readSession } from "@/lib/authSession";
import { utcDateDDMMYYYY, utcStamp } from "@/lib/utc";

// Room fees are destroyed rather than paid to anyone; older ones were titled "Chat Fee: <room>".
function roomTitle(title: string): string | null {
  if (title.startsWith(ROOM_TXN_PREFIX)) return title;
  if (title.startsWith(LEGACY_ROOM_TXN_PREFIX)) return ROOM_TXN_PREFIX + title.slice(LEGACY_ROOM_TXN_PREFIX.length);
  return null;
}

type ReplyTxn = {
  kind: "thread" | "photo";
  direction: "sent" | "received";
  username: string;
  detail: string;
};

type RefundTxn = { direction: "sent" | "received"; username: string; detail: string };

function refundDetail(rest: string) {
  if (rest === "Thread" || rest === "Thread donation") return "Thread donation";
  if (rest === "Gallery photo" || rest === "Gallery donation") return "Gallery donation";
  if (rest.startsWith("Gallery comment")) {
    const extra = rest.slice("Gallery comment".length).replace(/^ · /, "");
    return extra ? `Gallery comment · ${extra}` : "Gallery comment";
  }
  if (rest.startsWith("Thread comment")) {
    const extra = rest.slice("Thread comment".length).replace(/^ · /, "");
    return extra ? `Thread comment · ${extra}` : "Thread comment";
  }
  return rest || "Gallery comment";
}

function parseRefundTxn(title: string): RefundTxn | null {
  const match = title.match(/^Refund (to|from) @([A-Za-z0-9]+)(?: · (.+))?$/);
  if (!match) return null;
  return { direction: match[1] === "to" ? "sent" : "received", username: match[2], detail: refundDetail(match[3] || "") };
}

function TxnName({ username }: { username: string }) {
  return (
    <span
      onClick={(event) => {
        event.stopPropagation();
        openPayDialog(username);
      }}
      className="cursor-pointer font-bold hover:underline"
      title={`Pay ${atName(username)}`}
    >
      <Handle name={username} />
    </span>
  );
}

function LedgerTitle({ text }: { text: string }) {
  const parts = text.split(/(@[A-Za-z0-9]+)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("@") && part.length > 1 ? <TxnName key={`${part}-${index}`} username={part.slice(1)} /> : <span key={index}>{part}</span>
      )}
    </>
  );
}

function RefundTxnLabel({ refund }: { refund: RefundTxn }) {
  return (
    <>
      Refund {refund.direction === "sent" ? "to" : "from"} <TxnName username={refund.username} />
    </>
  );
}

function parseReplyTxn(title: string): ReplyTxn | null {
  const match = title.match(/^(Thread|Gallery) comment (from|to) @(\S+?)(?: · (.+))?$/);
  if (!match) return null;
  return {
    kind: match[1] === "Gallery" ? "photo" : "thread",
    direction: match[2] === "to" ? "sent" : "received",
    username: match[3],
    detail: match[4] || "",
  };
}

type ForwardTxn = { direction: "sent" | "received"; username: string; label: string };

function parseForwardTxn(title: string): ForwardTxn | null {
  const sent = title.match(/^Forwarded (photo|thread) to @([A-Za-z0-9]+)$/);
  if (sent) return { direction: "sent", username: sent[2], label: sent[1] === "photo" ? "Forwarded photo" : "Forwarded thread" };
  const received = title.match(/^(Photo|Thread) forwarded by @([A-Za-z0-9]+)$/);
  if (received) return { direction: "received", username: received[2], label: received[1] === "Photo" ? "Forwarded photo" : "Forwarded thread" };
  const opened = title.match(/^Opened (photo|thread) from @([A-Za-z0-9]+)$/);
  if (opened) return { direction: "sent", username: opened[2], label: opened[1] === "photo" ? "Opened photo" : "Opened thread" };
  const openedBy = title.match(/^(Photo|Thread) opened by @([A-Za-z0-9]+)$/);
  if (openedBy) return { direction: "received", username: openedBy[2], label: openedBy[1] === "Photo" ? "Photo opened" : "Thread opened" };
  return null;
}

type DonateTxn = { direction: "sent" | "received"; username: string; place: string };

function parseDonateTxn(title: string): DonateTxn | null {
  const sent = title.match(/^Donated to @([A-Za-z0-9]+) · (Gallery photo|Thread)$/);
  if (sent) return { direction: "sent", username: sent[1], place: sent[2] };
  const received = title.match(/^Donation from @([A-Za-z0-9]+) · (Gallery photo|Thread)$/);
  if (received) return { direction: "received", username: received[1], place: received[2] };
  return null;
}

function DonateTxnLabel({ item }: { item: DonateTxn }) {
  return (
    <>
      {item.direction === "sent" ? "Donated to" : "Donation from"} <TxnName username={item.username} />
    </>
  );
}

function ForwardTxnLabel({ item }: { item: ForwardTxn }) {
  const to = item.direction === "sent" && item.label.startsWith("Forwarded");
  const from = item.direction === "received" && item.label.startsWith("Forwarded");
  return (
    <>
      {item.label} {to ? "to" : from ? "by" : item.direction === "sent" ? "from" : "by"} <TxnName username={item.username} />
    </>
  );
}

function ReplyTxnLabel({ reply }: { reply: ReplyTxn }) {
  return (
    <>
      {reply.kind === "photo" ? "Gallery comment" : "Thread comment"} {reply.direction === "sent" ? "to" : "from"} <TxnName username={reply.username} />
    </>
  );
}
import { formatCentsWithTenths, formatDollars, formatMoney, MAX_BALANCE_CENTS } from "@/lib/money";
import { formatLiveMultiplier } from "@/lib/pets";
import MoneyRise from "@/components/MoneyRise";
import { aimDebit, debitSeen, showDebit } from "@/lib/replyCharge";
import { showTheme } from "@/lib/theme";
import { rememberOwnProfileLogin } from "@/lib/signInReturn";
import { openSiteNotice } from "@/components/SiteNotice";

interface Transaction {
  id: string;
  dateTime: string;
  title: string;
  senderName?: string;
  recipientName?: string;
  category: "Debit" | "Credit";
  type: "DEBIT" | "CREDIT";
  centsAmount: number;
  balanceAfterCents: number;
  toPendingCents?: number;
}

interface TimeBadge {
  min_days: number;
  title: string;
  file_name: string;
  multiplier: string;
  quirky_phrase?: string;
}

type PayFlowStep = "INPUT" | "CONFIRM" | "RECEIPT";

type InvestTxn = { title: string; detail: string };

function ounceLabel(count: number) {
  return `${count} ${count === 1 ? "ounce" : "ounces"}`;
}

function parseInvestTxn(title: string): InvestTxn | null {
  const counted = title.match(/^(Bought|Sold) (\d+) ounces? of (Gold|Silver)$/i);
  const named = title.match(/^(Bought|Sold) (Gold|Silver)(?: · (\d+) ounces?)?(?: · (Stop loss|Take profit))?$/i);
  const match = counted || named;
  if (!match) return null;
  const side = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
  const metal = (counted ? match[3] : match[2]).replace(/^./, (letter) => letter.toUpperCase());
  const ounces = Number(counted ? match[2] : match[3] || 0);
  const exit = named ? match[4] : "";
  return {
    title: `${side} ${metal}`,
    detail: [ounces > 0 ? ounceLabel(ounces) : "", exit].filter(Boolean).join(" · "),
  };
}

function InvestLedgerIcon({ direction }: { direction: "sent" | "received" }) {
  return (
    <DirectionIcon direction={direction}>
      <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs" title="Investment">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M7 15l3.5-4 3 2.5L17 8" />
        </svg>
      </div>
    </DirectionIcon>
  );
}

function getTransactionIcon(type: string, title: string = "") {
  const lower = title.toLowerCase();
  if (parseInvestTxn(title)) return <InvestLedgerIcon direction={type === "CREDIT" ? "received" : "sent"} />;
  if (lower.includes("claim") || lower.includes("pending balance transfer")) {
    return (
      <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs" title="Claim / Reward">
        <DollarCircle className="h-5 w-5" />
      </div>
    );
  }
  if (lower.startsWith("refund ")) {
    return (
      <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs" title="Refund">
        <RefundGlyph className="w-4 h-4" />
      </div>
    );
  }
  if (lower.includes("admin capital injection")) {
    return (
      <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs" title="Admin Capital Injection">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d={ADMIN_CROWN_PATH} />
        </svg>
      </div>
    );
  }
  if (type === "DEBIT" || type === "CREDIT" || lower.includes("transfer to")) {
    return (
      <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs" title={type === "CREDIT" ? "Incoming Transfer" : "Outgoing Transfer"}>
        <span className="text-sm font-bold">⇄</span>
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-full bg-[#eaeaea] text-gray-800 flex items-center justify-center shrink-0 shadow-2xs relative overflow-hidden" title="Incoming Transfer / Gift">
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
      </svg>
    </div>
  );
}

function MoneyGem({ rank }: { rank: MoneyRank }) {
  return (
    <img
      src={moneyGemSrc(rank.name)}
      alt=""
      className="h-8 w-8 object-contain"
    />
  );
}

function formatDateDDMMYYYY(dateTimeStr: string): string {
  if (!dateTimeStr) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(dateTimeStr) || dateTimeStr.includes("T")) {
    const formatted = utcDateDDMMYYYY(dateTimeStr);
    if (formatted) return formatted;
  }
  return dateTimeStr.split(",")[0] || dateTimeStr;
}

export default function CommBankStyleDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isApproved, setIsApproved] = useState<boolean>(false);
  const [sessionUserEmail, setSessionUserEmail] = useState<string>("");
  const [sessionUserId, setSessionUserId] = useState<string>("");

  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [userGender, setUserGender] = useState<string>("");
  const [mounted, setMounted] = useState<boolean>(false);

  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [accumulatedDays, setAccumulatedDays] = useState<number>(0);
  const [accumulatedSessionSeconds, setAccumulatedSessionSeconds] = useState<number>(0);

  // Dynamic Session Timer, Multiplier & Live Total
  const { accumulatedMs: activeSessionMilliseconds, pendingWholeCents, pendingTenthCents, multiplier, claimPendingBalance, addSessionDays } = useSessionTimer();

  const [allBadges, setAllBadges] = useState<TimeBadge[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [chatLedger, setChatLedger] = useState<Record<string, ChatLedgerEntry>>({});
  const [giftLedger, setGiftLedger] = useState<Record<string, GiftLedgerEntry>>({});
  const [callLedger, setCallLedger] = useState<Record<string, CallLedgerEntry>>({});

  const [recipient, setRecipient] = useState<string>("");
  const [dollarInput, setDollarInput] = useState<string>("");
  const [showPayModal, setShowPayModal] = useState<boolean>(false);
  const [payStep, setPayStep] = useState<PayFlowStep>("INPUT");
  const [completedTxn, setCompletedTxn] = useState<Transaction | null>(null);

  const [viewingTxn, setViewingTxn] = useState<Transaction | null>(null);

  // Input refs for native constraint tooltips
  const recipientInputRef = useRef<HTMLInputElement>(null);
  const dollarInputRef = useRef<HTMLInputElement>(null);
  const authorizeRef = useRef<HTMLButtonElement>(null);

  // Admin Capital Injection Modal State
  const [showAdminModal, setShowAdminModal] = useState<boolean>(false);
  const [adminDollarInput, setAdminDollarInput] = useState<string>("");

  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Local state for dashboard custom Add Days modal (++)
  const [showDashboardAddDaysModal, setShowDashboardAddDaysModal] = useState<boolean>(false);
  const [showTimeBadge, setShowTimeBadge] = useState(false);
  const [showGemInfo, setShowGemInfo] = useState(false);
  const [showFunds, setShowFunds] = useState(false);
  const [dashboardAddDaysInput, setDashboardAddDaysInput] = useState<string>("");

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 30;

  useEffect(() => {
    if (!currentUsername || transactions.length === 0) return;
    let cancelled = false;
    loadChatLedger(supabase, currentUsername)
      .then((map) => {
        if (!cancelled) setChatLedger(map);
      })
      .catch(() => {});
    loadGiftLedger(supabase, currentUsername)
      .then((map) => {
        if (!cancelled) setGiftLedger(map);
      })
      .catch(() => {});
    loadCallLedger(supabase, currentUsername)
      .then((map) => {
        if (!cancelled) setCallLedger(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUsername, transactions.length, supabase]);

  const chatTitle = (entry: ChatLedgerEntry) =>
    entry.direction === "sent" ? `Message to ${atName(entry.counterpart)}` : `Message from ${atName(entry.counterpart)}`;
  const giftTitle = (entry: GiftLedgerEntry) =>
    entry.direction === "sent" ? `${entry.name} given to ${atName(entry.counterpart)}` : `${entry.name} received from ${atName(entry.counterpart)}`;
  const callTitle = (entry: CallLedgerEntry) =>
    `${entry.kind === "video" ? "Video call" : "Voice call"} ${entry.direction === "sent" ? "to" : "from"} ${atName(entry.counterpart)}`;

  const fetchLatestBalance = useCallback(async (username: string): Promise<number | null> => {
    const { data } = await supabase
      .from("profiles")
      .select("balance_cents")
      .eq("username", username)
      .single();

    if (data) {
      if (typeof data.balance_cents === "number") setBalanceCents(data.balance_cents);
      return data.balance_cents;
    }
    return balanceCents;
  }, [supabase, balanceCents]);

  useEffect(() => {
    setMounted(true);
    async function checkAuthAndApproval() {
      try {
        const session = await readSession(supabase);

        if (!session) {
          router.push("/login");
          return;
        }

        const email = session.user.email || "";
        setSessionUserEmail(email);
        setSessionUserId(session.user.id);

        let targetUser = "";
        let approvedStatus = false;
        const nowIso = new Date().toISOString();

        if (email.toLowerCase() === "admin@admin.com") {
          targetUser = "KingDavid";
          setCurrentUsername("KingDavid");
          approvedStatus = true;

          const { data: adminProf } = await supabase
            .from("profiles")
            .select("gender")
            .eq("username", "KingDavid")
            .single();
          if (adminProf) setUserGender(adminProf.gender || "");

          await supabase
            .from("profiles")
            .update({ is_approved: true, user_id: session.user.id, session_start_timestamp: nowIso })
            .eq("username", "KingDavid");
        } else {
          const { data: profile } = await supabase
            .from("profiles")
            .select("*")
            .eq("user_id", session.user.id)
            .single();

          if (profile) {
            targetUser = profile.username;
            setCurrentUsername(profile.username);
            setUserGender(profile.gender || "");
            approvedStatus = true;
            if (!profile.is_approved) {
              await supabase.from("profiles").update({ is_approved: true }).eq("user_id", session.user.id);
            }
          } else {
            console.error("Profile missing for signed-in user");
            return;
          }
        }

        setIsApproved(approvedStatus);
      } catch (err) {
        console.error("Auth verification failed:", err);
      } finally {
        setAuthLoading(false);
      }
    }

    checkAuthAndApproval();
  }, [router, supabase]);

  const loadUserData = useCallback(async () => {
    if (!currentUsername) return;
    try {
      let { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("username", currentUsername)
        .single();

      if (profileError || !profileData) {
        const { data: newProfile } = await supabase
          .from("profiles")
          .upsert({ 
            username: currentUsername, 
            balance_cents: 0, 
            is_approved: true, 
            accumulated_session_seconds: 0
          })
          .select()
          .single();
        profileData = newProfile;
      }

      if (profileData) {
        setBalanceCents(profileData.balance_cents ?? 0);
        setAccumulatedSessionSeconds(profileData.accumulated_session_seconds || 0);
        setUserGender(profileData.gender || "");
        const days = profileData.accumulated_days ?? Math.floor((profileData.accumulated_session_seconds || 0) / 86400);
        setAccumulatedDays(days);
      }

      const { data: badgesList } = await supabase
        .from("time_badges")
        .select("*")
        .order("min_days", { ascending: true });

      if (badgesList) {
        setAllBadges(badgesList);
      }

      const { data: txnsData } = await supabase
        .from("transactions")
        .select("*")
        .eq("username", currentUsername)
        .order("created_at", { ascending: false });

      if (txnsData && txnsData.length > 0) {
        const formattedTxns: Transaction[] = txnsData.map((t) => {
          const isSpecialBankTxn = t.title === "Admin Capital Injection" || t.title === "Pending Balance Transfer";
          return {
            id: t.id,
            dateTime: t.date_time,
            title: t.title,
            senderName: isSpecialBankTxn ? undefined : (t.category === "Credit" ? (t.recipient_name || undefined) : currentUsername),
            recipientName: isSpecialBankTxn ? currentUsername : (t.category === "Debit" ? (t.recipient_name || undefined) : currentUsername),
            category: t.category as "Debit" | "Credit",
            type: t.type as "DEBIT" | "CREDIT",
            centsAmount: Number(t.cents_amount),
            balanceAfterCents: Number(t.balance_after_cents),
            toPendingCents: Number(t.to_pending_cents) || 0,
          };
        });
        setTransactions(formattedTxns);
      } else {
        setTransactions([]);
      }
    } catch (err) {
      console.error("Failed to load user data from Supabase", err);
    }
  }, [currentUsername, supabase]);

  useEffect(() => {
    if (!mounted || !currentUsername) return;
    loadUserData();
  }, [currentUsername, mounted, loadUserData]);

  const handleSignOut = async () => {
    if (currentUsername && isApproved) {
      try {
        const localToken = sessionStorage.getItem("deezchats_active_token") || "";
        await supabase.rpc("end_session_secure", {
          target_username: currentUsername,
          session_token: localToken,
        });
      } catch (err) {
        console.error("Secure logout finalization failed:", err);
      }
    }
    await supabase.auth.signOut();
    sessionStorage.removeItem("deezchats_active_token");
    localStorage.removeItem("deezchats_cached_session_ms");
    rememberOwnProfileLogin();
    showTheme("gold");
    router.push("/login");
  };

  // Realtime subscription for instant profile updates & live transaction sync
  useEffect(() => {
    if (!mounted || !currentUsername) return;

    const channel = supabase
      .channel(`user-live-sync-${currentUsername}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `username=eq.${currentUsername}`,
        },
        (payload) => {
          const updated = payload.new as any;
          if (updated) {
            if (typeof updated.balance_cents === "number") {
              setBalanceCents(updated.balance_cents);
            }
            setIsApproved(true);
            if (typeof updated.accumulated_session_seconds === "number") {
              setAccumulatedSessionSeconds(updated.accumulated_session_seconds);
            }
            if (typeof updated.accumulated_days === "number") {
              setAccumulatedDays(updated.accumulated_days);
            }
            if (typeof updated.gender === "string") {
              setUserGender(updated.gender);
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transactions",
          filter: `username=eq.${currentUsername}`,
        },
        async () => {
          await loadUserData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [mounted, currentUsername, supabase, loadUserData]);

  const generateTxnId = (): string => {
    const timeSlice = Date.now().toString().slice(-6);
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `TXN-${timeSlice}-${rand}`;
  };

  const formatCurrency = (cents: number): string => formatMoney(cents);

  const getTimerBreakdown = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const seconds = totalSeconds % 60;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const minutes = totalMinutes % 60;
    const totalHours = Math.floor(totalMinutes / 60);
    const hours = totalHours % 24;
    const days = Math.floor(totalHours / 24);

    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      days: String(days),
      hours: pad(hours),
      mins: pad(minutes),
      secs: pad(seconds)
    };
  };

  const getCurrentFormattedDateTime = (): string => utcStamp();

  const getRequestedTimestamp = (): string => utcStamp(new Date(), true);

  const filteredTransactions = useMemo(() => {
    const cleanQuery = searchQuery.trim().toLowerCase();
    if (!cleanQuery) return transactions;

    const queryWithoutSymbol = cleanQuery.replace(/[$,]/g, "");

    return transactions.filter((tx) => {
      const matchesId = tx.id.toLowerCase().includes(cleanQuery);

      const textToSearch = tx.recipientName
        ? tx.recipientName.toLowerCase()
        : tx.title.toLowerCase();
      const matchesText =
        textToSearch.includes(cleanQuery) ||
        tx.category.toLowerCase().includes(cleanQuery);

      const formattedWithSign = formatCurrency(tx.centsAmount);
      const rawDecimal = (tx.centsAmount / 100).toFixed(2);
      const wholeDollars = Math.floor(tx.centsAmount / 100).toString();

      const matchesAmount =
        formattedWithSign.toLowerCase().includes(cleanQuery) ||
        rawDecimal.includes(queryWithoutSymbol) ||
        (queryWithoutSymbol.length > 0 && wholeDollars === queryWithoutSymbol);

      return matchesId || matchesText || matchesAmount;
    });
  }, [transactions, searchQuery]);

  const totalPages = Math.ceil(filteredTransactions.length / ITEMS_PER_PAGE) || 1;
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentTransactions = filteredTransactions.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleOpenPayModal = () => {
    openPayDialog();
  };

  useEffect(() => {
    const refresh = () => {
      loadUserData();
    };
    const onBalance = (event: Event) => {
      const cents = Number((event as CustomEvent<number>).detail);
      if (Number.isFinite(cents)) setBalanceCents(cents);
    };
    window.addEventListener("deez-paid", refresh);
    window.addEventListener("deez-balance", onBalance);
    window.addEventListener("deez-balance-live", onBalance);
    return () => {
      window.removeEventListener("deez-paid", refresh);
      window.removeEventListener("deez-balance", onBalance);
      window.removeEventListener("deez-balance-live", onBalance);
    };
  }, [loadUserData]);

  const handleClosePayModal = () => {
    setShowPayModal(false);
    setPayStep("INPUT");
    setCompletedTxn(null);
    setRecipient("");
    setDollarInput("");
  };

  // Synchronized form validation: uses anchored input tooltips for both recipient and amount
  const handleReviewPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const latestBal = await fetchLatestBalance(currentUsername);

    if (latestBal === null || latestBal < 1) {
      dollarInputRef.current?.setCustomValidity("You need a minimum balance of $0.01 to send a transfer.");
      dollarInputRef.current?.reportValidity();
      return;
    }

    const cleanRecipient = (recipientInputRef.current?.value || recipient).trim().replace(/^@/, "");
    if (!cleanRecipient) {
      recipientInputRef.current?.setCustomValidity("Please enter a valid recipient username.");
      recipientInputRef.current?.reportValidity();
      return;
    }

    if (cleanRecipient.toLowerCase() === currentUsername.toLowerCase()) {
      recipientInputRef.current?.setCustomValidity("You cannot send funds to your own username.");
      recipientInputRef.current?.reportValidity();
      return;
    }

    const { data: recipientProfile, error: recipientError } = await supabase
      .from("profiles")
      .select("username")
      .ilike("username", cleanRecipient)
      .single();

    if (recipientError || !recipientProfile) {
      recipientInputRef.current?.setCustomValidity("Unable to proceed: Recipient not found!");
      recipientInputRef.current?.reportValidity();
      return;
    }

    const parsedDollars = parseFloat(dollarInputRef.current?.value || dollarInput);
    if (isNaN(parsedDollars) || parsedDollars <= 0) {
      dollarInputRef.current?.setCustomValidity("Please enter a valid amount.");
      dollarInputRef.current?.reportValidity();
      return;
    }

    const transferCents = Math.round(parsedDollars * 100);

    if (transferCents < 1) {
      dollarInputRef.current?.setCustomValidity("Minimum transfer amount is $0.01.");
      dollarInputRef.current?.reportValidity();
      return;
    }

    if (transferCents > latestBal) {
      dollarInputRef.current?.setCustomValidity("Value exceeds available balance.");
      dollarInputRef.current?.reportValidity();
      return;
    }

    setRecipient(recipientProfile.username);
    setDollarInput(dollarInputRef.current?.value || dollarInput);
    setPayStep("CONFIRM");
  };

  const handleExecutePayment = async () => {
    const latestBal = await fetchLatestBalance(currentUsername);
    if (latestBal === null || latestBal < 1) {
      dollarInputRef.current?.setCustomValidity("You need a minimum balance of $0.01 to send a transfer.");
      dollarInputRef.current?.reportValidity();
      return;
    }

    const cleanRecipient = (recipientInputRef.current?.value || recipient).trim().replace(/^@/, "");
    if (!cleanRecipient || cleanRecipient.toLowerCase() === currentUsername.toLowerCase()) {
      openSiteNotice("Transfer blocked", "You cannot send funds to your own account.");
      setPayStep("INPUT");
      return;
    }
    const transferCents = Math.round(parseFloat(dollarInputRef.current?.value || dollarInput) * 100);

    if (transferCents > latestBal) {
      dollarInputRef.current?.setCustomValidity("Value exceeds available balance.");
      dollarInputRef.current?.reportValidity();
      setPayStep("INPUT");
      return;
    }

    const timestamp = getCurrentFormattedDateTime();
    const senderTxnId = generateTxnId();
    const recipTxnId = generateTxnId();

    const { data: newBalance, error } = await supabase.rpc("execute_secure_transfer", {
      p_sender_id: sessionUserId,
      p_sender_username: currentUsername,
      p_recipient_username: cleanRecipient,
      p_amount_cents: transferCents,
      p_timestamp_str: timestamp,
      p_sender_txn_id: senderTxnId,
      p_recip_txn_id: recipTxnId
    });

    if (error) {
      openSiteNotice("Transfer failed", error.message);
      setPayStep("INPUT");
      return;
    }

    const senderTxn: Transaction = {
      id: senderTxnId,
      dateTime: timestamp,
      title: `Transfer to ${atName(cleanRecipient)}`,
      senderName: currentUsername,
      recipientName: cleanRecipient,
      category: "Debit",
      type: "DEBIT",
      centsAmount: transferCents,
      balanceAfterCents: Number(newBalance),
    };

    setBalanceCents(Number(newBalance));
    setTransactions((prev) => [senderTxn, ...prev]);
    setCurrentPage(1);
    setCompletedTxn(senderTxn);
    aimDebit(authorizeRef.current);
    showDebit(transferCents);
    await debitSeen();
    setPayStep("RECEIPT");
  };

  const reloadTransactions = async () => {
    await fetchLatestBalance(currentUsername);
    const { data: txnsData } = await supabase
      .from("transactions")
      .select("*")
      .eq("username", currentUsername)
      .order("created_at", { ascending: false });

    if (txnsData && txnsData.length > 0) {
      const formattedTxns: Transaction[] = txnsData.map((t) => {
        const isSpecialBankTxn = t.title === "Admin Capital Injection" || t.title === "Pending Balance Transfer";
        return {
          id: t.id,
          dateTime: t.date_time,
          title: t.title,
          senderName: isSpecialBankTxn ? undefined : (t.category === "Credit" ? (t.recipient_name || undefined) : currentUsername),
          recipientName: isSpecialBankTxn ? currentUsername : (t.category === "Debit" ? (t.recipient_name || undefined) : currentUsername),
          category: t.category as "Debit" | "Credit",
          type: t.type as "DEBIT" | "CREDIT",
          centsAmount: Number(t.cents_amount),
          balanceAfterCents: Number(t.balance_after_cents),
          toPendingCents: Number(t.to_pending_cents) || 0,
        };
      });
      setTransactions(formattedTxns);
    }
  };

  const handleTransferPending = async () => {

    const success = await claimPendingBalance();
    if (success) await reloadTransactions();
  };

  const handleExecuteDashboardAddDays = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = parseInt(dashboardAddDaysInput.trim(), 10);
    if (isNaN(days) || days <= 0) {
      return openSiteNotice("Add activity days", "Please enter a valid positive number of days.");
    }

    const success = await addSessionDays(days);
    if (!success) {
      openSiteNotice("Add activity days", "Failed to add days.");
    } else {
      setShowDashboardAddDaysModal(false);
      setDashboardAddDaysInput("");
      await loadUserData();
    }
  };

  const handleAdminInject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUsername !== "KingDavid") {
      return openSiteNotice("Admin only", "Unauthorized: Only KingDavid has admin privileges.");
    }

    const parsed = parseFloat(adminDollarInput);
    if (isNaN(parsed) || parsed <= 0) {
      return openSiteNotice("Capital injection", "Please enter a valid injection amount.");
    }

    const injectCents = Math.round(parsed * 100);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;

    const { error: rpcError } = await supabase.rpc("increment_balance_by_user", {
      target_user_id: session.user.id,
      amount_cents: injectCents,
    });

    if (rpcError) {
      openSiteNotice("Capital injection", "Failed to mint funds: " + rpcError.message);
      return;
    }

    const { data: refreshed } = await supabase
      .from("profiles")
      .select("balance_cents")
      .eq("username", currentUsername)
      .maybeSingle();
    const balanceAfter = Number(refreshed?.balance_cents ?? (balanceCents ?? 0) + injectCents);
    const minted: Transaction = {
      id: generateTxnId(),
      dateTime: getCurrentFormattedDateTime(),
      title: "Admin Capital Injection",
      recipientName: currentUsername,
      category: "Credit",
      type: "CREDIT",
      centsAmount: injectCents,
      balanceAfterCents: balanceAfter,
    };
    const { error: txnError } = await supabase.from("transactions").insert({
      id: minted.id,
      username: currentUsername,
      recipient_name: currentUsername,
      title: minted.title,
      category: minted.category,
      type: minted.type,
      cents_amount: minted.centsAmount,
      balance_after_cents: minted.balanceAfterCents,
      date_time: minted.dateTime,
    });
    if (txnError) {
      openSiteNotice("Capital injection", "The funds were added, but the transaction record was not saved: " + txnError.message);
    }

    setBalanceCents(balanceAfter);
    setTransactions((prev) => [minted, ...prev]);
    window.dispatchEvent(new CustomEvent("deez-balance", { detail: balanceAfter }));
    setShowAdminModal(false);
    setAdminDollarInput("");
    setViewingTxn(minted);
  };

  const exportToCSV = (useFiltered: boolean = false) => {
    const dataSet = useFiltered ? filteredTransactions : transactions;

    if (dataSet.length === 0) {
      return openSiteNotice("Nothing to export", "No transactions available to export.");
    }

    const headers = [
      "Date & Time",
      "Reference ID",
      "Description",
      "Category",
      "Amount",
      "Balance",
    ];

    const rows = dataSet.map((tx) => {
      let desc = tx.title;
      if (tx.title === "Admin Capital Injection" || tx.title === "Pending Balance Transfer") {
        desc = tx.title;
      } else if (tx.recipientName && tx.title.startsWith("Transfer to ")) {
        desc = `Transfer to @${tx.recipientName}`;
      }
      const signedAmt = tx.type === "CREDIT" ? `+${(tx.centsAmount / 100).toFixed(2)}` : `-${(tx.centsAmount / 100).toFixed(2)}`;
      return [
        `"${tx.dateTime}"`,
        `"${tx.id}"`,
        `"${desc}"`,
        `"${tx.category}"`,
        `"${signedAmt}"`,
        `"${(tx.balanceAfterCents / 100).toFixed(2)}"`,
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const fileTimestamp = new Date().toISOString().split("T")[0];
    link.setAttribute("href", url);
    link.setAttribute("download", `deezchats_Statement_${currentUsername}_${fileTimestamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handlePrintStatement = () => {
    setShowExportMenu(false);
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const originalTitle = document.title;
    document.title = "DeezChats";
    setTimeout(() => {
      window.print();
      document.title = originalTitle;
    }, 150);
  };

  const handlePrintIndividualReceipt = () => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const originalTitle = document.title;
    document.title = "DeezChats";
    setTimeout(() => {
      window.print();
      document.title = originalTitle;
    }, 50);
  };

  const isAnyReceiptOpen = Boolean(
    (showPayModal && payStep === "RECEIPT") || viewingTxn || showDashboardAddDaysModal || showAdminModal
  );

  if (!mounted || authLoading) {
    return (
      <div className="py-20 text-center text-xs font-semibold text-gray-500">
        Loading <Wordmark chatsClassName="text-gray-900" />...
      </div>
    );
  }

  const liveTotalMs = activeSessionMilliseconds;
  const liveTotalSeconds = Math.floor(liveTotalMs / 1000);
  const timerParts = getTimerBreakdown(liveTotalMs);

  const claimableCents = pendingWholeCents;
  const isPayDisabled = balanceCents === null || balanceCents < 1;

  const timeRank = resolveTimeRank(allBadges, liveTotalSeconds);
  const currentBadge = timeRank.badge;
  const nextBadge = timeRank.next;
  const currentRankMinSeconds = timeRankFloorSeconds(timeRank.index, allBadges);
  const nextRankMinSeconds = nextBadge ? timeRankFloorSeconds(timeRank.index + 1, allBadges) : currentRankMinSeconds + FIRST_TIME_RANK_SECONDS;
  const rankSpanSeconds = Math.max(1, nextRankMinSeconds - currentRankMinSeconds);
  const secondsIntoRank = Math.max(0, liveTotalSeconds - currentRankMinSeconds);

  const rawProgressPercent = nextBadge
    ? (secondsIntoRank / rankSpanSeconds) * 100
    : 100;

  const progressPercent = nextBadge
    ? Number(Math.min(99.99, Math.max(0, rawProgressPercent)).toFixed(2))
    : 100.00;

  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  const currentTier = timeRank.index >= 0 ? Math.min(10, timeRank.index + 1) : 0;
  const timeTitle = timeRankName(timeRank.index, currentBadge?.title || TIME_RANK_ZERO.title);
  const timePhrase = currentBadge?.quirky_phrase || TIME_RANK_ZERO.phrase;
  const timeImage = currentBadge ? `/badges/time/${currentBadge.file_name}` : TIME_RANK_ZERO.file;
  const isKingDavid = currentUsername.toLowerCase() === "kingdavid";

  const moneyRank = balanceCents !== null ? moneyRankFor(balanceCents) : null;
  const formattedBalanceString = balanceCents !== null ? formatCurrency(balanceCents) : "$—";
  const dynamicViewBoxWidth = Math.max(80, formattedBalanceString.length * 15);

  const formattedPendingString = formatCentsWithTenths(pendingWholeCents, pendingTenthCents);
  const dynamicPendingViewBoxWidth = Math.max(80, formattedPendingString.length * 15);

  const isActive = (path: string) => pathname === path;

  return (
    <div className="space-y-4">
      <div className={`hidden ${isAnyReceiptOpen ? "" : "print:block"} pt-10 px-10 pb-4 mb-4 border-b-2 border-gray-900`}>
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-black tracking-tight"><Wordmark chatsClassName="text-gray-900" /></h1>
            <p className="text-xs text-gray-500 uppercase font-semibold mt-0.5">DeezChats Credit Statement</p>
          </div>
          <div className="text-right text-xs text-gray-600 space-y-0.5">
            <div>Member: <strong><Handle name={currentUsername} /></strong></div>
            <div>Date Requested: <strong>{getRequestedTimestamp()}</strong></div>
            <div className="relative">Current Balance: <strong className="font-digital">{balanceCents !== null ? formatCurrency(balanceCents) : "$—"}</strong><MoneyRise /></div>
          </div>
        </div>
      </div>

      {/* Dashboard Metrics Grid */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 print:hidden`}>

        {/* 1. BANK BALANCE CARD */}
        <div className="bg-white rounded-xl border border-gray-200 p-2.5 sm:p-3 shadow-sm flex flex-col justify-between hover:shadow-md transition-all relative overflow-visible">
          {balanceCents !== null && (
            <button
              type="button"
              onClick={() => setShowGemInfo(true)}
              className="absolute right-2 top-2 z-10 flex cursor-pointer flex-col items-center transition hover:scale-110"
              title={moneyRank ? `${moneyRank.name} · view gem level` : "Basic · view gem levels"}
            >
              {moneyRank ? <MoneyGem rank={moneyRank} /> : <img src={NO_GEM_SRC} alt="" className="h-8 w-8 object-contain" />}
              <span className="mt-0.5 text-[8px] font-black uppercase leading-none tracking-wide" style={{ color: moneyRank ? moneyRank.ink : "#a16207" }}>
                {moneyRank ? moneyRank.name : "Basic"}
              </span>
            </button>
          )}
          <div className={`flex-1 ${balanceCents !== null ? "pr-12" : ""}`}>
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Balance</p>
            <div className="relative w-full mt-0 mb-0">
              <button type="button" onClick={() => setShowFunds(true)} title="Funds" className="block w-full cursor-pointer text-left">
              <svg className="w-full h-7 sm:h-8 block overflow-visible" viewBox={`0 0 ${dynamicViewBoxWidth} 32`} preserveAspectRatio="xMinYMid meet">
                <text 
                  x="0" 
                  y="24" 
                  className="font-digital fill-brand-dark"
                  style={{ fontSize: '24px', fontWeight: 700 }}
                >
                  {formattedBalanceString}
                </text>
              </svg>
              </button>
              <MoneyRise />
            </div>
          </div>

          {isApproved && (
            <div className="mt-0.5 pt-0.5 border-t border-gray-100 flex flex-col gap-0.5">
              <button
                onClick={handleOpenPayModal}
                disabled={isPayDisabled}
                title={isPayDisabled ? "Minimum balance of $0.01 required" : "Pay"}
                className={`w-full h-8 font-bold text-xs px-3 rounded-lg shadow-xs transition flex items-center justify-center gap-1.5 ${
                  isPayDisabled
                    ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                    : "bg-brand hover:bg-brand-hover text-gray-900 cursor-pointer"
                }`}
              >
                <span className="text-sm">⇄</span> Pay
              </button>
              <div className="flex items-center justify-center text-[11px] font-mono px-0.5 h-4 relative">
                <span className={userGender === "Female" ? "text-pink-600 font-bold" : userGender === "Male" ? "text-blue-600 font-bold" : "text-gray-500"}>
                  ID: <Handle name={currentUsername} />
                </span>
                {currentUsername === "KingDavid" && (
                  <button
                    onClick={() => {
                      setAdminDollarInput("");
                      setShowAdminModal(true);
                    }}
                    className="absolute right-0 w-3.5 h-3.5 rounded bg-brand-dark hover:bg-brand-hover text-gray-900 font-black text-[9px] flex items-center justify-center transition cursor-pointer shadow-xs font-sans leading-none"
                    title="Admin Capital Injection"
                  >
                    +
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 2. PENDING BALANCE CARD WITH MULTIPLIER IN TOP RIGHT */}
        {isApproved && (
          <div className="bg-white rounded-xl border border-gray-200 p-2.5 sm:p-3 shadow-sm flex flex-col justify-between hover:shadow-md transition-all relative overflow-hidden">
            <div className="absolute right-3.5 top-3 z-10">
              <span className={`text-xs font-mono font-extrabold block ${
                userGender === "Female" ? "text-pink-600" : "text-blue-600"
              }`}>
                x {formatLiveMultiplier(multiplier)}
              </span>
            </div>

            <div className="flex-1 pr-24">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Pending Balance</p>
              <div className="relative w-full mt-0 mb-0">
                <svg className="w-full h-7 sm:h-8 block overflow-visible" viewBox={`0 0 ${dynamicPendingViewBoxWidth} 32`} preserveAspectRatio="xMinYMid meet">
                  <text 
                    x="0" 
                    y="24" 
                    className="font-digital fill-money"
                    style={{ fontSize: '24px', fontWeight: 700 }}
                  >
                    {formattedPendingString}
                  </text>
                </svg>
              </div>
            </div>

            <div className="mt-0.5 pt-0.5 border-t border-gray-100 flex flex-col gap-0.5">
              <ClaimFundsButton disabled={claimableCents < 3} onClick={() => void handleTransferPending()} />
              <div className="flex items-center justify-center text-[11px] text-gray-500 font-mono px-0.5 h-4">
                Minimum transfer $0.03
              </div>
            </div>
          </div>
        )}

        {/* 3. MEMBERSHIP TIMER CARD */}
        {isApproved && (
          <div
            onClick={() => setShowTimeBadge(true)}
            title="View time rank"
            className="bg-white rounded-xl border border-gray-200 p-2.5 sm:p-3 shadow-sm flex flex-col justify-between hover:shadow-md transition-all relative cursor-pointer"
          >
            <div className="flex items-start justify-between pb-1.5 border-b border-gray-100 mb-1.5">
              <div className="flex items-start gap-2.5 min-w-0 w-full">
                <button
                  type="button"
                  onClick={() => setShowTimeBadge(true)}
                  title="View full time badge"
                  className="relative w-9 h-9 shrink-0 mt-0.5 cursor-pointer"
                >
                  <img
                    src={timeImage}
                    alt={timeTitle}
                    className="h-full w-full rounded-full object-contain drop-shadow-sm"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider truncate">TIME RANK</p>

                    <div className="flex items-center" title={currentTier === 0 ? "Rank 0" : `Rank Tier ${currentTier}`}>
                      {currentTier === 0 ? null : currentTier <= 5 ? (
                        <div className="flex items-center -space-x-1">
                          {Array.from({ length: currentTier }).map((_, idx) => (
                            <div key={idx} className="relative w-3.5 h-3.5 shrink-0">
                              <img src="/badges/time/golden-star.png" alt="Star" className="w-full h-full object-contain drop-shadow-2xs" />
                            </div>
                          ))}
                        </div>
                      ) : currentTier >= 6 && currentTier <= 9 ? (
                        <div className="flex items-center -space-x-1">
                          {Array.from({ length: currentTier - 5 }).map((_, idx) => (
                            <div key={idx} className="relative w-3.5 h-3.5 shrink-0">
                              <img src="/badges/time/golden-cross.png" alt="Cross" className="w-full h-full object-contain drop-shadow-2xs" />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="relative w-4 h-4 shrink-0" title="Rank Tier 10 (Hourglass)">
                          <img src="/badges/time/golden-hourglass.png" alt="Hourglass" className="w-full h-full object-contain drop-shadow-2xs" />
                        </div>
                      )}

                      {isKingDavid && (
                        <div className="relative w-3.5 h-3.5 shrink-0 ml-0.5" title="KingDavid Sovereign Infinity">
                          <img src="/badges/time/golden-infinity.png" alt="Infinity" className="w-full h-full object-contain drop-shadow-2xs" />
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-xs font-bold text-gray-900 truncate">{timeTitle}</p>
                  <p className="text-[11px] text-gray-500 italic mt-0.2 leading-snug">
                    &ldquo;{timePhrase}&rdquo;
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5 pb-0.5">
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">MEMBERSHIP TIMER</p>
                <div className="flex min-w-0 items-center gap-1.5">
                  {currentUsername === "KingDavid" && (
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        setDashboardAddDaysInput("");
                        setShowDashboardAddDaysModal(true);
                      }}
                      className="w-3.5 h-3.5 rounded bg-money hover:bg-money-dark text-white text-[9px] font-black flex items-center justify-center shadow-xs cursor-pointer transition shrink-0 self-center"
                      title="Add Activity Days Window"
                    >
                      +
                    </button>
                  )}
                  {/* Digits size to the space left beside the progress meter: each monospace character is ~0.6em, plus the gaps between D, H, M and S. */}
                  <div className="@container min-w-0 flex-1">
                    <div
                      className="flex w-max items-center font-digital text-brand-dark font-bold leading-tight"
                      style={{
                        gap: "0.2em",
                        fontSize: `clamp(8px, calc(100cqw / ${(
                          0.6 * (timerParts.days.length + timerParts.hours.length + timerParts.mins.length + timerParts.secs.length + 3) + 1.9
                        ).toFixed(2)}), 20px)`,
                      }}
                    >
                      {[
                        [timerParts.days, "D"],
                        [timerParts.hours, "H"],
                        [timerParts.mins, "M"],
                        [timerParts.secs, "S"],
                      ].map(([value, label], index) => (
                        <Fragment key={label}>
                          {index > 0 && <span className="pb-[0.75em]">:</span>}
                          <div className="flex flex-col items-center">
                            <span>{value}</span>
                            <span className="text-[9px] text-gray-400 font-sans font-semibold tracking-tighter leading-none mt-0.5">{label}</span>
                          </div>
                        </Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="shrink-0 ml-1.5">
                {nextBadge ? (
                  <div className="relative w-12 h-12 flex items-center justify-center" title={`Rank progress: ${progressPercent.toFixed(2)}%`}>
                    <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 36 36">
                      <path
                        className="text-gray-100"
                        strokeWidth="3.5"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                      <path
                        className={`transition-all duration-300 ease-out ${
                          userGender === "Female" ? "text-pink-600" : "text-blue-600"
                        }`}
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <div className={`absolute inset-0 flex items-center justify-center font-mono text-[8px] font-bold tracking-tighter ${
                      userGender === "Female" ? "text-pink-700" : "text-blue-800"
                    }`}>
                      {progressPercent.toFixed(2)}%
                    </div>
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-full border-2 border-money-100 bg-money-50 flex items-center justify-center text-money" title="Max Rank Achieved">
                    <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" />
                    </svg>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Transactions Table View */}
      <div className={`bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden print:border-none print:shadow-none ${isAnyReceiptOpen ? "print:hidden" : ""}`}>
        <div className="p-4 sm:px-5 sm:py-4 border-b border-gray-200 flex flex-col md:flex-row justify-between md:items-center gap-3 bg-gray-50/50 print:hidden">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-gray-900">Transactions</h2>
              <span className="text-[11px] text-gray-400 font-normal hidden sm:inline">(Click any row to view & print receipt)</span>
            </div>
            <span className="text-xs text-gray-500">
              Showing {filteredTransactions.length === 0 ? 0 : startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, filteredTransactions.length)} of {filteredTransactions.length}
              {searchQuery.trim() && ` (filtered from ${transactions.length})`}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative w-full sm:w-72 group">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-brand-dark transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="8" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.3-4.3" />
                </svg>
              </div>

              <FastField
                id="transaction-search"
                name="search"
                type="text"
                value={searchQuery}
                onValue={setSearchQuery}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSearchQuery("");
                }}
                placeholder="Search ref ID, recipient, or amount..."
                className="w-full pl-9 pr-8 py-2 text-xs text-gray-900 bg-gray-100 hover:bg-gray-100 focus:bg-white border border-gray-200 focus:border-brand rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-amber-100 transition-all placeholder:text-gray-400 font-medium"
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer transition-colors"
                >
                  <span className="bg-gray-200 hover:bg-gray-300 rounded-full p-0.5 transition">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </span>
                </button>
              )}
            </div>

            <div className="relative shrink-0" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg shadow-2xs transition cursor-pointer"
              >
                <svg className="w-3.5 h-3.5 text-gray-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                <span>Export</span>
                <svg className="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>

              {showExportMenu && (
                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-gray-200 rounded-lg shadow-xl py-1.5 z-40 text-xs text-gray-700">
                  <div className="px-3 py-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    Export Format
                  </div>
                  <button
                    type="button"
                    onClick={() => exportToCSV(false)}
                    className="w-full px-3 py-2 text-left hover:bg-amber-50 hover:text-brand-dark flex items-center justify-between cursor-pointer transition"
                  >
                    <span>Download Statement (CSV)</span>
                    <span className="text-[10px] text-gray-400">All</span>
                  </button>
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => exportToCSV(true)}
                      className="w-full px-3 py-2 text-left hover:bg-amber-50 hover:text-brand-dark flex items-center justify-between cursor-pointer transition"
                    >
                      <span>Download Filtered (CSV)</span>
                      <span className="text-[10px] text-brand-dark font-semibold">{filteredTransactions.length}</span>
                    </button>
                  )}
                  <div className="h-px bg-gray-100 my-1" />
                  <button
                    type="button"
                    onClick={handlePrintStatement}
                    className="w-full px-3 py-2 text-left hover:bg-amber-50 hover:text-brand-dark flex items-center justify-between cursor-pointer transition"
                  >
                    <span>Print / Save Statement (PDF)</span>
                    <span className="text-[10px] text-gray-400">PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto md:overflow-x-hidden">
          <table className="w-full table-auto text-left border-collapse print:bg-white">
            <thead>
              <tr className="bg-gray-100 text-gray-700 text-xs font-bold uppercase tracking-wider border-b border-gray-200 print:bg-gray-100 print:text-gray-900">
                <th className="w-full max-w-0 overflow-hidden py-3 px-2 md:px-5 border-r border-gray-200">
                  <span className="md:hidden">Type</span>
                  <span className="hidden md:inline">Transaction Information</span>
                </th>
                <th className="w-px whitespace-nowrap py-3 px-1.5 border-r border-gray-200 text-right md:hidden">Amount</th>
                <th className="py-3 px-3 md:w-px md:whitespace-nowrap md:px-4 border-r border-gray-200 text-right hidden md:table-cell">Debits</th>
                <th className="py-3 px-3 md:w-px md:whitespace-nowrap md:px-4 border-r border-gray-200 text-right hidden md:table-cell">Credits</th>
                <th className="w-px whitespace-nowrap py-3 px-1.5 md:px-4 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm print:divide-gray-300">
              {currentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-gray-500 text-sm">
                    {searchQuery.trim() ? (
                      `No transactions matching "${searchQuery}".`
                    ) : (
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <p className="text-gray-600 font-medium">No transaction records found. Get started below:</p>
                        <div className="flex items-center gap-3 text-xs font-bold">
                          {isApproved && (
                            <button
                              type="button"
                              onClick={handleTransferPending}
                              disabled={claimableCents < 3}
                              className={`transition cursor-pointer ${
                                claimableCents < 3 
                                  ? "text-gray-400 cursor-not-allowed" 
                                  : "text-money hover:underline"
                              }`}
                            >
                              <DollarCircle className="mr-1 h-4 w-4 align-middle" /> Claim Pending Balance {claimableCents < 3 ? "(Min $0.03)" : ""}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                currentTransactions.map((tx) => {
                  const isCredit = tx.type === "CREDIT";
                  const isSpecial = tx.title === "Admin Capital Injection" || tx.title === "Pending Balance Transfer";
                  const chat = chatLedger[tx.id];
                  const giftEntry = giftLedger[tx.id];
                  const callEntry = callLedger[tx.id];
                  const room = roomTitle(tx.title);
                  const refund = parseRefundTxn(tx.title);
                  const reply = parseReplyTxn(tx.title);
                  const forward = parseForwardTxn(tx.title);
                  const donate = parseDonateTxn(tx.title);
                  const petCare = parsePetCareTxn(tx.title);
                  const petTxn = parsePetTxn(tx.title);
                  const invest = parseInvestTxn(tx.title);
                  const scripture = tx.title.startsWith("Scripture · ");
                  const pendingNote = tx.toPendingCents ? `${formatCurrency(tx.toPendingCents)} to pending` : "";
                  const subtitle = [donate ? donate.place : petCare ? petCare.detail : petTxn ? petTxn.detail : invest ? invest.detail : refund ? refund.detail : reply ? reply.detail : chat ? summarizeChat(chat) : giftEntry ? "Gift" : callEntry ? formatDuration(callEntry.seconds) : room ? "Social room" : "", pendingNote]
                    .filter(Boolean)
                    .join(" · ");
                  const amountText = `${isCredit ? "+" : "-"}${formatCurrency(tx.centsAmount)}`;
                  const balanceText = formatCurrency(tx.balanceAfterCents);
                  const phoneMoney = (text: string) =>
                    text.length >= 18 ? "text-[9px] leading-tight sm:text-[10px]" : text.length >= 12 ? "text-[10px] leading-tight" : "text-[11px]";
                  const displayTitle = chat
                    ? chatTitle(chat)
                    : giftEntry
                    ? giftTitle(giftEntry)
                    : callEntry
                    ? callTitle(callEntry)
                    : room
                    ? room
                    : refund || reply || forward || donate
                    ? ""
                    : petCare
                    ? petCare.title
                    : petTxn
                    ? petTxn.title
                    : invest
                    ? invest.title
                    : isSpecial
                    ? tx.title
                    : (tx.recipientName && tx.title.startsWith("Transfer to ")
                        ? `Transfer to ${atName(tx.recipientName)}`
                        : tx.title);

                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setViewingTxn(tx)}
                      title="Click to view & print official receipt"
                      className="hover:bg-amber-50/50 cursor-pointer transition group print:bg-white print:hover:bg-transparent"
                    >
                      {/* Fixed mobile view: cleaned up the overflowing absolute tooltip */}
                      <td className="w-full max-w-0 min-w-0 overflow-hidden py-3.5 px-2 md:px-5 border-r border-gray-100 print:border-gray-300 print:bg-white">
                        <div className="flex items-center gap-1.5 md:gap-3">
                          {chat ? (
                            <ChatLedgerIcon meta={chat} direction={chat.direction} />
                          ) : giftEntry ? (
                            <GiftLedgerIcon direction={giftEntry.direction} />
                          ) : callEntry ? (
                            <CallLedgerIcon kind={callEntry.kind} direction={callEntry.direction} />
                          ) : room ? (
                            <RoomLedgerIcon />
                          ) : refund ? (
                            <RefundLedgerIcon direction={refund.direction} />
                          ) : reply ? (
                            <ReplyLedgerIcon kind={reply.kind} direction={reply.direction} />
                          ) : forward ? (
                            <ForwardLedgerIcon direction={forward.direction} />
                          ) : donate ? (
                            <DonateLedgerIcon direction={donate.direction} />
                          ) : petCare ? (
                            <PetCareLedgerIcon action={petCare.action} />
                          ) : petTxn ? (
                            <PetTxnLedgerIcon direction={isCredit ? "received" : "sent"} label={petTxn.title} />
                          ) : scripture ? (
                            <ScriptureLedgerIcon />
                          ) : invest ? (
                            <InvestLedgerIcon direction={isCredit ? "received" : "sent"} />
                          ) : (
                            <DirectionIcon direction={isCredit ? "received" : "sent"}>{getTransactionIcon(tx.type, tx.title)}</DirectionIcon>
                          )}

                          <div className="md:hidden min-w-0">
                            <p className="text-xs font-semibold text-gray-900 truncate">
                              {refund ? <RefundTxnLabel refund={refund} /> : reply ? <ReplyTxnLabel reply={reply} /> : forward ? <ForwardTxnLabel item={forward} /> : donate ? <DonateTxnLabel item={donate} /> : <LedgerTitle text={displayTitle} />}
                            </p>
                            <p className="truncate text-[10px] text-gray-500">{formatDateDDMMYYYY(tx.dateTime)}{subtitle ? ` · ${subtitle}` : ""}</p>
                          </div>

                          <div className="hidden md:block flex-1 min-w-0">
                            <div className="relative flex items-center">
                              <span className="min-w-0 font-semibold text-gray-900 group-hover:text-brand-dark print:text-gray-900 print:group-hover:text-gray-900 transition truncate group-hover:pr-24">
                                {refund ? (
                                  <>
                                    <RefundTxnLabel refund={refund} />
                                    {subtitle && <span className="font-medium text-gray-500"> · {subtitle}</span>}
                                  </>
                                ) : reply ? (
                                  <>
                                    <ReplyTxnLabel reply={reply} />
                                    {subtitle && <span className="font-medium text-gray-500"> · {subtitle}</span>}
                                  </>
                                ) : forward ? (
                                  <>
                                    <ForwardTxnLabel item={forward} />
                                    {subtitle && <span className="font-medium text-gray-500"> · {subtitle}</span>}
                                  </>
                                ) : donate ? (
                                  <>
                                    <DonateTxnLabel item={donate} />
                                    {subtitle && <span className="font-medium text-gray-500"> · {subtitle}</span>}
                                  </>
                                ) : petCare ? (
                                  <>
                                    <LedgerTitle text={petCare.title} />
                                    {subtitle && <span className="font-medium text-gray-500"> · {subtitle}</span>}
                                  </>
                                ) : subtitle ? (
                                  <>
                                    <LedgerTitle text={displayTitle} />
                                    <span className="font-medium text-gray-500"> · {subtitle}</span>
                                  </>
                                ) : (
                                  <LedgerTitle text={displayTitle} />
                                )}
                              </span>
                              <span className="pointer-events-none absolute right-0 text-[10px] font-mono text-gray-400 opacity-0 group-hover:opacity-100 transition print:hidden">
                                View Receipt ↗
                              </span>
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5 font-mono print:text-gray-600 truncate">
                              {tx.dateTime} • {tx.category} • Ref: {tx.id}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="w-px whitespace-nowrap py-3.5 px-1.5 border-r border-gray-100 print:border-gray-300 print:bg-white text-right font-mono md:hidden">
                        <span className={`font-semibold ${phoneMoney(amountText)} ${isCredit ? "text-money" : "text-scarlet"}`}>
                          {amountText}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 md:w-px md:whitespace-nowrap md:px-4 border-r border-gray-100 print:border-gray-300 print:bg-white text-right font-mono hidden md:table-cell">
                        {!isCredit ? (
                          <span className="font-semibold text-scarlet print:text-scarlet">
                            -{formatCurrency(tx.centsAmount)}
                          </span>
                        ) : (
                          <span className="text-gray-300 print:text-gray-400">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 md:w-px md:whitespace-nowrap md:px-4 border-r border-gray-100 print:border-gray-300 print:bg-white text-right font-mono hidden md:table-cell">
                        {isCredit ? (
                          <span className="font-semibold text-money print:text-money">
                            +{formatCurrency(tx.centsAmount)}
                          </span>
                        ) : (
                          <span className="text-gray-300 print:text-gray-400">—</span>
                        )}
                      </td>

                      <td className={`w-px whitespace-nowrap py-3.5 px-1.5 md:px-4 text-right md:text-sm font-digital font-bold text-gray-900 print:text-gray-900 print:bg-white ${phoneMoney(balanceText)}`}>
                        {balanceText}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredTransactions.length > ITEMS_PER_PAGE && (
          <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between text-xs text-gray-600 print:hidden">
            <span>
              Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> (30 items / page)
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded border border-gray-300 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 transition cursor-pointer"
              >
                Previous
              </button>
              <button
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded border border-gray-300 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 transition cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* PAYMENT FLOW MODAL (Unified styling matching Navbar Sign Out Modal) */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 print:p-0 print:bg-white print:static">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden transition-all text-left print:border-none print:shadow-none print:max-w-none">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center print:hidden font-bold">
              <h3 className="text-base font-bold text-white">
                {payStep === "INPUT" && "Pay"}
                {payStep === "CONFIRM" && "Review & Confirm Transfer"}
                {payStep === "RECEIPT" && "CREDIT RECEIPT"}
              </h3>
              {payStep !== "RECEIPT" && (
                <button
                  onClick={handleClosePayModal}
                  className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="h-1 bg-brand print:hidden" />

            {payStep === "INPUT" && (
              <form onSubmit={handleReviewPayment} className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                    Recipient Payment ID (Username)
                  </label>
                  <RecipientLookup value={recipient} onChange={setRecipient} currentUsername={currentUsername} inputRef={recipientInputRef} />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Send funds securely across verified user accounts instantly!
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Amount ($)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-gray-500 font-semibold">$</span>
                    <FastField
                      ref={dollarInputRef}
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={balanceCents !== null ? balanceCents / 100 : undefined}
                      value={dollarInput}
                      onValue={(next) => {
                        dollarInputRef.current?.setCustomValidity("");
                        setDollarInput(next);
                      }}
                      placeholder="1.00"
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded text-sm text-black font-mono focus:outline-none focus:border-brand"
                    />
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex justify-between">
                    <span>Minimum: <strong>$0.01</strong></span>
                    <span className="relative">Available: <strong className="font-digital">{balanceCents !== null ? formatCurrency(balanceCents) : "$—"}</strong><MoneyRise /></span>
                  </div>
                </div>

                <div className="bg-gray-50 p-3 rounded border border-gray-200 text-xs text-gray-600 space-y-1">
                  <div className="flex justify-between">
                    <span>From:</span>
                    <span className="font-semibold text-gray-800"><Handle name={currentUsername} /></span>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleClosePayModal}
                    className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                  >
                    Review Transfer
                  </button>
                </div>
              </form>
            )}

            {payStep === "CONFIRM" && (
              <div className="p-5 space-y-4">
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex gap-3 text-amber-900">
                  <svg className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                  </svg>
                  <div className="text-xs leading-relaxed">
                    <strong className="font-bold block text-amber-950">Confirm Payment Details</strong>
                    Instant transfers cannot be reversed. Please verify that the recipient username is correct before sending.
                  </div>
                </div>

                <div className="bg-gray-50 rounded-lg border border-gray-200 p-4 space-y-2.5 text-xs text-gray-700">
                  <div className="flex justify-between items-center pb-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wider font-semibold text-[10px]">Transfer Amount</span>
                    <span className="text-xl font-mono font-bold text-gray-900">
                      {formatDollars(parseFloat(dollarInput))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Sender ID:</span>
                    <strong className="text-gray-900 font-mono text-sm"><Handle name={currentUsername} /></strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Recipient ID:</span>
                    <strong className="text-gray-900 font-mono text-sm"><Handle name={recipient.trim().replace(/^@/, "")} /></strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Category:</span>
                    <span className="font-semibold text-gray-900">Debit</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-gray-200">
                    <span className="text-gray-500">Remaining Balance:</span>
                    <span className="font-digital text-gray-800">
                      {balanceCents !== null ? formatCurrency(balanceCents - Math.round(parseFloat(dollarInput) * 100)) : "$—"}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPayStep("INPUT")}
                    className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                  >
                    Back / Edit
                  </button>
                  <button
                    ref={authorizeRef}
                    type="button"
                    onClick={handleExecutePayment}
                    className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                  >
                    Authorize & Send
                  </button>
                </div>
              </div>
            )}

            {payStep === "RECEIPT" && completedTxn && (
              <div className="p-6 text-center space-y-5 print:pt-14 print:px-12 print:pb-8 print:max-w-xl print:mx-auto">
                <div className="hidden print:block pb-4 mb-4 border-b border-gray-300 text-left">
                  <div className="flex justify-between items-start">
                    <div>
                      <h1 className="text-xl font-black"><Wordmark chatsClassName="text-gray-900" /></h1>
                      <p className="text-xs uppercase tracking-wider text-gray-500 font-bold">CREDIT RECEIPT</p>
                    </div>
                    <div className="text-right text-xs text-gray-600">
                      <div>Date Requested: <strong>{getRequestedTimestamp()}</strong></div>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold mb-1.5 bg-scarlet-100 text-scarlet-800 print:bg-scarlet-100 print:text-scarlet-800">
                    Settled Transfer
                  </span>
                  <h4 className="text-xl font-extrabold text-gray-900">
                    {completedTxn.recipientName ? <LedgerTitle text={`Transfer to ${atName(completedTxn.recipientName)}`} /> : <LedgerTitle text={completedTxn.title} />}
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5 font-mono">Reference: {completedTxn.id}</p>
                </div>

                <div className="bg-gray-50 border border-dashed border-gray-300 rounded-lg p-4 text-left space-y-2 text-xs print:border-solid print:bg-white print:p-6">
                  <div className="flex justify-between items-center pb-2 border-b border-gray-200">
                    <span className="text-gray-500 font-medium">Total Amount</span>
                    <span className={`text-base font-mono font-black ${
                      completedTxn.type === "CREDIT" ? "text-money print:text-money" : "text-scarlet print:text-scarlet"
                    }`}>
                      {completedTxn.type === "CREDIT" ? "+" : "-"}{formatCurrency(completedTxn.centsAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Sender ID</span>
                    <span className="font-semibold text-gray-900 font-mono"><Handle name={completedTxn.senderName || currentUsername} /></span>
                  </div>
                  {completedTxn.recipientName && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Recipient ID</span>
                      <span className="font-semibold text-gray-900 font-mono"><Handle name={completedTxn.recipientName} /></span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-gray-500">Category</span>
                    <span className="text-gray-800">{completedTxn.category}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Date & Timestamp</span>
                    <span className="text-gray-800 font-mono">{completedTxn.dateTime}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-gray-200">
                    <span className="text-gray-500">Running Balance</span>
                    <span className="font-digital font-bold text-gray-900">
                      {formatCurrency(viewingTxn?.balanceAfterCents ?? completedTxn.balanceAfterCents)}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2.5 pt-1 print:hidden">
                  <button
                    type="button"
                    onClick={handlePrintIndividualReceipt}
                    className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    Print Receipt
                  </button>
                  <button
                    type="button"
                    onClick={handleClosePayModal}
                    className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADMIN CAPITAL INJECTION MODAL (Unified styling matching Navbar Sign Out Modal) */}
      {showAdminModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden transition-all text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">Admin Capital Injection</h3>
              <button
                onClick={() => setShowAdminModal(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <form onSubmit={handleAdminInject} className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                You are logged in as <strong>KingDavid</strong> (Administrator). Enter any amount to mint directly into your wallet balance.
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                  Injection Amount ($)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-gray-500 font-semibold">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="e.g. 1000.00"
                    value={adminDollarInput}
                    onChange={(e) => setAdminDollarInput(e.target.value)}
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded text-sm text-black font-mono focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Mint Funds
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showGemInfo && balanceCents !== null && (
        <GemDialog
          own
          username={currentUsername}
          balanceCents={balanceCents}
          onBalance={setBalanceCents}
          onClaimed={() => void reloadTransactions()}
          onClose={() => setShowGemInfo(false)}
        />
      )}
      {showFunds && balanceCents !== null && (
        <FundsDialog
          balanceCents={balanceCents}
          onBalance={setBalanceCents}
          onClaimed={() => void reloadTransactions()}
          onClose={() => setShowFunds(false)}
        />
      )}

      {showTimeBadge && (
        <TimeRankDialog username={currentUsername} badges={allBadges} totalSeconds={liveTotalSeconds} onClose={() => setShowTimeBadge(false)} />
      )}

      {/* DASHBOARD CUSTOM ADD DAYS MODAL (++) */}
      {showDashboardAddDaysModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden transition-all text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">⏱️ Add Activity Days</h3>
              <button
                onClick={() => setShowDashboardAddDaysModal(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <form onSubmit={handleExecuteDashboardAddDays} className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                Enter the number of days to append to <strong>KingDavid</strong>&apos;s membership timer and elevate badge rank.
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                  Days to Add
                </label>
                <input
                  type="number"
                  min="1"
                  max="1000000000"
                  required
                  placeholder="e.g. 10"
                  value={dashboardAddDaysInput}
                  onChange={(e) => setDashboardAddDaysInput(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded text-sm text-black font-mono focus:outline-none focus:border-brand"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDashboardAddDaysModal(false)}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Add Days
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HISTORICAL RECEIPT MODAL */}
      {viewingTxn && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 print:p-0 print:bg-white print:static">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden transition-all text-left print:border-none print:shadow-none print:max-w-none">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center print:hidden font-bold">
              <h3 className="text-base font-bold text-white">CREDIT RECEIPT</h3>
              <button
                onClick={() => setViewingTxn(null)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand print:hidden" />

            <div className="p-6 text-center space-y-5 print:pt-14 print:px-12 print:pb-8 print:max-w-xl print:mx-auto">
              <div className="hidden print:block pb-4 mb-4 border-b border-gray-300 text-left">
                <div className="flex justify-between items-start">
                  <div>
                    <h1 className="text-xl font-black"><Wordmark chatsClassName="text-gray-900" /></h1>
                    <p className="text-xs uppercase tracking-wider text-gray-500 font-bold">CREDIT RECEIPT</p>
                  </div>
                  <div className="text-right text-xs text-gray-600">
                    <div>Date Requested: <strong>{getRequestedTimestamp()}</strong></div>
                  </div>
                </div>
              </div>

              <div>
                <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold mb-1.5 ${
                  viewingTxn.type === "CREDIT"
                    ? "bg-money-100 text-money-800 print:bg-money-100 print:text-money-800"
                    : "bg-scarlet-100 text-scarlet-800 print:bg-scarlet-100 print:text-scarlet-800"
                }`}>
                  {viewingTxn.type === "CREDIT" ? "Direct Credit" : "Settled Transfer"}
                </span>
                {chatLedger[viewingTxn.id] && (
                  <div className="mb-2 flex justify-center">
                    <ChatLedgerIcon meta={chatLedger[viewingTxn.id]} direction={chatLedger[viewingTxn.id].direction} />
                  </div>
                )}
                {giftLedger[viewingTxn.id] && (
                  <div className="mb-2 flex justify-center">
                    <GiftLedgerIcon direction={giftLedger[viewingTxn.id].direction} />
                  </div>
                )}
                {callLedger[viewingTxn.id] && (
                  <div className="mb-2 flex justify-center">
                    <CallLedgerIcon kind={callLedger[viewingTxn.id].kind} direction={callLedger[viewingTxn.id].direction} />
                  </div>
                )}
                {roomTitle(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <RoomLedgerIcon />
                  </div>
                )}
                {parseRefundTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <RefundLedgerIcon direction={parseRefundTxn(viewingTxn.title)!.direction} />
                  </div>
                )}
                {parseReplyTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <ReplyLedgerIcon kind={parseReplyTxn(viewingTxn.title)!.kind} direction={parseReplyTxn(viewingTxn.title)!.direction} />
                  </div>
                )}
                {parseForwardTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <ForwardLedgerIcon direction={parseForwardTxn(viewingTxn.title)!.direction} />
                  </div>
                )}
                {parseDonateTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <DonateLedgerIcon direction={parseDonateTxn(viewingTxn.title)!.direction} />
                  </div>
                )}
                {parsePetCareTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <PetCareLedgerIcon action={parsePetCareTxn(viewingTxn.title)!.action} />
                  </div>
                )}
                {parsePetTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <PetTxnLedgerIcon direction={viewingTxn.type === "CREDIT" ? "received" : "sent"} label={parsePetTxn(viewingTxn.title)!.title} />
                  </div>
                )}
                {viewingTxn.title.startsWith("Scripture · ") && (
                  <div className="mb-2 flex justify-center">
                    <ScriptureLedgerIcon />
                  </div>
                )}
                {parseInvestTxn(viewingTxn.title) && (
                  <div className="mb-2 flex justify-center">
                    <InvestLedgerIcon direction={viewingTxn.type === "CREDIT" ? "received" : "sent"} />
                  </div>
                )}
                <h4 className="text-xl font-extrabold text-gray-900">
                  {chatLedger[viewingTxn.id]
                    ? <LedgerTitle text={chatTitle(chatLedger[viewingTxn.id])} />
                    : giftLedger[viewingTxn.id]
                    ? <LedgerTitle text={giftTitle(giftLedger[viewingTxn.id])} />
                    : callLedger[viewingTxn.id]
                    ? <LedgerTitle text={callTitle(callLedger[viewingTxn.id])} />
                    : roomTitle(viewingTxn.title)
                    ? <LedgerTitle text={roomTitle(viewingTxn.title) || ""} />
                    : parseRefundTxn(viewingTxn.title)
                    ? <RefundTxnLabel refund={parseRefundTxn(viewingTxn.title)!} />
                    : parseReplyTxn(viewingTxn.title)
                    ? <ReplyTxnLabel reply={parseReplyTxn(viewingTxn.title)!} />
                    : parseForwardTxn(viewingTxn.title)
                    ? <ForwardTxnLabel item={parseForwardTxn(viewingTxn.title)!} />
                    : parseDonateTxn(viewingTxn.title)
                    ? <DonateTxnLabel item={parseDonateTxn(viewingTxn.title)!} />
                    : parsePetCareTxn(viewingTxn.title)
                    ? <LedgerTitle text={parsePetCareTxn(viewingTxn.title)!.title} />
                    : parsePetTxn(viewingTxn.title)
                    ? <LedgerTitle text={parsePetTxn(viewingTxn.title)!.title} />
                    : parseInvestTxn(viewingTxn.title)
                    ? <LedgerTitle text={parseInvestTxn(viewingTxn.title)!.title} />
                    : <LedgerTitle text={viewingTxn.recipientName && viewingTxn.title.startsWith("Transfer to ") ? `Transfer to ${atName(viewingTxn.recipientName)}` : viewingTxn.title} />}
                </h4>
                {parseRefundTxn(viewingTxn.title)?.detail && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parseRefundTxn(viewingTxn.title)!.detail}</p>
                )}
                {parseReplyTxn(viewingTxn.title)?.detail && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parseReplyTxn(viewingTxn.title)!.detail}</p>
                )}
                {parseDonateTxn(viewingTxn.title)?.place && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parseDonateTxn(viewingTxn.title)!.place}</p>
                )}
                {parsePetCareTxn(viewingTxn.title)?.detail && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parsePetCareTxn(viewingTxn.title)!.detail}</p>
                )}
                {parsePetTxn(viewingTxn.title)?.detail && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parsePetTxn(viewingTxn.title)!.detail}</p>
                )}
                {parseInvestTxn(viewingTxn.title)?.detail && (
                  <p className="mt-1 text-sm font-semibold text-gray-700">{parseInvestTxn(viewingTxn.title)!.detail}</p>
                )}
                <p className="text-xs text-gray-500 mt-0.5 font-mono">Reference: {viewingTxn.id}</p>
              </div>

              <div className="bg-gray-50 border border-dashed border-gray-300 rounded-lg p-4 text-left space-y-2 text-xs print:border-solid print:bg-white print:p-6">
                <div className="flex justify-between items-center pb-2 border-b border-gray-200">
                  <span className="text-gray-500 font-medium">Total Amount</span>
                  <span className={`text-base font-mono font-black ${
                    viewingTxn.type === "CREDIT" ? "text-money print:text-money" : "text-scarlet print:text-scarlet"
                  }`}>
                    {viewingTxn.type === "CREDIT" ? "+" : "-"}{formatCurrency(viewingTxn.centsAmount)}
                  </span>
                </div>
                {!!viewingTxn.toPendingCents && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Into wallet</span>
                      <span className="font-semibold text-gray-900 font-mono">{formatCurrency(viewingTxn.centsAmount - viewingTxn.toPendingCents)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Into pending balance (wallet full)</span>
                      <span className="font-semibold text-gray-900 font-mono">{formatCurrency(viewingTxn.toPendingCents)}</span>
                    </div>
                  </>
                )}
                {viewingTxn.title !== "Admin Capital Injection" && viewingTxn.title !== "Pending Balance Transfer" && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Sender ID</span>
                    <span className="font-semibold text-gray-900 font-mono"><Handle name={viewingTxn.senderName || currentUsername} /></span>
                  </div>
                )}
                {viewingTxn.recipientName && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Recipient ID</span>
                    <span className="font-semibold text-gray-900 font-mono"><Handle name={viewingTxn.recipientName} /></span>
                  </div>
                )}
                {chatLedger[viewingTxn.id] && (() => {
                  const chat = chatLedger[viewingTxn.id];
                  return (
                    <div className="space-y-1.5 border-y border-gray-200 py-2">
                      <p className="font-bold text-gray-900">
                        {chat.direction === "sent" ? `You sent ${atName(chat.counterpart)}` : `${atName(chat.counterpart)} sent you`}
                      </p>
                      {chat.i.map((item, index) => (
                        <div key={`${item.n}-${index}`} className="flex items-center gap-2">
                          <ChatKindGlyph kind={item.k} className="w-4 h-4 shrink-0 text-gray-600" />
                          <span className="min-w-0 flex-1 break-all text-gray-800" style={{ overflowWrap: "anywhere" }}>
                            <span className="text-gray-500 capitalize">{CHAT_KIND_LABEL[item.k][0]}:</span> {item.n}
                          </span>
                          <span className="shrink-0 font-mono text-gray-800">{formatCurrency(item.c)}</span>
                        </div>
                      ))}
                      {(chat.n > 0 || !!chat.e || chat.w > 0) && (
                        <div className="flex items-center gap-2">
                          <ChatKindGlyph kind="message" className="w-4 h-4 shrink-0 text-gray-600" />
                          <span className="flex-1 text-gray-800">
                            Text message · {chatTextLabel(chat)}
                          </span>
                          <span className="shrink-0 font-mono text-gray-800">{formatCurrency(chat.tc)}</span>
                        </div>
                      )}
                      {!!chat.p && (
                        <div className="flex items-center gap-2">
                          <span className="w-4 shrink-0" />
                          <span className="flex-1 text-gray-800">First message fee</span>
                          <span className="shrink-0 font-mono text-gray-800">{formatCurrency(chat.p)}</span>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {callLedger[viewingTxn.id] && (
                  <div className="space-y-1.5 border-y border-gray-200 py-2">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Duration</span>
                      <span className="font-mono font-semibold text-gray-900">{formatDuration(callLedger[viewingTxn.id].seconds)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Rate</span>
                      <span className="font-mono text-gray-800">{formatCurrency(
                        callLedger[viewingTxn.id].seconds > 0
                          ? Math.round(callLedger[viewingTxn.id].cents / callLedger[viewingTxn.id].seconds)
                          : CALL_CENTS_PER_SECOND[callLedger[viewingTxn.id].kind]
                      )} per second</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Paid by</span>
                      <span className="text-gray-800">{callLedger[viewingTxn.id].direction === "sent" ? "You (caller)" : `${atName(callLedger[viewingTxn.id].counterpart)} (caller)`}</span>
                    </div>
                  </div>
                )}
                {giftLedger[viewingTxn.id] && (
                  <div className="flex justify-between border-y border-gray-200 py-2">
                    <span className="text-gray-500">{giftLedger[viewingTxn.id].direction === "sent" ? "Gift sent" : "Gift received"}</span>
                    <span className="font-semibold text-gray-900">{giftLedger[viewingTxn.id].name}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">Category</span>
                  <span className="text-gray-800">{viewingTxn.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Date & Timestamp</span>
                  <span className="text-gray-800 font-mono">{viewingTxn.dateTime}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-gray-200">
                  <span className="text-gray-500">Running Balance</span>
                  <span className="font-digital font-bold text-gray-900">
                    {formatCurrency(viewingTxn.balanceAfterCents)}
                  </span>
                </div>
              </div>

              <div className="flex gap-2.5 pt-1 print:hidden">
                <button
                  type="button"
                  onClick={handlePrintIndividualReceipt}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  Print Receipt
                </button>
                <button
                  type="button"
                  onClick={() => setViewingTxn(null)}
                  className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}