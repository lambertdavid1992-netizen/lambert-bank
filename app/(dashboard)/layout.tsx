"use client";

import { useState, useEffect } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import Navbar, { Sidebar } from "@/components/Navbar";
import RankAlerts from "@/components/RankAlerts";
import GemLevelUp from "@/components/GemLevelUp";
import PaySomeone from "@/components/PaySomeone";
import { DonateHost } from "@/components/DonateDialog";
import SiteNotice from "@/components/SiteNotice";
import LeaveSite from "@/components/LeaveSite";
import CallCenter from "@/components/CallCenter";
import ProfileSetupGate from "@/components/ProfileSetupGate";
import { patchCard } from "@/lib/socialUpgrade";
import { readSession } from "@/lib/authSession";
import { loginRedirect } from "@/lib/signInReturn";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
    const url = new URL(window.location.href);
    if (url.searchParams.has("fresh")) {
      url.searchParams.delete("fresh");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    let profileRetry = 0;
    async function getUser() {
      const session = await readSession(supabase);
      if (!session) {
        const here = `${window.location.pathname}${window.location.search}`;
        router.push(loginRedirect(here));
        return;
      }
      if (session.user.email?.toLowerCase() === "admin@admin.com") {
        setCurrentUsername("KingDavid");
      } else {
        let profile: { username: string } | null = null;
        let lookupError = false;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const result = await supabase
            .from("profiles")
            .select("username")
            .eq("user_id", session.user.id)
            .maybeSingle();
          if (result.data?.username) {
            profile = result.data;
            lookupError = false;
            break;
          }
          lookupError = Boolean(result.error);
          if (!lookupError) break;
          await new Promise((resolve) => window.setTimeout(resolve, 250 * (attempt + 1)));
        }
        if (profile) {
          setCurrentUsername(profile.username);
        } else if (lookupError) {
          const again = await readSession(supabase);
          if (!again) {
            const here = `${window.location.pathname}${window.location.search}`;
            router.push(loginRedirect(here));
            return;
          }
          const retry = await supabase
            .from("profiles")
            .select("username")
            .eq("user_id", again.user.id)
            .maybeSingle();
          if (retry.data?.username) {
            setCurrentUsername(retry.data.username);
            return;
          }
          if (profileRetry < 3) {
            profileRetry += 1;
            window.setTimeout(() => { void getUser(); }, 800 * profileRetry);
          }
        } else {
          try { sessionStorage.removeItem("deezchats_active_token"); } catch { /* ignore */ }
          await supabase.auth.signOut();
          router.replace("/login?join=1");
        }
      }
    }
    getUser();
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void readSession(supabase).then((session) => {
        if (!session) {
          setCurrentUsername("");
          router.replace("/login");
        }
      });
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [router, supabase]);

  useEffect(() => {
    if (!currentUsername) return;
    let stopped = false;
    const ping = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      await patchCard(supabase, currentUsername, { lastSeen: new Date().toISOString() });
    };
    ping();
    const timer = window.setInterval(ping, 90000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void ping();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [currentUsername, supabase]);

  if (!mounted || !currentUsername) return null;

  return (
    <div className="min-h-screen bg-[#f3f4f6] text-[#222222] font-sans antialiased">
      <Navbar currentUsername={currentUsername} />
      <div className="max-w-6xl mx-auto p-3 sm:p-6 flex flex-row gap-4 items-start w-full box-border">
        <Sidebar currentUsername={currentUsername} />
        <RankAlerts username={currentUsername} />
        <GemLevelUp supabase={supabase} username={currentUsername} />
        <PaySomeone currentUsername={currentUsername} />
        <DonateHost />
        <SiteNotice />
        <LeaveSite />
        <CallCenter supabase={supabase} currentUsername={currentUsername} />
        <ProfileSetupGate supabase={supabase} username={currentUsername} />
        <main className="flex-1 min-w-0 space-y-4">{children}</main>
      </div>
    </div>
  );
}