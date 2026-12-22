"use client";

import { useEffect, useRef, useState } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import Wordmark from "@/components/Wordmark";
import { formatDollars, formatMoney } from "@/lib/money";
import { aimDebit, debitSeen, showDebit } from "@/lib/replyCharge";
import MoneyRise from "@/components/MoneyRise";
import { openSiteNotice } from "@/components/SiteNotice";
import RecipientLookup from "@/components/RecipientLookup";

type PayStep = "INPUT" | "CONFIRM" | "RECEIPT";

type Receipt = {
  id: string;
  dateTime: string;
  title: string;
  senderName: string;
  recipientName: string;
  category: "Debit";
  type: "DEBIT";
  centsAmount: number;
  balanceAfterCents: number;
};

function formatCurrency(cents: number) {
  return formatMoney(cents);
}

function stamp(numericDay = false) {
  const now = new Date();
  const datePart = now.toLocaleDateString("en-AU", {
    day: "2-digit",
    month: numericDay ? "2-digit" : "short",
    year: "numeric",
  });
  const timePart = now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  return `${datePart}, ${timePart}`;
}

function txnId() {
  return `TXN-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function openPayDialog(username = "") {
  window.dispatchEvent(new CustomEvent("deez-pay", { detail: username.trim().replace(/^@/, "") }));
}

export function PaymentId({
  username,
  className,
  children,
}: {
  username: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={`Pay ${atName(username)}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        openPayDialog(username);
      }}
      className={className}
    >
      {children}
    </button>
  );
}

