"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import Handle from "@/components/AdminBadge";
import ChatText from "@/components/ChatText";
import { HeldEmojiField } from "@/components/EmojiField";
import { EmojiText } from "@/components/Emoji";
import { postedStamp } from "@/components/ReplyChat";
import { applyComposerEmoticon, applyComposerLinks, backspaceComposerChip, graphemeCount, imagifyComposerEmojis, readComposer, renderComposer, revertComposerEmoticon } from "@/lib/composer";
import { cleanThoughtText, fitThoughtText, THOUGHT_LINES } from "@/lib/thoughtBubble";
import {
  INTEREST_CHOICES,
  PublicCard,
  emptyCard,
  loadCard,
  patchCard,
  saveCard,
} from "@/lib/socialUpgrade";

const THOUGHT_COPY = "font-mono [font-size:var(--thought-font,15px)] [line-height:var(--thought-line,17.25px)]";
const THOUGHT_BASE_WIDTH = 176;
const THOUGHT_BASE_FONT = 15;
const THOUGHT_MIN_FONT = 10;
const THOUGHT_BASE_HEIGHT = 44;
const THOUGHT_SIDE = 0.13;
const THOUGHT_TWO_SIDE = 0.05;

function thoughtClockHeight(slot: HTMLElement) {
  const clock = slot.closest(".relative")?.querySelector<HTMLElement>("button[title$='view time rank']");
  const height = clock?.getBoundingClientRect().height;
  if (height && height > 1) return Math.round(height);
  return window.matchMedia("(min-width: 640px)").matches ? 56 : 44;
}

let thoughtMaskCanvas: HTMLCanvasElement | null = null;
let thoughtMaskReady: Promise<HTMLCanvasElement> | null = null;

function loadThoughtMask() {
  if (thoughtMaskCanvas) return Promise.resolve(thoughtMaskCanvas);
  if (!thoughtMaskReady) {
    thoughtMaskReady = Promise.all(["/thought-bubble-fill.png", "/thought-bubble-outline.png"].map((src) => new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(src));
      image.src = src;
    }))).then(([fill, outline]) => {
      const canvas = document.createElement("canvas");
      canvas.width = fill.naturalWidth;
      canvas.height = fill.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("thought mask");
      context.drawImage(fill, 0, 0);
      context.drawImage(outline, 0, 0);
      thoughtMaskCanvas = canvas;
      return canvas;
    });
  }
  return thoughtMaskReady;
}

async function thoughtBubbleHit(bubble: HTMLElement, clientX: number, clientY: number) {
  const rect = bubble.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (x < 0 || y < 0 || x > 1 || y > 1) return false;
  try {
    const canvas = await loadThoughtMask();
    const context = canvas.getContext("2d");
    if (!context) return false;
    const pixelX = Math.min(canvas.width - 1, Math.max(0, Math.floor(x * canvas.width)));
    const pixelY = Math.min(canvas.height - 1, Math.max(0, Math.floor(y * canvas.height)));
    return context.getImageData(pixelX, pixelY, 1, 1).data[3] > 20;
  } catch {
    return false;
  }
}

const THOUGHT_DAY_MS = 24 * 60 * 60 * 1000;

function freshThought(story?: { text?: string; at?: string } | null) {
  const text = String(story?.text || "");
  const at = String(story?.at || "");
  const started = new Date(at).getTime();
  if (!text.trim() || !Number.isFinite(started)) return null;
  const age = Date.now() - started;
  if (age < 0 || age >= THOUGHT_DAY_MS) return null;
  return { text, at };
}

async function readSavedThought(supabase: any, username: string) {
  const card = await loadCard(supabase, username);
  return freshThought(card.stories?.[0]);
}

