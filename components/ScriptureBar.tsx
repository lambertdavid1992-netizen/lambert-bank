"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { SCRIPTURES, dailyScriptureIndexes } from "@/lib/scripture";
import { formatMoney } from "@/lib/money";
import { stamp } from "@/lib/socialUpgrade";
import { openSiteNotice } from "@/components/SiteNotice";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

type Rise = { id: number; text: string; left: number; top: number };

export default function ScriptureBar() {
  const [order, setOrder] = useState<number[]>([0]);
  const [cursor, setCursor] = useState(0);
  const [claimed, setClaimed] = useState<Set<number>>(new Set());
  const [claimsReady, setClaimsReady] = useState(false);
  const [dayFull, setDayFull] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rise, setRise] = useState<Rise | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const supabase = useRef(createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  )).current;

  useEffect(() => {
    setOrder(dailyScriptureIndexes());
    setCursor(0);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !alive) return;
      const { data } = await supabase.rpc("scripture_claims_today");
      if (!alive || !Array.isArray(data)) return;
      const next = new Set(data.map((index: number) => Number(index)));
      setClaimed(next);
      setDayFull(next.size >= 50);
      setClaimsReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [supabase]);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  useEffect(() => {
    if (claimed.size >= 50) setDayFull(true);
  }, [claimed]);

  const passageIndex = order[cursor] ?? 0;
  const passage = SCRIPTURES[passageIndex];
  const alreadyClaimed = claimed.has(passageIndex);
  const cannotClaim = claimsReady && (alreadyClaimed || dayFull || claimed.size >= 50);
  const claimMark = !claimsReady
    ? ""
    : cannotClaim
      ? "outline outline-1 -outline-offset-1 outline-money-200"
      : "outline outline-1 -outline-offset-1 outline-scarlet-200";
  const seconds = Math.max(24, Math.round((passage.text.length + passage.cite.length) / 6));

  const copyPassage = async () => {
    const index = passageIndex;
    const verse = SCRIPTURES[index];
    if (!(await copyText(`"${verse.text}" ${verse.cite}`))) return;
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data, error } = await supabase.rpc("claim_scripture_copy", {
        p_index: index,
        p_timestamp_str: stamp(),
      });
      if (data?.reason === "repeat" || data?.paid === true) {
        setClaimed((current) => {
          if (current.has(index)) return current;
          const next = new Set(current);
          next.add(index);
          return next;
        });
        setClaimsReady(true);
      }
      if (data?.reason === "limit") {
        setDayFull(true);
        setClaimsReady(true);
      }
      if (error || !data || data.paid !== true) {
        if (data?.reason === "full") {
          openSiteNotice(
            "Wallet full",
            "Your wallet has reached its $90,071,992,547,409.91 limit, so this scripture could not be added. The verse is still copied."
          );
        }
        return;
      }
      const cents = Number(data.cents) || 0;
      const balance = Number(data.balance);
      const rect = barRef.current?.getBoundingClientRect();
      if (cents > 0 && rect) {
        const id = Date.now();
        setRise({ id, text: `+${formatMoney(cents)}`, left: rect.right - 36, top: rect.top });
        window.setTimeout(() => setRise((current) => (current?.id === id ? null : current)), 2300);
      }
      if (Number.isFinite(balance)) {
        window.dispatchEvent(new CustomEvent("deez-balance", { detail: balance }));
      }
      window.dispatchEvent(new Event("deez-paid"));
    } catch {
      /* The verse is already copied. A missed credit can be tried again on this scripture. */
    }
  };

  return (
    <div
      ref={barRef}
      className={`scripture-bar relative w-full overflow-hidden bg-brand py-[2px] text-gray-950 ${claimMark}`}
      aria-live="off"
    >
      <p
        key={`${order[cursor]}-${cursor}`}
        role="button"
        tabIndex={0}
        title="Click to copy this verse"
        className="scripture-marquee m-0 block cursor-pointer whitespace-nowrap text-[11px] font-bold leading-none"
        style={{ animationDuration: `${seconds}s` }}
        onClick={copyPassage}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            void copyPassage();
          }
        }}
        onAnimationEnd={() => setCursor((current) => (current + 1) % order.length)}
      >
        &quot;{passage.text}&quot; {passage.cite}
      </p>
      {copied && (
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-gray-900 px-2 text-[10px] font-bold leading-none text-brand" role="status">
          Copied
        </span>
      )}
      {rise && (
        <span
          className="chat-credit-float pointer-events-none fixed z-[200] whitespace-nowrap font-digital text-sm font-black text-money"
          style={{ left: rise.left, top: rise.top, textShadow: "0 2px 4px rgba(0,0,0,0.15)" }}
        >
          {rise.text}
        </span>
      )}
    </div>
  );
}
