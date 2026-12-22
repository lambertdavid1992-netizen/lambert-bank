"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { useRouter } from "next/navigation";
import { formatCredit, transferCredit } from "@/lib/socialUpgrade";
import GiftPicker from "@/components/GiftPicker";
import { createClient } from "@/lib/supabase/client";
import { openPayDialog } from "@/components/PaySomeone";
import { openCreditNotice } from "@/components/SiteNotice";
import { openSiteNotice } from "@/components/SiteNotice";
import { playMoneySound } from "@/lib/moneySounds";
import MoneyRise from "@/components/MoneyRise";
import { gemBorderStyle } from "@/components/ProfileRanks";
import ChatText from "@/components/ChatText";
import { typedLinkClass } from "@/lib/webLinks";
import { backspacePlainToken } from "@/lib/composer";
import { Emoji } from "@/components/Emoji";
import FastField from "@/components/FastField";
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

interface StreamChatMessage {
  id: string;
  username: string;
  message: string;
  created_at: string;
}

interface StreamRecord {
  id: string;
  host_username: string;
  title: string;
  is_active: boolean;
}

interface LobbyMember {
  username: string;
  photo_url: string | null;
  balance_cents: number | null;
  first_name: string | null;
  last_name: string | null;
}

interface Viewer {
  username: string;
  photo_url?: string;
}

function StreamSay({ showGift, onGift, onSend }: { showGift: boolean; onGift: () => void; onSend: (text: string) => boolean }) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const next = text.trim();
        if (!next || onSend(next) === false) return;
        setText("");
      }}
      className="w-full"
    >
      <div className="relative w-full flex items-center gap-2">
        {showGift && (
          <button
            type="button"
            onClick={onGift}
            title="Send a gift"
            className="shrink-0 h-10 w-10 rounded-lg bg-brand text-lg cursor-pointer"
          >
            <Emoji emoji="🎁" className="h-6 w-6" align="" />
          </button>
        )}
        <input
          type="text"
          placeholder="Say something..."
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Backspace") return;
            const cursor = event.currentTarget.selectionStart ?? 0;
            const next = backspacePlainToken(text, cursor);
            if (!next) return;
            event.preventDefault();
            const input = event.currentTarget;
            setText(next.value);
            requestAnimationFrame(() => input.setSelectionRange(next.cursor, next.cursor));
          }}
          className="w-full px-3 py-3 pr-12 text-base bg-zinc-900 border border-zinc-600 rounded-lg focus:outline-none focus:border-brand text-white font-medium placeholder:text-zinc-400"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          title="Send comment"
          className="absolute right-1.5 w-7 h-7 rounded-md flex items-center justify-center bg-brand hover:bg-brand-hover disabled:opacity-40 text-gray-900 shadow-xs transition cursor-pointer"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
          </svg>
        </button>
      </div>
    </form>
  );
}

