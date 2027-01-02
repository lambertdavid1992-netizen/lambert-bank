"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FitText } from "@/components/FitText";

const MAX_LENGTH = 24;

/** Editable card title while raising. */
export function PetTitleName({ name, fallback, onSave }: { name: string; fallback: string; onSave: (name: string) => Promise<string> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  const shown = name || fallback;

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.select();
    // In full screen, keep Escape for cancelling the edit where the browser allows it.
    const keyboard = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
    if (!document.fullscreenElement || !keyboard?.lock) return;
    keyboard.lock(["Escape"]).catch(() => {});
    return () => keyboard.unlock?.();
  }, [editing]);

  const close = () => {
    setDraft(null);
    setError("");
  };
  const save = async () => {
    if (draft === null || saving) return;
    const next = draft.trim();
    if (!next || next === shown) return close();
    setSaving(true);
    const problem = await onSave(next === fallback ? "" : next);
    setSaving(false);
    if (problem) setError(problem);
    else close();
  };

  return (
    <div className="pet-title-layer">
      <div className="pet-collectible-name">
        {editing ? (
          <FitText text={`${draft}MM`}>
            <form
              className="pet-title-form"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
              onBlur={(event) => {
                if (!saving && !event.currentTarget.contains(event.relatedTarget)) close();
              }}
            >
              <span className="pet-title-field" data-value={draft}>
                <input
                  ref={inputRef}
                  value={draft}
                  size={1}
                  maxLength={MAX_LENGTH}
                  aria-label="Pet name"
                  aria-invalid={error ? true : undefined}
                  title={error || undefined}
                  autoComplete="off"
                  spellCheck={false}
                  readOnly={saving}
                  onChange={(event) => {
                    setError("");
                    setDraft(event.target.value.replace(/[^a-zA-Z0-9 .]/g, "").replace(/^ +/, "").replace(/ {2,}/g, " ").slice(0, MAX_LENGTH));
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape") return;
                    event.stopPropagation();
                    close();
                  }}
                />
              </span>
              <button type="submit" disabled={saving} aria-label="Save pet name" title="Save" onMouseDown={(event) => event.preventDefault()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>
              </button>
            </form>
          </FitText>
        ) : (
          <FitText text={shown}>
            <button type="button" className="pet-title-edit" title="Change pet name" aria-label={`${shown}. Change pet name`} onClick={() => setDraft(shown)}>{shown}</button>
          </FitText>
        )}
      </div>
    </div>
  );
}