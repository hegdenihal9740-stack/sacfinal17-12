import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { useSacAuth } from "./auth";

const KEY = "sac-saved";
const MIGRATED_KEY = "sac-saved-migrated-v1";
const EMPTY: string[] = [];
let cache: string[] = EMPTY;
let loadedForUser: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function updateCache(items: string[]) {
  cache = items;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch (error) {
    console.error("Could not cache saved events.", error);
  }
  notify();
}

async function loadSaved(userId: string) {
  if (loadedForUser === userId) return;
  loadedForUser = userId;
  let legacy: unknown;
  try {
    legacy = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
  } catch {
    legacy = [];
  }
  updateCache(EMPTY);
  try {
    if (localStorage.getItem(MIGRATED_KEY) !== "true") {
      if (Array.isArray(legacy)) {
        const slugs = legacy
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.startsWith("event:") ? item.slice(6) : item)
          .filter((item) => /^[a-z0-9-]{1,120}$/.test(item));
        for (const slug of new Set(slugs)) {
          await apiRequest(`/sac/saved/${encodeURIComponent(slug)}`, { method: "PUT" });
        }
      }
      localStorage.setItem(MIGRATED_KEY, "true");
    }
    const result = await apiRequest<{ items: string[] }>("/sac/saved");
    if (loadedForUser === userId) updateCache(result.items);
  } catch (error) {
    loadedForUser = null;
    console.error("Could not load saved events from your account.", error);
  }
}

export async function toggleSaved(id: string): Promise<void> {
  const slug = id.startsWith("event:") ? id.slice(6) : id;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) throw new Error("This event cannot be saved.");
  const next = cache.includes(slug) ? cache.filter((item) => item !== slug) : [...cache, slug];
  const previous = cache;
  updateCache(next);
  try {
    await apiRequest(`/sac/saved/${encodeURIComponent(slug)}`, {
      method: previous.includes(slug) ? "DELETE" : "PUT",
    });
  } catch (error) {
    updateCache(previous);
    throw error;
  }
}

export function useSaved(): string[] {
  const { account, ready } = useSacAuth();
  const accountId = account?.id;
  useEffect(() => {
    if (!ready) return;
    if (!accountId) {
      loadedForUser = null;
      updateCache(EMPTY);
      return;
    }
    void loadSaved(accountId);
  }, [accountId, ready]);

  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => cache,
    () => EMPTY,
  );
}
