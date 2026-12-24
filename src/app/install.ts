/**
 * "Add to your home screen". Android's Chrome offers its own install prompt through the
 * beforeinstallprompt event, which can fire before the page has drawn, so it's caught here as soon
 * as the app loads and kept until the button asks for it. iPhones have no such prompt: Safari only
 * adds a site from its Share menu, so there the button shows those steps instead.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => { for (const fn of listeners) fn(); };

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep Chrome's own banner away; the button shows it when asked
    deferred = e as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => { installed = true; deferred = null; changed(); });
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Android's install prompt, when Chrome is offering one right now. */
export const useInstallPrompt = () => useSyncExternalStore(subscribe, () => deferred, () => null);
export const useInstalled = () => useSyncExternalStore(subscribe, () => installed, () => false);

/** Shows Android's install prompt; true if the visitor said yes. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  changed();
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

export type Platform = "iphone" | "ipad" | "android" | "other";

/** Which phone or tablet this is, and whether the site is running from the home screen. Browser only. */
function detect(): { platform: Platform; standalone: boolean } {
  const ua = navigator.userAgent;
  // An iPad's Safari calls itself a Mac; no Mac has a touch screen.
  const ipad = /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const platform: Platform = ipad ? "ipad" : /iPhone|iPod/.test(ua) ? "iphone" : /Android/i.test(ua) ? "android" : "other";
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return { platform, standalone };
}

/** `detect` after the first render (the server-rendered tests have no phone), so the first frame has nothing. */
export function usePlatform(): { platform: Platform; standalone: boolean } | null {
  const [state, setState] = useState<{ platform: Platform; standalone: boolean } | null>(null);
  useEffect(() => setState(detect()), []);
  return state;
}

/**
 * An address that makes a home-screen app hand a link to the real browser. A plain link to another
 * site opens in a window inside the app instead. Safari's `x-safari-https:` isn't documented by
 * Apple (reported working on iOS 15, 17 and 18, not 16), hence the fallback in `openInBrowser`.
 */
export function browserHref(platform: Platform, url: string): string | null {
  if (platform === "iphone" || platform === "ipad") return `x-safari-${url}`;
  if (platform === "android") {
    return `intent://${url.replace(/^https:\/\//, "")}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }
  return null;
}

/**
 * Click handler for a link that must open in the browser, never inside RDL's home-screen app
 * (owner, 2026-12-24). In a browser it does nothing: the link opens its own new tab. If the phone
 * ignores the special address, and RDL is still in front after 2.5 seconds, the plain link is followed.
 */
export function openInBrowser(e: { preventDefault: () => void }, url: string) {
  const { platform, standalone } = detect();
  const href = standalone ? browserHref(platform, url) : null;
  if (!href) return;
  e.preventDefault();
  const timer = setTimeout(() => { stop(); location.href = url; }, 2500);
  const left = () => { clearTimeout(timer); stop(); };
  const stop = () => {
    document.removeEventListener("visibilitychange", left);
    window.removeEventListener("pagehide", left);
    window.removeEventListener("blur", left);
  };
  document.addEventListener("visibilitychange", left);
  window.addEventListener("pagehide", left);
  window.addEventListener("blur", left); // the phone asking "Open in Safari?"
  location.href = href;
}