export function ThoughtCloud({
  children,
  fitKey = "",
  chars = 0,
  className = "",
  onActivate,
}: {
  children: React.ReactNode;
  fitKey?: string;
  chars?: number;
  className?: string;
  onActivate?: () => void;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: THOUGHT_BASE_WIDTH, height: THOUGHT_BASE_HEIGHT, font: THOUGHT_BASE_FONT, lift: 0 });

  useEffect(() => {
    void loadThoughtMask();
  }, []);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const copy = copyRef.current;
    if (!slot || !copy) return;

    const fit = () => {
      const row = slot.parentElement;
      const save = row?.querySelector<HTMLElement>("[data-thought-save]");
      const saveBeside = Boolean(save && save.getBoundingClientRect().bottom > slot.getBoundingClientRect().top && save.getBoundingClientRect().top < slot.getBoundingClientRect().bottom);
      const saveRoom = save && saveBeside ? Math.ceil(save.getBoundingClientRect().width) + 2 : 0;
      const rowStyle = row ? getComputedStyle(row) : null;
      const rowPad = rowStyle ? (parseFloat(rowStyle.paddingLeft) || 0) + (parseFloat(rowStyle.paddingRight) || 0) : 0;
      const available = Math.max(176, (row?.clientWidth || slot.clientWidth || 320) - rowPad - saveRoom);
      const maxWidth = Math.max(176, available);
      const text = copy.querySelector<HTMLElement>("[data-thought-text]");
      const bubble = copy.parentElement;
      const innerFor = (width: number, side = THOUGHT_SIDE) => Math.max(56, width * (1 - side * 2));
      const applyFont = (font: number, line = 1.35) => {
        bubble?.style.setProperty("--thought-font", `${font}px`);
        bubble?.style.setProperty("--thought-line", `${font * line}px`);
      };
      const lineCount = () => {
        if (!text) return 1;
        const range = document.createRange();
        range.selectNodeContents(text);
        const tops = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
        return Math.max(1, tops.size);
      };
      const setTextBox = () => {
        if (!text) return;
        text.style.overflowWrap = "normal";
        text.style.whiteSpace = "pre";
        text.style.width = "max-content";
        text.style.maxWidth = "none";
      };
      const naturalWidth = (font: number) => {
        applyFont(font, 1.15);
        copy.style.width = "max-content";
        copy.style.maxWidth = "none";
        copy.style.transform = "";
        setTextBox();
        return text ? Math.max(text.scrollWidth, text.getBoundingClientRect().width) : 0;
      };
      let font = THOUGHT_BASE_FONT;
      let natural = naturalWidth(font);
      let lines = lineCount();
      let side = lines > 1 || natural > innerFor(THOUGHT_BASE_WIDTH) + 1 ? THOUGHT_TWO_SIDE : THOUGHT_SIDE;
      let width = Math.min(maxWidth, Math.max(THOUGHT_BASE_WIDTH, natural / (1 - side * 2)));
      // Keep each stored line on one row. Shrink only when 36 characters cannot fit.
      while (font > THOUGHT_MIN_FONT && natural > innerFor(width, side) + 1) {
        font -= 0.5;
        natural = naturalWidth(font);
        lines = lineCount();
        side = lines > 1 || natural > innerFor(THOUGHT_BASE_WIDTH) + 1 ? THOUGHT_TWO_SIDE : THOUGHT_SIDE;
        width = Math.min(maxWidth, Math.max(THOUGHT_BASE_WIDTH, natural / (1 - side * 2)));
      }
      if (natural > innerFor(width, side) + 1) width = maxWidth;
      const tall = lines > 1;
      const height = thoughtClockHeight(slot);
      copy.style.width = "";
      copy.style.maxWidth = `${Math.round(width * (1 - side * 2))}px`;
      copy.style.transform = "";
      applyFont(font, 1.15);
      setTextBox();
      const innerHeight = Math.max(18, height * 0.62);
      while (font > THOUGHT_MIN_FONT && copy.getBoundingClientRect().height > innerHeight + 1) {
        font -= 0.5;
        applyFont(font, 1.15);
      }
      const next = {
        width: Math.round(width),
        height,
        font,
        lift: tall ? 1 : 0,
      };
      setSize((current) => (current.width === next.width && current.height === next.height && current.font === next.font && current.lift === next.lift ? current : next));
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(slot);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [fitKey, chars]);

  return (
    <div ref={slotRef} className={className}>
      <div
        ref={bubbleRef}
        role={onActivate ? "button" : undefined}
        tabIndex={onActivate ? 0 : undefined}
        title={onActivate ? "Click to write a new thought" : undefined}
        onClick={onActivate ? (event) => {
          const bubble = bubbleRef.current;
          if (!bubble) return;
          void thoughtBubbleHit(bubble, event.clientX, event.clientY).then((hit) => {
            if (hit) onActivate();
          });
        } : undefined}
        onKeyDown={onActivate ? (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onActivate();
          }
        } : undefined}
        className={`relative inline-flex items-center justify-center ${onActivate ? "cursor-pointer" : ""}`}
        style={{
          width: size.width,
          height: size.height,
          ["--thought-font" as string]: `${size.font}px`,
          ["--thought-line" as string]: `${size.font * 1.15}px`,
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundColor: "color-mix(in srgb, var(--color-brand) 18%, white)",
            WebkitMaskImage: "url(/thought-bubble-fill.png)",
            maskImage: "url(/thought-bubble-fill.png)",
            WebkitMaskSize: "100% 100%",
            maskSize: "100% 100%",
            WebkitMaskRepeat: "no-repeat",
            maskRepeat: "no-repeat",
            maskMode: "alpha",
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-brand-dark"
          style={{
            WebkitMaskImage: "url(/thought-bubble-outline.png)",
            maskImage: "url(/thought-bubble-outline.png)",
            WebkitMaskSize: "100% 100%",
            maskSize: "100% 100%",
            WebkitMaskRepeat: "no-repeat",
            maskRepeat: "no-repeat",
            maskMode: "alpha",
          }}
        />
        <div ref={copyRef} className="relative z-[1] inline-flex w-max items-center justify-center">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ThoughtBody({ text }: { text: string }) {
  const shown = fitThoughtText(text);
  return (
    <span data-thought-text="" className={`inline-block max-h-[calc(var(--thought-line,17.25px)*2)] overflow-hidden whitespace-pre text-left text-gray-800 ${THOUGHT_COPY}`}>
      <ChatText text={shown} emojiClassName="h-[1em] w-[1em]" />
    </span>
  );
}

export function ThoughtLine({
  placeholder,
  inputRef,
  onText,
  onEscape,
}: {
  placeholder: string;
  inputRef: RefObject<HTMLDivElement | null>;
  onText?: (value: string) => void;
  onEscape: () => void;
}) {
  const autoEmojiRef = useRef<{ img: HTMLElement; token: string } | null>(null);
  const lineBreakRef = useRef(false);
  const [empty, setEmpty] = useState(true);

  const readThoughtDraft = (field: HTMLElement) => {
    let text = readComposer(field).replace(/\r/g, "");
    // The extra break only holds the caret on an empty second line.
    if (text.endsWith("\n\n")) text = text.slice(0, -1);
    // A lone trailing break can be the browser placeholder. A pressed Enter is a real second line.
    if (!lineBreakRef.current && text.endsWith("\n") && !text.slice(0, -1).includes("\n")) text = text.slice(0, -1);
    const fitted = fitThoughtText(text);
    lineBreakRef.current = fitted.includes("\n");
    return fitted;
  };

  const tidyThoughtField = (field: HTMLElement, text: string, placeCaret = false) => {
    Array.from(field.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent) node.remove();
    });
    const trailingBreaks = () => {
      let count = 0;
      for (let index = field.childNodes.length - 1; index >= 0; index -= 1) {
        const node = field.childNodes[index];
        if (!(node instanceof HTMLElement) || node.tagName !== "BR") break;
        count += 1;
      }
      return count;
    };
    if (text.endsWith("\n")) {
      while (trailingBreaks() < 2) field.appendChild(document.createElement("br"));
      while (trailingBreaks() > 2) field.lastChild?.remove();
      if (!placeCaret) return;
      const caretBreak = field.childNodes[field.childNodes.length - 2];
      if (!caretBreak) return;
      const selection = window.getSelection();
      const range = document.createRange();
      range.setStartAfter(caretBreak);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    while (field.lastChild instanceof HTMLElement && field.lastChild.tagName === "BR" && trailingBreaks() > (text.includes("\n") ? 0 : 0)) {
      // A finished line should not keep a spare break that would open a third row.
      if (!text.includes("\n")) break;
      field.lastChild.remove();
    }
  };

  const draftText = (field: HTMLElement) => {
    const kept = readThoughtDraft(field);
    if (!kept && field.innerHTML) field.innerHTML = "";
    return kept;
  };

  const sync = (field: HTMLElement, fromInsert: boolean) => {
    imagifyComposerEmojis(field);
    autoEmojiRef.current = fromInsert ? applyComposerEmoticon(field) : null;
    applyComposerLinks(field);
    const fitted = readThoughtDraft(field);
    const shown = readComposer(field).replace(/\n$/, "");
    if (fitted !== shown && fitted !== readComposer(field)) {
      renderComposer(field, fitted);
      applyComposerLinks(field);
    }
    const kept = draftText(field);
    tidyThoughtField(field, kept);
    const nextEmpty = kept.replace(/\n/g, "").length === 0;
    setEmpty((current) => (current === nextEmpty ? current : nextEmpty));
    onText?.(kept);
  };

  return (
    <div
      className="relative min-h-4 min-w-0"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) inputRef.current?.focus();
      }}
    >
      <div
        ref={inputRef}
        data-thought-text=""
        contentEditable
        role="textbox"
        aria-label={placeholder}
        spellCheck={false}
        suppressContentEditableWarning
        onInput={(event) => {
          const native = event.nativeEvent as InputEvent;
          if (native.isComposing) return;
          sync(event.currentTarget, Boolean(native.inputType?.startsWith("insert")));
        }}
        onCompositionEnd={(event) => sync(event.currentTarget, true)}
        onPaste={(event) => {
          event.preventDefault();
          const field = event.currentTarget;
          const pasted = event.clipboardData.getData("text/plain").replace(/\r/g, "");
          if (!pasted) return;
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) return;
          const range = selection.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(pasted));
          range.collapse(false);
          sync(field, true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Backspace" && backspaceComposerChip(event.currentTarget)) {
            event.preventDefault();
            const next = draftText(event.currentTarget);
            setEmpty(next.replace(/\n/g, "").length === 0);
            onText?.(next);
            return;
          }
          if (event.key === "Backspace" && autoEmojiRef.current) {
            const made = autoEmojiRef.current;
            autoEmojiRef.current = null;
            if (revertComposerEmoticon(event.currentTarget, made)) {
              event.preventDefault();
              const next = draftText(event.currentTarget);
              setEmpty(next.replace(/\n/g, "").length === 0);
              onText?.(next);
              return;
            }
          }
          if (event.key === "Enter") {
            event.preventDefault();
            const field = event.currentTarget;
            const current = readThoughtDraft(field);
            if (current.split("\n").length >= THOUGHT_LINES) return;
            lineBreakRef.current = true;
            const selection = window.getSelection();
            if (!selection || !selection.rangeCount) return;
            const range = selection.getRangeAt(0);
            range.deleteContents();
            const br = document.createElement("br");
            range.insertNode(br);
            range.setStartAfter(br);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            sync(field, true);
            tidyThoughtField(field, readThoughtDraft(field), true);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onEscape();
          }
        }}
        className={`max-w-full whitespace-pre bg-transparent text-left text-gray-900 focus:outline-none ${empty ? "min-h-4 min-w-[1ch]" : ""} ${THOUGHT_COPY}`}
      />
    </div>
  );
}

