"use client";

import { startTransition, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import Handle from "@/components/AdminBadge";
import { createClient } from "@/lib/supabase/client";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { MORE_MATCHES_HINT, PAYMENT_ID_MISSING, SEARCHING_TEXT, SEARCH_RESULT_LIMIT, moveHighlight, paymentIdPattern, paymentIdPrefix, scrollHighlightIntoView } from "@/lib/search";

type Match = { username: string; photo_url: string | null; balance_cents: number | null };

const SEARCH_DELAY_MS = 120;

const searchTerm = paymentIdPrefix;

// Payment ID box with an as-you-type member lookup that matches payment IDs from the first character.
// A name passed in from a payment ID stays as is; clearing or editing it brings the lookup back.
export default function RecipientLookup({
  value,
  onChange,
  currentUsername,
  inputRef,
}: {
  value: string;
  onChange: (username: string) => void;
  currentUsername: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [matches, setMatches] = useState<Match[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(-1);
  const [hasMore, setHasMore] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(0);
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);
  const [text, setText] = useState(value);
  const seen = useRef(value);
  if (value !== seen.current) {
    seen.current = value;
    if (value !== text) setText(value);
  }
  const publish = (next: string) => {
    setText(next);
    if (next !== value) startTransition(() => onChange(next));
  };

  const search = (text: string) => {
    window.clearTimeout(timer.current);
    const term = searchTerm(text);
    if (!term) {
      latest.current++;
      setMatches([]);
      setSearching(false);
      setOpen(false);
      return;
    }
    setSearching(true);
    setOpen(true);
    const request = ++latest.current;
    timer.current = window.setTimeout(async () => {
      let query = supabase
        .from("profiles")
        .select("username, photo_url, balance_cents")
        .ilike("username", paymentIdPattern(term))
        .order("username")
        .limit(SEARCH_RESULT_LIMIT + 1);
      if (currentUsername) query = query.neq("username", currentUsername);
      const { data } = await query;
      if (request !== latest.current) return;
      const found = (data as Match[] | null) || [];
      const rows = found.slice(0, SEARCH_RESULT_LIMIT);
      setHasMore(found.length > SEARCH_RESULT_LIMIT);
      setMatches(rows);
      setActive(rows.length ? 0 : -1);
      setSearching(false);
    }, SEARCH_DELAY_MS);
  };

  const pick = (username: string) => {
    window.clearTimeout(timer.current);
    latest.current++;
    publish(username);
    setOpen(false);
    setMatches([]);
    inputRef?.current?.setCustomValidity("");
  };

  const showList = open && (searching || matches.length > 0 || searchTerm(text) !== "");

  useLayoutEffect(() => {
    if (!showList) {
      setBox(null);
      return;
    }
    const place = () => {
      const rect = boxRef.current?.getBoundingClientRect();
      if (!rect) return;
      setBox({ left: rect.left, top: rect.bottom + 4, width: rect.width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [showList, matches.length, searching, text]);

  useEffect(() => {
    if (!showList) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (boxRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest(`[data-search-list="${listId}"]`)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showList, listId]);

  return (
    <div ref={boxRef} className="relative">
      <span className="absolute left-3 top-2 font-semibold text-gray-500">@</span>
      <input
        ref={inputRef}
        type="text"
        required
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder="Start typing a payment ID"
        value={text}
        onChange={(event) => {
          event.target.setCustomValidity("");
          const next = paymentIdPrefix(event.target.value);
          publish(next);
          search(next);
        }}
        onFocus={() => {
          if (matches.length) setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => {
            const activeEl = document.activeElement;
            if (activeEl instanceof Element && activeEl.closest(`[data-search-list="${listId}"]`)) return;
            setOpen(false);
          }, 0);
        }}
        onKeyDown={(event) => {
          if (!showList || !matches.length) return;
          const next = moveHighlight(event.key, active, matches.length);
          if (next !== null) {
            event.preventDefault();
            setActive(next);
            scrollHighlightIntoView(listId, next);
          } else if (event.key === "Enter" && active >= 0) {
            event.preventDefault();
            pick(matches[active].username);
          } else if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
          }
        }}
        className="w-full rounded border border-gray-300 py-2 pl-7 pr-8 text-sm text-black focus:border-brand focus:outline-none"
      />
      {text && (
        <button
          type="button"
          title="Clear and search again"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            publish("");
            search("");
            inputRef?.current?.focus();
          }}
          className="absolute inset-y-0 right-0 flex cursor-pointer items-center pr-2.5 text-gray-400 hover:text-gray-600"
        >
          ✕
        </button>
      )}
      {showList && box && createPortal(
        <ul
          id={listId}
          data-search-list={listId}
          role="listbox"
          style={{ left: box.left, top: box.top, width: box.width }}
          className="fixed z-[100010] max-h-52 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-xl"
        >
          {searching && !matches.length ? (
            <li className="px-3 py-2.5 text-xs text-gray-400">{SEARCHING_TEXT}</li>
          ) : !matches.length ? (
            <li className="px-3 py-2.5 text-xs text-gray-500">{PAYMENT_ID_MISSING}</li>
          ) : (
            matches.map((member, index) => (
              <li
                key={member.username}
                data-search-index={index}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(member.username)}
                className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 ${index === active ? "bg-amber-50" : "hover:bg-gray-50"}`}
              >
                <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full border-2 bg-gray-200" style={gemBorderStyle(member.balance_cents)}>
                  {member.photo_url ? (
                    <img src={member.photo_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-gray-600">
                      {member.username.charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                <span className="truncate text-xs font-bold text-gray-900"><Handle name={member.username} /></span>
              </li>
            ))
          )}
          {!searching && hasMore && <li className="px-3 py-2 text-center text-[10px] text-gray-400">{MORE_MATCHES_HINT}</li>}
        </ul>,
        document.body
      )}
    </div>
  );
}
