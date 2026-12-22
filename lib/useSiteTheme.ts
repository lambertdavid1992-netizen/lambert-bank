"use client";

import { useSyncExternalStore } from "react";
import { readTheme, type SiteTheme } from "@/lib/theme";

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

// The theme currently on screen; re-renders as soon as the user switches theme.
export function useSiteTheme(): SiteTheme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "gold");
}
