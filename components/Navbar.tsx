"use client";

import { useRouter, usePathname } from "next/navigation";
import Handle, { atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import Wordmark from "@/components/Wordmark";
import ScriptureBar from "@/components/ScriptureBar";
import { loadCard, parseGift, parsePhotoComment, parsePhotoReply, patchCard } from "@/lib/socialUpgrade";
import { openPayDialog } from "@/components/PaySomeone";
import { settleLeftoverCall } from "@/lib/callBilling";
import { applyTheme, cacheAccountTheme, gemThemeForBalance, isThemeUnlocked, loadAccountTheme, readTheme, showTheme, SITE_THEMES, themeRank, visibleTheme, type SiteTheme } from "@/lib/theme";
import { formatMoney } from "@/lib/money";
import { moneyGemSrc } from "@/lib/moneyRanks";
import { announceBalanceChange, debitSoundRecent } from "@/lib/moneySounds";
import MoneyRise from "@/components/MoneyRise";
import { openSiteNotice } from "@/components/SiteNotice";
import { useBadgeCounts } from "@/lib/useBadgeCounts";
import { clearStuckPageScroll } from "@/lib/scrollLock";
import { pinPageTop } from "@/lib/clickGuard";
import { leaveAccount } from "@/lib/leaveAccount";

function ResetIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M1.92 2.48 L1.92 8.83 L5.78 8.83 L6.09 8.3 L6.44 7.79 L6.84 7.33 L7.28 6.9 L7.76 6.51 L8.27 6.17 L8.81 5.87 L9.37 5.62 L9.96 5.43 L10.55 5.29 L11.16 5.2 L11.78 5.17 L12.39 5.19 L13 5.27 L13.6 5.4 L14.19 5.58 L14.75 5.82 L15.3 6.11 L15.81 6.45 L16.3 6.83 L16.74 7.25 L17.15 7.71 L17.51 8.2 L17.83 8.73 L18.1 9.28 L18.32 9.86 L18.49 10.45 L18.6 11.05 L18.66 11.67 L18.66 12.28 L18.61 12.89 L18.5 13.5 L18.34 14.09 L18.12 14.67 L17.86 15.22 L17.54 15.75 L17.18 16.25 L16.78 16.71 L16.34 17.14 L15.86 17.52 L15.34 17.86 L14.8 18.15 L14.24 18.4 L13.65 18.59 L13.05 18.72 L12.44 18.81 L11.83 18.83 L11.21 18.81 L10.61 18.72 L10.01 18.59 L9.42 18.39 L8.86 18.15 L8.32 17.86 L7.8 17.52 L7.32 17.14 L6.88 16.71 L6.48 16.25 L6.12 15.75 L5.8 15.22 L5.54 14.66 L5.35 14.16 L2.11 15.24 L2.44 16.1 L2.84 16.93 L3.32 17.72 L3.87 18.46 L4.48 19.15 L5.16 19.78 L5.88 20.35 L6.66 20.85 L7.47 21.28 L8.33 21.63 L9.21 21.91 L10.11 22.1 L11.02 22.22 L11.94 22.25 L12.86 22.2 L13.78 22.06 L14.67 21.85 L15.55 21.55 L16.39 21.18 L17.2 20.73 L17.96 20.22 L18.67 19.63 L19.33 18.99 L19.93 18.28 L20.46 17.53 L20.92 16.73 L21.31 15.9 L21.63 15.03 L21.86 14.13 L22.01 13.22 L22.08 12.31 L22.06 11.38 L21.97 10.47 L21.79 9.56 L21.53 8.68 L21.19 7.82 L20.78 6.99 L20.29 6.21 L19.74 5.47 L19.12 4.79 L18.44 4.16 L17.71 3.6 L16.93 3.11 L16.11 2.68 L15.26 2.34 L14.37 2.07 L13.47 1.88 L12.55 1.77 L11.63 1.75 L10.71 1.81 L9.8 1.95 L8.91 2.17 L8.04 2.48 L7.19 2.86 L6.39 3.31 L5.63 3.83 L4.92 4.42 L4.46 4.87 Z"
      />
    </svg>
  );
}

interface NavbarProps {
  currentUsername: string;
  isApproved?: boolean;
  onRefreshData?: () => void;
}

// A full page load, so the wallet never shows a stale balance or pending amount from client state.
function openWallet() {
  window.location.assign(`/?fresh=${Date.now()}`);
}

function openTab(path: string) {
  window.location.assign(path);
}

function isDirectBadge(text: string) {
  return text.endsWith("sent a friend request") || text.startsWith("New message from @") || /^@[^\s]+ sent /.test(text);
}

