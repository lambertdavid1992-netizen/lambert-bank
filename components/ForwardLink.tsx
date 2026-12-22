"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Handle, { atName, isAdminUsername } from "@/components/AdminBadge";
import { armReactionClickBlock, releaseReactionClickBlock } from "@/lib/clickGuard";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { createClient } from "@/lib/supabase/client";
import { forwardLabel, type ForwardKind, type ForwardLink } from "@/lib/forwardLink";
import { loadCard, stamp } from "@/lib/socialUpgrade";
import { readTheme } from "@/lib/theme";
import { aimDebit, debitSeen, showDebit } from "@/lib/replyCharge";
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

type Match = {
  username: string;
  photo_url: string | null;
  balance_cents: number | null;
  first_name: string | null;
  last_name: string | null;
};

export function ForwardedMessage({
  kind,
  username,
  id,
  commentId,
  onOpen,
}: {
  kind: ForwardKind;
  username: string;
  id: string;
  commentId?: string;
  onOpen: (link: ForwardLink) => void;
}) {
  return (
    <div className="px-3 py-2 text-left">
      <span className="block text-[10px] font-black uppercase tracking-wider opacity-70">{forwardLabel(kind)}</span>
      <span className="mt-0.5 block text-sm font-bold">
        <Handle name={username} />
      </span>
      <button
        type="button"
        data-chat-action="1"
        onClick={(event) => {
          event.stopPropagation();
          aimDebit(event.currentTarget);
          onOpen({ kind, username, id, commentId });
        }}
        onTouchStart={(event) => event.stopPropagation()}
        className="mt-1 cursor-pointer text-xs font-bold underline decoration-2 underline-offset-2"
      >
        Open
      </button>
    </div>
  );
}