export default function StreamingPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [currentUsername, setCurrentUsername] = useState<string>("Guest");
  const [currentUserPhoto, setCurrentUserPhoto] = useState<string | undefined>(undefined);
  const [isApproved, setIsApproved] = useState<boolean>(true);
  const [balanceCents, setBalanceCents] = useState<number>(0);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamId, setStreamId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("Connecting...");
  const [selectedStreamer, setSelectedStreamer] = useState<string | null>(null);
  const [activeStreams, setActiveStreams] = useState<StreamRecord[]>([]);
  const [viewerCount, setViewerCount] = useState<number>(0);
  const [muted, setMuted] = useState(false);
  const [facingUser, setFacingUser] = useState(true);
  const [showGifts, setShowGifts] = useState(false);
  const [giftFly, setGiftFly] = useState<{ user: string; name: string; cents: number } | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [viewersList, setViewersList] = useState<Viewer[]>([]);
  const [showViewersModal, setShowViewersModal] = useState<boolean>(false);
  const [messages, setMessages] = useState<StreamChatMessage[]>([]);
  const [lobbySearch, setLobbySearch] = useState("");
  const [lobbyResults, setLobbyResults] = useState<LobbyMember[]>([]);
  const [lobbySearching, setLobbySearching] = useState(false);
  const [lobbyHasMore, setLobbyHasMore] = useState(false);
  const [lobbyActive, setLobbyActive] = useState(0);
  const lobbyTimer = useRef<number | undefined>(undefined);
  const lobbyRequest = useRef(0);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  useEffect(() => {
    async function loadUser() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setUserId(session.user.id);
        const isAdmin = session.user.email?.toLowerCase() === "admin@admin.com";
        const { data: profile } = await supabase
          .from("profiles")
          .select("user_id, username, is_approved, photo_url, balance_cents")
          .eq("user_id", session.user.id)
          .maybeSingle();

        if (isAdmin) {
          setCurrentUsername("KingDavid");
          setIsApproved(true);
        }
        if (profile) {
          if (!isAdmin) setCurrentUsername(profile.username);
          setIsApproved(true);
          setCurrentUserPhoto(profile.photo_url || undefined);
          setBalanceCents(profile.balance_cents || 0);
          if (profile.user_id) setUserId(profile.user_id);
        } else if (isAdmin) {
          const { data: adminProfile } = await supabase
            .from("profiles")
            .select("user_id, photo_url, balance_cents")
            .eq("username", "KingDavid")
            .maybeSingle();
          setCurrentUserPhoto(adminProfile?.photo_url || undefined);
          setBalanceCents(adminProfile?.balance_cents || 0);
          if (adminProfile?.user_id) setUserId(adminProfile.user_id);
        }
      }
    }
    loadUser();
  }, [supabase]);

  const fetchActiveStreams = useCallback(async () => {
    const { data, error } = await supabase
      .from("streams")
      .select("*")
      .eq("is_active", true);

    if (!error && data) {
      const { data: pings } = await supabase
        .from("stream_messages")
        .select("message")
        .like("message", "STREAM|%|PING|%");
      const fresh = new Set<string>();
      const now = Date.now();
      pings?.forEach((row: { message: string }) => {
        const parts = row.message.split("|");
        const stamped = Date.parse(parts[3] || "");
        if (parts[1] && now - stamped < 45000) fresh.add(parts[1]);
      });
      for (const row of data) {
        const age = Date.now() - new Date(row.created_at || 0).getTime();
        if (!fresh.has(row.id) && age > 20000) {
          await supabase.from("streams").update({ is_active: false }).eq("id", row.id);
        }
      }
      const liveRows = data.filter((row) => fresh.has(row.id) || Date.now() - new Date(row.created_at || 0).getTime() < 20000);
      const uniqueStreamsMap = new Map<string, StreamRecord>();
      liveRows.forEach((s) => {
        uniqueStreamsMap.set(s.host_username, s);
      });
      const streamsList = Array.from(uniqueStreamsMap.values());
      setActiveStreams(streamsList);

      if (selectedStreamer && selectedStreamer !== currentUsername) {
        const isStillActive = streamsList.some((s) => s.host_username.toLowerCase() === selectedStreamer.toLowerCase());
        if (!isStillActive) {
          setSelectedStreamer(null);
          setStreamId(null);
        }
      }
    } else {
      setActiveStreams([]);
      if (selectedStreamer && selectedStreamer !== currentUsername) {
        setSelectedStreamer(null);
      }
    }
  }, [supabase, selectedStreamer, currentUsername]);

  useEffect(() => {
    fetchActiveStreams();
  }, [fetchActiveStreams]);

  useEffect(() => {
    const channel = supabase
      .channel("streams-lobby-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "streams" },
        () => { fetchActiveStreams(); }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchActiveStreams]);

  // Unload listener prevents abandoned live broadcasts
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isStreaming && currentUsername) {
        supabase.from("streams").update({ is_active: false }).eq("host_username", currentUsername).eq("is_active", true);
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (isStreaming && currentUsername) {
        supabase.from("streams").update({ is_active: false }).eq("host_username", currentUsername).eq("is_active", true);
      }
    };
  }, [isStreaming, currentUsername, supabase]);

  // WebRTC P2P Signaling
  useEffect(() => {
    if (!selectedStreamer || !currentUsername || currentUsername === "Guest") return;
    const isHost = selectedStreamer === currentUsername && isStreaming;

    const iceServers: RTCConfiguration = {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        {
          urls: "turn:openrelay.metered.ca:80",
          username: "openrelayproject",
          credential: "openrelayproject",
        },
        {
          urls: "turn:openrelay.metered.ca:443",
          username: "openrelayproject",
          credential: "openrelayproject",
        },
        {
          urls: "turn:openrelay.metered.ca:443?transport=tcp",
          username: "openrelayproject",
          credential: "openrelayproject",
        },
      ],
      iceCandidatePoolSize: 10,
    };

    const roomChannel = supabase.channel(`room-broadcast-${selectedStreamer}`, {
      config: { broadcast: { self: false } }
    });

    let isCleanedUp = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempts = 0;
    const MAX_RECONNECT_ATTEMPTS = 6;

    const addBufferedCandidates = async (pc: RTCPeerConnection, peerKey: string) => {
      const candidates = pendingCandidatesRef.current.get(peerKey);
      if (candidates && candidates.length > 0) {
        for (const candidate of candidates) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            console.error("Buffered ICE error:", e);
          }
        }
        pendingCandidatesRef.current.set(peerKey, []);
      }
    };

    const setupViewerConnection = async () => {
      if (isCleanedUp || isHost) return;

      const oldPc = peerConnectionsRef.current.get(selectedStreamer);
      if (oldPc) {
        oldPc.close();
        peerConnectionsRef.current.delete(selectedStreamer);
      }
      pendingCandidatesRef.current.set(selectedStreamer, []);

      const pc = new RTCPeerConnection(iceServers);
      peerConnectionsRef.current.set(selectedStreamer, pc);

      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });

      pc.onconnectionstatechange = () => {
        if (isCleanedUp) return;
        if (pc.connectionState === "connected") {
          reconnectAttempts = 0;
          setConnectionStatus("Live");
        } else if (pc.connectionState === "disconnected") {
          setConnectionStatus("Connection unstable...");
        } else if (pc.connectionState === "failed") {
          scheduleReconnect();
        }
      };

      pc.ontrack = (event) => {
        if (videoRef.current) {
          videoRef.current.srcObject = event.streams[0];
          videoRef.current.muted = false;
          videoRef.current.play().catch(console.error);
          setConnectionStatus("Live");
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          roomChannel.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: { type: "ice", sender: currentUsername, target: selectedStreamer, payload: event.candidate }
          });
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        roomChannel.send({
          type: "broadcast",
          event: "webrtc-signal",
          payload: { type: "offer", sender: currentUsername, target: selectedStreamer, payload: pc.localDescription }
        });
      } catch (err) {
        console.error("Failed to create offer:", err);
        scheduleReconnect();
      }
    };

    const scheduleReconnect = () => {
      if (isCleanedUp || isHost) return;
      if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        setConnectionStatus("Unable to connect. Tap to retry.");
        return;
      }
      reconnectAttempts += 1;
      const delay = Math.min(1000 * 2 ** (reconnectAttempts - 1), 8000);
      setConnectionStatus(`Reconnecting (${reconnectAttempts})...`);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        setupViewerConnection();
      }, delay);
    };

    roomChannel
      .on("broadcast", { event: "webrtc-signal" }, async ({ payload }) => {
        if (payload.target !== currentUsername) return;
        const { type, sender, payload: signal } = payload;

        if (isHost) {
          let pc = peerConnectionsRef.current.get(sender);
          if (type === "offer") {
            if (!pc) {
              pc = new RTCPeerConnection(iceServers);
              peerConnectionsRef.current.set(sender, pc);

              pc.onconnectionstatechange = () => {
                if (pc?.connectionState === "connected") {
                  setConnectionStatus("Live");
                }
                if (pc?.connectionState === "failed" || pc?.connectionState === "closed") {
                  pc?.close();
                  peerConnectionsRef.current.delete(sender);
                }
              };

              if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((track) => {
                  pc!.addTrack(track, localStreamRef.current!);
                });
              }

              pc.onicecandidate = (event) => {
                if (event.candidate) {
                  roomChannel.send({
                    type: "broadcast",
                    event: "webrtc-signal",
                    payload: { type: "ice", sender: currentUsername, target: sender, payload: event.candidate }
                  });
                }
              };
            }

            await pc.setRemoteDescription(new RTCSessionDescription(signal));
            await addBufferedCandidates(pc, sender);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            roomChannel.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: { type: "answer", sender: currentUsername, target: sender, payload: pc.localDescription }
            });
          } else if (type === "ice") {
            if (pc && pc.remoteDescription) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(signal));
              } catch (e) {
                console.error("Host ICE error:", e);
              }
            } else {
              const queue = pendingCandidatesRef.current.get(sender) || [];
              queue.push(signal);
              pendingCandidatesRef.current.set(sender, queue);
            }
          }
        } else {
          const pc = peerConnectionsRef.current.get(selectedStreamer);
          if (!pc) return;

          if (type === "answer") {
            if (pc.signalingState === "stable") return;
            await pc.setRemoteDescription(new RTCSessionDescription(signal));
            await addBufferedCandidates(pc, selectedStreamer);
          } else if (type === "ice") {
            if (pc.remoteDescription) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(signal));
              } catch (e) {
                console.error("Viewer ICE error:", e);
              }
            } else {
              const queue = pendingCandidatesRef.current.get(selectedStreamer) || [];
              queue.push(signal);
              pendingCandidatesRef.current.set(selectedStreamer, queue);
            }
          }
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && !isHost) {
          setConnectionStatus("Connecting to stream...");
          await setupViewerConnection();
        }
      });

    return () => {
      isCleanedUp = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
      pendingCandidatesRef.current.clear();
      supabase.removeChannel(roomChannel);
    };
  }, [selectedStreamer, currentUsername, isStreaming, supabase]);

  const closeUserActiveStreams = async (username: string) => {
    await supabase
      .from("streams")
      .update({ is_active: false })
      .eq("host_username", username)
      .eq("is_active", true);
  };

  const exitFullScreen = () => {
    const doc = document as any;
    if (doc.exitFullscreen && document.fullscreenElement) {
      doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
      doc.webkitExitFullscreen();
    }
  };

  const toggleLive = async () => {
    if (!isStreaming) {
      try {
        await closeUserActiveStreams(currentUsername);
        setMessages([]);

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });

        stream.getVideoTracks()[0].onended = () => {
          handleExitStream();
        };

        localStreamRef.current = stream;
        setIsStreaming(true);
        setSelectedStreamer(currentUsername);
        setConnectionStatus("Live");

        setTimeout(async () => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.muted = true;
            try {
              await videoRef.current.play();
            } catch (err) {
              console.error("Local play error:", err);
            }
          }
        }, 100);

        const { data, error } = await supabase
          .from("streams")
          .insert({
            host_username: currentUsername,
            title: `${currentUsername}'s Live Broadcast`,
            is_active: true,
          })
          .select()
          .single();

        if (!error && data) {
          setStreamId(data.id);
        }
      } catch (err) {
        console.error("Media access failed:", err);
        openSiteNotice("Camera needed", "Camera and microphone permission required to stream.");
      }
    } else {
      handleExitStream();
    }
    fetchActiveStreams();
  };

  const handleExitStream = async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const wasHost = isStreaming;
    setIsStreaming(false);

    if (wasHost && streamId) {
      await supabase
        .from("streams")
        .update({ is_active: false })
        .eq("id", streamId);
    }
    if (wasHost) await closeUserActiveStreams(currentUsername);
    setStreamId(null);

    exitFullScreen();
    setSelectedStreamer(null);
    fetchActiveStreams();
  };

  useEffect(() => {
    if (isStreaming && selectedStreamer === currentUsername && videoRef.current && localStreamRef.current) {
      videoRef.current.srcObject = localStreamRef.current;
      videoRef.current.muted = true;
      videoRef.current.play().catch(() => {});
    }
  }, [selectedStreamer, isStreaming, currentUsername]);

  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const fetchStreamMessages = useCallback(async () => {
    if (!streamId) {
      setMessages([]);
      return;
    }
    const { data, error } = await supabase
      .from("stream_messages")
      .select("*")
      .like("message", `STREAM|${streamId}|%`)
      .order("created_at", { ascending: true })
      .limit(80);

    if (!error && data) {
      setMessages(data.filter((row) => !String(row.message).includes("|PING|")));
    }
  }, [supabase, streamId]);

  useEffect(() => {
    if (selectedStreamer) {
      fetchStreamMessages();
    }
  }, [selectedStreamer, fetchStreamMessages]);

  useEffect(() => {
    const channel = supabase
      .channel("live-stream-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "stream_messages" },
        async (payload) => {
          const newMsg = payload.new as StreamChatMessage;
          if (!streamId || !String(newMsg.message).startsWith(`STREAM|${streamId}|`) || String(newMsg.message).includes("|PING|")) return;
          setMessages((prev) => (prev.some((row) => row.id === newMsg.id) ? prev : [...prev, newMsg]));
          const giftParts = String(newMsg.message).split("|");
          if (giftParts[2] === "GIFT") {
            const giftCents = Number(giftParts[4]) || 0;
            setGiftFly({ user: newMsg.username, name: giftParts[5] || "Gift", cents: giftCents });
            window.setTimeout(() => setGiftFly(null), 2800);
            if (selectedStreamer === currentUsername) {
              const { data: hostProfile } = await supabase.from("profiles").select("balance_cents").eq("username", currentUsername).maybeSingle();
              if (hostProfile) setBalanceCents(hostProfile.balance_cents || 0);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, streamId, selectedStreamer, currentUsername]);

  useEffect(() => {
    if (!currentUsername || currentUsername === "Guest" || !selectedStreamer) return;

    const channel = supabase.channel(`stream-room-${selectedStreamer}`, {
      config: { presence: { key: currentUsername } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        const activeViewers: Viewer[] = [];
        Object.values(state).forEach((presences: any) => {
          presences.forEach((p: any) => {
            if (p.username && p.username !== selectedStreamer) {
              activeViewers.push({ username: p.username, photo_url: p.photo_url });
            }
          });
        });
        setViewersList(activeViewers);
        setViewerCount(activeViewers.length);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            username: currentUsername,
            photo_url: currentUserPhoto,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUsername, currentUserPhoto, selectedStreamer, supabase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendChat = (text: string) => {
    if (!text.trim() || !currentUsername) return false;
    if (!streamId) {
      openSiteNotice("Live", "Open a live broadcast before sending a comment.");
      return false;
    }
    void supabase.from("stream_messages").insert({
      username: currentUsername,
      message: `STREAM|${streamId}|CHAT|${text}`,
    }).then(({ error }) => {
      if (error) openSiteNotice("Something went wrong", error.message);
    });
    return true;
  };

  const handleDonate = async (gift: { id: string; name: string; cents: number }) => {
    if (!currentUsername || currentUsername === "Guest" || !selectedStreamer || !streamId || !userId) return;
    if (selectedStreamer === currentUsername) return;
    if (gift.cents > balanceCents) {
      openCreditNotice("Not enough credit in your balance.");
      return;
    }
    const transferError = await transferCredit(supabase, userId, currentUsername, selectedStreamer, gift.cents);
    if (transferError) {
      openCreditNotice(transferError);
      return;
    }
    playMoneySound(gift.cents, "debit");
    window.dispatchEvent(new CustomEvent("deez-paid"));
    setBalanceCents((prev) => Math.max(0, prev - gift.cents));
    await supabase.from("stream_messages").insert({
      username: currentUsername,
      message: `STREAM|${streamId}|GIFT|${gift.id}|${gift.cents}|${gift.name}`,
    });
    setGiftFly({ user: currentUsername, name: gift.name, cents: gift.cents });
    window.setTimeout(() => setGiftFly(null), 2800);
    setShowGifts(false);
  };

  useEffect(() => {
    if (!isStreaming || !streamId || !currentUsername) return;
    const beat = async () => {
      const stamp = new Date().toISOString();
      const prefix = `STREAM|${streamId}|PING|`;
      const { data } = await supabase.from("stream_messages").select("id").like("message", `${prefix}%`).limit(1);
      if (data && data[0]) {
        await supabase.from("stream_messages").update({ message: `${prefix}${stamp}` }).eq("id", data[0].id);
      } else {
        await supabase.from("stream_messages").insert({ username: currentUsername, message: `${prefix}${stamp}` });
      }
    };
    beat();
    const timer = window.setInterval(beat, 15000);
    return () => window.clearInterval(timer);
  }, [isStreaming, streamId, currentUsername, supabase]);

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  };

  const flipCamera = async () => {
    if (!localStreamRef.current) return;
    const nextFacing = !facingUser;
    const nextStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: nextFacing ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: true,
    });
    const nextVideo = nextStream.getVideoTracks()[0];
    peerConnectionsRef.current.forEach((pc) => {
      const sender = pc.getSenders().find((item) => item.track?.kind === "video");
      if (sender && nextVideo) sender.replaceTrack(nextVideo);
    });
    const oldVideo = localStreamRef.current.getVideoTracks()[0];
    if (oldVideo) {
      localStreamRef.current.removeTrack(oldVideo);
      oldVideo.stop();
    }
    if (nextVideo) localStreamRef.current.addTrack(nextVideo);
    nextStream.getAudioTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = localStreamRef.current;
    setFacingUser(nextFacing);
  };

  const liveByHost = new Map(activeStreams.map((stream) => [stream.host_username.toLowerCase(), stream]));
  const lobbyFilter = userSearchFilter(lobbySearch);
  const lobbyIsAdmin = currentUsername.toLowerCase() === "kingdavid";

  const searchLobby = (typed: string) => {
    const query = cleanUserSearchInput(typed);
    setLobbySearch(query);
    setLobbyActive(0);
    window.clearTimeout(lobbyTimer.current);
    const filter = userSearchFilter(query);
    const request = ++lobbyRequest.current;
    if (!filter) {
      setLobbyResults([]);
      setLobbyHasMore(false);
      setLobbySearching(false);
      return;
    }
    setLobbySearching(true);
    lobbyTimer.current = window.setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("username, photo_url, balance_cents, first_name, last_name")
        .or(filter)
        .order("username")
        .limit(SEARCH_RESULT_LIMIT + 1);
      if (request !== lobbyRequest.current) return;
      const found = (data as LobbyMember[] | null) || [];
      setLobbyResults(found.slice(0, SEARCH_RESULT_LIMIT));
      setLobbyHasMore(found.length > SEARCH_RESULT_LIMIT);
      setLobbySearching(false);
    }, 120);
  };

  const lobbyList = [...lobbyResults].sort(
    (a, b) => Number(!liveByHost.has(a.username.toLowerCase())) - Number(!liveByHost.has(b.username.toLowerCase()))
  );

  const openLobbyMember = (member: LobbyMember) => {
    const stream = liveByHost.get(member.username.toLowerCase());
    if (stream) {
      setStreamId(stream.id);
      setSelectedStreamer(stream.host_username);
    } else {
      router.push(`/user/${member.username}`);
    }
  };

  if (!selectedStreamer) {
    return (
      <div className="max-w-4xl mx-auto space-y-4 px-2">
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-gray-900">Live Broadcast Lobby</h1>
            <p className="text-xs text-gray-500">Select an active stream below to join and watch live.</p>
          </div>
          <div className="relative w-full sm:w-64">
            <FastField
              type="text"
              value={lobbySearch}
              clean={cleanUserSearchInput}
              onValue={searchLobby}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  searchLobby("");
                  return;
                }
                if (lobbySearching) return;
                const next = moveHighlight(e.key, lobbyActive, lobbyList.length);
                if (next !== null) {
                  e.preventDefault();
                  setLobbyActive(next);
                  scrollHighlightIntoView("streams", next);
                } else if (e.key === "Enter" && lobbyList[lobbyActive]) {
                  e.preventDefault();
                  openLobbyMember(lobbyList[lobbyActive]);
                }
              }}
              placeholder="Search users..."
              autoComplete="off"
              spellCheck={false}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-brand font-medium bg-gray-50/50"
            />
            {lobbyFilter && (
              <div data-search-list="streams" className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-64 overflow-y-auto">
                {lobbySearching && lobbyList.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-gray-400">{SEARCHING_TEXT}</p>
                ) : lobbyList.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-gray-500">{userSearchMissingText(lobbySearch)}</p>
                ) : (
                  lobbyList.map((member, index) => {
                    const live = liveByHost.has(member.username.toLowerCase());
                    return (
                      <div
                        key={member.username}
                        data-search-index={index}
                        onMouseEnter={() => setLobbyActive(index)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${index === lobbyActive ? "bg-amber-50" : "hover:bg-gray-50"}`}
                      >
                        <button type="button" onClick={() => router.push(`/user/${member.username}`)} className="flex min-w-0 items-center gap-2 text-left cursor-pointer">
                          <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full border-2 bg-gray-200" style={gemBorderStyle(member.balance_cents)}>
                            {member.photo_url ? (
                              <img src={member.photo_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-gray-600">{member.username.charAt(0).toUpperCase()}</span>
                            )}
                          </span>
                          <span className="truncate font-bold hover:underline">
                            {lobbyIsAdmin ? `${member.first_name || ""} ${member.last_name || ""}`.trim() || `${atName(member.username)}` : <Handle name={member.username} />}
                          </span>
                        </button>
                        {live ? (
                          <button
                            type="button"
                            onClick={() => openLobbyMember(member)}
                            className="shrink-0 flex items-center gap-1 px-2.5 py-1 bg-scarlet text-white rounded text-[10px] font-bold uppercase cursor-pointer hover:bg-scarlet-dark transition shadow-xs"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-white" />
                            Watch
                          </button>
                        ) : (
                          <span className="shrink-0 text-[10px] font-bold uppercase text-gray-400">Offline</span>
                        )}
                      </div>
                    );
                  })
                )}
                {!lobbySearching && lobbyHasMore && (
                  <p className="px-3 py-2 text-center text-[10px] text-gray-400">{MORE_MATCHES_HINT}</p>
                )}
              </div>
            )}
          </div>
          {isApproved ? (
            <button
              onClick={toggleLive}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow-sm transition cursor-pointer flex items-center gap-2"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-scarlet ring-2 ring-white animate-ping" />
              Go Live Now
            </button>
          ) : (
            <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg font-medium">
              <Emoji emoji="🔒" className="mr-1 inline-block h-3.5 w-3.5" align="" /> Live broadcasting restricted to approved members
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {activeStreams.length === 0 ? (
            <div className="col-span-full py-16 text-center text-xs text-gray-400 bg-white rounded-xl border border-gray-200">
              No active live streams right now. Check back soon!
            </div>
          ) : (
            activeStreams.map((stream) => (
              <div
                key={stream.id}
                onClick={() => {
                  setStreamId(stream.id);
                  setSelectedStreamer(stream.host_username);
                }}
                className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm hover:border-brand hover:shadow-md transition cursor-pointer flex flex-col items-center text-center group"
              >
                <div className="relative w-16 h-16 rounded-full bg-gray-900 text-white font-black flex items-center justify-center text-xl border-2 border-amber-400 mb-3 shadow-sm group-hover:scale-105 transition">
                  {stream.host_username.charAt(0).toUpperCase()}
                  <div className="absolute bottom-0 inset-x-0 bg-scarlet text-white text-[8px] font-black uppercase tracking-widest py-0.5">
                    LIVE
                  </div>
                </div>
                <h3 className="text-xs font-bold text-gray-900 group-hover:text-brand-dark transition">
                  <Handle name={stream.host_username} />
                </h3>
                <p className="text-[10px] text-gray-400 mt-0.5">{stream.title}</p>
                <button
                  type="button"
                  className="mt-3 w-full py-2 rounded-lg text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow-xs transition cursor-pointer uppercase tracking-wider"
                >
                  WATCH LIVE
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[99999] bg-black flex h-dvh max-h-dvh w-screen flex-col overflow-hidden">
      <div className="relative min-h-0 flex-1 bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={selectedStreamer === currentUsername}
          className={`absolute inset-0 h-full w-full bg-black object-contain ${selectedStreamer === currentUsername && facingUser ? "-scale-x-100" : ""}`}
        />

        {giftFly && (
          <div className="absolute left-4 top-28 z-40 animate-pulse bg-black/70 border border-brand text-white rounded-2xl px-4 py-3 shadow-2xl">
            <p className="text-[10px] uppercase tracking-widest text-brand font-black">Gift</p>
            <p className="text-sm font-black"><Handle name={giftFly.user} /> sent {giftFly.name}</p>
            <p className="text-xs font-mono text-white">{formatCredit(giftFly.cents)}</p>
          </div>
        )}

        <div className="absolute top-16 left-4 z-30">
          <span className="bg-black/50 backdrop-blur-md text-white text-[10px] px-2.5 py-1 rounded-full font-mono uppercase tracking-wider border border-white/10">
            {connectionStatus}
          </span>
        </div>

        <div className="absolute top-4 left-4 flex items-center gap-1.5 z-30">
          {isApproved ? (
            <button
              type="button"
              onClick={toggleLive}
              title={isStreaming ? "Click to stop streaming" : "Click to go live"}
              className={`flex items-center gap-1.5 backdrop-blur-md px-3 py-1.5 rounded-full border transition cursor-pointer shadow-md ${
                isStreaming
                  ? "bg-black/90 border-scarlet text-white font-bold"
                  : "bg-black/60 border-zinc-700 text-zinc-300 hover:text-white"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isStreaming ? "bg-scarlet" : "bg-zinc-500"}`} />
              <span className="text-[9px] font-black uppercase tracking-widest">
                {isStreaming ? "LIVE" : "GO LIVE"}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setShowViewersModal(true)}
            title="Click to view current live viewers"
            className="flex items-center gap-1 bg-black/60 hover:bg-black/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-zinc-800 text-[10px] font-mono text-zinc-300 transition cursor-pointer shadow-md"
          >
            <Emoji emoji="👁️" className="h-3.5 w-3.5" align="" /> {viewerCount} ▾
          </button>
        </div>

        {isStreaming && selectedStreamer === currentUsername && (
          <div className="absolute top-16 right-4 z-30 flex items-center gap-1.5">
            <button type="button" onClick={toggleMute} className="px-2.5 py-1 rounded-full bg-black/70 border border-zinc-700 text-[10px] font-bold text-white cursor-pointer">
              {muted ? "Unmute" : "Mute"}
            </button>
            <button type="button" onClick={flipCamera} className="px-2.5 py-1 rounded-full bg-black/70 border border-zinc-700 text-[10px] font-bold text-white cursor-pointer">
              Flip
            </button>
            <button type="button" onClick={handleExitStream} className="px-2.5 py-1 rounded-full bg-scarlet text-[10px] font-bold text-white cursor-pointer">
              End
            </button>
          </div>
        )}

        <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
          <div className="flex items-center gap-1 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full border border-zinc-800 shadow-md">
            <span className="relative font-digital text-[10px] text-brand">{formatCredit(balanceCents)}<MoneyRise /></span>
          </div>
          <div className="flex items-center gap-1 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full border border-zinc-800 shadow-md">
            <span className="text-[10px] font-bold text-white font-mono"><Handle name={selectedStreamer} /></span>
          </div>

          <button
            type="button"
            onClick={handleExitStream}
            title="Exit stream"
            className="w-7 h-7 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-white flex items-center justify-center text-xs font-bold shadow-xl transition cursor-pointer border border-zinc-600"
          >
            ✕
          </button>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-t from-black/80 to-transparent" />
      </div>

      <div className="relative z-40 shrink-0 bg-zinc-950 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="overflow-y-auto space-y-1.5 mb-2 max-h-32 pr-1 text-xs [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-zinc-600 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent">
            {messages.length === 0 ? (
              <div className="text-center text-[10px] text-zinc-400 py-1">No comments yet. Say something!</div>
            ) : (
              messages.map((m) => {
                const parts = String(m.message).split("|");
                const isGift = parts[0] === "STREAM" && parts[2] === "GIFT";
                const giftLabel = isGift ? `sent ${parts[5] || "a gift"} · ${formatCredit(Number(parts[4]) || 0)}` : "";
                return (
                  <div key={m.id} className={`min-w-0 max-w-full break-words [overflow-wrap:anywhere] leading-tight px-2.5 py-1 rounded-md shadow-xs ${isGift ? "bg-brand text-gray-900" : "bg-black/60 border border-zinc-700/60"}`}>
                    <button type="button" onClick={() => openPayDialog(m.username)} className={`font-bold mr-1.5 cursor-pointer hover:underline ${isGift ? "text-gray-900" : "text-brand"}`}><Handle name={m.username} /></button>
                    <span className={`text-[11px] ${isGift ? "text-gray-900 font-bold" : "text-white"}`}>{isGift ? giftLabel : <ChatText text={parts[0] === "STREAM" ? parts.slice(3).join("|") : m.message} emojiClassName="h-4 w-4" linkClassName={typedLinkClass} />}</span>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <StreamSay
            showGift={selectedStreamer !== currentUsername}
            onGift={() => setShowGifts(true)}
            onSend={handleSendChat}
          />
        </div>

      {/* VIEWERS MODAL */}
      {showViewersModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[100]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-money animate-pulse" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">Current Live Viewers ({viewersList.length})</h3>
              </div>
              <button onClick={() => setShowViewersModal(false)} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-4 max-h-[60vh] overflow-y-auto divide-y divide-gray-100">
              {viewersList.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400">No active viewers online.</div>
              ) : (
                viewersList.map((viewer, idx) => (
                  <div key={`${viewer.username}-${idx}`} className="py-3 flex items-center justify-between">
                    <button type="button" onClick={() => openPayDialog(viewer.username)} className="cursor-pointer text-xs font-bold text-gray-900 hover:underline"><Handle name={viewer.username} /></button>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 bg-gray-50 border-t border-gray-200 text-center">
              <button onClick={() => setShowViewersModal(false)} className="w-full py-2.5 rounded-lg text-xs font-bold bg-brand text-gray-900 cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}

      {showGifts && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <GiftPicker
            className="relative w-full max-w-lg rounded-b-none sm:rounded-b-xl"
            note={`Your balance ${formatCredit(balanceCents)} · gifts go to ${atName(selectedStreamer)}`}
            onPick={(gift) => handleDonate(gift)}
            onClose={() => setShowGifts(false)}
          />
        </div>
      )}
    </div>
  );
}