export function Sidebar({ currentUsername }: { currentUsername: string }) {
  const pathname = usePathname();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const { friendRequestsCount, unreadMessagesCount, setUnreadMessagesCount, refreshBadges } = useBadgeCounts(
    currentUsername,
    supabase,
    "sidebar"
  );
  const [freshAlerts, setFreshAlerts] = useState(0);

  useEffect(() => {
    if (pathname === "/notifications") setFreshAlerts(0);
  }, [pathname]);

  useEffect(() => {
    const onAlert = (event: Event) => {
      const text = (event as CustomEvent<string>).detail || "";
      if (isDirectBadge(text)) void refreshBadges();
      else setFreshAlerts((count) => count + 1);
    };
    window.addEventListener("deez-alert", onAlert);
    return () => window.removeEventListener("deez-alert", onAlert);
  }, [refreshBadges]);

  useEffect(() => {
    if (pathname === "/messages") {
      setUnreadMessagesCount(0);
    }
  }, [pathname, setUnreadMessagesCount]);

  const isActive = (path: string) => pathname === path;
  const isKingDavid = currentUsername.toLowerCase() === "kingdavid";

  return (
    <aside className="hidden lg:flex sticky top-20 self-start shrink-0 print:hidden z-40 w-56 flex-col">
      <div className="bg-white p-2 rounded-xl border border-gray-200 shadow-sm flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wider overflow-hidden w-56">
        
        {/* Wallet */}
        <button
          onClick={openWallet}
          title="Wallet"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 12V7.5A2.25 2.25 0 0 0 18.75 5.25H5.25A2.25 2.25 0 0 0 3 7.5V16.5A2.25 2.25 0 0 0 5.25 18.75h13.5A2.25 2.25 0 0 0 21 16.5V12Zm0 0h-7.5a1.5 1.5 0 0 0 0 3H21" />
          </svg>
          <span className="truncate">Wallet</span>
        </button>

        {/* Profile */}
        <button
          onClick={() => openTab("/profile")}
          title="Profile"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/profile") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
          </svg>
          <span className="truncate">Profile</span>
        </button>

        {/* Messages with Red Notification Badge */}
        <button
          onClick={() => openTab("/messages")}
          title="Messages"
          className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/messages") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
            </svg>
            <span className="truncate">Messages</span>
          </div>
          {unreadMessagesCount > 0 && (
            <span className="w-4 h-4 bg-scarlet text-white rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 shadow-xs ml-1 animate-pulse">
              {unreadMessagesCount}
            </span>
          )}
        </button>

        {/* Friends */}
        <button
          onClick={() => openTab("/friends")}
          title="Friends"
          className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/friends") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
            </svg>
            <span className="truncate">Friends</span>
          </div>
          {friendRequestsCount > 0 && (
            <span className="w-4 h-4 bg-scarlet text-white rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 shadow-xs ml-1">
              {friendRequestsCount}
            </span>
          )}
        </button>

        <button
          onClick={() => openTab("/notifications")}
          title="Notifications"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/notifications") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
          </svg>
          <span className="truncate">Alerts</span>
          {(friendRequestsCount + freshAlerts) > 0 && (
            <span className="w-4 h-4 bg-scarlet text-white rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 shadow-xs ml-auto">
              {friendRequestsCount + freshAlerts}
            </span>
          )}
        </button>

        {/* Social */}
        <button
          onClick={() => openTab("/social")}
          title="Social"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/social") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 9h13.5m-13.5 6h13.5m-7.5-12.75l-3 18.5m7.5-18.5l-3 18.5" />
          </svg>
          <span className="truncate">Social</span>
        </button>

        {/* Streaming */}
        <button
          onClick={() => openTab("/streaming")}
          title="Streaming"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/streaming") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.348 14.652a3.75 3.75 0 0 1 0-5.304m5.304 0a3.75 3.75 0 0 1 0 5.304m-7.425 2.121a6.75 6.75 0 0 1 0-9.546m9.546 0a6.75 6.75 0 0 1 0 9.546M12 12.75h.008v.008H12v-.008Z" />
          </svg>
          <span className="truncate">Streaming</span>
        </button>

        {/* Pets */}
        <button
          onClick={() => openTab("/pets")}
          title="Pets"
          aria-current={isActive("/pets") ? "page" : undefined}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/pets") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <ellipse cx="6.2" cy="8.4" rx="2" ry="2.5" />
            <ellipse cx="10.3" cy="6.2" rx="2" ry="2.5" />
            <ellipse cx="14.6" cy="6.2" rx="2" ry="2.5" />
            <ellipse cx="18.2" cy="8.6" rx="2" ry="2.5" />
            <path d="M12.2 11.1c-3.4 0-6.2 2.3-6.2 5.2 0 2.2 1.8 3.8 4.2 3.8.8 0 1.4-.3 2-.3s1.2.3 2 .3c2.4 0 4.2-1.6 4.2-3.8 0-2.9-2.8-5.2-6.2-5.2Z" />
          </svg>
          <span className="truncate">Pets</span>
        </button>

        {/* Investments */}
        <button
          onClick={() => openTab("/investments")}
          title="Investments"
          aria-current={isActive("/investments") ? "page" : undefined}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/investments") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M7 15l3.5-4 3 2.5L17 8" />
          </svg>
          <span className="truncate">Investments</span>
        </button>

        {/* Members */}
        <button
          onClick={() => openTab("/members")}
          title="Members"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/members") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.25m-15.686 0A8.959 8.959 0 0 1 3 12c0-.778.099-1.533.284-2.25m0 0A11.959 11.959 0 0 1 12 10.5c2.998 0 5.74 1.1 7.843 2.918" />
          </svg>
          <span className="truncate">Members</span>
        </button>

        {/* Leaderboards */}
        <button
          onClick={() => openTab("/leaderboards")}
          title="Leaderboards"
          aria-current={isActive("/leaderboards") ? "page" : undefined}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/leaderboards") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0" />
          </svg>
          <span className="truncate">Leaderboards</span>
        </button>

        <button
          onClick={() => openTab("/guide")}
          title="Guide"
          aria-current={isActive("/guide") ? "page" : undefined}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/guide") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
          </svg>
          <span className="truncate">Guide</span>
        </button>

        {/* Applications */}
        {isKingDavid && (
          <button
            onClick={() => openTab("/admin")}
            title="Signups"
            className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition cursor-pointer ${isActive("/admin") ? "bg-brand text-gray-900 font-black shadow-xs" : "bg-slate-100 hover:bg-slate-200 text-gray-700"}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m-3 .75H6.75A2.25 2.25 0 0 1 4.5 16.5v-10.5A2.25 2.25 0 0 1 6.75 3.75h3.189a2.25 2.25 0 0 1 2.122 1.5H15.75A2.25 2.25 0 0 1 18 7.5v9a2.25 2.25 0 0 1-2.25 2.25h-3.75m-3-12.75V3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V4.5m-6 0h6" />
              </svg>
              <span className="truncate">Signups</span>
            </div>
          </button>
        )}
      </div>
    </aside>
  );
}

const UNLOCK_AMOUNT = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 0 });
const UNLOCK_CENTS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

function unlockLabel(cents: number) {
  if (cents <= 0) return "Free";
  const dollars = cents / 100;
  return dollars < 1 ? UNLOCK_CENTS.format(dollars) : UNLOCK_AMOUNT.format(dollars);
}

