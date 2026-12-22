"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Emoji } from "@/components/Emoji";
import { CHAT_EMOJIS } from "@/lib/chatEmojis";
import { applyComposerEmoticon, applyComposerLinks, backspaceComposerChip, capComposer, graphemeCount, imagifyComposerEmojis, insertComposerEmoji, readComposer, renderComposer, revertComposerEmoticon } from "@/lib/composer";

export default function EmojiField({
  value,
  onChange,
  placeholder,
  multiline = false,
  picker = false,
  max,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  picker?: boolean;
  max?: number;
  className?: string;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const autoEmojiRef = useRef<{ img: HTMLElement; token: string } | null>(null);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiBox, setEmojiBox] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field || readComposer(field) === value) return;
    renderComposer(field, value);
  }, [value]);

  useEffect(() => {
    if (!emojiOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (emojiRef.current?.contains(target) || pickerRef.current?.contains(target)) return;
      setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [emojiOpen]);

  const publish = (field: HTMLElement) => {
    if (typeof max === "number") capComposer(field, max);
    const next = multiline ? readComposer(field) : readComposer(field).replace(/\n/g, " ");
    onChange(next);
  };

  const insertEmoji = (emoji: string) => {
    const field = fieldRef.current;
    if (!field) return;
    if (typeof max === "number" && graphemeCount(readComposer(field)) >= max) return;
    field.focus();
    insertComposerEmoji(field, emoji);
    publish(field);
  };

  return (
    <div className={`flex w-full min-w-0 items-end gap-1 ${className}`}>
        <div className={`relative min-w-0 flex-1 rounded-lg border border-gray-200 bg-white ${multiline ? "min-h-[4.5rem]" : "min-h-8"} ${typeof max === "number" ? "max-h-40 overflow-y-auto" : ""}`}>
        {!value && (
          <span className="pointer-events-none absolute left-2 top-2 text-xs font-medium text-gray-400">{placeholder}</span>
        )}
        <div
          ref={fieldRef}
          contentEditable
          role="textbox"
          aria-multiline={multiline}
          aria-label={placeholder}
          spellCheck={false}
          suppressContentEditableWarning
          onInput={(event) => {
            const native = event.nativeEvent as InputEvent;
            if (native.isComposing) return;
            imagifyComposerEmojis(event.currentTarget);
            autoEmojiRef.current = native.inputType?.startsWith("insert") ? applyComposerEmoticon(event.currentTarget) : null;
            applyComposerLinks(event.currentTarget);
            publish(event.currentTarget);
          }}
          onCompositionEnd={(event) => {
            imagifyComposerEmojis(event.currentTarget);
            autoEmojiRef.current = applyComposerEmoticon(event.currentTarget);
            applyComposerLinks(event.currentTarget);
            publish(event.currentTarget);
          }}
          onPaste={(event) => {
            event.preventDefault();
            const field = event.currentTarget;
            const pasted = event.clipboardData.getData("text/plain");
            if (!pasted) return;
            const selection = window.getSelection();
            if (!selection || !selection.rangeCount) return;
            const range = selection.getRangeAt(0);
            range.deleteContents();
            range.insertNode(document.createTextNode(multiline ? pasted : pasted.replace(/\n/g, " ")));
            range.collapse(false);
            imagifyComposerEmojis(field);
            autoEmojiRef.current = applyComposerEmoticon(field);
            applyComposerLinks(field);
            publish(field);
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && backspaceComposerChip(event.currentTarget)) {
              event.preventDefault();
              publish(event.currentTarget);
              return;
            }
            if (event.key === "Backspace" && autoEmojiRef.current) {
              const made = autoEmojiRef.current;
              autoEmojiRef.current = null;
              if (revertComposerEmoticon(event.currentTarget, made)) {
                event.preventDefault();
                publish(event.currentTarget);
                return;
              }
            }
            const touchKeyboard = window.matchMedia("(pointer: coarse)").matches;
            const composing = event.nativeEvent.isComposing || event.keyCode === 229;
            if (event.key === "Enter" && !event.shiftKey && !multiline && !touchKeyboard && !composing) {
              event.preventDefault();
              event.currentTarget.closest("form")?.requestSubmit();
            }
          }}
          style={{ caretColor: "#171717" }}
          className="box-border w-full cursor-text whitespace-pre-wrap break-words bg-transparent px-2 py-2 text-xs font-medium leading-5 text-gray-900 focus:outline-none"
        />
      </div>
      {picker && (
        <button
          ref={emojiRef}
          type="button"
          title="Insert emoji"
          aria-label="Insert emoji"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            const rect = emojiRef.current?.getBoundingClientRect();
            if (rect) setEmojiBox({ left: Math.max(8, rect.right - 256), top: rect.top - 8 });
            setEmojiOpen((open) => !open);
          }}
          className="mb-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-gray-300 bg-brand text-gray-900 shadow-inner hover:bg-brand-hover"
        >
          <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" />
            <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
            <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
          </svg>
        </button>
      )}
      {emojiOpen && emojiBox &&
        createPortal(
          <div
            ref={pickerRef}
            className="fixed z-[560] grid max-h-56 w-64 grid-cols-8 gap-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-xl"
            style={{ left: emojiBox.left, top: emojiBox.top, transform: "translateY(-100%)" }}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {CHAT_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded hover:bg-gray-100"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertEmoji(emoji)}
              >
                <Emoji emoji={emoji} className="h-5 w-5" animated={false} />
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

/** Keeps each letter in this field. `text` only resets the box when it changes from outside. */
export function HeldEmojiField({
  text,
  onText,
  ...rest
}: {
  text: string;
  onText: (value: string) => void;
} & Omit<Parameters<typeof EmojiField>[0], "value" | "onChange">) {
  const [value, setValue] = useState(text);
  const seen = useRef(text);
  if (text !== seen.current) {
    seen.current = text;
    if (text !== value) setValue(text);
  }
  return (
    <EmojiField
      {...rest}
      value={value}
      onChange={(next) => {
        setValue(next);
        onText(next);
      }}
    />
  );
}
