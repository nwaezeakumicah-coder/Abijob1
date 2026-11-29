"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import "./BackNavigation.css";

const HISTORY_KEY = "abijob:navigation-history";
const MAX_HISTORY_ENTRIES = 30;

function isAuthenticationPath(pathname: string): boolean {
  return /^\/(login|register|signup|sign-up|forgot-password|reset-password|verify|auth)(\/|$)/i.test(
    pathname
  );
}

function getFallbackPath(pathname: string): string {
  if (pathname === "/home" || pathname === "/landing" || pathname === "/") return "/home";

  if (pathname === "/dashboard") return "/home";
  if (pathname.startsWith("/dashboard/")) return "/dashboard";

  if (pathname === "/employer/dashboard") return "/home";
  if (pathname.startsWith("/employer/")) return "/employer/dashboard";

  if (pathname === "/professional/dashboard") return "/home";
  if (pathname.startsWith("/professional/")) return "/professional/dashboard";

  if (pathname === "/admin") return "/home";
  if (pathname.startsWith("/admin/")) return "/admin";

  const parts = pathname.split("/").filter(Boolean);
  if (parts.length > 1) return `/${parts.slice(0, -1).join("/")}`;
  return "/home";
}

function readNavigationHistory(): string[] {
  try {
    const stored = window.sessionStorage.getItem(HISTORY_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(-MAX_HISTORY_ENTRIES)
      : [];
  } catch {
    return [];
  }
}

function writeNavigationHistory(history: string[]): void {
  try {
    window.sessionStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(history.slice(-MAX_HISTORY_ENTRIES))
    );
  } catch {
    // Navigation still works through the route-specific fallback when storage is unavailable.
  }
}

function BackNavigationContent() {
  const pathname = usePathname();
  const router = useRouter();
  const lastPathname = useRef<string | null>(null);
  const memoryHistory = useRef<string[]>([]);

  useEffect(() => {
    if (!pathname || isAuthenticationPath(pathname)) return;

    const history = readNavigationHistory();
    const currentHistory = history.length ? history : memoryHistory.current;

    if (currentHistory[currentHistory.length - 1] !== pathname) {
      currentHistory.push(pathname);
      const boundedHistory = currentHistory.slice(-MAX_HISTORY_ENTRIES);
      memoryHistory.current = boundedHistory;
      writeNavigationHistory(boundedHistory);
    } else {
      memoryHistory.current = currentHistory;
    }

    lastPathname.current = pathname;
  }, [pathname]);

  if (!pathname || pathname === "/" || pathname === "/landing" || pathname === "/home") {
    return null;
  }

  function handleBack() {
    const storedHistory = readNavigationHistory();
    const history = storedHistory.length ? storedHistory : [...memoryHistory.current];

    // Remove the current page, then return to the most recent non-authentication page.
    while (history.length && history[history.length - 1] === pathname) {
      history.pop();
    }

    let previousPath = history.pop();

    while (previousPath && isAuthenticationPath(previousPath)) {
      previousPath = history.pop();
    }

    memoryHistory.current = history;
    writeNavigationHistory(history);

    router.push(previousPath || getFallbackPath(pathname));
  }

  return (
    <button
      type="button"
      className="abijob-back-navigation"
      onClick={handleBack}
      aria-label="Go back to the previous page"
      title="Go back"
    >
      <ArrowLeft size={18} strokeWidth={2.3} aria-hidden="true" />
      <span>Back</span>
    </button>
  );
}

export default function BackNavigation() {
  return (
    <Suspense fallback={null}>
      <BackNavigationContent />
    </Suspense>
  );
}
