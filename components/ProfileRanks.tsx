"use client";

import { useEffect, useState, type RefObject } from "react";
import Handle from "@/components/AdminBadge";
import { createPortal } from "react-dom";
import { GEM_GRADIENTS, MONEY_RANKS, moneyGemSrc, moneyRankFor, type MoneyRank } from "@/lib/moneyRanks";
import { useSessionTimer } from "@/components/SessionTimerProvider";
import { formatMoney } from "@/lib/money";
import MoneyRise from "@/components/MoneyRise";

export type TimeBadge = { min_days: number; title: string; file_name: string; quirky_phrase?: string | null };

export const FIRST_TIME_RANK_SECONDS = 60;
export const NO_GEM_SRC = "/badges/money/none.svg";
export const BASIC_INK = "#a16207";
export const TIME_RANK_ZERO = {
  title: "Rank 0",
  file: "/badges/time/rank-zero.png",
  phrase: "A minute from now, time starts keeping score.",
};

export function timeRankName(index: number, title: string) {
  if (index < 0) return title;
  return `#${index + 1} ${title}`;
}

export function resolveTimeRank(badges: TimeBadge[], totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  if (seconds < FIRST_TIME_RANK_SECONDS || badges.length === 0) {
    return { index: -1, badge: null as TimeBadge | null, next: badges[0] ?? null };
  }
  let index = 0;
  for (let i = 1; i < badges.length; i += 1) {
    if (days >= badges[i].min_days) index = i;
  }
  return { index, badge: badges[index], next: badges[index + 1] ?? null };
}

export function timeRankFloorSeconds(index: number, badges: TimeBadge[]) {
  if (index <= 0) return index < 0 ? 0 : FIRST_TIME_RANK_SECONDS;
  return Math.max(FIRST_TIME_RANK_SECONDS, badges[index].min_days * 86400);
}

let badgeList: Promise<TimeBadge[]> | null = null;

export function loadTimeBadges(supabase: any) {
  badgeList ??= Promise.resolve(
    supabase.from("time_badges").select("min_days, title, file_name, quirky_phrase").order("min_days", { ascending: true })
  ).then(({ data }: { data: TimeBadge[] | null }) => data || []);
  return badgeList;
}

// Sizes the 3:4 profile photo (plus the 5-button column beside it, when shown) to the height of the info column, leaving room for the gem under the photo.
export function useFitProfilePhoto(
  cardRef: RefObject<HTMLElement | null>,
  infoRef: RefObject<HTMLElement | null>,
  hasStrip: boolean,
  ready: boolean,
  labelRef?: RefObject<HTMLElement | null>,
  besideButtons = false
) {
  useEffect(() => {
    const card = cardRef.current;
    const info = infoRef.current;
    const label = labelRef?.current ?? null;
    if (!ready || !card || !info) return;
    let last = 0;
    const fit = () => {
      const height = info.getBoundingClientRect().height - (label?.getBoundingClientRect().height ?? 0);
      const maxWidth = besideButtons
        ? Math.min(220, Math.max(72, (card.clientWidth * 0.58) / (1 + 4 / 15)))
        : Math.min(220, Math.max(72, card.clientWidth * 0.4));
      const width = Math.round(Math.min(maxWidth, Math.max(72, height / (4 / 3 + (hasStrip ? 1 / 4 : 0)))));
      if (Math.abs(width - last) < 2) return;
      last = width;
      card.style.setProperty("--photo-w", `${width}px`);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(info);
    observer.observe(card);
    if (label) observer.observe(label);
    fit();
    return () => observer.disconnect();
  }, [cardRef, infoRef, labelRef, hasStrip, ready, besideButtons]);
}

function TierMarks({ tier, infinite }: { tier: number; infinite: boolean }) {
  const icon = tier <= 5 ? "golden-star" : tier <= 9 ? "golden-cross" : "golden-hourglass";
  const count = tier <= 5 ? tier : tier <= 9 ? tier - 5 : 1;
  return (
    <div className="flex items-center justify-center -space-x-1" title={`Rank Tier ${tier}`}>
      {Array.from({ length: count }).map((_, index) => (
        <img key={index} src={`/badges/time/${icon}.png`} alt="" className="h-4 w-4 object-contain drop-shadow-2xs" />
      ))}
      {infinite && <img src="/badges/time/golden-infinity.png" alt="" className="ml-0.5 h-4 w-4 object-contain drop-shadow-2xs" />}
    </div>
  );
}

export function TimeRankBadge({ supabase, username, totalSeconds }: { supabase: any; username: string; totalSeconds: number }) {
  const [badges, setBadges] = useState<TimeBadge[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadTimeBadges(supabase).then((list) => {
      if (alive) setBadges(list);
    });
    return () => {
      alive = false;
    };
  }, [supabase]);

  const rank = resolveTimeRank(badges, totalSeconds);
  const title = timeRankName(rank.index, rank.badge?.title || TIME_RANK_ZERO.title);
  const image = rank.badge ? `/badges/time/${rank.badge.file_name}` : TIME_RANK_ZERO.file;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`${title} · view time rank`}
        className="absolute right-2 top-2 z-10 h-11 w-11 cursor-pointer transition hover:scale-110 sm:right-3 sm:top-3 sm:h-14 sm:w-14"
      >
        <img src={image} alt={title} className="h-full w-full object-contain drop-shadow-sm" />
      </button>
      {open && <TimeRankDialog username={username} badges={badges} totalSeconds={totalSeconds} onClose={() => setOpen(false)} />}
    </>
  );
}

