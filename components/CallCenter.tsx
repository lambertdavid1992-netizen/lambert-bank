"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import DirectCall from "@/components/DirectCall";
import { openSiteNotice } from "@/components/SiteNotice";
import { playRingtone } from "@/lib/ringtone";
import { CALL_CENTS_PER_SECOND, formatCredit, parseCall, type CallKind } from "@/lib/socialUpgrade";

const RING_MS = 45000;

type ActiveCall = { id: string; caller: string; callee: string; kind: CallKind; waiting: boolean };
type IncomingCall = { id: string; caller: string; kind: CallKind };
type CallEvent = { type: "outgoing" | "accept"; id: string; peer: string; kind: CallKind };
type CallSignal = "accept" | "decline" | "missed" | "busy" | "cancel";

// One live call (ringing or connected) at a time — checked before inserting a new request.
let callInProgress = false;
export function isCallInProgress() {
  return callInProgress;
}
export function tryClaimCallSlot() {
  if (callInProgress) return false;
  callInProgress = true;
  return true;
}
export function releaseCallSlot() {
  callInProgress = false;
}

export function announceCall(detail: CallEvent) {
  window.dispatchEvent(new CustomEvent<CallEvent>("deez-call", { detail }));
}

export default function CallCenter({ supabase, currentUsername }: { supabase: any; currentUsername: string }) {
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [incoming, setIncoming] = useState<IncomingCall | null>(null);
  const [busy, setBusy] = useState(false);
  const activeRef = useRef<ActiveCall | null>(null);
  const incomingRef = useRef<IncomingCall | null>(null);
  const closedRef = useRef<Set<string>>(new Set());
  const me = currentUsername.toLowerCase();
  activeRef.current = active;
  incomingRef.current = incoming;
  callInProgress = Boolean(active || incoming);

  const signal = useCallback(
    async (to: string, id: string, status: CallSignal) => {
      const { error } = await supabase.from("messages").insert({
        sender_username: currentUsername,
        recipient_username: to,
        content: `DEEZCALL|${id}|${status}`,
        is_read: false,
        reactions: {},
      });
      if (error) {
        console.error("Call signal failed:", status, error.message);
        openSiteNotice("Call update failed", error.message);
      }
      return { error };
    },
    [currentUsername, supabase]
  );

  const showIncoming = useCallback(
    (call: IncomingCall) => {
      if (closedRef.current.has(call.id)) return;
      if (activeRef.current || (incomingRef.current && incomingRef.current.id !== call.id)) {
        closedRef.current.add(call.id);
        void signal(call.caller, call.id, "busy");
        return;
      }
      setIncoming(call);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(`Incoming ${call.kind} call`, { body: `${atName(call.caller)} is calling you`, tag: call.id });
        } catch {
          // Some mobile browsers only allow notifications from a service worker.
        }
      }
    },
    [signal]
  );

  const accept = useCallback(
    async (call: IncomingCall) => {
      if (busy) return;
      setBusy(true);
      const { error } = await signal(call.caller, call.id, "accept");
      setBusy(false);
      if (error) return;
      closedRef.current.add(call.id);
      setIncoming(null);
      setActive({ id: call.id, caller: call.caller, callee: currentUsername, kind: call.kind, waiting: false });
    },
    [busy, currentUsername, signal]
  );

  const decline = useCallback(
    (call: IncomingCall) => {
      closedRef.current.add(call.id);
      setIncoming(null);
      void signal(call.caller, call.id, "decline");
    },
    [signal]
  );

  useEffect(() => {
    const onCall = (event: Event) => {
      const detail = (event as CustomEvent<CallEvent>).detail;
      if (!detail?.id || !detail.peer) return;
      if (detail.type === "outgoing") {
        if (activeRef.current) return;
        setActive({ id: detail.id, caller: currentUsername, callee: detail.peer, kind: detail.kind, waiting: true });
        return;
      }
      if (activeRef.current) return;
      void accept({ id: detail.id, caller: detail.peer, kind: detail.kind });
    };
    window.addEventListener("deez-call", onCall);
    return () => window.removeEventListener("deez-call", onCall);
  }, [accept, currentUsername]);

  useEffect(() => {
    if (!me) return;
    let stopped = false;

    const handle = (row: { sender_username?: string; recipient_username?: string; content?: string; created_at?: string }) => {
      const call = parseCall(String(row.content || ""));
      if (!call) return;
      const sender = String(row.sender_username || "");
      const recipient = String(row.recipient_username || "");
      const toMe = recipient.toLowerCase() === me;
      const fromMe = sender.toLowerCase() === me;

      if (call.status === "request" && toMe && !fromMe) {
        showIncoming({ id: call.id, caller: sender, kind: call.kind });
        return;
      }
      if (call.status === "accept" && toMe && activeRef.current?.id === call.id) {
        setActive((current) => (current && current.id === call.id ? { ...current, waiting: false } : current));
        return;
      }
      if (call.status !== "request" && (call.status !== "accept" || fromMe)) {
        if (incomingRef.current?.id === call.id) {
          closedRef.current.add(call.id);
          setIncoming(null);
        }
        const current = activeRef.current;
        if (
          (call.status === "decline" || call.status === "busy" || call.status === "missed" || call.status === "cancel") &&
          toMe &&
          current?.id === call.id &&
          current.waiting
        ) {
          closedRef.current.add(call.id);
          setActive(null);
          if (call.status === "busy") openSiteNotice("Unanswered", `${atName(sender)} is on another call. Try again later.`);
          else if (call.status === "decline") openSiteNotice("Call rejected", `${atName(sender)} rejected your call.`);
        }
      }
    };

    const channel = supabase
      .channel(`deez-calls-${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient_username=eq.${currentUsername}` }, (payload: { new: any }) => handle(payload.new))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `sender_username=eq.${currentUsername}` }, (payload: { new: any }) => handle(payload.new))
      .subscribe();

    (async () => {
      const since = new Date(Date.now() - RING_MS).toISOString();
      const { data } = await supabase
        .from("messages")
        .select("sender_username, recipient_username, content, created_at")
        .or(`recipient_username.ilike.${currentUsername},sender_username.ilike.${currentUsername}`)
        .like("content", "DEEZCALL|%")
        .gte("created_at", since)
        .order("created_at", { ascending: true });
      if (stopped || !data) return;
      const done = new Set<string>();
      for (const row of data) {
        const call = parseCall(String(row.content || ""));
        if (call && call.status !== "request") done.add(call.id);
      }
      for (const row of data) {
        const call = parseCall(String(row.content || ""));
        if (call?.status === "request" && !done.has(call.id) && String(row.recipient_username).toLowerCase() === me) {
          showIncoming({ id: call.id, caller: row.sender_username, kind: call.kind });
        }
      }
    })();

    return () => {
      stopped = true;
      supabase.removeChannel(channel);
    };
  }, [currentUsername, me, showIncoming, supabase]);

  useEffect(() => {
    if (!incoming) return;
    const stop = playRingtone();
    const timer = window.setTimeout(() => {
      closedRef.current.add(incoming.id);
      setIncoming((current) => (current?.id === incoming.id ? null : current));
    }, RING_MS);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [incoming]);

  const waitingId = active?.waiting ? active.id : "";
  useEffect(() => {
    if (!waitingId) return;
    const timer = window.setTimeout(() => {
      const current = activeRef.current;
      if (!current || current.id !== waitingId || !current.waiting) return;
      closedRef.current.add(current.id);
      void signal(current.callee, current.id, "missed");
      setActive(null);
      openSiteNotice("Unanswered", `${atName(current.callee)} did not answer your call. Try again later.`);
    }, RING_MS);
    return () => window.clearTimeout(timer);
  }, [waitingId, signal]);

  const endActive = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    closedRef.current.add(current.id);
    // Hang up while still ringing = cancelled by caller (not an unanswered miss).
    if (current.waiting && current.caller.toLowerCase() === me) void signal(current.callee, current.id, "cancel");
    setActive((value) => (value?.id === current.id ? null : value));
  }, [me, signal]);

  return (
    <>
      {active && (
        <DirectCall
          key={active.id}
          supabase={supabase}
          callId={active.id}
          callerUsername={active.caller}
          calleeUsername={active.callee}
          currentUsername={currentUsername}
          kind={active.kind}
          waiting={active.waiting}
          onLive={() => setActive((current) => (current && current.id === active.id ? { ...current, waiting: false } : current))}
          onEnd={endActive}
        />
      )}
      {incoming && !active && (
        <div className="fixed inset-0 z-[690] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs overflow-hidden rounded-xl border border-gray-200 bg-white text-center shadow-2xl">
            <div className="flex items-center justify-center gap-1.5 bg-black px-3 py-2.5 text-sm font-bold text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-brand" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {incoming.kind === "video" ? (
                  <>
                    <rect x="3" y="6" width="12" height="12" rx="2" />
                    <path d="m15 10.5 6-3.5v10l-6-3.5" />
                  </>
                ) : (
                  <path d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" />
                )}
              </svg>
              Incoming {incoming.kind === "video" ? "video" : "voice"} call
            </div>
            <div className="space-y-2 bg-gray-50 px-4 py-5">
              <div className="mx-auto flex h-20 w-20 animate-pulse items-center justify-center rounded-full bg-black text-4xl font-black text-brand ring-4 ring-brand/50">
                {incoming.caller.charAt(0).toUpperCase()}
              </div>
              <p className="text-sm font-black text-gray-900"><Handle name={incoming.caller} /></p>
              <p className="text-[11px] text-gray-500">
                {formatCredit(CALL_CENTS_PER_SECOND[incoming.kind])} per second, paid by <Handle name={incoming.caller} />
              </p>
            </div>
            <div className="flex gap-2 border-t border-gray-200 p-3">
              <button
                type="button"
                onClick={() => decline(incoming)}
                className="w-1/2 cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white shadow transition hover:bg-scarlet-dark"
              >
                Decline
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void accept(incoming)}
                className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow transition hover:bg-brand-hover disabled:opacity-50"
              >
                Accept
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