export default function PaySomeone({ currentUsername }: { currentUsername: string }) {
  const [supabase] = useState(() => createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  ));
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<PayStep>("INPUT");
  const [recipient, setRecipient] = useState("");
  const [dollarInput, setDollarInput] = useState("");
  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [senderId, setSenderId] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const recipientRef = useRef<HTMLInputElement>(null);
  const dollarRef = useRef<HTMLInputElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);

  const fetchBalance = async () => {
    const { data: auth } = await supabase.auth.getSession();
    if (auth.session?.user?.id) setSenderId(auth.session.user.id);
    const { data } = await supabase.from("profiles").select("balance_cents").ilike("username", currentUsername).maybeSingle();
    const cents = data ? Number(data.balance_cents) : null;
    setBalanceCents(cents);
    return cents;
  };

  useEffect(() => {
    const onOpen = (event: Event) => {
      const name = String((event as CustomEvent<string>).detail || "").replace(/^@/, "");
      if (name && name.toLowerCase() === currentUsername.toLowerCase()) {
        openSiteNotice("Transfer blocked", "You cannot send funds to your own account.");
        return;
      }
      setRecipient(name);
      setDollarInput("");
      setReceipt(null);
      setStep("INPUT");
      setOpen(true);
      fetchBalance();
    };
    window.addEventListener("deez-pay", onOpen);
    return () => window.removeEventListener("deez-pay", onOpen);
  }, [currentUsername, supabase]);

  const close = () => {
    setOpen(false);
    setStep("INPUT");
    setReceipt(null);
    setRecipient("");
    setDollarInput("");
  };

  const review = async (event: React.FormEvent) => {
    event.preventDefault();
    const latest = await fetchBalance();
    if (latest === null || latest < 1) {
      dollarRef.current?.setCustomValidity("You need a minimum balance of $0.01 to send a transfer.");
      dollarRef.current?.reportValidity();
      return;
    }
    const clean = (recipientRef.current?.value || recipient).trim().replace(/^@/, "");
    if (!clean) {
      recipientRef.current?.setCustomValidity("Please enter a valid recipient username.");
      recipientRef.current?.reportValidity();
      return;
    }
    if (clean.toLowerCase() === currentUsername.toLowerCase()) {
      recipientRef.current?.setCustomValidity("You cannot send funds to your own username.");
      recipientRef.current?.reportValidity();
      return;
    }
    const { data: found, error } = await supabase.from("profiles").select("username").ilike("username", clean).maybeSingle();
    if (error || !found) {
      recipientRef.current?.setCustomValidity("Unable to proceed: Recipient not found!");
      recipientRef.current?.reportValidity();
      return;
    }
    const dollars = parseFloat(dollarInput);
    const cents = Math.round(dollars * 100);
    if (!Number.isFinite(dollars) || dollars <= 0 || cents < 1) {
      dollarRef.current?.setCustomValidity(cents < 1 ? "Minimum transfer amount is $0.01." : "Please enter a valid amount.");
      dollarRef.current?.reportValidity();
      return;
    }
    if (cents > latest) {
      dollarRef.current?.setCustomValidity("Value exceeds available balance.");
      dollarRef.current?.reportValidity();
      return;
    }
    setRecipient(found.username);
    setStep("CONFIRM");
  };

  const send = async () => {
    const latest = await fetchBalance();
    const clean = (recipientRef.current?.value || recipient).trim().replace(/^@/, "");
    const cents = Math.round(parseFloat(dollarInput) * 100);
    if (!clean || clean.toLowerCase() === currentUsername.toLowerCase()) {
      openSiteNotice("Transfer blocked", "You cannot send funds to your own account.");
      setStep("INPUT");
      return;
    }
    if (latest === null || latest < 1 || cents > latest) {
      dollarRef.current?.setCustomValidity("Value exceeds available balance.");
      dollarRef.current?.reportValidity();
      setStep("INPUT");
      return;
    }
    const timestamp = stamp();
    const senderTxnId = txnId();
    const recipTxnId = txnId();
    const { data: newBalance, error } = await supabase.rpc("execute_secure_transfer", {
      p_sender_id: senderId,
      p_sender_username: currentUsername,
      p_recipient_username: clean,
      p_amount_cents: cents,
      p_timestamp_str: timestamp,
      p_sender_txn_id: senderTxnId,
      p_recip_txn_id: recipTxnId,
    });
    if (error) {
      openSiteNotice("Transfer failed", error.message);
      setStep("INPUT");
      return;
    }
    setReceipt({
      id: senderTxnId,
      dateTime: timestamp,
      title: `Transfer to ${atName(clean)}`,
      senderName: currentUsername,
      recipientName: clean,
      category: "Debit",
      type: "DEBIT",
      centsAmount: cents,
      balanceAfterCents: Number(newBalance),
    });
    setBalanceCents(Number(newBalance));
    aimDebit(sendRef.current);
    showDebit(cents);
    await debitSeen();
    setStep("RECEIPT");
  };

  const printReceipt = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const originalTitle = document.title;
    document.title = "DeezChats";
    setTimeout(() => {
      window.print();
      document.title = originalTitle;
    }, 50);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs print:static print:bg-white print:p-0">
      <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl print:max-w-none print:border-none print:shadow-none">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white print:hidden">
          <h3 className="text-base font-bold text-white">
            {step === "INPUT" && "Pay"}
            {step === "CONFIRM" && "Review & Confirm Transfer"}
            {step === "RECEIPT" && "CREDIT RECEIPT"}
          </h3>
          {step !== "RECEIPT" && (
            <button type="button" onClick={close} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
          )}
        </div>
        <div className="h-1 bg-brand print:hidden" />

        {step === "INPUT" && (
          <form onSubmit={review} className="space-y-4 p-5">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Recipient Payment ID (Username)</label>
              <RecipientLookup value={recipient} onChange={setRecipient} currentUsername={currentUsername} inputRef={recipientRef} />
              <p className="mt-1 text-[11px] text-gray-400">Send funds securely across verified user accounts instantly!</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Amount ($)</label>
              <div className="relative">
                <span className="absolute left-3 top-2 font-semibold text-gray-500">$</span>
                <input
                  ref={dollarRef}
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={balanceCents !== null ? balanceCents / 100 : undefined}
                  value={dollarInput}
                  onChange={(event) => {
                    event.target.setCustomValidity("");
                    setDollarInput(event.target.value);
                  }}
                  placeholder="1.00"
                  className="w-full rounded border border-gray-300 py-2 pl-7 pr-3 font-mono text-sm text-black focus:border-brand focus:outline-none"
                />
              </div>
              <div className="mt-1 flex justify-between text-xs text-gray-500">
                <span>Minimum: <strong>$0.01</strong></span>
                <span className="relative">Available: <strong className="font-digital">{balanceCents !== null ? formatCurrency(balanceCents) : "$—"}</strong><MoneyRise /></span>
              </div>
            </div>
            <div className="space-y-1 rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>From:</span>
                <span className="font-semibold text-gray-800"><Handle name={currentUsername} /></span>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={close} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100">Cancel</button>
              <button type="submit" className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover">Review Transfer</button>
            </div>
          </form>
        )}

        {step === "CONFIRM" && (
          <div className="space-y-4 p-5">
            <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
              <svg className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              <div className="text-xs leading-relaxed">
                <strong className="block font-bold text-amber-950">Confirm Payment Details</strong>
                Instant transfers cannot be reversed. Please verify that the recipient username is correct before sending.
              </div>
            </div>
            <div className="space-y-2.5 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
              <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Transfer Amount</span>
                <span className="font-mono text-xl font-bold text-gray-900">{formatDollars(parseFloat(dollarInput))}</span>
              </div>
              <div className="flex justify-between"><span className="text-gray-500">Sender ID:</span><strong className="font-mono text-sm text-gray-900"><Handle name={currentUsername} /></strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Recipient ID:</span><strong className="font-mono text-sm text-gray-900"><Handle name={recipient.trim().replace(/^@/, "")} /></strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Category:</span><span className="font-semibold text-gray-900">Debit</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-1">
                <span className="text-gray-500">Remaining Balance:</span>
                <span className="font-digital text-gray-800">{balanceCents !== null ? formatCurrency(balanceCents - Math.round(parseFloat(dollarInput) * 100)) : "$—"}</span>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setStep("INPUT")} className="w-1/2 cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100">Back / Edit</button>
              <button ref={sendRef} type="button" onClick={send} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover">Authorize & Send</button>
            </div>
          </div>
        )}

        {step === "RECEIPT" && receipt && (
          <div className="space-y-5 p-6 text-center print:mx-auto print:max-w-xl print:px-12 print:pb-8 print:pt-14">
            <div className="mb-4 hidden border-b border-gray-300 pb-4 text-left print:block">
              <div className="flex items-start justify-between">
                <div>
                  <h1 className="text-xl font-black"><Wordmark chatsClassName="text-gray-900" /></h1>
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">CREDIT RECEIPT</p>
                </div>
                <div className="text-right text-xs text-gray-600">Date Requested: <strong>{stamp(true)}</strong></div>
              </div>
            </div>
            <div>
              <span className="mb-1.5 inline-block rounded-full bg-scarlet-100 px-2.5 py-0.5 text-xs font-bold text-scarlet-800">Settled Transfer</span>
              <h4 className="text-xl font-extrabold text-gray-900">Transfer to <Handle name={receipt.recipientName} /></h4>
              <p className="mt-0.5 font-mono text-xs text-gray-500">Reference: {receipt.id}</p>
            </div>
            <div className="space-y-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-left text-xs print:border-solid print:bg-white print:p-6">
              <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                <span className="font-medium text-gray-500">Total Amount</span>
                <span className="font-mono text-base font-black text-scarlet">-{formatCurrency(receipt.centsAmount)}</span>
              </div>
              <div className="flex justify-between"><span className="text-gray-500">Sender ID</span><span className="font-mono font-semibold text-gray-900"><Handle name={receipt.senderName} /></span></div>
              <div className="flex justify-between"><span className="text-gray-500">Recipient ID</span><span className="font-mono font-semibold text-gray-900"><Handle name={receipt.recipientName} /></span></div>
              <div className="flex justify-between"><span className="text-gray-500">Category</span><span className="text-gray-800">{receipt.category}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Date & Timestamp</span><span className="font-mono text-gray-800">{receipt.dateTime}</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-1"><span className="text-gray-500">Running Balance</span><span className="font-digital font-bold text-gray-900">{formatCurrency(receipt.balanceAfterCents)}</span></div>
            </div>
            <div className="flex gap-2.5 pt-1 print:hidden">
              <button type="button" onClick={printReceipt} className="flex w-1/2 cursor-pointer items-center justify-center rounded border border-gray-300 bg-white py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">Print Receipt</button>
              <button type="button" onClick={close} className="w-1/2 cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover">Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