const pluralDays = (days: number) => `${days.toLocaleString("en-AU")} ${days === 1 ? "day" : "days"}`;

export function TimeRankDialog({
  username,
  badges,
  totalSeconds,
  onClose,
}: {
  username: string;
  badges: TimeBadge[];
  totalSeconds: number;
  onClose: () => void;
}) {
  const seconds = Math.max(0, totalSeconds);
  const rank = resolveTimeRank(badges, seconds);
  const badge = rank.badge;
  const next = rank.next;
  const title = timeRankName(rank.index, badge?.title || TIME_RANK_ZERO.title);
  const phrase = badge?.quirky_phrase || TIME_RANK_ZERO.phrase;
  const image = badge ? `/badges/time/${badge.file_name}` : TIME_RANK_ZERO.file;
  const floor = timeRankFloorSeconds(rank.index, badges);
  const ceiling = next ? Math.max(timeRankFloorSeconds(rank.index + 1, badges), floor + 1) : floor;
  const progress = next ? Math.min(100, Math.max(0, ((seconds - floor) / (ceiling - floor)) * 100)) : 100;
  const left = next ? Math.max(0, Math.ceil(ceiling - seconds)) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-black p-4 text-white">
          <h3 className="text-sm font-bold"><Handle name={username} /> · Time Rank</h3>
          <button type="button" onClick={onClose} className="ml-3 shrink-0 cursor-pointer text-xl leading-none text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="flex justify-center bg-gray-50 p-6">
          <img src={image} alt={title} className="h-40 w-40 rounded-full object-contain" />
        </div>
        <div className="space-y-2 border-t border-gray-100 p-4 text-center">
          <p className="text-sm font-black text-gray-900">{title}</p>
          {rank.index >= 0 && <TierMarks tier={Math.min(10, rank.index + 1)} infinite={username.toLowerCase() === "kingdavid"} />}
          <p className="text-xs italic text-gray-500">&ldquo;{phrase}&rdquo;</p>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {rank.index < 0 ? "Before your first minute" : rank.index === 0 ? "Reached at 1 minute" : `Reached at ${pluralDays(badge?.min_days ?? 0)}`}
          </p>

          {badges.length > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1 pt-1">
              {badges.map((item, index) => (
                <img
                  key={item.title}
                  src={`/badges/time/${item.file_name}`}
                  alt={timeRankName(index, item.title)}
                  title={`${timeRankName(index, item.title)} · ${pluralDays(item.min_days)}`}
                  className={`h-6 w-6 object-contain ${index <= rank.index ? "" : "opacity-25 grayscale"} ${index === rank.index ? "scale-125" : ""}`}
                />
              ))}
            </div>
          )}

          <div className="rounded-lg bg-gray-50 p-3 text-left">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-500">Time active</span>
              <span className="font-digital text-gray-900">{seconds < 60 ? `${Math.floor(seconds)}s` : seconds < 86400 ? `${Math.floor(seconds / 60)}m` : pluralDays(Math.floor(seconds / 86400))}</span>
            </div>
            {next ? (
              <>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${progress}%` }} />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="font-bold text-gray-800">
                    Next: {timeRankName(rank.index + 1, next.title)} at {rank.index < 0 ? "1 minute" : pluralDays(next.min_days)}
                  </span>
                  <span className="font-digital shrink-0 text-gray-600">{left < 60 ? `${left}s to go` : `${pluralDays(Math.ceil(left / 86400))} to go`}</span>
                </div>
              </>
            ) : (
              <p className="mt-1.5 text-[11px] font-bold text-gray-800">Highest time rank reached.</p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function DollarCircle({ className }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 border-current leading-none [container-type:size] ${className || "h-5 w-5"}`} aria-hidden="true">
      <span className="font-extrabold leading-none [font-size:58cqmin]">$</span>
    </span>
  );
}