export function ForwardDialog({
  open,
  onClose,
  kind,
  itemId,
  senderUsername,
  authorUsername = "",
  commentId = "",
}: {
  open: boolean;
  onClose: () => void;
  kind: ForwardKind;
  itemId: string;
  senderUsername: string;
  authorUsername?: string;
  commentId?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState<string>("");
  const [rooms, setRooms] = useState<{ id: string; name: string }[]>([]);
  const [roomId, setRoomId] = useState("");
  const [sending, setSending] = useState(false);
  const listId = useId();
  const latest = useRef(0);
  const sendRef = useRef<HTMLButtonElement>(null);
  const own = Boolean(authorUsername) && authorUsername.trim().toLowerCase() === senderUsername.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setChosen("");
    setRoomId("");
    setMatches([]);
    setActive(-1);
    void supabase
      .from("rooms")
      .select("id, name")
      .eq("type", "public")
      .then(({ data }) => {
        const order = ["Noobs", "Commoners", "Upperclass", "Tycoons", "Elites", "Millionaires", "Sovereigns", "VIPs"];
        const rows = ((data || []) as { id: string; name: string }[]).slice().sort((a, b) => {
          const left = order.indexOf(a.name);
          const right = order.indexOf(b.name);
          return (left < 0 ? order.length : left) - (right < 0 ? order.length : right);
        });
        setRooms(rows);
      });
  }, [open, supabase]);

  useEffect(() => {
    if (!open) return;
    const filter = userSearchFilter(query);
    if (!filter) {
      latest.current++;
      setMatches([]);
      setHasMore(false);
      setSearching(false);
      setActive(-1);
      return;
    }
    setSearching(true);
    const request = ++latest.current;
    const timer = window.setTimeout(async () => {
      let requestQuery = supabase
        .from("profiles")
        .select("username, photo_url, balance_cents, first_name, last_name")
        .or(filter)
        .order("username")
        .limit(SEARCH_RESULT_LIMIT + 1);
      if (senderUsername) requestQuery = requestQuery.neq("username", senderUsername);
      const { data } = await requestQuery;
      if (request !== latest.current) return;
      const found = (data as Match[] | null) || [];
      const rows = found.slice(0, SEARCH_RESULT_LIMIT);
      setMatches(rows);
      setHasMore(found.length > SEARCH_RESULT_LIMIT);
      setActive(rows.length ? 0 : -1);
      setSearching(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query, senderUsername, supabase]);

  const send = async (recipient: string) => {
    const name = recipient.trim();
    if (!name || !senderUsername || sending) return;
    if (name.toLowerCase() === senderUsername.toLowerCase()) {
      openSiteNotice("Choose someone else", "Pick another member to receive this.");
      return;
    }
    setSending(true);
    try {
      const [mine, theirs] = await Promise.all([loadCard(supabase, senderUsername), loadCard(supabase, name)]);
      const blocked =
        mine.blocks.some((blockedName) => blockedName.toLowerCase() === name.toLowerCase()) ||
        theirs.blocks.some((blockedName) => blockedName.toLowerCase() === senderUsername.toLowerCase());
      if (blocked) {
        openSiteNotice("Messaging is blocked", `You cannot send a message to ${atName(name)}.`);
        return;
      }
      const { data, error } = await supabase.rpc("forward_post", {
        p_recipient: name,
        p_kind: kind,
        p_target: itemId,
        p_timestamp_str: stamp(),
        p_comment: commentId,
      });
      if (error) {
        if (/credit/i.test(error.message)) openCreditNotice(error.message);
        else openSiteNotice("Not forwarded", error.message || "Try again.");
        return;
      }
      const charged = Number(data?.cents) || 0;
      if (charged > 0) {
        aimDebit(sendRef.current);
        showDebit(charged);
        await debitSeen();
      }
      onClose();
      setQuery("");
      setChosen("");
      setRoomId("");
      openSiteNotice("Forwarded", `Sent to ${atName(name)}.`);
    } finally {
      setSending(false);
    }
  };

  const sendRoom = async (id: string) => {
    const room = rooms.find((item) => item.id === id);
    if (!room || !senderUsername || sending) return;
    setSending(true);
    try {
      const { data, error } = await supabase.rpc("forward_to_room", {
        p_room_id: room.id,
        p_kind: kind,
        p_target: itemId,
        p_timestamp_str: stamp(),
        p_theme: readTheme(),
        p_comment: commentId,
      });
      if (error) {
        if (/credit/i.test(error.message)) openCreditNotice(error.message);
        else openSiteNotice("Not forwarded", error.message || "Try again.");
        return;
      }
      const charged = Number(data?.cents) || 0;
      if (charged > 0) {
        aimDebit(sendRef.current);
        showDebit(charged);
        await debitSeen();
      }
      onClose();
      setQuery("");
      setChosen("");
      setRoomId("");
      openSiteNotice("Forwarded", `Posted in #${room.name}.`);
    } finally {
      setSending(false);
    }
  };

  const label = kind === "photo" ? "Forward photo" : "Forward thread";
  if (!open) return null;

  return createPortal(
          <div
            data-overlay="1"
            className="fixed inset-0 z-[540] flex items-center justify-center bg-black/50 p-4"
            onPointerDown={(event) => {
              event.stopPropagation();
              armReactionClickBlock();
            }}
            onClick={(event) => {
              event.stopPropagation();
              window.setTimeout(releaseReactionClickBlock, 0);
            }}
          >
            <div
              className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                onClose();
              }}
            >
              <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
                <h3 className="text-base">{label}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="h-1 bg-brand" />
              <div className="space-y-3 p-4">
                <p className="text-xs text-gray-600">
                  {own
                    ? "Sending your post is free, here or in a public chat. If someone opens it, they pay you $0.50 once. Opening it again does not pay again, and opening your own post does not pay you."
                    : "Sending costs $0.25, paid to the author and added to this post’s Earned. If someone opens it, they pay you $0.50 once. Opening it again does not pay again."}
                </p>
                {rooms.length > 0 && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-gray-500">Public chats</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {rooms.map((room) => (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => {
                            setRoomId(room.id);
                            setChosen("");
                            setQuery("");
                            setMatches([]);
                          }}
                          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                            roomId === room.id ? "border-brand bg-brand text-gray-900" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          #{room.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <input
                  type="text"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  role="combobox"
                  aria-expanded={Boolean(userSearchFilter(query))}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  placeholder="Name or @payment ID"
                  value={query}
                  onChange={(event) => {
                    setChosen("");
                    setRoomId("");
                    setQuery(cleanUserSearchInput(event.target.value));
                  }}
                  onKeyDown={(event) => {
                    if (!matches.length) return;
                    const next = moveHighlight(event.key, active, matches.length);
                    if (next !== null) {
                      event.preventDefault();
                      setActive(next);
                      scrollHighlightIntoView(listId, next);
                    } else if (event.key === "Enter" && active >= 0) {
                      event.preventDefault();
                      const pick = matches[active].username;
                      setChosen(pick);
                      setQuery(pick);
                      setMatches([]);
                    }
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                />
                {userSearchFilter(query) !== "" && !chosen && (
                  <div id={listId} data-search-list={listId} className="max-h-48 overflow-y-auto rounded-lg border border-gray-200">
                    {searching ? (
                      <p className="px-3 py-2 text-xs text-gray-500">{SEARCHING_TEXT}</p>
                    ) : matches.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-gray-500">{userSearchMissingText(query)}</p>
                    ) : (
                      matches.map((person, index) => (
                        <button
                          key={person.username}
                          type="button"
                          data-search-index={index}
                          onClick={() => {
                            setChosen(person.username);
                            setRoomId("");
                            setQuery(person.username);
                            setMatches([]);
                          }}
                          className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left ${
                            index === active ? "bg-amber-50" : "bg-white hover:bg-gray-50"
                          }`}
                        >
                          <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full border-2 bg-gray-200" style={gemBorderStyle(person.balance_cents)}>
                            {person.photo_url ? (
                              <img src={person.photo_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-gray-600">
                                {person.username.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-gray-900"><Handle name={person.username} /></span>
                            {!isAdminUsername(person.username) && [person.first_name, person.last_name].filter(Boolean).join(" ") ? (
                              <span className="block truncate text-[10px] font-medium text-gray-500">
                                {[person.first_name, person.last_name].filter(Boolean).join(" ")}
                              </span>
                            ) : (
                              <span className="block text-[10px] text-gray-400">Direct message</span>
                            )}
                          </span>
                        </button>
                      ))
                    )}
                    {hasMore && <p className="px-3 py-2 text-[10px] text-gray-400">{MORE_MATCHES_HINT}</p>}
                  </div>
                )}
                {chosen && (
                  <p className="text-xs font-bold text-gray-900">
                    Send to <Handle name={chosen} />
                  </p>
                )}
                {roomId && (
                  <p className="text-xs font-bold text-gray-900">
                    Post in #{rooms.find((room) => room.id === roomId)?.name}
                  </p>
                )}
                <button
                  ref={sendRef}
                  type="button"
                  disabled={(!chosen && !roomId) || sending}
                  onClick={() => void (roomId ? sendRoom(roomId) : send(chosen))}
                  className="w-full cursor-pointer rounded-lg bg-brand py-2 text-xs font-bold text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? "Sending..." : "Send"}
                </button>
              </div>
            </div>
          </div>,
    document.body
  );
}

export function useForwardTarget(
  ready: boolean,
  onThread: (id: string, commentId?: string) => void,
  onPhoto: (id: string, commentId?: string) => void
) {
  const threadRef = useRef(onThread);
  const photoRef = useRef(onPhoto);
  threadRef.current = onThread;
  photoRef.current = onPhoto;
  const handled = useRef("");
  useEffect(() => {
    if (!ready) return;
    const open = (search: string, force: boolean) => {
      const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
      const threadId = params.get("thread");
      const photoId = params.get("photo");
      const commentId = params.get("comment") || undefined;
      const key = threadId ? `thread:${threadId}:${commentId || ""}` : photoId ? `photo:${photoId}:${commentId || ""}` : "";
      if (!key || (!force && handled.current === key)) return;
      handled.current = key;
      if (threadId) threadRef.current(threadId, commentId);
      else if (photoId) photoRef.current(photoId, commentId);
    };
    const fromWindow = () => open(window.location.search, false);
    const fromClick = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail || "";
      const query = detail.includes("?") ? detail.slice(detail.indexOf("?")) : "";
      open(query, true);
    };
    fromWindow();
    window.addEventListener("popstate", fromWindow);
    window.addEventListener("deez-forward-url", fromClick);
    return () => {
      window.removeEventListener("popstate", fromWindow);
      window.removeEventListener("deez-forward-url", fromClick);
    };
  }, [ready]);
}