export default function Navbar({ currentUsername, onRefreshData }: NavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [showSignOutModal, setShowSignOutModal] = useState<boolean>(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState("");
  const [showDeleteProfile, setShowDeleteProfile] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [siteTheme, setSiteTheme] = useState<SiteTheme>("gold");
  const [blockedPeople, setBlockedPeople] = useState<string[]>([]);
  const [resetUserInput, setResetUserInput] = useState<string>("");
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetError, setResetError] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetConfirm, setResetConfirm] = useState("");

  const [balanceCents, setBalanceCents] = useState<number | null>(() => {
    if (typeof window === "undefined" || !currentUsername) return null;
    try {
      const cached = sessionStorage.getItem(`deez-bal:${currentUsername.toLowerCase()}`);
      if (cached == null || cached === "") return null;
      const value = Number(cached);
      return Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  });

  const [savedTheme, setSavedTheme] = useState<string | null>(null);
  const themeChoiceRef = useRef<string | null>(null);
  const pendingDropRef = useRef<number | null>(null);
  const themeWriteRef = useRef(0);
  const acceptedBalanceRef = useRef<number | null>(null);

  // The gem theme just applied for this account. A colour picked in Settings clears it.
  // Kept for the tab so navigating back does not put an older gem's theme back on.
  const holdKeyFor = (username: string) => `deez-theme-hold:${username.toLowerCase()}`;
  const readHold = (username: string) => {
    try {
      const value = sessionStorage.getItem(holdKeyFor(username));
      return value && SITE_THEMES.some((item) => item.id === value) ? value : null;
    } catch {
      return null;
    }
  };
  const writeHold = (username: string, theme: string | null) => {
    try {
      if (!theme) sessionStorage.removeItem(holdKeyFor(username));
      else sessionStorage.setItem(holdKeyFor(username), theme);
    } catch {
      /* ignore */
    }
  };
  // An earlier gem's save can finish after a later one. Only the newest choice is allowed to stay saved.
  const persistTheme = (theme: string) => {
    if (!currentUsername) return;
    const write = ++themeWriteRef.current;
    void supabase.from("profiles").update({ theme }).eq("username", currentUsername).then(() => {
      if (themeWriteRef.current === write) return;
      const latest = themeChoiceRef.current;
      if (!latest || latest === theme) return;
      persistTheme(latest);
    });
  };

  // A new gem applies that gem's theme, including a jump of several gems at once.
  // A theme the balance can no longer reach falls back to Original. A colour chosen in Settings stays until the next gem.
  // One lower balance reading is not a level change: returning to the wallet reloads the balance, and a single dip must not replace the theme.
  // A lower balance that stays is recorded, so reaching that gem again applies its theme.
  useEffect(() => {
    if (!currentUsername || balanceCents === null || savedTheme === null) return;
    const newest = gemThemeForBalance(balanceCents);
    const rank = themeRank(newest);
    const markKey = `deez-theme-gem:${currentUsername.toLowerCase()}`;
    let marked: number | null = null;
    try {
      const raw = localStorage.getItem(markKey);
      marked = raw === null || raw === "" ? null : Number(raw);
      if (marked !== null && !Number.isFinite(marked)) marked = null;
    } catch {
      marked = null;
    }
    const remember = (nextRank: number) => {
      try {
        localStorage.setItem(markKey, String(nextRank));
      } catch {
        /* ignore */
      }
    };
    const keep = () => {
      const shown = visibleTheme(savedTheme, balanceCents);
      showTheme(shown);
      setSiteTheme(shown);
    };
    const adopt = (theme: SiteTheme, nextRank: number) => {
      remember(nextRank);
      if (theme === "gold") writeHold(currentUsername, null);
      else writeHold(currentUsername, theme);
      if (theme === savedTheme && themeChoiceRef.current === theme) {
        keep();
        return;
      }
      themeChoiceRef.current = theme;
      applyTheme(theme, currentUsername);
      setSavedTheme(theme);
      setSiteTheme(theme);
      persistTheme(theme);
    };
    const settleDrop = (nextRank: number) => {
      pendingDropRef.current = null;
      const shown = visibleTheme(savedTheme, balanceCents);
      const next = shown === savedTheme ? savedTheme : "gold";
      if (next === "gold") writeHold(currentUsername, null);
      adopt(next, nextRank);
    };
    let dropTimer: number | null = null;
    const clearDropTimer = () => {
      if (dropTimer != null) window.clearTimeout(dropTimer);
      dropTimer = null;
    };

    const held = readHold(currentUsername);
    if (marked === null) {
      remember(rank);
      pendingDropRef.current = null;
      keep();
    } else if (rank > marked) {
      pendingDropRef.current = null;
      adopt(newest, rank);
    } else if (rank < marked) {
      // Leave the current colour up until the lower balance is still there. A passing dip must not flash another theme.
      if (pendingDropRef.current !== rank) {
        pendingDropRef.current = rank;
        dropTimer = window.setTimeout(() => {
          dropTimer = null;
          if (pendingDropRef.current !== rank) return;
          settleDrop(rank);
        }, 400);
      } else {
        settleDrop(rank);
      }
    } else if (held && themeRank(held) === rank && savedTheme !== held && isThemeUnlocked(held, balanceCents)) {
      pendingDropRef.current = null;
      adopt(held, rank);
    } else {
      pendingDropRef.current = null;
      keep();
    }
    return clearDropTimer;
  }, [currentUsername, balanceCents, savedTheme]);
  const [isHeaderOverflowed, setIsHeaderOverflowed] = useState<boolean>(false);
  const headerContainerRef = useRef<HTMLDivElement>(null);

  // Mobile navigation drawer state & badges
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [menuPressed, setMenuPressed] = useState(false);
  useEffect(() => {
    clearStuckPageScroll();
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!mobileMenuOpen) {
      root.classList.remove("nav-menu-open");
      return;
    }
    root.classList.add("nav-menu-open");
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (siteHeaderRef.current?.contains(target)) return;
      setMobileMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    const onResize = () => {
      if (window.matchMedia("(min-width: 1024px)").matches) setMobileMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      root.classList.remove("nav-menu-open");
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [mobileMenuOpen]);
  const { friendRequestsCount, unreadMessagesCount, setUnreadMessagesCount, refreshBadges } = useBadgeCounts(
    currentUsername,
    supabase,
    "nav"
  );
  const [freshAlerts, setFreshAlerts] = useState(0);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const recentAlerts = useRef<Map<string, number>>(new Map());
  const siteHeaderRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const sync = () => {
      root.style.setProperty("--vv-top", `${viewport ? viewport.offsetTop : 0}px`);
      root.style.setProperty("--vv-height", `${viewport ? viewport.height : window.innerHeight}px`);
      if (siteHeaderRef.current) root.style.setProperty("--nav-h", `${siteHeaderRef.current.offsetHeight}px`);
    };
    sync();
    const observer = siteHeaderRef.current ? new ResizeObserver(sync) : null;
    if (observer && siteHeaderRef.current) observer.observe(siteHeaderRef.current);
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  useEffect(() => {
    if (!liveNotice) return;
    const timer = window.setTimeout(() => setLiveNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [liveNotice]);

  useEffect(() => {
    if (pathname === "/notifications") setFreshAlerts(0);
  }, [pathname]);

  useEffect(() => {
    if (!currentUsername) return;
    const notify = (text: string) => {
      const now = Date.now();
      const key = text.toLowerCase();
      const last = recentAlerts.current.get(key) || 0;
      if (now - last < 4000) return;
      recentAlerts.current.set(key, now);
      window.dispatchEvent(new CustomEvent("deez-alert", { detail: text }));
    };
    const me = currentUsername.toLowerCase();
    const notMe = (name?: string | null) => !!name && name.toLowerCase() !== me;
    const inbox = supabase
      .channel(`deez-inbox-${me}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "alert" }, (message: { payload?: { text?: string } }) => {
        const text = message.payload?.text;
        if (!text) return;
        if (text.startsWith("New message from @")) window.dispatchEvent(new Event("deez-badges"));
        else notify(text);
      })
      .subscribe();
    const channel = supabase
      .channel(`live-alerts-${currentUsername}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "post_likes" }, async (payload) => {
        const like = payload.new as { post_id?: string; username?: string };
        if (!like.post_id || !notMe(like.username)) return;
        const { data: post } = await supabase.from("posts").select("username, content").eq("id", like.post_id).maybeSingle();
        if (!post?.username || String(post.content || "").startsWith("DEEZ") || post.username.toLowerCase() !== me) return;
        notify(`${atName(like.username)} reacted to your post`);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "post_comments" }, async (payload) => {
        const comment = payload.new as { post_id?: string; username?: string; parent_id?: string | null };
        if (!comment.post_id || !notMe(comment.username)) return;
        if (comment.parent_id) {
          const { data: parent } = await supabase.from("post_comments").select("username").eq("id", comment.parent_id).maybeSingle();
          if (parent?.username?.toLowerCase() === me) {
            notify(`${atName(comment.username)} replied to your comment`);
            return;
          }
        }
        const { data: post } = await supabase.from("posts").select("username, content").eq("id", comment.post_id).maybeSingle();
        if (!post?.username || String(post.content || "").startsWith("DEEZ") || post.username.toLowerCase() !== me) return;
        notify(comment.parent_id ? `${atName(comment.username)} replied on your thread` : `${atName(comment.username)} replied to your post`);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "comment_likes" }, async (payload) => {
        const like = payload.new as { comment_id?: string; username?: string };
        if (!like.comment_id || !notMe(like.username)) return;
        const { data: comment } = await supabase.from("post_comments").select("username").eq("id", like.comment_id).maybeSingle();
        if (!comment?.username || comment.username.toLowerCase() !== me) return;
        notify(`${atName(like.username)} reacted to your comment`);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_likes" }, async (payload) => {
        if (payload.eventType === "DELETE") return;
        const like = payload.new as { gallery_id?: string; username?: string };
        if (!like.gallery_id || !notMe(like.username)) return;
        const { data: photo } = await supabase.from("profile_gallery").select("username, profile_username").eq("id", like.gallery_id).maybeSingle();
        if (!photo) return;
        if (photo.username?.toLowerCase() !== me && photo.profile_username?.toLowerCase() !== me) return;
        notify(`${atName(like.username)} reacted to your photo`);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, async (payload) => {
        const row = payload.new as { username?: string; content?: string; profile_username?: string };
        const content = String(row.content || "");
        if (!notMe(row.username)) return;
        if (content.startsWith("DEEZVIEW|") && row.profile_username?.toLowerCase() === me) {
          notify(`${atName(row.username)} viewed your profile`);
          return;
        }
        const photoReply = parsePhotoReply(content);
        if (photoReply) {
          const { data: parent } = await supabase.from("posts").select("username").eq("id", photoReply.parentId).maybeSingle();
          if (parent?.username?.toLowerCase() === me) {
            notify(`${atName(row.username)} replied to your comment`);
            return;
          }
          const { data: photo } = await supabase.from("profile_gallery").select("username, profile_username").eq("id", photoReply.galleryId).maybeSingle();
          const ownsPhoto = photo?.username?.toLowerCase() === me || photo?.profile_username?.toLowerCase() === me || row.profile_username?.toLowerCase() === me;
          if (ownsPhoto) notify(`${atName(row.username)} replied on your photo`);
          return;
        }
        const photoComment = parsePhotoComment(content);
        if (!photoComment) return;
        const { data: photo } = await supabase.from("profile_gallery").select("username, profile_username").eq("id", photoComment.galleryId).maybeSingle();
        const ownsPhoto = photo?.username?.toLowerCase() === me || photo?.profile_username?.toLowerCase() === me || row.profile_username?.toLowerCase() === me;
        if (!ownsPhoto) return;
        notify(`${atName(row.username)} commented on your photo`);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "friendships" }, (payload) => {
        const row = payload.new as { sender_username?: string; receiver_username?: string; status?: string };
        if (row.status !== "pending" || row.receiver_username?.toLowerCase() !== me || !notMe(row.sender_username)) return;
        notify(`${atName(row.sender_username)} sent a friend request`);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const row = payload.new as { sender_username?: string; recipient_username?: string; content?: string };
        if (row.recipient_username?.toLowerCase() !== me || !notMe(row.sender_username)) return;
        const gift = parseGift(String(row.content || ""));
        if (gift) notify(`${atName(row.sender_username)} sent ${gift.name}`);
        else window.dispatchEvent(new Event("deez-badges"));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(inbox);
      supabase.removeChannel(channel);
    };
  }, [currentUsername, supabase]);

  useEffect(() => {
    if (!currentUsername) return;
    let stopped = false;
    const cacheKey = `deez-bal:${currentUsername.toLowerCase()}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached != null && cached !== "") {
        const value = Number(cached);
        if (Number.isFinite(value)) {
          acceptedBalanceRef.current = value;
          setBalanceCents(value);
        }
      }
    } catch {
      /* ignore */
    }
    const rememberBalance = (cents: number) => {
      setBalanceCents(cents);
      try {
        sessionStorage.setItem(cacheKey, String(cents));
      } catch {
        /* ignore */
      }
    };
    // The first server read only settles the number. Later changes are real money in or out.
    let live = false;
    let generation = 0;
    let creditHold: { stale: number; until: number } | null = null;
    const publish = (cents: number, announce: boolean) => {
      const previous = acceptedBalanceRef.current;
      // After a local spend, a higher report is an older balance bouncing back.
      if (previous != null && cents > previous && debitSoundRecent()) return;
      // After a local credit, a report of the balance from before that credit is stale.
      if (creditHold && Date.now() < creditHold.until && previous != null && cents === creditHold.stale && cents < previous) return;
      generation += 1;
      acceptedBalanceRef.current = cents;
      rememberBalance(cents);
      window.dispatchEvent(new CustomEvent("deez-balance-live", { detail: cents }));
      if (!announce || previous == null || cents === previous) return;
      if (cents > previous) creditHold = { stale: previous, until: Date.now() + 4000 };
      announceBalanceChange(previous, cents);
    };
    let request = 0;
    // An admin reset sets the wallet to 0 and clears the session. That is not a spend.
    const wiped = (row: { balance_cents?: unknown; accumulated_session_seconds?: unknown; active_session_id?: unknown } | null) =>
      Number(row?.balance_cents) === 0 && Number(row?.accumulated_session_seconds) === 0 && !row?.active_session_id;
    const loadBalance = async () => {
      const ticket = ++request;
      const started = generation;
      let { data, error } = await supabase
        .from("profiles")
        .select("balance_cents, theme, accumulated_session_seconds, active_session_id")
        .ilike("username", currentUsername)
        .maybeSingle();
      if (error) {
        ({ data } = await supabase
          .from("profiles")
          .select("balance_cents, accumulated_session_seconds, active_session_id")
          .ilike("username", currentUsername)
          .maybeSingle());
      }
      if (stopped || ticket !== request || generation !== started) return;
      const row = data as { theme?: string; balance_cents?: unknown; accumulated_session_seconds?: unknown; active_session_id?: unknown } | null;
      const serverTheme = row?.theme;
      const cents = row?.balance_cents == null || row.balance_cents === "" ? null : Number(row.balance_cents);
      const balance = cents != null && Number.isFinite(cents) ? cents : null;
      if (balance !== null) {
        publish(balance, live && !wiped(row));
        live = true;
      }
      const held = readHold(currentUsername);
      const serverIsOlderGem = Boolean(held && serverTheme && themeRank(serverTheme) < themeRank(held) && (balance === null || isThemeUnlocked(held, balance)));
      if (serverIsOlderGem && held) {
        themeChoiceRef.current = held;
        applyTheme(held, currentUsername);
        setSavedTheme(held);
        setSiteTheme(held);
        persistTheme(held);
      } else {
        if (serverTheme) cacheAccountTheme(currentUsername, serverTheme);
        const chosen = themeChoiceRef.current;
        if (chosen === null || !serverTheme || serverTheme === chosen) {
          setSavedTheme(serverTheme ?? loadAccountTheme(currentUsername));
        }
      }
    };
    loadBalance();
    const channel = supabase
      .channel(`banner-balance-${currentUsername}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `username=eq.${currentUsername}` },
        (payload) => {
          const row = payload.new as { balance_cents?: number | string; theme?: string; accumulated_session_seconds?: unknown; active_session_id?: unknown };
          const liveBalance = row.balance_cents == null || row.balance_cents === "" ? null : Number(row.balance_cents);
          if (liveBalance != null && Number.isFinite(liveBalance)) publish(liveBalance, live && !wiped(row));
          const held = readHold(currentUsername);
          const knownBalance = liveBalance != null && Number.isFinite(liveBalance) ? liveBalance : acceptedBalanceRef.current;
          const serverIsOlderGem = Boolean(held && row.theme && themeRank(row.theme) < themeRank(held) && (knownBalance === null || isThemeUnlocked(held, knownBalance)));
          if (serverIsOlderGem && held) {
            themeChoiceRef.current = held;
            applyTheme(held, currentUsername);
            setSavedTheme(held);
            setSiteTheme(held);
            persistTheme(held);
          } else if (row.theme && (themeChoiceRef.current === null || row.theme === themeChoiceRef.current)) {
            cacheAccountTheme(currentUsername, row.theme);
            setSavedTheme(row.theme);
          }
        }
      )
      .subscribe();
    const onPaid = () => loadBalance();
    const onBalance = (event: Event) => {
      const cents = Number((event as CustomEvent<number>).detail);
      if (!Number.isFinite(cents)) return;
      // A page opening can report an older balance. A real change arrives from the server.
      if (!live) return;
      if (acceptedBalanceRef.current != null && cents < acceptedBalanceRef.current) return;
      // After a local spend, a higher report is an older balance, not new credit.
      if (acceptedBalanceRef.current != null && cents > acceptedBalanceRef.current && debitSoundRecent()) return;
      publish(cents, true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadBalance();
    };
    const onBalanceSync = (event: Event) => {
      const cents = Number((event as CustomEvent<number>).detail);
      if (!Number.isFinite(cents) || !live) return;
      if (acceptedBalanceRef.current != null && cents < acceptedBalanceRef.current) return;
      publish(cents, false);
    };
    window.addEventListener("deez-paid", onPaid);
    window.addEventListener("deez-balance", onBalance);
    window.addEventListener("deez-balance-sync", onBalanceSync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.removeEventListener("deez-paid", onPaid);
      window.removeEventListener("deez-balance", onBalance);
      window.removeEventListener("deez-balance-sync", onBalanceSync);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [currentUsername, supabase]);

  useEffect(() => {
    const headerEl = headerContainerRef.current;
    if (!headerEl) return;

    const measure = () => {
      if (document.documentElement.classList.contains("nav-menu-open")) return;
      setIsHeaderOverflowed(headerEl.getBoundingClientRect().width < 500);
    };

    const observer = new ResizeObserver(() => measure());
    observer.observe(headerEl);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    const onAlert = (event: Event) => {
      const text = (event as CustomEvent<string>).detail || "New alert";
      setLiveNotice(text);
      if (isDirectBadge(text)) void refreshBadges();
      else setFreshAlerts((count) => count + 1);
    };
    window.addEventListener("deez-alert", onAlert);
    return () => window.removeEventListener("deez-alert", onAlert);
  }, [refreshBadges]);

  useEffect(() => {
    if (currentUsername) void settleLeftoverCall(supabase, currentUsername);
  }, [currentUsername, supabase]);

  useEffect(() => {
    if (pathname === "/messages") {
      setUnreadMessagesCount(0);
    }
  }, [pathname, setUnreadMessagesCount]);

  const isActive = (path: string) => pathname === path;
  const isKingDavid = currentUsername.toLowerCase() === "kingdavid";

  useEffect(() => {
    if (!currentUsername) return;
    const open = () => {
      void (async () => {
        const card = await loadCard(supabase, currentUsername);
        setBlockedPeople(card.blocks.filter((name) => name.toLowerCase() !== currentUsername.toLowerCase()));
        setSiteTheme(readTheme());
        setShowBlocked(true);
      })();
    };
    window.addEventListener("deez-open-settings", open);
    return () => window.removeEventListener("deez-open-settings", open);
  }, [currentUsername, supabase]);

  const closeDeleteProfile = () => {
    if (deleteBusy) return;
    setShowDeleteProfile(false);
    setDeleteConfirm("");
    setDeleteError("");
  };

  const deleteOwnProfile = async () => {
    if (deleteBusy || isKingDavid) return;
    if (deleteConfirm.trim().toLowerCase() !== currentUsername.toLowerCase()) {
      setDeleteError(`Type ${currentUsername} to confirm.`);
      return;
    }
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const { data: paths, error: pathError } = await supabase.rpc("deez_own_storage_paths");
      if (pathError) throw pathError;
      const storage = (paths || {}) as Record<string, string[]>;
      for (const [bucket, files] of Object.entries(storage)) {
        const list = Array.isArray(files) ? files.filter(Boolean) : [];
        for (let i = 0; i < list.length; i += 100) {
          await supabase.storage.from(bucket).remove(list.slice(i, i + 100));
        }
      }
      const { error } = await supabase.rpc("deez_delete_own_account");
      if (error) throw error;
      const key = currentUsername.toLowerCase();
      localStorage.removeItem(`deez-gem-level-${key}`);
      localStorage.removeItem(`deez-time-level-${key}`);
      localStorage.removeItem(`deez-time-level-${key}-closed`);
      localStorage.removeItem(`deez-time-level-${key}-dismissed`);
      localStorage.removeItem(`deez-ranks-${key}`);
      sessionStorage.removeItem(`deez-bal:${key}`);
      await leaveAccount(supabase);
    } catch (err: unknown) {
      const message = err && typeof err === "object" && "message" in err ? String((err as { message?: string }).message) : "Could not delete your profile.";
      setDeleteError(message);
      setDeleteBusy(false);
    }
  };

  const handleSignOutConfirm = async () => {
    setShowSignOutModal(false);
    if (currentUsername) {
      try {
        const localToken = sessionStorage.getItem("deezchats_active_token") || "";
        await supabase.rpc("end_session_secure", {
          target_username: currentUsername,
          session_token: localToken,
        });
      } catch (err) {
        console.error("Secure logout failed:", err);
      }
    }
    await leaveAccount(supabase);
  };

  const closeReset = () => {
    setShowResetModal(false);
    setResetUserInput("");
    setResetTarget(null);
    setResetError("");
    setResetConfirm("");
  };

  const handleExecuteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTarget = resetUserInput.trim();
    if (!cleanTarget) return;
    setResetError("");
    if (cleanTarget.toUpperCase() === "ALL") {
      setResetTarget("ALL");
      return;
    }
    const { data: targetProfile } = await supabase
      .from("profiles")
      .select("username")
      .ilike("username", cleanTarget)
      .single();
    if (!targetProfile) {
      setResetError(`No profile called "${cleanTarget}" was found.`);
      return;
    }
    setResetTarget(targetProfile.username);
  };

  const performReset = async () => {
    if (!resetTarget || resetBusy) return;
    setResetBusy(true);
    try {
      await runReset(resetTarget);
    } finally {
      setResetBusy(false);
    }
  };

  const clearResetClientState = (target: string) => {
    const wipeUser = (name: string) => {
      const key = name.toLowerCase();
      localStorage.removeItem(`deez-gem-level-${key}`);
      localStorage.removeItem(`deez-time-level-${key}`);
      localStorage.removeItem(`deez-time-level-${key}-closed`);
      localStorage.removeItem(`deez-time-level-${key}-dismissed`);
      localStorage.removeItem(`deez-ranks-${key}`);
      sessionStorage.removeItem(`deez-bal:${key}`);
    };
    if (target === "ALL") {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith("deez-gem-level-") || key.startsWith("deez-time-level-") || key.startsWith("deez-ranks-")) {
          localStorage.removeItem(key);
        }
      }
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key?.startsWith("deez-bal:")) sessionStorage.removeItem(key);
      }
      localStorage.removeItem("deez-gifts-opened");
    } else {
      wipeUser(target);
    }
    sessionStorage.setItem("deez-trust-server-time", "1");
  };

  const runReset = async (target: string) => {
    // Freeze the live timer first so heartbeats cannot write old time back over the wipe.
    window.dispatchEvent(new Event("deez-admin-reset"));

    const { data, error } = await supabase.rpc("deez_admin_reset", { p_target: target });
    if (error) {
      setResetError(error.message);
      return;
    }

    clearResetClientState(target);

    const storage: Record<string, string[]> = data?.storage || {};
    let leftover = 0;
    for (const [bucket, paths] of Object.entries(storage)) {
      for (let i = 0; i < paths.length; i += 100) {
        const { error: removeError } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (removeError) leftover += paths.slice(i, i + 100).length;
      }
    }

    const { data: session } = await supabase.auth.getSession();
    await fetch("/api/leaderboards", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.session?.access_token || ""}` },
    }).catch(() => {});

    closeReset();
    if (target === "ALL" || currentUsername.toLowerCase() === target.toLowerCase()) {
      window.location.assign(`/?fresh=${Date.now()}`);
      return;
    }
    openSiteNotice(
      "Reset complete",
      `${atName(data?.target || target)} now starts fresh, as if they just joined.${leftover ? ` ${leftover} stored file(s) could not be removed.` : ""}`
    );
    if (onRefreshData) onRefreshData();
  };

  return (
    <>
      {liveNotice && (
        <button
          type="button"
          onClick={() => {
            setLiveNotice(null);
            router.push("/notifications");
          }}
          className="fixed top-20 right-4 z-[250] max-w-xs rounded-xl border border-brand bg-white px-4 py-3 text-left text-xs font-bold text-gray-900 shadow-2xl cursor-pointer"
        >
          {liveNotice}
        </button>
      )}
      {/* Sticky Header Overlay Spanning Viewport */}
      <header ref={siteHeaderRef} className="site-header sticky top-0 z-[160] bg-[#000000] text-white shadow-md print:hidden">
        <div ref={headerContainerRef} className="max-w-6xl mx-auto px-2 sm:px-4 h-16 flex items-center justify-between gap-2 overflow-hidden">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              onPointerDown={() => setMenuPressed(true)}
              onPointerUp={() => setMenuPressed(false)}
              onPointerCancel={() => setMenuPressed(false)}
              onPointerLeave={() => setMenuPressed(false)}
              className={`flex h-[30px] shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-zinc-500 bg-zinc-700 px-2 text-white shadow-sm transition hover:bg-zinc-600 lg:hidden sm:px-3.5 ${mobileMenuOpen || menuPressed ? "bg-zinc-600" : ""}`}
              title="Menu"
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
            >
              <svg viewBox="0 0 36 20" className="block h-5 w-9 text-white" aria-hidden="true">
                <circle cx="2" cy="3" r="2" fill="currentColor" />
                <circle cx="2" cy="10" r="2" fill="currentColor" />
                <circle cx="2" cy="17" r="2" fill="currentColor" />
                <rect x="6.5" y="2" width="29" height="2" rx="1" fill="currentColor" />
                <rect x="6.5" y="16" width="29" height="2" rx="1" fill="currentColor" />
                <text x="21" y="10.5" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize="8" fontWeight="800" letterSpacing="0.4" fontFamily="Arial, Helvetica, sans-serif">MENU</text>
              </svg>
            </button>

            <button
              type="button"
              onClick={openWallet}
              title="DeezChats"
              className="flex items-center gap-1.5 min-w-0 cursor-pointer"
            >
              <img src="/logo.png" alt="DeezChats logo" className="h-10 w-auto object-contain translate-y-[2px] shrink-0 sm:h-[52px]" />
              <span className="min-w-0 text-left">
                <Wordmark className="block truncate font-bold leading-tight tracking-tight text-[clamp(0.85rem,2.6vw,1.125rem)]" />
                <span className="block truncate italic leading-tight tracking-wide text-white text-[clamp(0.5rem,1.7vw,0.625rem)]">&quot;Spending time, together.&quot;</span>
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1 text-sm shrink-0 sm:gap-2">
            {currentUsername === "KingDavid" && (
              <div className="flex items-center gap-2 mr-1 border-r border-zinc-800 pr-3">
                <button
                  onClick={() => {
                    setResetUserInput("");
                    setShowResetModal(true);
                  }}
                  className="flex h-3.5 w-3.5 items-center justify-center rounded bg-scarlet text-white shadow-xs transition hover:bg-scarlet-dark cursor-pointer"
                  title="Reset specific user account data"
                >
                  <ResetIcon className="h-2.5 w-2.5" />
                </button>
              </div>
            )}

            <div className="flex flex-col items-end leading-tight">
              <button
                type="button"
                onClick={() => {
                  openTab("/profile");
                }}
                title="Your profile"
                className="whitespace-nowrap font-bold tracking-wide text-white cursor-pointer hover:text-brand"
                style={{ fontSize: `clamp(0.5rem, ${Math.min(3.1, 34 / Math.max((currentUsername || "user").length + 1, 4))}vw, 0.75rem)` }}
              >
                <Handle name={currentUsername} />
              </button>
              <button
                type="button"
                onClick={openWallet}
                title="Current balance"
                className="relative font-digital cursor-pointer whitespace-nowrap text-brand text-[clamp(0.65rem,2vw,0.8rem)] hover:underline"
              >
                {balanceCents === null ? "" : formatMoney(balanceCents)}
                <MoneyRise />
              </button>
            </div>

            <span className="text-zinc-600 font-light">|</span>

            <button
              type="button"
              title="Settings"
              onClick={() => window.dispatchEvent(new Event("deez-open-settings"))}
              className="text-xs bg-zinc-700 hover:bg-zinc-600 text-white px-2 py-1.5 rounded-lg border border-zinc-500 transition cursor-pointer shadow-sm flex items-center justify-center sm:px-3.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </svg>
            </button>

            <span className="text-zinc-600 font-light">|</span>

            <button
              onClick={() => setShowSignOutModal(true)}
              title="Sign Out"
              className="text-xs bg-zinc-700 hover:bg-zinc-600 text-white font-bold border border-zinc-500 px-2 py-1.5 rounded-lg transition cursor-pointer shadow-sm flex items-center justify-center sm:px-3.5"
            >
              {isHeaderOverflowed ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              ) : (
                "Sign Out"
              )}
            </button>
          </div>
        </div>
        <ScriptureBar />

        {/* Mobile Dropdown Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            style={{ top: "calc(var(--vv-top, 0px) + var(--nav-h, 6rem))" }}
            className="fixed inset-x-0 bottom-0 z-[150] flex flex-col items-stretch gap-1.5 overflow-y-auto border-b border-zinc-800 bg-[#000000]/95 p-3 text-xs text-white shadow-2xl backdrop-blur-xl lg:hidden"
          >
            <button
              onClick={() => { setMobileMenuOpen(false); openWallet(); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 12V7.5A2.25 2.25 0 0 0 18.75 5.25H5.25A2.25 2.25 0 0 0 3 7.5V16.5A2.25 2.25 0 0 0 5.25 18.75h13.5A2.25 2.25 0 0 0 21 16.5V12Zm0 0h-7.5a1.5 1.5 0 0 0 0 3H21" />
              </svg>
              <span>Wallet</span>
            </button>

            <button
              onClick={() => { openTab("/profile"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/profile") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
              </svg>
              <span>Profile</span>
            </button>

            <button
              onClick={() => { openTab("/messages"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center justify-between rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/messages") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <div className="flex items-center gap-3">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
                </svg>
                <span>Messages</span>
              </div>
              {unreadMessagesCount > 0 && (
                <span className="w-5 h-5 bg-scarlet text-white rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 shadow animate-pulse">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            <button
              onClick={() => { openTab("/friends"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center justify-between rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/friends") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <div className="flex items-center gap-3">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                </svg>
                <span>Friends</span>
              </div>
              {friendRequestsCount > 0 && (
                <span className="w-5 h-5 bg-scarlet text-white rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 shadow">
                  {friendRequestsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => { openTab("/notifications"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/notifications") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
              </svg>
              <span>Alerts</span>
              {(friendRequestsCount + freshAlerts) > 0 && (
                <span className="ml-auto w-5 h-5 bg-scarlet text-white rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 shadow">
                  {friendRequestsCount + freshAlerts}
                </span>
              )}
            </button>

            <button
              onClick={() => { openTab("/social"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/social") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 9h13.5m-13.5 6h13.5m-7.5-12.75l-3 18.5m7.5-18.5l-3 18.5" />
              </svg>
              <span>Social</span>
            </button>

            <button
              onClick={() => { openTab("/streaming"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/streaming") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.348 14.652a3.75 3.75 0 0 1 0-5.304m5.304 0a3.75 3.75 0 0 1 0 5.304m-7.425 2.121a6.75 6.75 0 0 1 0-9.546m9.546 0a6.75 6.75 0 0 1 0 9.546M12 12.75h.008v.008H12v-.008Z" />
              </svg>
              <span>Streaming</span>
            </button>

            <button
              onClick={() => { openTab("/pets"); }}
              aria-current={isActive("/pets") ? "page" : undefined}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/pets") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <ellipse cx="6.2" cy="8.4" rx="2" ry="2.5" />
                <ellipse cx="10.3" cy="6.2" rx="2" ry="2.5" />
                <ellipse cx="14.6" cy="6.2" rx="2" ry="2.5" />
                <ellipse cx="18.2" cy="8.6" rx="2" ry="2.5" />
                <path d="M12.2 11.1c-3.4 0-6.2 2.3-6.2 5.2 0 2.2 1.8 3.8 4.2 3.8.8 0 1.4-.3 2-.3s1.2.3 2 .3c2.4 0 4.2-1.6 4.2-3.8 0-2.9-2.8-5.2-6.2-5.2Z" />
              </svg>
              <span>Pets</span>
            </button>

            <button
              onClick={() => { openTab("/investments"); }}
              aria-current={isActive("/investments") ? "page" : undefined}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/investments") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M7 15l3.5-4 3 2.5L17 8" />
              </svg>
              <span>Investments</span>
            </button>

            <button
              onClick={() => { openTab("/members"); }}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/members") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.25m-15.686 0A8.959 8.959 0 0 1 3 12c0-.778.099-1.533.284-2.25m0 0A11.959 11.959 0 0 1 12 10.5c2.998 0 5.74 1.1 7.843 2.918" />
              </svg>
              <span>Members</span>
            </button>

            <button
              onClick={() => { openTab("/leaderboards"); }}
              aria-current={isActive("/leaderboards") ? "page" : undefined}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/leaderboards") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0" />
              </svg>
              <span>Leaderboards</span>
            </button>

            <button
              onClick={() => { openTab("/guide"); }}
              aria-current={isActive("/guide") ? "page" : undefined}
              className={`flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/guide") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
              </svg>
              <span>Guide</span>
            </button>

            {isKingDavid && (
              <button
                onClick={() => { openTab("/admin"); }}
                className={`flex h-11 shrink-0 cursor-pointer items-center justify-between rounded-lg border border-zinc-500 px-3 shadow-sm transition ${isActive("/admin") ? "bg-brand font-black text-gray-900" : "bg-zinc-700 font-bold text-white hover:bg-zinc-600"}`}
              >
                <div className="flex items-center gap-3">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m-3 .75H6.75A2.25 2.25 0 0 1 4.5 16.5v-10.5A2.25 2.25 0 0 1 6.75 3.75h3.189a2.25 2.25 0 0 1 2.122 1.5H15.75A2.25 2.25 0 0 1 18 7.5v9a2.25 2.25 0 0 1-2.25 2.25h-3.75m-3-12.75V3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V4.5m-6 0h6" />
                  </svg>
                  <span>Signups</span>
                </div>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Sign Out Confirmation Modal */}
      {showBlocked && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 text-white">
              <h3 className="text-sm font-bold">Settings</h3>
              <button type="button" onClick={() => setShowBlocked(false)} className="cursor-pointer text-lg text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="border-b border-gray-100 p-4">
              <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-gray-500">Theme</p>
              <div className="grid grid-cols-3 gap-2">
                {SITE_THEMES.map((option) => {
                  const selected = siteTheme === option.id;
                  const unlocked = isThemeUnlocked(option.id, balanceCents);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={!unlocked}
                      title={unlocked ? `${option.label} theme` : `Unlocks at ${option.label} (${option.amount} balance)`}
                      onClick={() => {
                        if (!unlocked || balanceCents === null) return;
                        try {
                          localStorage.setItem(`deez-theme-gem:${currentUsername.toLowerCase()}`, String(themeRank(gemThemeForBalance(balanceCents))));
                        } catch {
                          /* ignore */
                        }
                        writeHold(currentUsername, null);
                        themeChoiceRef.current = option.id;
                        applyTheme(option.id, currentUsername);
                        setSavedTheme(option.id);
                        setSiteTheme(option.id);
                        persistTheme(option.id);
                      }}
                      className={`flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                        selected
                          ? "cursor-pointer border-gray-900 bg-gray-900 text-white shadow"
                          : unlocked
                            ? "cursor-pointer border-gray-300 text-gray-700 hover:bg-gray-100"
                            : "cursor-not-allowed border-dashed border-gray-200 bg-gray-50 text-gray-400"
                      }`}
                    >
                      {option.gem ? (
                        <img src={moneyGemSrc(option.gem)} alt="" className={`h-5 w-5 shrink-0 object-contain ${unlocked ? "" : "opacity-40 grayscale"}`} />
                      ) : (
                        <span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: option.swatch }} />
                      )}
                      <span className="flex min-w-0 flex-col items-start leading-tight">
                        <span className="max-w-full truncate">{option.label}</span>
                        <span className={`text-[9px] font-semibold ${selected ? "text-white/70" : unlocked ? "text-gray-500" : "text-gray-400"}`}>
                          {unlockLabel(option.minCents)}
                        </span>
                      </span>
                      {selected ? (
                        <span className="ml-auto text-brand">✓</span>
                      ) : !unlocked ? (
                        <svg viewBox="0 0 24 24" className="ml-auto h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                          <rect x="5" y="11" width="14" height="10" rx="2" />
                          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                        </svg>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="border-b border-gray-100 p-4">
              <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-gray-500">Change password</p>
              <div className="space-y-2">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="Current password"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                />
                <input
                  type="password"
                  value={nextPassword}
                  onChange={(event) => setNextPassword(event.target.value)}
                  placeholder="New password"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={passwordBusy}
                  onClick={() => {
                    void (async () => {
                      setPasswordNotice("");
                      if (nextPassword.trim().length < 6) {
                        setPasswordNotice("Password must be at least 6 characters.");
                        return;
                      }
                      if (nextPassword !== confirmPassword) {
                        setPasswordNotice("New passwords do not match.");
                        return;
                      }
                      setPasswordBusy(true);
                      const { data: sessionData } = await supabase.auth.getSession();
                      const email = sessionData.session?.user?.email || "";
                      if (!email) {
                        setPasswordBusy(false);
                        setPasswordNotice("Please sign in again before changing your password.");
                        return;
                      }
                      const { error: currentError } = await supabase.auth.signInWithPassword({
                        email,
                        password: currentPassword,
                      });
                      if (currentError) {
                        setPasswordBusy(false);
                        setPasswordNotice("Current password is incorrect.");
                        return;
                      }
                      const { error } = await supabase.auth.updateUser({ password: nextPassword.trim() });
                      setPasswordBusy(false);
                      if (error) {
                        setPasswordNotice(error.message);
                        return;
                      }
                      setCurrentPassword("");
                      setNextPassword("");
                      setConfirmPassword("");
                      setPasswordNotice("Password updated.");
                    })();
                  }}
                  className="w-full cursor-pointer rounded-lg bg-gray-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {passwordBusy ? "Saving..." : "Save password"}
                </button>
                {passwordNotice && <p className="text-[11px] font-bold text-gray-700">{passwordNotice}</p>}
              </div>
            </div>
            <p className="px-4 pt-4 text-[10px] font-black uppercase tracking-wider text-gray-500">Blocked people</p>
            <div className="max-h-[50vh] divide-y divide-gray-100 overflow-y-auto px-4 pb-4 pt-1">
              {blockedPeople.length === 0 ? (
                <p className="py-6 text-center text-xs text-gray-400">You have not blocked anyone.</p>
              ) : (
                blockedPeople.map((name) => (
                  <div key={name} className="flex items-center justify-between py-3">
                    <button type="button" onClick={() => openPayDialog(name)} className="cursor-pointer text-xs font-bold text-gray-900 hover:underline"><Handle name={name} /></button>
                    <button
                      type="button"
                      className="cursor-pointer rounded-lg border border-gray-300 px-2 py-1 text-[10px] font-bold"
                      onClick={async () => {
                        const card = await loadCard(supabase, currentUsername);
                        const blocks = card.blocks.filter((item) => item.toLowerCase() !== name.toLowerCase());
                        const error = await patchCard(supabase, currentUsername, { blocks });
                        if (error) openSiteNotice("Something went wrong", error);
                        else setBlockedPeople(blocks);
                      }}
                    >
                      Unblock
                    </button>
                  </div>
                ))
              )}
            </div>
            {!isKingDavid && (
              <div className="border-t border-gray-100 p-4">
                <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-gray-500">Profile</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowBlocked(false);
                    setDeleteConfirm("");
                    setDeleteError("");
                    setShowDeleteProfile(true);
                  }}
                  className="w-full cursor-pointer rounded-lg border border-scarlet-200 bg-scarlet-50 px-3 py-2 text-xs font-bold text-scarlet-dark hover:bg-scarlet-100"
                >
                  Delete profile
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showDeleteProfile && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 text-white">
              <h3 className="text-sm font-bold">Delete profile</h3>
              <button type="button" onClick={closeDeleteProfile} className="cursor-pointer text-lg text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-4 p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                This removes your profile, login, photos, messages, posts, and your own transaction history from the server. Other members keep their records of payments with you. This cannot be undone.
              </p>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Type {currentUsername} to confirm</label>
                <input
                  type="text"
                  autoFocus
                  value={deleteConfirm}
                  onChange={(event) => {
                    setDeleteConfirm(event.target.value);
                    setDeleteError("");
                  }}
                  className="w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm text-black focus:border-brand focus:outline-none"
                />
                {deleteError && <p className="mt-1.5 text-xs font-semibold text-scarlet">{deleteError}</p>}
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={deleteBusy} onClick={closeDeleteProfile} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteBusy || deleteConfirm.trim().toLowerCase() !== currentUsername.toLowerCase()}
                  onClick={() => void deleteOwnProfile()}
                  className="w-1/2 cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white shadow hover:bg-scarlet-dark disabled:opacity-50"
                >
                  {deleteBusy ? "Deleting…" : "Delete profile"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showSignOutModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[100]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">Sign Out Confirmation</h3>
              <button onClick={() => setShowSignOutModal(false)} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">This will end your current session! Are you sure?</p>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowSignOutModal(false)} className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 cursor-pointer text-gray-700">No</button>
                <button type="button" onClick={handleSignOutConfirm} className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow cursor-pointer">Yes</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Account Modal */}
      {showResetModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[100]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden text-left">
            <div className="bg-black text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">{resetTarget ? "Confirm reset" : "Reset account data"}</h3>
              <button type="button" onClick={closeReset} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            {resetTarget ? (
              <div className="p-5 space-y-4">
                <p className="text-sm text-gray-800 leading-relaxed">
                  {resetTarget === "ALL" ? (
                    <>Reset the <strong>whole website</strong> as if it just launched?</>
                  ) : (
                    <>Reset <strong className="font-mono"><Handle name={resetTarget} /></strong> as if they just joined?</>
                  )}
                </p>
                {resetTarget === "ALL" ? (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-gray-600">
                    <li>Wiped: every balance, pending balance, time, rank and theme, all transactions, messages, chat rooms&apos; history, posts, About cards, thoughts, comments, likes, views, friends, gallery photos, streams, calls and chat files</li>
                    <li>Every leaderboard starts empty</li>
                    <li>Kept: member accounts only (logins, names, signup details and profile photos)</li>
                    <li>Everyone is signed out</li>
                  </ul>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-gray-600">
                    <li>Wiped: their balance, pending balance, time and rank, theme, their own transaction history, all messages to or from them, their posts, thoughts, comments, likes, views, gallery photos, friends, streams and calls</li>
                    <li>Kept: their account, login, name and profile photo, and other members&apos; records of payments with them</li>
                    <li>They are signed out</li>
                  </ul>
                )}
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                    Type {resetTarget === "ALL" ? "ALL" : resetTarget} to confirm
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={resetConfirm}
                    onChange={(e) => {
                      setResetConfirm(e.target.value);
                      setResetError("");
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm text-black font-mono focus:outline-none focus:border-brand"
                  />
                  {resetError && <p className="mt-1.5 text-xs font-semibold text-scarlet">{resetError}</p>}
                </div>
                <p className="rounded-lg border border-scarlet-200 bg-scarlet-50 p-3 text-xs font-semibold text-scarlet-dark">This cannot be undone.</p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => {
                      setResetTarget(null);
                      setResetConfirm("");
                    }}
                    className="w-1/2 py-2.5 rounded text-sm font-semibold border border-gray-300 hover:bg-gray-100 cursor-pointer text-gray-700 disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy || resetConfirm.trim() !== resetTarget}
                    onClick={performReset}
                    className="w-1/2 py-2.5 rounded text-sm font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  >
                    {resetBusy ? "Resetting…" : "Yes, reset"}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleExecuteReset} className="p-5 space-y-4">
                <p className="text-xs text-gray-700 font-medium leading-relaxed">
                  Type a username to restart that member as if they just joined, or <strong>ALL</strong> to factory-reset the whole website, keeping only member accounts.
                </p>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Username or ALL</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="ALL or username"
                    value={resetUserInput}
                    onChange={(e) => {
                      setResetUserInput(e.target.value);
                      setResetError("");
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm text-black font-mono focus:outline-none focus:border-brand"
                  />
                  {resetError && <p className="mt-1.5 text-xs font-semibold text-scarlet">{resetError}</p>}
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={closeReset} className="w-1/2 py-2.5 rounded text-sm font-semibold border border-gray-300 hover:bg-gray-100 cursor-pointer text-gray-700">Cancel</button>
                  <button type="submit" className="w-1/2 py-2.5 rounded text-sm font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow cursor-pointer">Continue</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}