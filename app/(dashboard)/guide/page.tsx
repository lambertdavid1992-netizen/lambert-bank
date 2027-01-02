"use client";

import { Multiplier } from "@/components/Multiplier";
import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { MONEY_RANKS, moneyGemSrc } from "@/lib/moneyRanks";
import { MAX_BALANCE_CENTS, formatMoney } from "@/lib/money";
import { CALL_BLOCK_SECONDS, CALL_CENTS_PER_SECOND, CALL_MAX_SECONDS, GIFTS, MESSAGE_CHAR_LIMIT } from "@/lib/socialUpgrade";
import { GEM_PHRASES, timeRankName } from "@/components/ProfileRanks";
import { PETS, formatHatchChance, petHatchChance } from "@/lib/pets";

type TimeBadge = {
  title: string;
  min_days: number;
  multiplier: string;
  quirky_phrase: string;
  file_name: string;
};

function earnRate(multiplier: string) {
  return <Multiplier value={multiplier.replace(/(\.\d)0x$/, "$1x").replace(/x$/i, "")} />;
}

function timeNeeded(days: number, first = false) {
  if (first) return "1 minute of activity";
  if (days <= 0) return "1 minute of activity";
  if (days === 1) return "1 full day of activity";
  return `${days.toLocaleString("en-AU")} full days of activity`;
}

