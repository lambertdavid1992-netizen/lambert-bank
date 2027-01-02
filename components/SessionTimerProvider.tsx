"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { openSiteNotice } from "@/components/SiteNotice";
import { PET_ECONOMY_EVENT, type PetEconomyState } from "@/lib/pets";
import { petEarnedSince, petGrownSince } from "@/lib/petGrowth";
import { subscribeProfileLive } from "@/lib/profileLive";
import { profileNeedsDetails } from "@/lib/profileSetup";
import { utcStamp } from "@/lib/utc";

const MAX_ALLOWED_SECONDS = 200000 * 86400; // 200,000 days ceiling to prevent bigint overflow
const MAX_ALLOWED_MS = MAX_ALLOWED_SECONDS * 1000;

// Seconds since membership started, plus any time an admin added on top. Keeps ticking while signed out.
export function membershipSeconds(startedAt: string | number | null | undefined, bonusSeconds = 0, now = Date.now()) {
  const start = typeof startedAt === "number" ? startedAt : startedAt ? new Date(startedAt).getTime() : NaN;
  const bonus = Number.isFinite(Number(bonusSeconds)) ? Math.floor(Number(bonusSeconds)) : 0;
  if (!Number.isFinite(start)) return Math.min(MAX_ALLOWED_SECONDS, Math.max(0, bonus));
  return Math.min(MAX_ALLOWED_SECONDS, Math.max(0, Math.floor((now - start) / 1000) + bonus));
}

const SessionContext = createContext<{ 
  accumulatedMs: number; 
  pendingBalanceCents: number; 
  pendingWholeCents: number;
  pendingTenthCents: number;
  multiplier: number;
  totalDays: number;
  claimPendingBalance: () => Promise<boolean>;
  addSessionDays: (days: number) => Promise<boolean>;
  addSessionTime: (days: number, hours: number, minutes: number, seconds: number) => Promise<boolean>;
  clockReady: boolean;
}>({ 
  accumulatedMs: 0, 
  pendingBalanceCents: 0, 
  pendingWholeCents: 0,
  pendingTenthCents: 0,
  multiplier: 1.00,
  totalDays: 0,
  claimPendingBalance: async () => false,
  addSessionDays: async () => false,
  addSessionTime: async () => false,
  clockReady: false
});

export function useSessionTimer() {
  return useContext(SessionContext);
}

