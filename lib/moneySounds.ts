// Coin debit/credit for every money movement (all amounts).

import { playEffect } from "@/lib/sfx";

const MAX_PLAY_MS = 3200;
const VOLUME = 0.95;

type MoneyKind = "coin-debit" | "coin-credit";

let stopCurrent: (() => void) | null = null;
let localDebitUntil = 0;
let petSaleHold = false;
let petSaleSeen = 0;
let petSalePending = 0;
let petSaleUntil = 0;

/** Hold banner rises while a pet sale is settling, then play one credit. */
export function holdPetSalePayout() {
  petSaleHold = true;
  petSaleSeen = 0;
}

export function finishPetSalePayout(cents: number) {
  petSaleHold = false;
  const amount = Math.round(Number(cents) || 0);
  if (amount <= 0) return;
  // The banner often hears about this rise after the sale returns. It was already announced.
  const earlier = Date.now() < petSaleUntil ? petSalePending : 0;
  petSalePending = Math.max(0, earlier + amount - petSaleSeen);
  petSaleUntil = Date.now() + 15000;
  playMoneySound(amount, "credit");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("deez-money-rise", { detail: amount }));
    if (petSalePending > 0) window.dispatchEvent(new CustomEvent("deez-paid"));
  }
}

function playClip(kind: MoneyKind) {
  if (typeof window === "undefined") return;
  stopCurrent?.();
  stopCurrent = null;
  void playEffect(`/money/sfx/${kind}.mp3`, { volume: VOLUME, maxMs: MAX_PLAY_MS }).then((played) => {
    if (!played.ok) return;
    stopCurrent = played.stop;
  });
}

/**
 * Play a money movement sound for a settled amount.
 * debit = money out (coin debit), credit = money in (coin credit).
 * Amount only gates silence for non-positive values — coins are used for every size.
 */
export function playMoneySound(cents: number, direction: "debit" | "credit") {
  const amount = Math.round(Number(cents) || 0);
  if (amount <= 0) return;
  if (direction === "debit") localDebitUntil = Date.now() + 8000;
  playClip(direction === "debit" ? "coin-debit" : "coin-credit");
}

/** True while this browser just played the debit sound for a spend. */
export function debitSoundRecent() {
  return Date.now() < localDebitUntil;
}

/** One credit chime and the green rise, or the red rise and debit chime when this browser did not already play it. */
export function announceBalanceChange(previous: number, next: number) {
  const delta = Math.round(next) - Math.round(previous);
  if (petSaleHold) {
    if (delta > 0) petSaleSeen += delta;
    return;
  }
  if (delta > 0) {
    if (petSalePending > 0 && Date.now() < petSaleUntil) {
      petSalePending = Math.max(0, petSalePending - delta);
      return;
    }
    // A spend can be followed by a stale higher balance. That bounce is not a credit.
    if (debitSoundRecent()) return;
    playMoneySound(delta, "credit");
    window.dispatchEvent(new CustomEvent("deez-money-rise", { detail: delta }));
    return;
  }
  if (delta < 0) {
    window.dispatchEvent(new CustomEvent("deez-money-rise", { detail: delta }));
    if (!debitSoundRecent()) playMoneySound(-delta, "debit");
  }
}
