"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceTheme = "light" | "slate";

const STORAGE_KEY = "axiom-workspace-theme";
const listeners = new Set<() => void>();

function readTheme(): WorkspaceTheme {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "slate"
      ? "slate"
      : "light";
  } catch {
    return "light";
  }
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) onStoreChange();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(onStoreChange);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getServerSnapshot(): WorkspaceTheme {
  return "light";
}

function setWorkspaceTheme(next: WorkspaceTheme): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  }
  listeners.forEach((fn) => fn());
}

/** Persisted workspace theme hook (SSR-safe, zero setState-in-effect). */
export function useWorkspaceTheme(): [
  WorkspaceTheme,
  (next: WorkspaceTheme) => void
] {
  const theme = useSyncExternalStore(subscribe, readTheme, getServerSnapshot);
  return [theme, setWorkspaceTheme];
}