export function ClaimFundsButton({
  disabled = false,
  onClick,
  rise = null,
}: {
  disabled?: boolean;
  onClick?: () => void;
  rise?: string | null;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={disabled ? "Minimum transfer amount is $0.03" : "Claim whole cents to your balance"}
        className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold shadow-xs transition ${
          disabled
            ? "cursor-not-allowed bg-gray-100 text-gray-400"
            : "cursor-pointer bg-money text-black shadow-sm hover:bg-money-dark"
        }`}
      >
        <DollarCircle className="h-5 w-5" />
        <span className="inline-flex h-5 items-center leading-none">Claim</span>
      </button>
      {rise && (
        <span
          className="chat-credit-float pointer-events-none absolute left-1/2 top-0 z-10 whitespace-nowrap font-digital text-sm font-black text-money"
          style={{ textShadow: "0 2px 4px rgba(0,0,0,0.15)" }}
        >
          {rise}
        </span>
      )}
    </div>
  );
}

function useClaimFunds(balanceCents: number | null, onBalance?: (cents: number) => void, onClaimed?: () => void) {
  const { pendingWholeCents, claimPendingBalance } = useSessionTimer();
  const [claiming, setClaiming] = useState(false);
  const [rise, setRise] = useState<string | null>(null);

  const claim = async () => {
    if (pendingWholeCents < 3 || claiming) return false;
    const moved = pendingWholeCents;
    setClaiming(true);
    const ok = await claimPendingBalance();
    setClaiming(false);
    if (!ok) return false;
    onBalance?.((balanceCents ?? 0) + moved);
    onClaimed?.();
    if (moved > 0) {
      setRise(`+${formatMoney(moved)}`);
      window.setTimeout(() => setRise(null), 2300);
    }
    return true;
  };

  return { claimable: pendingWholeCents, claiming, rise, claim };
}

export function FundsDialog({
  balanceCents,
  onClose,
  onBalance,
  onClaimed,
}: {
  balanceCents: number | null;
  onClose: () => void;
  onBalance?: (cents: number) => void;
  onClaimed?: () => void;
}) {
  const { claimable, claiming, rise, claim } = useClaimFunds(balanceCents, onBalance, onClaimed);

  return createPortal(
    <div className="fixed inset-0 z-[530] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">Funds</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="space-y-2 overflow-visible p-5">
          <ClaimFundsButton disabled={claimable < 3 || claiming} onClick={() => void claim()} rise={rise} />
          <button
            type="button"
            className="w-full cursor-pointer rounded-lg bg-brand py-2.5 text-xs font-bold text-gray-900 shadow-sm transition hover:bg-brand-hover"
          >
            Purchase funds
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function ProfileBalance({
  balanceCents,
  own = false,
  onBalance,
}: {
  balanceCents: number | null;
  own?: boolean;
  onBalance?: (cents: number) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!own) return;
    const onLive = (event: Event) => {
      const cents = Number((event as CustomEvent<number>).detail);
      if (Number.isFinite(cents)) onBalance?.(cents);
    };
    window.addEventListener("deez-balance-live", onLive);
    return () => window.removeEventListener("deez-balance-live", onLive);
  }, [own, onBalance]);
  const label = balanceCents !== null ? formatMoney(balanceCents) : "$—";
  const amountClass = "min-w-0 font-digital text-sm text-brand-dark [overflow-wrap:anywhere] sm:text-base";
  const amount = own ? (
    <button type="button" title="Funds" onClick={() => setOpen(true)} className={`${amountClass} cursor-pointer text-left`}>
      {label}
    </button>
  ) : (
    <p className={amountClass}>{label}</p>
  );

  if (!own) return amount;

  return (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          title="Funds"
          aria-label="Funds"
          onClick={() => setOpen(true)}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-brand text-gray-900 shadow-inner transition hover:bg-brand-hover sm:h-7 sm:w-7"
        >
          <span className="text-xs font-bold leading-none sm:text-sm">$</span>
        </button>
        <span className="relative inline-flex min-w-0">
          {amount}
          <MoneyRise />
        </span>
      </div>
      {open && <FundsDialog balanceCents={balanceCents} onClose={() => setOpen(false)} onBalance={onBalance} />}
    </>
  );
}

const BASIC_GOLD = "#e7b833";

// Always follows the member's current gem, independent of the theme they picked.
export function gemBorderStyle(balanceCents: unknown): React.CSSProperties {
  const cents = Number(balanceCents);
  const rank = moneyRankFor(Number.isFinite(cents) ? cents : 0);
  if (!rank) return { borderColor: BASIC_GOLD };
  const gradient = GEM_GRADIENTS[rank.name];
  if (gradient) {
    return {
      borderColor: "transparent",
      background: `linear-gradient(#f3f4f6, #f3f4f6) padding-box, ${gradient} border-box`,
    };
  }
  return { borderColor: rank.ring };
}

