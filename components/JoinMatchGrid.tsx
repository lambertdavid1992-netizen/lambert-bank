"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Challenge = {
  token: string;
  target: string;
  tiles: string[];
};

export default function JoinMatchGrid({
  onPassed,
}: {
  onPassed: (pass: string) => void;
}) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [passed, setPassed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const passedRef = useRef(onPassed);
  passedRef.current = onPassed;

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    setPicked([]);
    setPassed(false);
    passedRef.current("");
    try {
      const response = await fetch("/api/join-match", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data?.token || !Array.isArray(data?.tiles)) {
        setChallenge(null);
        setError(data?.error || "The match grid could not load.");
        return;
      }
      setChallenge({ token: data.token, target: data.target, tiles: data.tiles });
    } catch {
      setChallenge(null);
      setError("The match grid could not load.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (index: number) => {
    if (passed || busy) return;
    setPicked((current) => (current.includes(index) ? current.filter((value) => value !== index) : [...current, index]));
  };

  const check = async () => {
    if (!challenge || busy || passed) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/join-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: challenge.token, picks: picked }),
      });
      const data = await response.json();
      if (!response.ok || !data?.ok || !data?.pass) {
        const message = data?.error || "Those tiles do not match. Try a new grid.";
        await load();
        setError(message);
        return;
      }
      setPassed(true);
      passedRef.current(data.pass);
    } catch {
      setError("The match grid could not be checked.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded border border-zinc-700 bg-zinc-900 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase text-gray-300">Match grid</p>
          <p className="mt-1 text-xs text-zinc-300">This is a security check. Look at the sample tile, then click every tile in the grid that has the same shape and the same colour. Leave every other tile unselected, then press Check matches.</p>
        </div>
        {challenge && (
          <img src={challenge.target} alt="Tile to match" className="h-14 w-14 rounded border border-brand" />
        )}
      </div>

      {challenge && (
        <div className="grid grid-cols-3 gap-2">
          {challenge.tiles.map((tile, index) => {
            const on = picked.includes(index);
            return (
              <button
                key={`${challenge.token}-${index}`}
                type="button"
                aria-pressed={on}
                aria-label={`Tile ${index + 1}`}
                disabled={passed || busy}
                onClick={() => toggle(index)}
                className={`overflow-hidden rounded border ${on ? "border-brand ring-2 ring-brand" : "border-zinc-600"} ${passed ? "opacity-70" : "cursor-pointer"}`}
              >
                <img src={tile} alt="" className="block h-full w-full" />
              </button>
            );
          })}
        </div>
      )}

      {error && <p className="text-[10px] font-bold text-scarlet-bright">{error}</p>}
      {passed && <p className="text-[10px] font-bold text-brand">Matched. You can create the account.</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || passed || picked.length === 0}
          onClick={() => void check()}
          className="flex-1 rounded-lg bg-brand py-2 text-[11px] font-bold uppercase tracking-wider text-gray-900 disabled:opacity-50"
        >
          Check matches
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className="rounded-lg border border-zinc-600 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-200 disabled:opacity-50"
        >
          New grid
        </button>
      </div>
    </div>
  );
}
