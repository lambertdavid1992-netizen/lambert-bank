"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Handle from "@/components/AdminBadge";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { createClient } from "@/lib/supabase/client";
import { formatDollars } from "@/lib/money";
import { aimDebit, debitSeen, showDebit } from "@/lib/replyCharge";
import MoneyRise from "@/components/MoneyRise";
import { armReactionClickBlock, releaseReactionClickBlock } from "@/lib/clickGuard";
import { formatCredit, stamp } from "@/lib/socialUpgrade";
import type { ForwardKind } from "@/lib/forwardLink";

export type DonateRequest = {
  kind: ForwardKind;
  targetId: string;
  authorUsername: string;
};

export function openDonateDialog(request: DonateRequest) {
  window.dispatchEvent(new CustomEvent<DonateRequest>("deez-donate", { detail: request }));
}

export function DonateHost() {
  const [request, setRequest] = useState<DonateRequest | null>(null);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<DonateRequest>).detail;
      if (!detail?.targetId || !detail.authorUsername) return;
      setRequest(detail);
    };
    window.addEventListener("deez-donate", onOpen);
    return () => window.removeEventListener("deez-donate", onOpen);
  }, []);
  return (
    <DonateDialog
      open={Boolean(request)}
      onClose={() => setRequest(null)}
      kind={request?.kind || "thread"}
      targetId={request?.targetId || ""}
      authorUsername={request?.authorUsername || ""}
      onDonated={() => {}}
    />
  );
}

export function DonateDialog({
  open,
  onClose,
  kind,
  targetId,
  authorUsername,
  onDonated,
}: {
  open: boolean;
  onClose: () => void;
  kind: ForwardKind;
  targetId: string;
  authorUsername: string;
  onDonated?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [step, setStep] = useState<"amount" | "confirm">("amount");
  const [dollarInput, setDollarInput] = useState("");
  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const sendRef = useRef<HTMLButtonElement>(null);
  const place = kind === "photo" ? "gallery photo" : "thread";
  const cents = Math.round(Number(dollarInput) * 100);

  useEffect(() => {
    if (!open) return;
    setStep("amount");
    setDollarInput("");
    setSending(false);
    let stopped = false;
    void supabase.auth.getUser().then(async ({ data }) => {
      const id = data.user?.id;
      if (!id || stopped) return;
      const { data: profile } = await supabase.from("profiles").select("balance_cents").eq("user_id", id).maybeSingle();
      if (!stopped) setBalanceCents(profile ? Number(profile.balance_cents) : null);
    });
    return () => {
      stopped = true;
    };
  }, [open, supabase]);

  const close = () => {
    if (sending) return;
    onClose();
  };

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (!Number.isFinite(cents) || cents < 1) {
      openSiteNotice("Enter an amount", "The smallest donation is $0.01.");
      return;
    }
    if (balanceCents !== null && cents > balanceCents) {
      openCreditNotice("Not enough credit in your balance.");
      return;
    }
    setStep("confirm");
  };

  const send = async () => {
    if (sending || cents < 1) return;
    setSending(true);
    try {
      const { data, error } = await supabase.rpc("donate_post", {
        p_kind: kind,
        p_target: targetId,
        p_cents: cents,
        p_timestamp_str: stamp(),
      });
      if (error) {
        const message = String(error.message || "Try again.");
        if (/credit|fund/i.test(message)) openCreditNotice(message);
        else openSiteNotice("Donation not sent", message);
        return;
      }
      const charged = Number(data?.cents) || cents;
      aimDebit(sendRef.current);
      showDebit(charged);
      await debitSeen();
      onDonated?.();
      window.dispatchEvent(new Event("deez-donated"));
      onClose();
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      data-overlay="1"
      className="fixed inset-0 z-[560] flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        event.stopPropagation();
        armReactionClickBlock();
      }}
      onClick={(event) => {
        event.stopPropagation();
        window.setTimeout(releaseReactionClickBlock, 0);
      }}
    >
      <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base">{step === "amount" ? "Donate" : "Confirm donation"}</h3>
          <button type="button" onClick={close} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
        </div>
        <div className="h-1 bg-brand" />
        {step === "amount" ? (
          <form onSubmit={review} className="space-y-4 p-5">
            <p className="text-xs leading-relaxed text-gray-600">
              This is paid to <Handle name={authorUsername} /> and added to this {place}&apos;s Earned.
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Amount ($)</label>
              <div className="relative">
                <span className="absolute left-3 top-2 font-semibold text-gray-500">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoFocus
                  value={dollarInput}
                  onChange={(event) => setDollarInput(event.target.value)}
                  placeholder="1.00"
                  className="w-full rounded border border-gray-300 py-2 pl-7 pr-3 font-mono text-sm text-black focus:border-brand focus:outline-none"
                />
              </div>
              <div className="mt-1 flex justify-between text-xs text-gray-500">
                <span>Minimum: <strong>$0.01</strong></span>
                <span className="relative">Available: <strong className="font-digital">{balanceCents !== null ? formatCredit(balanceCents) : "$—"}</strong><MoneyRise /></span>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={close} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100">Cancel</button>
              <button type="submit" className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover">Review</button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 p-5">
            <div className="space-y-2.5 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
              <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Donation</span>
                <span className="font-mono text-xl font-bold text-gray-900">{formatDollars(cents / 100)}</span>
              </div>
              <div className="flex justify-between"><span className="text-gray-500">To:</span><strong className="font-mono text-sm text-gray-900"><Handle name={authorUsername} /></strong></div>
              <div className="flex justify-between"><span className="text-gray-500">For:</span><span className="font-semibold capitalize text-gray-900">{place}</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-1">
                <span className="text-gray-500">Remaining balance:</span>
                <span className="font-digital text-gray-800">{balanceCents !== null ? formatCredit(Math.max(0, balanceCents - cents)) : "$—"}</span>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setStep("amount")} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100">Back</button>
              <button ref={sendRef} type="button" disabled={sending} onClick={() => void send()} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-50">
                {sending ? "Donating..." : "Donate"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
