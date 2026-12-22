import type { CSSProperties } from "react";

export type ChatBackgroundId =
  | "none"
  | "paper"
  | "fog"
  | "mint"
  | "peach"
  | "lilac"
  | "butter"
  | "aqua"
  | "rose"
  | "linen";

export type ChatBackground = {
  id: ChatBackgroundId;
  label: string;
  // Compact swatch for the menu.
  swatch: string;
  // Full chat canvas style — light, high-contrast for dark text and emoji.
  style: CSSProperties;
};

// Shared per conversation (both members see and can change the same theme).
// Kept soft so bubble text, emojis and receipts stay readable on every device.
export const CHAT_BACKGROUNDS: ChatBackground[] = [
  {
    id: "none",
    label: "None",
    swatch: "linear-gradient(135deg, #f9fafb, #f3f4f6)",
    style: { backgroundColor: "rgba(249, 250, 251, 0.35)" },
  },
  {
    id: "paper",
    label: "Paper",
    swatch: "linear-gradient(135deg, #f7f4ef, #efe8de)",
    style: {
      backgroundColor: "#f7f4ef",
      backgroundImage: "radial-gradient(rgba(120, 100, 70, 0.06) 1px, transparent 1px)",
      backgroundSize: "14px 14px",
    },
  },
  {
    id: "fog",
    label: "Fog",
    swatch: "linear-gradient(135deg, #eef2f7, #e2e8f0)",
    style: {
      backgroundColor: "#eef2f7",
      backgroundImage: "linear-gradient(160deg, rgba(148, 163, 184, 0.18), transparent 55%)",
    },
  },
  {
    id: "mint",
    label: "Mint",
    swatch: "linear-gradient(135deg, #eaf7f1, #d9efe4)",
    style: {
      backgroundColor: "#eaf7f1",
      backgroundImage: "radial-gradient(circle at 20% 10%, rgba(16, 185, 129, 0.12), transparent 42%)",
    },
  },
  {
    id: "peach",
    label: "Peach",
    swatch: "linear-gradient(135deg, #fff1e8, #ffe0cc)",
    style: {
      backgroundColor: "#fff1e8",
      backgroundImage: "linear-gradient(180deg, rgba(251, 146, 60, 0.12), transparent 50%)",
    },
  },
  {
    id: "lilac",
    label: "Lilac",
    swatch: "linear-gradient(135deg, #f3eefc, #e6ddf7)",
    style: {
      backgroundColor: "#f3eefc",
      backgroundImage: "radial-gradient(circle at 80% 0%, rgba(167, 139, 250, 0.16), transparent 45%)",
    },
  },
  {
    id: "butter",
    label: "Butter",
    swatch: "linear-gradient(135deg, #fff8db, #fde68a)",
    style: {
      backgroundColor: "#fff8db",
      backgroundImage: "repeating-linear-gradient(-12deg, rgba(202, 138, 4, 0.07) 0 2px, transparent 2px 10px)",
    },
  },
  {
    id: "aqua",
    label: "Aqua",
    swatch: "linear-gradient(135deg, #e7f8fb, #cfeef5)",
    style: {
      backgroundColor: "#e7f8fb",
      backgroundImage: "linear-gradient(120deg, rgba(34, 211, 238, 0.14), transparent 48%)",
    },
  },
  {
    id: "rose",
    label: "Rose",
    swatch: "linear-gradient(135deg, #fdeef3, #f8d7e3)",
    style: {
      backgroundColor: "#fdeef3",
      backgroundImage: "radial-gradient(circle at 10% 90%, rgba(244, 114, 182, 0.14), transparent 40%)",
    },
  },
  {
    id: "linen",
    label: "Linen",
    swatch: "linear-gradient(135deg, #f4efe6, #e8dfd0)",
    style: {
      backgroundColor: "#f4efe6",
      backgroundImage:
        "repeating-linear-gradient(90deg, rgba(120, 100, 70, 0.05) 0 1px, transparent 1px 12px), repeating-linear-gradient(0deg, rgba(120, 100, 70, 0.05) 0 1px, transparent 1px 12px)",
    },
  },
];

export const DEFAULT_CHAT_BACKGROUND: ChatBackgroundId = "none";

export function isChatBackgroundId(value: string | null | undefined): value is ChatBackgroundId {
  return CHAT_BACKGROUNDS.some((theme) => theme.id === value);
}

export function chatBackgroundStyle(id: string | null | undefined): CSSProperties {
  const theme = CHAT_BACKGROUNDS.find((item) => item.id === id) ?? CHAT_BACKGROUNDS[0];
  return theme.style;
}

export function chatBackgroundLabel(id: string | null | undefined) {
  return (CHAT_BACKGROUNDS.find((item) => item.id === id) ?? CHAT_BACKGROUNDS[0]).label;
}