export default function SessionTimerProvider({ children }: { children: React.ReactNode }) {
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [accumulatedMs, setAccumulatedMs] = useState<number>(0);
  const [pendingClaimedCents, setPendingClaimedCents] = useState<number>(0);
  const [petCarePoints, setPetCarePoints] = useState<number>(0);
  const [petPendingCents, setPetPendingCents] = useState<number>(0);
  const [petCheckpointSeconds, setPetCheckpointSeconds] = useState<number>(0);
  const [petGrowthRate, setPetGrowthRate] = useState<number>(0);
  const [liveUsername, setLiveUsername] = useState("");
  const [clockReady, setClockReady] = useState(false);

  const totalSeconds = Math.floor(accumulatedMs / 1000);
  const totalDays = Math.floor(totalSeconds / 86400);
  // Grows by 1 per day in steps of 0.00001; must match deez_membership_multiplier in the database.
  const membershipMultiplier = 1 + Math.floor((totalSeconds * 100000) / 86400) / 100000;
  const multiplier = membershipMultiplier + petCarePoints + petGrownSince(petGrowthRate, petCheckpointSeconds, totalSeconds);

  // Membership days still reprice the whole clock. Pet care points earn only from the click onward.
  const membershipEarnedCents = (totalSeconds * 0.2) * membershipMultiplier;
  const petEarnedCents = petPendingCents + petEarnedSince(petCarePoints, petGrowthRate, petCheckpointSeconds, totalSeconds);
  const totalEarnedCentsPrecise = membershipEarnedCents + petEarnedCents;
  // Whole cents and the sub-cent part are kept apart so tiny time earnings still show on huge (overflow) balances.
  const earnedWholeCents = Math.floor(totalEarnedCentsPrecise);
  const rawPendingWholeCents = earnedWholeCents - Math.round(pendingClaimedCents || 0);
  const pendingWholeCents = Math.max(0, rawPendingWholeCents);
  const pendingTenthCents = rawPendingWholeCents < 0 ? 0 : Math.min(9, Math.floor((totalEarnedCentsPrecise - earnedWholeCents) * 10));
  const pendingBalanceCents = Number(((pendingWholeCents + pendingTenthCents / 10) / 100).toFixed(5));

  const usernameRef = useRef<string>("");
  const sessionTokenRef = useRef<string>("");
  const isApprovedRef = useRef<boolean>(false);
  const isSessionActiveRef = useRef<boolean>(false);
  // Stops heartbeats from writing old local time back after an admin reset.
  const resetPausedRef = useRef<boolean>(false);

  // Wall-clock tracking refs to prevent background tab throttling drift/resets
  const baseMsRef = useRef<number>(0);
  const localAnchorTimeRef = useRef<number>(Date.now());
  const membershipStartMsRef = useRef<number | null>(null);
  const bonusSecondsRef = useRef(0);

  const shownMs = () => {
    const start = membershipStartMsRef.current;
    if (start == null) return Math.min(MAX_ALLOWED_MS, baseMsRef.current + (Date.now() - localAnchorTimeRef.current));
    return Math.min(MAX_ALLOWED_MS, membershipSeconds(start, bonusSecondsRef.current) * 1000);
  };

  const applyServerSeconds = useCallback((numericSeconds: number) => {
    const clampedSeconds = Math.min(Math.max(0, numericSeconds), MAX_ALLOWED_SECONDS);
    const start = membershipStartMsRef.current;
    if (start != null) {
      const wall = Math.floor((Date.now() - start) / 1000);
      if (clampedSeconds > wall + bonusSecondsRef.current) bonusSecondsRef.current = clampedSeconds - wall;
      baseMsRef.current = membershipSeconds(start, bonusSecondsRef.current) * 1000;
    } else {
      baseMsRef.current = clampedSeconds * 1000;
    }
    localAnchorTimeRef.current = Date.now();
    setAccumulatedMs(Math.min(baseMsRef.current, MAX_ALLOWED_MS));
  }, []);

  const clearSessionState = useCallback(() => {
    usernameRef.current = "";
    sessionTokenRef.current = "";
    isApprovedRef.current = false;
    isSessionActiveRef.current = false;
    resetPausedRef.current = false;
    baseMsRef.current = 0;
    membershipStartMsRef.current = null;
    bonusSecondsRef.current = 0;
    setAccumulatedMs(0);
    setPendingClaimedCents(0);
    setPetCarePoints(0);
    setPetPendingCents(0);
    setPetCheckpointSeconds(0);
    setPetGrowthRate(0);
    setLiveUsername("");
    setClockReady(false);
  }, []);

  useEffect(() => {
    const onAdminReset = () => {
      resetPausedRef.current = true;
      isSessionActiveRef.current = false;
      baseMsRef.current = 0;
      membershipStartMsRef.current = Date.now();
      bonusSecondsRef.current = 0;
      localAnchorTimeRef.current = Date.now();
      setAccumulatedMs(0);
      setPendingClaimedCents(0);
    };
    window.addEventListener("deez-admin-reset", onAdminReset);
    return () => window.removeEventListener("deez-admin-reset", onAdminReset);
  }, []);

  const addSessionDays = useCallback(async (days: number): Promise<boolean> => {
    if (!usernameRef.current || days <= 0) return false;
    try {
      const { data: newSeconds, error } = await supabase.rpc("admin_add_session_time", {
        target_username: usernameRef.current,
        days_to_add: days,
        hours_to_add: 0,
        minutes_to_add: 0,
        seconds_to_add: 0,
      });

      const numericSeconds = Number(newSeconds);
      if (!error && !isNaN(numericSeconds)) {
        applyServerSeconds(numericSeconds);
        return true;
      }
      return false;
    } catch (err) {
      console.error("Failed to add session days:", err);
      return false;
    }
  }, [supabase, applyServerSeconds]);

  const addSessionTime = useCallback(async (days: number, hours: number, minutes: number, seconds: number): Promise<boolean> => {
    if (!usernameRef.current) return false;
    try {
      const { data: newSeconds, error } = await supabase.rpc("admin_add_session_time", {
        target_username: usernameRef.current,
        days_to_add: days,
        hours_to_add: hours,
        minutes_to_add: minutes,
        seconds_to_add: seconds,
      });

      const numericSeconds = Number(newSeconds);
      if (!error && !isNaN(numericSeconds)) {
        applyServerSeconds(numericSeconds);
        return true;
      }
      return false;
    } catch (err) {
      console.error("Failed to add session time:", err);
      return false;
    }
  }, [supabase, applyServerSeconds]);

  const claimPendingBalance = useCallback(async (): Promise<boolean> => {
    if (!usernameRef.current) return false;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return false;

      const timeSlice = Date.now().toString().slice(-6);
      const rand = Math.floor(1000 + Math.random() * 9000);
      const txnId = `TXN-${timeSlice}-${rand}`;
      
      const timestampStr = utcStamp();

      const clientSeconds = Math.floor(accumulatedMs / 1000);

      // Secure claim call passing validated client seconds to eliminate UI desync gaps
      const { data: newBalance, error } = await supabase.rpc("claim_pending_balance", {
        p_user_id: session.user.id,
        p_username: usernameRef.current,
        p_timestamp_str: timestampStr,
        p_txn_id: txnId,
        p_client_seconds: clientSeconds,
      });

      const numericBalance = Number(newBalance);
      if (!error && !isNaN(numericBalance)) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("pending_claimed_cents, accumulated_session_seconds")
          .eq("username", usernameRef.current)
          .single();
        
        window.dispatchEvent(new CustomEvent("deez-balance", { detail: numericBalance }));
        if (profile) {
          setPendingClaimedCents(profile.pending_claimed_cents ?? 0);
          if (profile.accumulated_session_seconds !== null && profile.accumulated_session_seconds !== undefined) {
            const profileSeconds = Number(profile.accumulated_session_seconds);
            const clampedSeconds = Math.min(profileSeconds, MAX_ALLOWED_SECONDS);
            const serverMs = clampedSeconds * 1000;
            const currentLocalMs = baseMsRef.current + (Date.now() - localAnchorTimeRef.current);
            
            baseMsRef.current = Math.max(serverMs, currentLocalMs);
            localAnchorTimeRef.current = Date.now();
            setAccumulatedMs(baseMsRef.current);
          }
        }
        return true;
      }

      if (error) {
        if (/maximum/i.test(error.message)) {
          openSiteNotice(
            "Wallet full",
            "Your wallet has reached its $90,071,992,547,409.91 limit, so nothing more can be claimed right now. Your pending balance is safe and keeps growing — claim it once you've spent or sent some money."
          );
        } else {
          openSiteNotice("Claim", error.message);
        }
      }
      return false;
    } catch (err) {
      console.error("Failed to claim pending balance:", err);
      return false;
    }
  }, [supabase, accumulatedMs]);

  // Non-expiring heartbeat: syncs time with server and prevents backwards regression
  const sendHeartbeat = useCallback(async () => {
    if (resetPausedRef.current) return;
    if (!usernameRef.current || !sessionTokenRef.current || !isApprovedRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    try {
      const { data: serverSeconds, error } = await supabase.rpc("record_session_heartbeat", {
        target_username: usernameRef.current,
        session_token: sessionTokenRef.current,
      });

      const numericSeconds = Number(serverSeconds);
      if (!error && !isNaN(numericSeconds) && numericSeconds >= 0 && isSessionActiveRef.current && !resetPausedRef.current) {
        const { data: petRow } = await supabase
          .from("profiles")
          .select("pet_care_points, pet_pending_cents, pet_checkpoint_seconds, pet_growth_rate")
          .eq("username", usernameRef.current)
          .maybeSingle();
        if (petRow) {
          setPetCarePoints(Number(petRow.pet_care_points) || 0);
          setPetPendingCents(Number(petRow.pet_pending_cents) || 0);
          setPetCheckpointSeconds(Number(petRow.pet_checkpoint_seconds) || 0);
          setPetGrowthRate(Number(petRow.pet_growth_rate) || 0);
        }
        if (membershipStartMsRef.current != null) {
          applyServerSeconds(numericSeconds);
        } else {
          const clampedSeconds = Math.min(numericSeconds, MAX_ALLOWED_SECONDS);
          const serverMs = clampedSeconds * 1000;
          const currentLocalMs = baseMsRef.current + (Date.now() - localAnchorTimeRef.current);
          baseMsRef.current = Math.max(serverMs, currentLocalMs);
          localAnchorTimeRef.current = Date.now();
          setAccumulatedMs(baseMsRef.current);
        }
      }
    } catch (err) {
      console.error("Session heartbeat sync failed:", err);
    }
  }, [supabase, applyServerSeconds]);

  useEffect(() => {
    const onPetEconomy = (event: Event) => {
      const detail = (event as CustomEvent<PetEconomyState>).detail;
      if (!detail) return;
      setPetCarePoints(Number(detail.care_points) || 0);
      setPetPendingCents(Number(detail.pending_cents) || 0);
      setPetCheckpointSeconds(Number(detail.checkpoint_seconds) || 0);
      setPetGrowthRate(Number(detail.growth_rate) || 0);
    };
    window.addEventListener(PET_ECONOMY_EVENT, onPetEconomy);
    return () => window.removeEventListener(PET_ECONOMY_EVENT, onPetEconomy);
  }, []);

  // Realtime listener for instant admin resets on active user accounts
  useEffect(() => {
    if (!liveUsername) return;

    return subscribeProfileLive(supabase, liveUsername, (updated) => {
      // Only reload when time this page had counted gets wiped; a fresh session after a reset also writes zeros.
      const localMs = baseMsRef.current + (Date.now() - localAnchorTimeRef.current);
      if (updated && updated.accumulated_session_seconds === 0 && updated.balance_cents === 0 && !updated.active_session_id) {
        const wasCounting = localMs > 15000;
        baseMsRef.current = 0;
        localAnchorTimeRef.current = Date.now();
        setAccumulatedMs(0);
        setPendingClaimedCents(0);
        setPetCarePoints(0);
        setPetPendingCents(0);
        setPetCheckpointSeconds(0);
        setPetGrowthRate(0);
    setPetGrowthRate(0);
        if (wasCounting) window.location.reload();
        return;
      }
      // Overflow from a full wallet lowers pending_claimed_cents, which raises the pending balance.
      if (updated && updated.pending_claimed_cents !== null && updated.pending_claimed_cents !== undefined) {
        setPendingClaimedCents(Number(updated.pending_claimed_cents));
      }
      if (updated && updated.pet_care_points !== null && updated.pet_care_points !== undefined) {
        setPetCarePoints(Number(updated.pet_care_points) || 0);
      }
      if (updated && updated.pet_pending_cents !== null && updated.pet_pending_cents !== undefined) {
        setPetPendingCents(Number(updated.pet_pending_cents) || 0);
      }
      if (updated && updated.pet_checkpoint_seconds !== null && updated.pet_checkpoint_seconds !== undefined) {
        setPetCheckpointSeconds(Number(updated.pet_checkpoint_seconds) || 0);
      }
      if (updated && updated.pet_growth_rate !== null && updated.pet_growth_rate !== undefined) {
        setPetGrowthRate(Number(updated.pet_growth_rate) || 0);
      }
    });
  }, [supabase, liveUsername]);

  useEffect(() => {
    let isMounted = true;

    async function initializeSession() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        if (isMounted) clearSessionState();
        return;
      }

      const email = session.user.email || "";
      let targetUser = "";
      let approved = false;

      if (email.toLowerCase() === "admin@admin.com") {
        targetUser = "KingDavid";
        approved = true;
      } else {
        const { data: profile } = await supabase
          .from("profiles")
          .select("username, is_approved, first_name, last_name, dob, religion, city, country, employment_status, photo_url")
          .eq("user_id", session.user.id)
          .single();

        if (profile) {
          targetUser = profile.username;
          approved = true;
          if (!profile.is_approved) {
            await supabase.from("profiles").update({ is_approved: true }).eq("user_id", session.user.id);
          }
          if (profileNeedsDetails(profile)) {
            if (isMounted) {
              clearSessionState();
            }
            return;
          }
        }
      }

      if (!isMounted) return;

      if (!approved || !targetUser) {
        clearSessionState();
        return;
      }

      let currentActiveToken = sessionStorage.getItem("deezchats_active_token");
      if (!currentActiveToken) {
        currentActiveToken = `token_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        sessionStorage.setItem("deezchats_active_token", currentActiveToken);
      }

      sessionTokenRef.current = currentActiveToken;
      usernameRef.current = targetUser;
      setLiveUsername(targetUser);
      isApprovedRef.current = true;
      isSessionActiveRef.current = true;
      setClockReady(true);

      const [startRes, profileRes] = await Promise.all([
        supabase.rpc("start_session", {
          target_username: targetUser,
          session_token: currentActiveToken,
        }),
        supabase.from("profiles").select("accumulated_session_seconds, pending_claimed_cents, membership_started_at, membership_bonus_seconds, pet_care_points, pet_pending_cents, pet_checkpoint_seconds, pet_growth_rate").eq("username", targetUser).single()
      ]);

      if (!isMounted) return;

      const dbSeconds = Number(profileRes.data?.accumulated_session_seconds ?? 0);
      const rpcSeconds = Number(startRes.data ?? 0);
      const resolvedSeconds = Math.min(Math.max(isNaN(dbSeconds) ? 0 : dbSeconds, isNaN(rpcSeconds) ? 0 : rpcSeconds), MAX_ALLOWED_SECONDS);
      const startedAt = profileRes.data?.membership_started_at as string | null | undefined;
      const startedMs = startedAt ? new Date(startedAt).getTime() : NaN;
      const bonus = Number(profileRes.data?.membership_bonus_seconds ?? 0);

      // After admin reset, trust the server clock only — never keep stale local time.
      const trustServer = sessionStorage.getItem("deez-trust-server-time") === "1";
      if (trustServer) sessionStorage.removeItem("deez-trust-server-time");
      if (Number.isFinite(startedMs)) {
        membershipStartMsRef.current = startedMs;
        bonusSecondsRef.current = Number.isFinite(bonus) ? bonus : 0;
        const wall = Math.floor((Date.now() - startedMs) / 1000);
        if (resolvedSeconds > wall + bonusSecondsRef.current) bonusSecondsRef.current = resolvedSeconds - wall;
        baseMsRef.current = membershipSeconds(startedMs, bonusSecondsRef.current) * 1000;
      } else {
        membershipStartMsRef.current = null;
        const currentLocalMs = baseMsRef.current + (Date.now() - localAnchorTimeRef.current);
        baseMsRef.current = trustServer ? resolvedSeconds * 1000 : Math.max(resolvedSeconds * 1000, currentLocalMs);
      }
      localAnchorTimeRef.current = Date.now();
      resetPausedRef.current = false;
      setAccumulatedMs(Math.min(baseMsRef.current, MAX_ALLOWED_MS));

      if (profileRes.data && profileRes.data.pending_claimed_cents !== null) {
        setPendingClaimedCents(Number(profileRes.data.pending_claimed_cents));
      }
      setPetCarePoints(Number(profileRes.data?.pet_care_points) || 0);
      setPetPendingCents(Number(profileRes.data?.pet_pending_cents) || 0);
      setPetCheckpointSeconds(Number(profileRes.data?.pet_checkpoint_seconds) || 0);
      setPetGrowthRate(Number(profileRes.data?.pet_growth_rate) || 0);
    }

    initializeSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearSessionState();
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        window.setTimeout(() => {
          if (isMounted) void initializeSession();
        }, 0);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, clearSessionState]);

  // Throttle-proof wall-clock ticker: calculates true absolute elapsed time against Date.now() anchor and enforces ceiling
  useEffect(() => {
    const uiTickInterval = setInterval(() => {
      if (resetPausedRef.current) return;
      if (isApprovedRef.current && usernameRef.current) {
        const start = membershipStartMsRef.current;
        const totalCalcMs = start == null
          ? baseMsRef.current + (Date.now() - localAnchorTimeRef.current)
          : membershipSeconds(start, bonusSecondsRef.current) * 1000;
        setAccumulatedMs(Math.min(totalCalcMs, MAX_ALLOWED_MS));
      }
    }, 100);

    // Instant resync when user navigates back to the tab after background throttling
    const handleVisibilityChange = () => {
      if (!document.hidden && isApprovedRef.current && usernameRef.current) {
        sendHeartbeat();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(uiTickInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sendHeartbeat]);

  // Periodic server sync heartbeat every 30 seconds
  useEffect(() => {
    const serverHeartbeatInterval = setInterval(() => {
      if (isApprovedRef.current && usernameRef.current) {
        sendHeartbeat();
      }
    }, 30000);

    return () => clearInterval(serverHeartbeatInterval);
  }, [sendHeartbeat]);

  return (
    <SessionContext.Provider value={{ accumulatedMs, pendingBalanceCents, pendingWholeCents, pendingTenthCents, multiplier, totalDays, claimPendingBalance, addSessionDays, addSessionTime, clockReady }}>
      {children}
    </SessionContext.Provider>
  );
}