export function GemMember({
  balanceCents,
  username,
  compact = false,
  own = false,
  onBalance,
}: {
  balanceCents: number | null;
  username: string;
  compact?: boolean;
  own?: boolean;
  onBalance?: (cents: number) => void;
}) {
  const [open, setOpen] = useState(false);
  if (balanceCents === null) return null;
  const rank = moneyRankFor(balanceCents);
  const dialog = open && (
    <GemDialog username={username} balanceCents={balanceCents} own={own} onBalance={onBalance} onClose={() => setOpen(false)} />
  );
  if (!rank) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`flex cursor-pointer items-center gap-1 hover:opacity-80 ${compact ? "mx-auto justify-center text-center" : ""}`}
          title="Basic · view gem levels"
        >
          <img src={NO_GEM_SRC} alt="" className={`shrink-0 object-contain ${compact ? "h-4 w-4" : "h-5 w-5 sm:h-6 sm:w-6"}`} />
          <span
            className={`font-black uppercase tracking-wide ${compact ? "text-[9px] leading-tight sm:text-[10px]" : "text-[11px] sm:text-xs"}`}
            style={{ color: BASIC_INK }}
          >
            Basic
          </span>
        </button>
        {dialog}
      </>
    );
  }
  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mx-auto flex cursor-pointer items-center justify-center gap-1 text-center hover:opacity-80"
          title={`${rank.name} · view gem level`}
        >
          <img src={moneyGemSrc(rank.name)} alt="" className="h-4 w-4 shrink-0 object-contain" />
          <span className="min-w-0 text-[9px] font-black uppercase leading-tight tracking-wide [overflow-wrap:anywhere] sm:text-[10px]" style={{ color: rank.ink }}>
            {rank.name} Member
          </span>
        </button>
        {dialog}
      </>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex cursor-pointer items-center gap-1.5 hover:opacity-80" title={`${rank.name} · view gem level`}>
        <img src={moneyGemSrc(rank.name)} alt="" className="h-5 w-5 object-contain sm:h-6 sm:w-6" />
        <span className="text-[11px] font-black uppercase tracking-wide sm:text-xs" style={{ color: rank.ink }}>
          {rank.name} Member
        </span>
      </button>
      {dialog}
    </>
  );
}