const PRICES: { item: string; cost: string; to: string }[] = [
  { item: "Message text", cost: "$0.0025 a character, $0.01 an emoji (at least $0.01)", to: "The person you message" },
  { item: "Reply on a thread or gallery photo", cost: "$0.0025 a character, $0.01 an emoji (at least $0.01). The author replies free", to: "The author" },
  { item: "Post a thread or gallery photo on your profile", cost: "Free", to: "Your profile" },
  { item: "Forward a thread or gallery photo", cost: "Free for the author, $0.25 for anyone else", to: "A message or a public chat. The $0.25 is paid to the author and added to that post’s Earned" },
  { item: "Open a forwarded link", cost: "$0.50 once for each person", to: "The person who sent the link. Opening it again is free, and the sender is not paid for opening their own link" },
  { item: "Send a photo / video / file", cost: "$0.25 / $1.25 / $0.05", to: "The person you message" },
  { item: "Send a voice note (up to 5 minutes)", cost: "$0.25", to: "The person you message" },
  { item: "Open a photo / video / file / voice note", cost: "$0.50 / $2.50 / $0.10 / $0.50, once", to: "The person who sent it" },
  { item: "Voice call", cost: `${formatMoney(CALL_CENTS_PER_SECOND.voice)} a second, billed every ${CALL_BLOCK_SECONDS} seconds`, to: "The person you call" },
  { item: "Video call", cost: `${formatMoney(CALL_CENTS_PER_SECOND.video)} a second, billed every ${CALL_BLOCK_SECONDS} seconds`, to: "The person you call" },
  { item: "Gift", cost: `${formatMoney(GIFTS[0].cents)} to ${formatMoney(GIFTS[GIFTS.length - 1].cents)}`, to: "The person you gift" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-base font-black text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

function Point({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <li>
      <span className="font-bold text-gray-900">{label}.</span> {children}
    </li>
  );
}

export default function GuidePage() {
  const [badges, setBadges] = useState<TimeBadge[]>([]);
  const [openBadge, setOpenBadge] = useState<TimeBadge | null>(null);
  const [supabase] = useState(() => createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  ));

  useEffect(() => {
    supabase
      .from("time_badges")
      .select("title, min_days, multiplier, quirky_phrase, file_name")
      .order("min_days", { ascending: true })
      .then(({ data }) => {
        if (data) setBadges(data as TimeBadge[]);
      });
  }, [supabase]);

  const maxBalance = formatMoney(MAX_BALANCE_CENTS);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8">
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h1 className="text-lg font-black text-gray-900">How to play</h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          DeezChats is your wallet, your profile, and the people you talk to. Your membership timer starts when you first sign in and keeps running while you are signed out, asleep, or away. Time raises your time rank. Money on your balance raises your gem. Talking costs a little, and every cent you spend on someone goes to them.
        </p>
        <ul className="mt-4 space-y-3 text-sm leading-relaxed text-gray-700">
          <Point label="Earn">
            The membership timer pays $0.06 every 30 seconds into your Pending Balance, times your multiplier, including while you are signed out. Each full day of membership adds 1 to the multiplier, starting at <Multiplier value="1" />. It builds up gradually through the day. Pet care clicks add more multiplier points, and those points raise pending earnings from that click onward. Press Claim to move pending money onto your balance once it reaches $0.03. You also earn whenever someone messages you, calls you, opens a file you sent, or sends you a gift.
          </Point>
          <Point label="Spend">
            Pay Someone sends money straight from your wallet. Messages, files, calls and gifts are paid to the other person as you use them. The cost of a message shows in red inside the message box before you send.
          </Point>
          <Point label="Your page">
            Tap your @name in the header to open your profile. Fill in About, choose at least one interest, and add photos. The eye counts each person once a day. Only you can open it to see who looked, and when. Add thought keeps the larger text, holds 2 lines, and each line stops at 36 characters. There is only one thought at a time. Clicking it starts a new thought. It is shown for 24 hours, counted on the server. Only you can start a thread on your wall. Other players can reply and react.
          </Point>
          <Point label="People">
            Friends lists your connections. Favourites stay at the top, and each group is A to Z. Messages, gifts, voice calls and video calls live with a friend. Members shows everyone. Alerts collects requests, messages, reactions, comments, profile views, and new ranks.
          </Point>
          <Point label="Pets">
            Hatch one pet at a time. Later pets and Volt hatch less often. Roku can hatch from the first click at 1%. A finished pet adds its chart multiplier, from Zumi Nature <Multiplier value="1" /> to Roku Volt <Multiplier value="300" />. At Apocalyptic, collect the pet or rehatch it. Rehatching a fully grown pet resets the raise to Hatchling, keeps the care money spent, and can raise or drop the variation. Volt can also hatch the next pet. A paid rehatch wipes the current raise and rolls a new pet for $15,000, then $25,000, then $35,000. You can buy 3 rehatches, then the pet must be raised fully. Collecting a pet resets those 3 rehatches. Rehatching a fully grown pet does not. Both kinds add to one rehatch total for that raise. Water, Feed, Play and Train start at the same price for that pet and variation, and each later click of that button costs a little more. A full raise costs $1,000 for Zumi Nature and rises by $1,000 for each next pet and variation, up to $55,000 for Roku Volt. Once collected, every pet grows in multiplier and value every 30 seconds, based on its original amount: 100% a year for ordinary pets, 125% for Ultimate, 150% for Mystery, and 200% for OP and Royal. Pets do not get this growth while being raised. Collected pets can be sold back to the site for their current value. Each click adds multiplier points. Collect keeps the multiplier and unlocks the next hatch. Rehatching a fully grown pet also removes this raise’s multiplier until the pet is raised again. Selling a collected pet removes its multiplier bonus and pays its current value into your wallet. Collections shows every copy as its own card. Open a card to see its days held and where its growth came from. When every variation of one pet is collected, a green Claim button on the right pays a one-time bonus: $10,000 for Zumi, $20,000 for Pinka, and $10,000 more for each next pet through Roku, which pays $110,000. That bonus can be claimed once. Selling and collecting the same pet again does not bring it back. Collected pets can be traded from the 3-dot menu, including several pets in one sale. Tick the cards you want, then enter a trading price. Each card keeps its growth and days held after a trade. Retail value and multiplier add up for every pet in the sale. The other person sees each pet, with the same collection details, retail value, and multiplier, and must have enough credit to accept. A sale in Social is open to the room, and the first person to accept buys it. Opening a trade shows each pet from the lowest rank and variation to the highest. The pets join their collections only after they open them. Either person can cancel while the trade is still waiting. Ultimate pets cannot hatch or rehatch. When you own one of every variation of a pet, Pet merge takes one of each, leaves extra copies, and starts that pet’s Ultimate Hatchling. An Ultimate pet’s multiplier and full value are those five chart values and raise costs added together, plus 25%, with the multiplier rounded to a whole number. Merging is free and keeps all growth. The merged Hatchling starts earning right away with everything the merged pets had, and raising it costs exactly the value it adds: Ultimate Zumi starts at $15,000 and costs $3,750 to raise, for a full value of $18,750. OP Brimstone needs one of every Ultimate pet, including Roku. Pet merge takes one of each of those 11 Ultimate pets and leaves extra Ultimate copies. OP Brimstone’s multiplier and full value are every Ultimate pet added together, plus 100%: <Multiplier value="12,242" /> and $3,850,000. Raising it costs $1,925,000. Abygail, Skye, Elysha, Timmy, and Darleya cannot hatch. When you own one of every Nature pet, Pet merge starts Abygail. Aqua starts Skye, Shadow starts Elysha, Inferno starts Timmy, and Volt starts Darleya. Each of those pets has a multiplier and full value equal to that variation row added together, plus 50%, with the multiplier rounded to a whole number. King David needs one of each of those five pets. His multiplier and full value are those five added together, plus 100%: <Multiplier value="14,692" /> and $4,620,000. Extra copies stay in collections, and you choose which copy to merge. Ultimate, OP, and these merge pets can only be collected, then sold or traded like any other collected pet. You can merge while raising an ordinary pet. The merge popup warns that the current raise progress will be erased. A merged pet must be collected before you merge again.
            <span className="mt-2 block font-bold text-gray-900">Chance to hatch</span>
            <span className="mt-1 block">
              {PETS.map((pet, petIndex) => (
                <span key={pet.id} className="mt-1 block">
                  {pet.variations.map((variation, variationIndex) => (
                    <span key={variation.id} className="block">{pet.name} {variation.name} {formatHatchChance(petHatchChance(petIndex + 1, variationIndex + 1))}</span>
                  ))}
                </span>
              ))}
            </span>
          </Point>
          <Point label="Rooms and live">
            Social Rooms are group spaces; each room shows its price beside its name, and that price leaves your balance. A message stays in the room for 24 hours from the time it was sent, then it disappears. The charge stays in your wallet. A profile shows the latest 10 threads, and Older threads loads the next 10. Live lets approved members Go Live, and viewers can send gifts to whoever is streaming.
          </Point>
        </ul>
      </section>

      <Section title="Wallet">
        <ul className="mt-3 space-y-3 text-sm leading-relaxed text-gray-700">
          <Point label="Balance and pending">
            Your balance is spendable money. Pending Balance is money earned but not yet claimed; it counts to a tenth of a cent, and Claim moves whole cents.
          </Point>
          <Point label="Maximum">
            A wallet holds up to {maxBalance}, and Pending Balance can hold the same again.
          </Point>
          <Point label="Wallet full">
            Money that arrives while your wallet is full goes into your Pending Balance instead, at full value. Claim then moves only what fits. Your transaction history shows how much of each payment went to pending, and the receipt splits it into &ldquo;Into wallet&rdquo; and &ldquo;Into pending balance&rdquo;.
          </Point>
          <Point label="Both full">
            When someone&apos;s wallet and pending are both full, messaging, calling and opening their files is free, because they cannot receive more. Payments and gifts to them are refused.
          </Point>
          <Point label="History">
            Every payment, message charge, call, file open and gift appears in Transactions on the wallet. Tap one to see its receipt.
          </Point>
        </ul>
      </Section>

      <Section title="What things cost">
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          Messages can be up to {MESSAGE_CHAR_LIMIT.toLocaleString("en-AU")} characters. Calls run for up to {CALL_MAX_SECONDS / 60} minutes.
        </p>
        <div className="mt-3 divide-y divide-gray-100 text-sm">
          {PRICES.map((row) => (
            <div key={row.item} className="grid grid-cols-1 gap-0.5 py-2.5 sm:grid-cols-[1fr_1fr_auto] sm:gap-3">
              <p className="font-bold text-gray-900">{row.item}</p>
              <p className="text-gray-700">{row.cost}</p>
              <p className="text-xs text-gray-500 sm:text-right">Paid to: {row.to}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Time badges">
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          Rank 0 is the empty clock, with its own saying, until one minute of membership. That minute earns the first time rank. A full day is 24 hours since you first signed in. You keep the highest badge you have reached. The first five badges show golden stars, the next four show golden crosses, and Grand Timekeeper shows a golden hourglass. KingDavid also carries a golden infinity mark. Tap the Time Rank card on your wallet, or the time badge on any profile, to see that member&apos;s rank, every badge, and the days left until the next one.
        </p>
        <div className="mt-4 divide-y divide-gray-100">
          {badges.map((badge, index) => (
            <button
              key={badge.title}
              type="button"
              onClick={() => setOpenBadge(badge)}
              className="flex w-full cursor-pointer items-center gap-3 py-3 text-left hover:bg-gray-50"
            >
              <img src={`/badges/time/${badge.file_name}`} alt="" className="h-12 w-12 shrink-0 object-contain" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-gray-900">
                  {timeRankName(index, badge.title)}
                </p>
                <p className="text-xs text-gray-500">{badge.quirky_phrase}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-gray-900">{timeNeeded(badge.min_days)}</p>
                <p className="text-[11px] text-gray-500">{earnRate(badge.multiplier)} earn rate</p>
              </div>
            </button>
          ))}
          {badges.length === 0 && <p className="py-3 text-xs text-gray-500">Loading time badges…</p>}
        </div>
      </Section>

      <Section title="Gem levels">
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          Your gem follows the money on your balance. Pending earnings do not count until you claim them. With a $0 balance you are Basic, shown with an empty gem and a gold photo border; your first cent earns Rosanite. Each gem gives your profile photo its own border, and reaching a new gem plays a full-screen celebration wherever you are on the site. Tap the gem on your wallet, or the gem name on any profile, to see that member&apos;s gem, every gem level, and how far it is to the next one.
        </p>
        <div className="mt-4 divide-y divide-gray-100">
          {MONEY_RANKS.map((rank) => (
            <div key={rank.name} className="flex items-center gap-3 py-3">
              <img src={moneyGemSrc(rank.name)} alt="" className="h-12 w-12 shrink-0 object-contain" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold" style={{ color: rank.ink }}>
                  {rank.name}
                </p>
                <p className="text-xs text-gray-500">{GEM_PHRASES[rank.name]}</p>
              </div>
              <p className="text-xs font-bold text-gray-900">{`${rank.amount} or more`}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Themes">
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          Settings lets you change the colour of the whole site. Original is always available. Each gem has a matching theme that unlocks when your balance reaches that gem, and the unlock amount shows under each one. From Topaz upward the themes are gradients that match the gem&apos;s photo border. Reaching a gem applies that gem&apos;s theme, and jumping several gems at once applies the newest one. Your theme is saved to your account, so it follows you to every device and shows from the moment you sign in. If your balance drops below a theme&apos;s gem, the site shows Original. A colour you pick in Settings stays until the next gem level.
        </p>
      </Section>

      {openBadge && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setOpenBadge(null)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-black p-4 text-white">
              <h3 className="text-sm font-bold">{timeRankName(badges.findIndex((badge) => badge.title === openBadge.title), openBadge.title)}</h3>
              <button type="button" onClick={() => setOpenBadge(null)} className="ml-3 shrink-0 cursor-pointer text-xl leading-none text-white">
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="flex justify-center bg-gray-50 p-6">
              <img src={`/badges/time/${openBadge.file_name}`} alt={timeRankName(badges.findIndex((badge) => badge.title === openBadge.title), openBadge.title)} className="h-40 w-40 object-contain" />
            </div>
            <div className="space-y-1.5 border-t border-gray-100 p-4 text-center">
              <p className="text-sm font-black text-gray-900">{timeRankName(badges.findIndex((badge) => badge.title === openBadge.title), openBadge.title)}</p>
              <p className="text-xs italic text-gray-500">&ldquo;{openBadge.quirky_phrase}&rdquo;</p>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                {timeNeeded(openBadge.min_days)} · {earnRate(openBadge.multiplier)} earn rate
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
