"use client";

import { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/money";

type Rise = { id: number; text: string; left: number; top: number; credit: boolean };

/** Standard green credit or red debit amount that rises off a balance. */
export default function MoneyRise() {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [items, setItems] = useState<Rise[]>([]);

  useEffect(() => {
    const onRise = (event: Event) => {
      const cents = Number((event as CustomEvent<number>).detail);
      const node = anchorRef.current?.parentElement;
      if (!node || !Number.isFinite(cents) || cents === 0) return;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const credit = cents > 0;
      const id = Date.now() + Math.random();
      const amount = formatMoney(Math.abs(cents));
      setItems((current) => [...current, { id, text: `${credit ? "+" : "-"}${amount}`, left: rect.left + rect.width / 2, top: rect.top, credit }]);
      window.setTimeout(() => {
        setItems((current) => current.filter((item) => item.id !== id));
      }, credit ? 2300 : 1900);
    };
    window.addEventListener("deez-money-rise", onRise);
    return () => window.removeEventListener("deez-money-rise", onRise);
  }, []);

  return (
    <>
      <span ref={anchorRef} className="hidden" />
      {items.map((item) => (
        <span
          key={item.id}
          className={
            item.credit
              ? "chat-credit-float pointer-events-none fixed z-[200] whitespace-nowrap font-digital text-sm font-black text-money"
              : "chat-debit-float text-outline-white pointer-events-none fixed z-[200] whitespace-nowrap font-mono text-sm font-black text-scarlet"
          }
          style={{ left: item.left, top: item.top, textShadow: item.credit ? "0 2px 4px rgba(0,0,0,0.15)" : undefined }}
        >
          {item.text}
        </span>
      ))}
    </>
  );
}