export const GEM_PHRASES: Record<MoneyRank["name"], string> = {
  Rosanite: "Every fortune starts with a single cent.",
  Onyx: "Dark, polished and just getting started.",
  Amethyst: "A cluster of good decisions.",
  Topaz: "Golden hours are paying off.",
  Opal: "Every colour of success at once.",
  Sapphire: "Deep blue, deeper pockets.",
  Emerald: "Green is your colour now.",
  Ruby: "A heart full of riches.",
  Tanzanite: "Rarer than most will ever see.",
  Diamond: "Flawless, brilliant, unbreakable.",
  Jade: "Legendary wealth, carved in stone.",
};

export function GemDialog({
  username,
  balanceCents,
  onClose,
  own = false,
  onBalance,
  onClaimed,
}: {
  username: string;
  balanceCents: number;
  onClose: () => void;
  own?: boolean;
  onBalance?: (cents: number) => void;
  onClaimed?: () => void;
}) {
  const { claimable, claiming, rise, claim } = useClaimFunds(balanceCents, onBalance, onClaimed);
  const rank = moneyRankFor(balanceCents);
  const level = rank ? MONEY_RANKS.findIndex((item) => item.name === rank.name) : -1;
  const next = MONEY_RANKS[level + 1] ?? null;
  const floor = rank?.minCents ?? 0;
  const progress = next ? Math.min(100, Math.max(0, ((balanceCents - floor) / (next.minCents - floor)) * 100)) : 100;
  const shown = rank ?? MONEY_RANKS[0];
  const stripe = rank ? GEM_GRADIENTS[rank.name] ?? rank.ring : BASIC_GOLD;

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-black p-4 text-white">
          <h3 className="text-sm font-bold"><Handle name={username} /> · Gem Level</h3>
          <button type="button" onClick={onClose} className="ml-3 shrink-0 cursor-pointer text-xl leading-none text-white">
            ✕
          </button>
        </div>
        <div className="h-1" style={{ background: stripe }} />
        <div className="flex justify-center bg-white p-6">
          <img
            src={rank ? moneyGemSrc(shown.name) : NO_GEM_SRC}
            alt={rank ? shown.name : "Basic"}
            className="h-40 w-40 object-contain"
          />
        </div>
        <div className="space-y-2 border-t border-gray-100 p-4 text-center">
          <p className="text-sm font-black uppercase tracking-wide" style={{ color: rank?.ink ?? BASIC_INK }}>
            {rank ? `${rank.name} Member` : "Basic"}
          </p>
          <p className="text-xs italic text-gray-500">
            &ldquo;{rank ? GEM_PHRASES[rank.name] : "No gem yet. Your first cent earns Rosanite."}&rdquo;
          </p>
          {rank && <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Reached at {rank.amount}</p>}

          <div className="flex items-center justify-center gap-1 pt-1">
            {MONEY_RANKS.map((item, index) => (
              <img
                key={item.name}
                src={moneyGemSrc(item.name)}
                alt={item.name}
                title={`${item.name} · ${item.amount}`}
                className={`h-5 w-5 object-contain ${index <= level ? "" : "opacity-25 grayscale"} ${index === level ? "scale-125" : ""}`}
              />
            ))}
          </div>

          <div className="rounded-lg bg-gray-50 p-3 text-left">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-500">Balance</span>
              <span className="relative font-digital text-gray-900 [overflow-wrap:anywhere]">{formatMoney(balanceCents)}<MoneyRise /></span>
            </div>
            {next ? (
              <>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200">
                  <div className="h-full rounded-full" style={{ width: `${progress}%`, background: GEM_GRADIENTS[next.name] ?? next.ring }} />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="font-bold" style={{ color: next.ink }}>
                    Next: {next.name} at {next.amount}
                  </span>
                  <span className="font-digital text-gray-600">{formatMoney(next.minCents - balanceCents)} to go</span>
                </div>
              </>
            ) : (
              <p className="mt-1.5 text-[11px] font-bold" style={{ color: rank?.ink }}>
                Highest gem reached.
              </p>
            )}
          </div>
          {own && (
            <>
              <ClaimFundsButton disabled={claimable < 3 || claiming} onClick={() => void claim()} rise={rise} />
              <button
                type="button"
                className="w-full cursor-pointer rounded-lg bg-brand py-2.5 text-xs font-bold text-gray-900 shadow-sm transition hover:bg-brand-hover"
              >
                Purchase funds
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