export function ProfileViews({
  supabase,
  username,
  mine,
  viewer,
}: {
  supabase: any;
  username: string;
  mine: boolean;
  viewer: string;
}) {
  const [viewCount, setViewCount] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [viewers, setViewers] = useState<{ username: string; at: string }[] | null>(null);

  useEffect(() => {
    if (!username) return;
    let active = true;
    void supabase
      .from("friendships")
      .select("id", { count: "exact", head: true })
      .eq("status", "accepted")
      .or(`sender_username.eq.${username},receiver_username.eq.${username}`)
      .then(({ count }: { count: number | null }) => {
        if (active && typeof count === "number") setFriendCount(count);
      });
    return () => {
      active = false;
    };
  }, [supabase, username]);

  useEffect(() => {
    if (!username) return;
    let active = true;
    const pull = async () => {
      if (!mine && viewer) {
        const { data: auth } = await supabase.auth.getSession();
        const response = await fetch("/api/views", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${auth.session?.access_token || ""}`,
          },
          body: JSON.stringify({ username }),
        });
        const body = await response.json().catch(() => null);
        if (active && typeof body?.count === "number") setViewCount(body.count);
        return;
      }
      const response = await fetch(`/api/views?username=${encodeURIComponent(username)}`);
      const body = await response.json().catch(() => null);
      if (active && typeof body?.count === "number") setViewCount(body.count);
    };
    pull();
    return () => {
      active = false;
    };
  }, [mine, supabase, username, viewer]);

  const openViewers = async () => {
    setOpen(true);
    setViewers(null);
    const { data: auth } = await supabase.auth.getSession();
    const response = await fetch(`/api/views?username=${encodeURIComponent(username)}&list=1`, {
      headers: { Authorization: `Bearer ${auth.session?.access_token || ""}` },
    });
    const body = await response.json().catch(() => null);
    setViewers(Array.isArray(body?.viewers) ? body.viewers : []);
  };

  const tallyClass = "flex items-center gap-1 rounded-md px-1 py-0.5 text-[10px] font-bold uppercase text-gray-400";
  const eye = (
    <>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="h-3.5 w-3.5" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span className="font-mono text-gray-700">{viewCount}</span>
    </>
  );
  const friends = (
    <>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="h-3.5 w-3.5" aria-hidden="true">
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 19c.4-2.8 2.6-4.5 5.5-4.5s5.1 1.7 5.5 4.5" />
        <circle cx="17" cy="9" r="2.2" />
        <path d="M16 14.5c1.8.4 3.2 1.7 3.6 3.5" />
      </svg>
      <span className="font-mono text-gray-700">{friendCount}</span>
    </>
  );

  return (
    <>
      <div className="absolute bottom-2 right-2 flex items-center gap-1 sm:bottom-3 sm:right-3">
        {mine ? (
          <Link href="/friends" title="Your friends" aria-label="Your friends" className={`${tallyClass} cursor-pointer hover:bg-gray-100 active:bg-gray-200`}>
            {friends}
          </Link>
        ) : (
          <p title="Friends" className={tallyClass}>
            {friends}
          </p>
        )}
        {mine ? (
          <button
            type="button"
            title="Who viewed your profile"
            aria-label="Who viewed your profile"
            onClick={openViewers}
            className={`${tallyClass} cursor-pointer hover:bg-gray-100 active:bg-gray-200`}
          >
            {eye}
          </button>
        ) : (
          <p title="Profile views" className={tallyClass}>
            {eye}
          </p>
        )}
      </div>
      {open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(false)}>
          <div
            className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-black p-4 text-white">
              <h3 className="text-sm font-bold">Who viewed you</h3>
              <button type="button" onClick={() => setOpen(false)} className="cursor-pointer text-lg leading-none text-gray-400">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="max-h-[50vh] divide-y divide-gray-100 overflow-y-auto px-4">
              {viewers === null ? (
                <p className="py-6 text-center text-xs text-gray-400">Loading</p>
              ) : viewers.length === 0 ? (
                <p className="py-6 text-center text-xs text-gray-400">No one has viewed your profile yet.</p>
              ) : (
                viewers.map((row) => (
                  <div key={`${row.username}-${row.at}`} className="flex items-center justify-between gap-3 py-3 text-xs font-bold text-gray-900">
                    <Handle name={row.username} link />
                    <span className="shrink-0 font-mono text-[10px] text-gray-400">{postedStamp(row.at)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ProfileThought({
  supabase,
  username,
  mine,
}: {
  supabase: any;
  username: string;
  mine: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [draftingThought, setDraftingThought] = useState(false);
  const [draftThought, setDraftThought] = useState("");
  const [liveThought, setLiveThought] = useState<{ text: string; at: string } | null>(null);
  const [thoughtKnown, setThoughtKnown] = useState(false);
  const thoughtRef = useRef<HTMLDivElement>(null);
  const thoughtEpoch = useRef(0);
  const thoughtCleared = useRef(false);

  useEffect(() => {
    let active = true;
    setThoughtKnown(false);
    setLiveThought(null);
    async function load() {
      const next = await readSavedThought(supabase, username);
      if (!active) return;
      if (!thoughtCleared.current) setLiveThought(next);
      setThoughtKnown(true);
    }
    if (username) load();
    return () => {
      active = false;
    };
  }, [supabase, username, mine]);

  useEffect(() => {
    if (!username) return;
    thoughtCleared.current = false;
    let active = true;
    const pull = async () => {
      const epoch = thoughtEpoch.current;
      const next = await readSavedThought(supabase, username);
      if (!active || epoch !== thoughtEpoch.current) return;
      if (thoughtCleared.current) {
        setLiveThought(null);
        setThoughtKnown(true);
        return;
      }
      setLiveThought(next);
      setThoughtKnown(true);
    };
    const timer = window.setInterval(pull, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [supabase, username, mine]);

  useEffect(() => {
    if (draftingThought) thoughtRef.current?.focus();
  }, [draftingThought]);

  const publishThought = async () => {
    const typed = thoughtRef.current ? readComposer(thoughtRef.current) : "";
    const text = cleanThoughtText(typed);
    if (!text || saving) return;
    setSaving(true);
    const { data: auth } = await supabase.auth.getSession();
    const response = await fetch("/api/thought", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.session?.access_token || ""}`,
      },
      body: JSON.stringify({ username, text }),
    });
    const body = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok || !body?.thought) {
      setNote(body?.error || "Could not save that thought.");
      return;
    }
    thoughtCleared.current = false;
    thoughtEpoch.current += 1;
    setDraftingThought(false);
    setLiveThought(body.thought);
    setNote("");
  };

  const thought = liveThought;

  const startThought = async () => {
    thoughtEpoch.current += 1;
    thoughtCleared.current = true;
    setDraftThought("");
    setDraftingThought(true);
    setLiveThought(null);
    const epoch = thoughtEpoch.current;
    const { data: auth } = await supabase.auth.getSession();
    const response = await fetch("/api/thought", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.session?.access_token || ""}`,
      },
      body: JSON.stringify({ username }),
    });
    if (epoch !== thoughtEpoch.current) return;
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      thoughtCleared.current = false;
      setNote(body?.error || "Could not clear that thought.");
      const saved = await readSavedThought(supabase, username);
      if (epoch === thoughtEpoch.current) setLiveThought(saved);
      return;
    }
    setLiveThought(null);
    thoughtEpoch.current += 1;
  };

  if (!mine && !thought) return null;

  return (
    <div className="-mt-2 mb-2 flex w-full flex-col items-start gap-1 pr-12 sm:-mt-3 sm:pr-14">
      {mine && draftingThought ? (
        <div
          className="w-full"
          onBlur={(event) => {
            if (saving || event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            setDraftingThought(false);
          }}
        >
          <div className="flex w-full items-center gap-0.5">
            <ThoughtCloud className="min-w-0" fitKey={draftThought || "draft"} chars={graphemeCount(draftThought.replace(/\n/g, ""))}>
              <ThoughtLine
                inputRef={thoughtRef}
                placeholder="Add thought..."
                onText={setDraftThought}
                onEscape={() => setDraftingThought(false)}
              />
            </ThoughtCloud>
            <button
              type="button"
              data-thought-save=""
              onMouseDown={(event) => event.preventDefault()}
              onClick={publishThought}
              disabled={saving}
              title="Add thought"
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-brand text-[11px] font-black leading-none text-gray-900 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
      ) : thought && mine ? (
        <div className="w-full text-left">
          <ThoughtCloud fitKey={thought.text} chars={graphemeCount(thought.text.replace(/\n/g, ""))} onActivate={startThought}>
            <ThoughtBody text={thought.text} />
          </ThoughtCloud>
        </div>
      ) : thought ? (
        <div className="w-full text-left">
          <ThoughtCloud fitKey={thought.text} chars={graphemeCount(thought.text.replace(/\n/g, ""))}>
            <ThoughtBody text={thought.text} />
          </ThoughtCloud>
        </div>
      ) : thoughtKnown ? (
        <div className="w-full text-left">
          <ThoughtCloud fitKey="add" onActivate={startThought}>
            <span data-thought-text="" className={`whitespace-nowrap font-bold text-gray-900 ${THOUGHT_COPY}`}>Add thought...</span>
          </ThoughtCloud>
        </div>
      ) : (
        <div className="h-11 w-[176px] sm:h-14" />
      )}
      {note && <p className="text-[10px] text-gray-500">{note}</p>}
    </div>
  );
}

export default function ProfileAbout({
  supabase,
  username,
  mine,
}: {
  supabase: any;
  username: string;
  mine: boolean;
}) {
  const [card, setCard] = useState<PublicCard>(emptyCard());
  const [bio, setBio] = useState("");
  const [lookingFor, setLookingFor] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [interestClear, setInterestClear] = useState(0);
  const bioRef = useRef("");
  const lookingRef = useRef("");
  const interestRef = useRef("");

  useEffect(() => {
    let active = true;
    async function load() {
      const next = await loadCard(supabase, username);
      if (!active) return;
      setCard(next);
      bioRef.current = next.bio;
      lookingRef.current = next.lookingFor;
      setBio(next.bio);
      setLookingFor(next.lookingFor);
      setEditing(!next.bio);
    }
    if (username) load();
    return () => {
      active = false;
    };
  }, [supabase, username]);

  const persist = async (next: PublicCard, lock = false) => {
    if (lock && next.interests.length < 1) {
      setNote("Choose at least one interest before saving.");
      return;
    }
    setSaving(true);
    const error = await saveCard(supabase, username, next);
    setSaving(false);
    setNote(error || "Saved");
    if (!error) {
      setCard(next);
      if (lock) setEditing(false);
    }
  };

  const interestRevision = useRef(0);

  const toggleInterest = (interest: string) => {
    const interests = card.interests.includes(interest)
      ? card.interests.filter((item) => item !== interest)
      : [...card.interests, interest];
    const next = { ...card, interests, bio: bioRef.current, lookingFor: lookingRef.current };
    const revision = ++interestRevision.current;
    setCard(next);
    if (interests.length < 1) setNote("Choose at least one interest before saving.");
    else setNote((current) => (current === "Choose at least one interest before saving." ? "" : current));
    patchCard(supabase, username, { interests, bio: bioRef.current, lookingFor: lookingRef.current }).then((error) => {
      if (revision !== interestRevision.current) return;
      if (error) setNote(error);
      else if (interests.length >= 1) {
        setNote((current) => (current === "Choose at least one interest before saving." ? "" : current));
      }
    });
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 space-y-4">
      <h2 className="text-sm font-bold text-gray-900">About</h2>

      {mine ? (
        <div className="space-y-3">
          {editing ? (
            <>
              <HeldEmojiField text={bio} onText={(value) => { bioRef.current = value; }} placeholder="Short bio" multiline picker />
              <HeldEmojiField text={lookingFor} onText={(value) => { lookingRef.current = value; }} placeholder="What are you looking for?" />
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...INTEREST_CHOICES, ...card.interests])).map((interest) => (
                  <button
                    key={interest}
                    type="button"
                    onClick={() => toggleInterest(interest)}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
                      card.interests.includes(interest) ? "bg-brand border-brand text-gray-900" : "bg-white border-gray-200 text-gray-600"
                    }`}
                  >
                    <EmojiText text={interest} emojiClassName="h-3.5 w-3.5" links={false} />
                  </button>
                ))}
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = interestRef.current.trim();
                  if (!name) return;
                  interestRef.current = "";
                  setInterestClear((current) => current + 1);
                  if (card.interests.some((item) => item.toLowerCase() === name.toLowerCase())) return;
                  persist({ ...card, bio: bioRef.current, lookingFor: lookingRef.current, interests: [...card.interests, name] });
                }}
              >
                <HeldEmojiField key={interestClear} text="" onText={(value) => { interestRef.current = value; }} placeholder="Add your own interest..." className="min-w-0 flex-1" />
                <button type="submit" className="px-4 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-900 text-xs font-bold transition cursor-pointer">
                  Add
                </button>
              </form>
              <button
                type="button"
                disabled={saving || card.interests.length < 1}
                onClick={() => persist({ ...card, bio: bioRef.current, lookingFor: lookingRef.current }, true)}
                className="px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-gray-900 text-xs font-bold shadow-sm transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save about
              </button>
              {card.interests.length < 1 && (
                <p className="text-[11px] text-scarlet-dark">Choose at least one interest before saving.</p>
              )}
            </>
          ) : (
            <div className="space-y-2 text-xs text-gray-700">
              <p className="whitespace-pre-wrap">{card.bio ? <ChatText text={card.bio} emojiClassName="h-4 w-4" mentionTo="profile" /> : "No bio yet."}</p>
              {card.lookingFor && <p className="text-gray-500">Looking for: <ChatText text={card.lookingFor} emojiClassName="h-4 w-4" mentionTo="profile" /></p>}
              {card.interests.length > 0 && (
                <p className="text-gray-500">
                  {card.interests.map((interest, index) => (
                    <span key={`${interest}-${index}`}>
                      {index > 0 ? " · " : null}
                      <ChatText text={interest} emojiClassName="h-3.5 w-3.5" mentionTo="profile" />
                    </span>
                  ))}
                </p>
              )}
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="px-4 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-900 text-xs font-bold transition cursor-pointer"
              >
                Edit
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1 text-xs text-gray-700">
          <p className="whitespace-pre-wrap">{card.bio ? <ChatText text={card.bio} emojiClassName="h-4 w-4" mentionTo="profile" /> : "No bio yet."}</p>
          {card.lookingFor && <p className="text-gray-500">Looking for: <ChatText text={card.lookingFor} emojiClassName="h-4 w-4" mentionTo="profile" /></p>}
          {card.interests.length > 0 && (
            <p className="text-gray-500">
              {card.interests.map((interest, index) => (
                <span key={`${interest}-${index}`}>
                  {index > 0 ? " · " : null}
                  <ChatText text={interest} emojiClassName="h-3.5 w-3.5" mentionTo="profile" />
                </span>
              ))}
            </p>
          )}
        </div>
      )}
      {note && note !== "Choose at least one interest before saving." && (
        <p className="text-[10px] text-gray-500">{note}</p>
      )}
    </div>
  );
}
