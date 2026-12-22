"use client";

import { useEffect, useRef, useState } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import {
  CALL_BLOCK_SECONDS,
  CALL_CENTS_PER_SECOND,
  CALL_MAX_SECONDS,
  formatDuration,
  type CallKind,
} from "@/lib/socialUpgrade";
import { rememberCall, settleCall } from "@/lib/callBilling";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { playRingback } from "@/lib/ringtone";
import { formatDollars } from "@/lib/money";
import { playMoneySound } from "@/lib/moneySounds";
import MoneyRise from "@/components/MoneyRise";

const turnUrls = (process.env.NEXT_PUBLIC_TURN_URLS || "").split(",").map((url) => url.trim()).filter(Boolean);

const iceServers: RTCConfiguration = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun.cloudflare.com:3478", "stun:stun.relay.metered.ca:80"] },
    ...(turnUrls.length
      ? [{ urls: turnUrls, username: process.env.NEXT_PUBLIC_TURN_USERNAME || "", credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || "" }]
      : [
          {
            urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turn:openrelay.metered.ca:443?transport=tcp"],
            username: "openrelayproject",
            credential: "openrelayproject",
          },
        ]),
  ],
};

export default function DirectCall({
  supabase,
  callId,
  callerUsername,
  calleeUsername,
  currentUsername,
  kind,
  waiting = false,
  onLive,
  onEnd,
}: {
  supabase: any;
  callId: string;
  callerUsername: string;
  calleeUsername: string;
  currentUsername: string;
  kind: CallKind;
  waiting?: boolean;
  onLive?: () => void;
  onEnd: () => void;
}) {
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState("Connecting");
  const [live, setLive] = useState(false);
  const [remoteVideo, setRemoteVideo] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [paidThrough, setPaidThrough] = useState(0);
  const [sync, setSync] = useState<{ seconds: number; at: number } | null>(null);
  const [confirmed, setConfirmed] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), 20);
    return () => window.clearInterval(timer);
  }, [live]);

  useEffect(() => {
    if (!confirmed) return;
    const timer = window.setTimeout(() => setConfirmed(0), 700);
    return () => window.clearTimeout(timer);
  }, [confirmed]);

  useEffect(() => {
    let stopped = false;
    supabase
      .from("profiles")
      .select("balance_cents")
      .ilike("username", currentUsername)
      .maybeSingle()
      .then(({ data }: { data: { balance_cents?: number } | null }) => {
        if (!stopped && data) setBalance((current) => current ?? Number(data.balance_cents) ?? 0);
      });
    return () => {
      stopped = true;
    };
  }, [currentUsername, supabase]);

  useEffect(() => {
    if (!waiting || live) return;
    return playRingback();
  }, [waiting, live]);
  const ended = useRef(false);
  const hangupRef = useRef<() => void>(() => onEnd());
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const onLiveRef = useRef(onLive);
  onLiveRef.current = onLive;
  const rate = CALL_CENTS_PER_SECOND[kind];

  useEffect(() => {
    let pc: RTCPeerConnection | null = null;
    let local: MediaStream | null = null;
    let timer: number | null = null;
    let startedAt = 0;
    let elapsed = 0;
    let paidSeconds = 0;
    let holding = false;
    let dropTimer: number | null = null;
    const channel = supabase.channel(`deezcall-${callId}`);
    const caller = currentUsername.toLowerCase() === callerUsername.toLowerCase();
    const record = () => ({ callId, caller: callerUsername, callee: calleeUsername, kind, seconds: elapsed });

    const finish = () => {
      if (ended.current) return;
      ended.current = true;
      if (timer) window.clearInterval(timer);
      if (dropTimer) window.clearTimeout(dropTimer);
      local?.getTracks().forEach((track) => track.stop());
      pc?.close();
      supabase.removeChannel(channel);
      if (elapsed > 0 || paidSeconds > 0) {
        if (caller) rememberCall(record());
        settleCall(supabase, record()).then((result) => {
          if (result.error && caller) openCreditNotice(result.error);
        });
      }
      onEndRef.current();
    };

    const hangup = () => {
      channel.send({ type: "broadcast", event: "signal", payload: { type: "hangup" } });
      finish();
    };
    hangupRef.current = hangup;

    const cutOff = () => {
      openCreditNotice("Your balance ran out, so the call ended.");
      hangup();
    };

    const payNextBlock = async () => {
      if (holding || ended.current) return;
      holding = true;
      try {
        const { data, error } = await supabase.rpc("call_hold", { p_callee: calleeUsername, p_call_id: callId });
        if (ended.current) return;
        if (error) {
          openSiteNotice("Call ended", error.message);
          hangup();
          return;
        }
        if (data?.balance != null) setBalance(Number(data.balance) + (Number(data.held) || 0));
        const paid = data?.paid_seconds != null ? Number(data.paid_seconds) : (Number(data?.blocks) || 0) * CALL_BLOCK_SECONDS;
        if (paid > paidSeconds) {
          const gainedSeconds = paid - paidSeconds;
          paidSeconds = paid;
          setPaidThrough(paid);
          playMoneySound(gainedSeconds * CALL_CENTS_PER_SECOND[kind], "debit");
          window.dispatchEvent(new CustomEvent("deez-paid"));
        }
        if (data?.limit) {
          openSiteNotice("Call ended", "Calls can last up to 1 hour. You can call again straight away.");
          hangup();
        } else if (data?.ended) finish();
        else if (!data?.ok) cutOff();
      } catch {
        // The next tick retries; the grace check below cuts the call if payment never lands.
      } finally {
        holding = false;
      }
    };

    let checking = false;
    const checkCall = async (resync: boolean) => {
      if (checking || ended.current) return;
      checking = true;
      try {
        const { data, error } = await supabase.rpc("call_status", { p_call_id: callId });
        if (ended.current || error || !data) return;
        if (data.ended) {
          finish();
          return;
        }
        if (resync && data.started) {
          const serverSeconds = Math.min(Number(data.elapsed) || 0, Number(data.paid_seconds) || 0);
          setSync({ seconds: serverSeconds, at: Date.now() });
          setConfirmed(Date.now());
        }
        if (caller) return;
        const unpaid = data.started ? Number(data.elapsed) > Number(data.paid_seconds) + 20 : elapsed >= 28;
        if (unpaid) {
          openSiteNotice("Call ended", `${atName(callerUsername)}'s payment for this call stopped, so the call was ended.`);
          hangup();
        }
      } catch {
        // Try again on the next check.
      } finally {
        checking = false;
      }
    };

    const startClock = () => {
      if (timer) return;
      startedAt = Date.now();
      setSync({ seconds: 0, at: startedAt });
      onLiveRef.current?.();
      if (caller) void payNextBlock();
      timer = window.setInterval(() => {
        elapsed = Math.floor((Date.now() - startedAt) / 1000);
        if (elapsed >= CALL_MAX_SECONDS) {
          openSiteNotice("Call ended", "Calls can last up to 1 hour. You can call again straight away.");
          hangup();
          return;
        }
        if (!caller) {
          if (elapsed >= 8 && elapsed % 10 === 8) void checkCall(elapsed % 30 === 28);
          return;
        }
        if (elapsed % 30 === 15) void checkCall(true);
        rememberCall(record());
        if (elapsed >= paidSeconds + 12) {
          cutOff();
          return;
        }
        if (elapsed >= paidSeconds) void payNextBlock();
      }, 1000);
    };

    const pendingIce: RTCIceCandidateInit[] = [];
    const queuedSignals: any[] = [];
    let mediaReady = false;
    let offering = false;

    const sendSignal = (payload: object) => {
      channel.send({ type: "broadcast", event: "signal", payload });
    };

    const showRemote = (track: MediaStreamTrack, streams: readonly MediaStream[]) => {
      const stream = streams[0] ?? new MediaStream([track]);
      if (track.kind === "video" && remoteRef.current) {
        remoteRef.current.srcObject = stream;
        remoteRef.current.play().catch(() => {});
        setRemoteVideo(!track.muted);
        track.onunmute = () => setRemoteVideo(true);
        track.onmute = () => setRemoteVideo(false);
        track.onended = () => setRemoteVideo(false);
      }
      if (track.kind === "audio" && remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    const flushIce = async () => {
      if (!pc?.remoteDescription) return;
      const waiting = pendingIce.splice(0);
      for (const candidate of waiting) {
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          // Ignore a candidate that arrived for an older description.
        }
      }
    };

    const sendOffer = async () => {
      if (!caller || !pc || !local || offering) return;
      if (pc.connectionState === "connected") return;
      if (pc.signalingState === "have-local-offer" && pc.localDescription) {
        sendSignal({ type: "offer", description: pc.localDescription });
        return;
      }
      if (pc.signalingState !== "stable") return;
      offering = true;
      try {
        const offer = await pc.createOffer();
        if (pc.signalingState !== "stable") return;
        await pc.setLocalDescription(offer);
        sendSignal({ type: "offer", description: pc.localDescription });
        setStatus("Calling");
      } finally {
        offering = false;
      }
    };

    const restartIce = async () => {
      if (!caller || !pc || offering || ended.current) return;
      offering = true;
      try {
        const offer = await pc.createOffer({ iceRestart: true });
        await pc.setLocalDescription(offer);
        sendSignal({ type: "offer", description: pc.localDescription });
      } catch {
        // The drop timer ends the call if the connection never comes back.
      } finally {
        offering = false;
      }
    };

    const onSignal = async (payload: any) => {
      if (!pc || ended.current || !payload) return;
      if (payload.type === "hangup") {
        finish();
        return;
      }
      if (payload.type === "ready") {
        await sendOffer();
        return;
      }
      if (payload.type === "offer" && !caller) {
        if (pc.connectionState === "connected" || pc.signalingState !== "stable") return;
        await pc.setRemoteDescription(payload.description);
        await flushIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ type: "answer", description: pc.localDescription });
        setStatus("Connecting");
        return;
      }
      if (payload.type === "answer" && caller && pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(payload.description);
        await flushIce();
        return;
      }
      if (payload.type === "ice" && payload.candidate) {
        if (!pc.remoteDescription) {
          pendingIce.push(payload.candidate);
          return;
        }
        try {
          await pc.addIceCandidate(payload.candidate);
        } catch {
          pendingIce.push(payload.candidate);
        }
      }
    };

    const setup = async () => {
      local = await navigator.mediaDevices.getUserMedia(
        kind === "video"
          ? { video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true }
          : { audio: { echoCancellation: true, noiseSuppression: true } }
      );
      if (ended.current) {
        local.getTracks().forEach((track) => track.stop());
        return;
      }
      if (localRef.current) {
        localRef.current.srcObject = local;
        localRef.current.play().catch(() => {});
      }
      pc = new RTCPeerConnection(iceServers);
      local.getTracks().forEach((track) => pc!.addTrack(track, local!));
      pc.ontrack = (event) => showRemote(event.track, event.streams);
      pc.onconnectionstatechange = () => {
        const state = pc?.connectionState;
        if (state === "connected") {
          if (dropTimer) window.clearTimeout(dropTimer);
          dropTimer = null;
          setStatus("Live");
          setLive(true);
          startClock();
          return;
        }
        if (state !== "disconnected" && state !== "failed") return;
        setStatus("Reconnecting");
        if (state === "failed" && caller) void restartIce();
        if (dropTimer) return;
        dropTimer = window.setTimeout(() => {
          dropTimer = null;
          if (ended.current || pc?.connectionState === "connected") return;
          openSiteNotice(
            timer ? "Call dropped" : "Call could not connect",
            timer
              ? "The connection was lost and could not be restored. Any unused prepaid time has been refunded."
              : "Your devices could not reach each other. Check both internet connections and try again."
          );
          hangup();
        }, 20000);
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) sendSignal({ type: "ice", candidate: event.candidate.toJSON() });
      };
      mediaReady = true;
      for (const payload of queuedSignals.splice(0)) {
        await onSignal(payload);
      }
      sendSignal({ type: "ready" });
      await sendOffer();
    };

    channel.on("broadcast", { event: "signal" }, ({ payload }: { payload: any }) => {
      if (!mediaReady) {
        queuedSignals.push(payload);
        return;
      }
      onSignal(payload).catch(() => {});
    });
    channel.subscribe((state: string) => {
      if (state === "SUBSCRIBED") sendSignal({ type: "ready" });
    });

    setup().catch(() => {
      openSiteNotice(
        "Call not started",
        kind === "video" ? "Allow the camera and microphone to make a video call." : "Allow the microphone to make a voice call."
      );
      hangup();
    });

    const leaving = () => {
      if (caller && (elapsed > 0 || paidSeconds > 0)) rememberCall(record());
    };
    window.addEventListener("pagehide", leaving);

    return () => {
      window.removeEventListener("pagehide", leaving);
      if (!ended.current) finish();
    };
  }, [callId, calleeUsername, callerUsername, currentUsername, kind, rate, supabase]);

  const peer = currentUsername.toLowerCase() === callerUsername.toLowerCase() ? calleeUsername : callerUsername;
  const isCaller = currentUsername.toLowerCase() === callerUsername.toLowerCase();

  const ringing = waiting && !live;
  const label = ringing ? "Calling" : status;
  const liveSeconds = sync ? Math.max(0, sync.seconds + (now - sync.at) / 1000) : 0;
  const billedSeconds = isCaller && paidThrough > 0 ? Math.min(liveSeconds, paidThrough) : liveSeconds;
  const callCents = billedSeconds * rate;
  const shownBalance = balance == null ? null : isCaller ? balance - callCents : balance + callCents;
  const money = (cents: number) => formatDollars(Math.max(0, cents) / 100, 3);
  const placeholder = (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-900">
      <div className={`flex h-28 w-28 items-center justify-center rounded-full bg-zinc-800 text-5xl font-black text-brand ${ringing ? "animate-pulse ring-4 ring-brand/40" : ""}`}>
        {peer.charAt(0).toUpperCase()}
      </div>
      {!live && <p className="text-sm font-bold text-zinc-300">{ringing ? `Calling ${atName(peer)}…` : `Connecting to ${atName(peer)}…`}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[700] bg-black text-white flex flex-col">
      {kind === "video" ? (
        <>
          <video ref={remoteRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-contain bg-zinc-900" />
          {!remoteVideo && placeholder}
          <video ref={localRef} autoPlay playsInline muted className="absolute bottom-24 right-4 z-10 h-36 w-28 rounded-xl border border-white/40 bg-zinc-800 object-cover -scale-x-100" />
        </>
      ) : (
        placeholder
      )}
      <audio ref={remoteAudioRef} autoPlay />
      <div className="relative z-10 p-4">
        <p className="text-xs font-black uppercase tracking-widest text-brand">
          {label} · {kind === "video" ? "Video call" : "Voice call"}
        </p>
        <p className="text-sm font-bold"><Handle name={peer} /></p>
        {live && (
          <div
            className={`mt-2 inline-flex max-w-full items-stretch gap-3 overflow-hidden rounded-lg px-3 py-1.5 font-mono tabular-nums backdrop-blur-sm transition-colors duration-500 ${
              confirmed ? (isCaller ? "bg-scarlet-950/80" : "bg-money-950/80") : "bg-black/60"
            }`}
          >
            <div className="min-w-0">
              <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-400">Time</p>
              <p className="whitespace-nowrap text-sm font-extrabold leading-tight text-white sm:text-base">{formatDuration(liveSeconds)}</p>
            </div>
            <div className="min-w-0 border-l border-white/20 pl-3">
              <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-400">Balance</p>
              <p className="relative font-digital whitespace-nowrap text-sm leading-tight text-white sm:text-base">{shownBalance == null ? "…" : money(shownBalance)}<MoneyRise /></p>
            </div>
            <div className="min-w-0 border-l border-white/20 pl-3">
              <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-400">{isCaller ? "Cost" : "Earned"}</p>
              <p className={`whitespace-nowrap text-sm font-extrabold leading-tight sm:text-base ${isCaller ? "text-scarlet-bright" : "text-money-bright"}`}>
                {isCaller ? "-" : "+"}
                {money(callCents)}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="relative z-10 mt-auto flex justify-center p-6">
        <button
          type="button"
          onClick={() => hangupRef.current()}
          className="rounded-full bg-scarlet px-6 py-3 text-sm font-black cursor-pointer"
        >
          {ringing ? "Cancel call" : "End call"}
        </button>
      </div>
    </div>
  );
}
