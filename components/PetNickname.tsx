"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { petStageFootTop } from "@/lib/petStageFit";

const MAX_LENGTH = 16;

/** A pet's own name, under its XP bar or feet. Only a pet being raised can be renamed. */
export function PetNickname({
  name,
  age = 11,
  raised = false,
  egg = false,
  noXp = false,
  onSave,
}: {
  name: string;
  age?: number;
  /** The scene is the square one used while raising. */
  raised?: boolean;
  egg?: boolean;
  noXp?: boolean;
  onSave?: (name: string) => Promise<string>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!name && !onSave) return null;

  const close = () => {
    setDraft(null);
    setError("");
  };
  const save = async () => {
    if (!onSave || draft === null || saving) return;
    const next = draft.trim();
    // The field opens blank, so saving nothing keeps the current name.
    if (!next || next === name) return close();
    setSaving(true);
    const problem = await onSave(next);
    setSaving(false);
    if (problem) setError(problem);
    else close();
  };

  return (
    <div className={`pet-nickname-layer${raised ? " is-raised" : ""}${egg || noXp ? " is-bare" : ""}`} style={{ "--foot": egg ? 358 / 512 : petStageFootTop(age) } as CSSProperties}>
      <div className="pet-nickname">
        {editing ? (
          <form
            className="pet-nickname-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
            onBlur={(event) => {
              if (!saving && !event.currentTarget.contains(event.relatedTarget)) close();
            }}
          >
            <span className="pet-nickname-field" data-value={draft}>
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
        ) : onSave ? (
          <button
            type="button"
            className={`pet-nickname-tag is-editable${name ? "" : " is-empty"}`}
            title={name ? "Change pet name" : "Name your pet"}
            aria-label={name ? `${name}. Change pet name` : "Name your pet"}
            onClick={() => setDraft("")}
          >
            <span>{name || "Name your pet"}</span>
          </button>
        ) : (
          <span className="pet-nickname-tag"><span>{name}</span></span>
        )}
      </div>
    </div>
  );
}
