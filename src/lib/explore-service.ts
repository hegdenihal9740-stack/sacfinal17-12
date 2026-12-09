import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { useSacAuth } from "./auth";

type State = { follows: Record<string, boolean> };
const KEY = "sac-explore-state";
const MIGRATED_KEY = "sac-follows-migrated-v1";
const INITIAL: State = { follows: {} };
let state: State = INITIAL;
let loadedForUser: string | null = null;
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Could not cache follows.", error);
  }
  listeners.forEach((listener) => listener());
}

async function loadFollows(userId: string) {
  if (loadedForUser === userId) return;
  loadedForUser = userId;
  let legacy: State = INITIAL;
  try {
    legacy = { ...INITIAL, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    legacy = INITIAL;
  }
  commit(INITIAL);
  try {
    if (localStorage.getItem(MIGRATED_KEY) !== "true") {
      for (const [handle, following] of Object.entries(legacy.follows)) {
        if (following && /^[a-zA-Z0-9._-]{1,120}$/.test(handle)) {
          await apiRequest(`/sac/follows/${encodeURIComponent(handle)}`, { method: "PUT" });
        }
      }
      localStorage.setItem(MIGRATED_KEY, "true");
    }
    const result = await apiRequest<{ items: string[] }>("/sac/follows");
    if (loadedForUser === userId) {
      commit({ follows: Object.fromEntries(result.items.map((handle) => [handle.toLowerCase(), true])) });
    }
  } catch (error) {
    loadedForUser = null;
    console.error("Could not load your follows.", error);
  }
}

export function useExploreState(): State {
  const { account, ready } = useSacAuth();
  const accountId = account?.id;
  useEffect(() => {
    if (!ready) return;
    if (!accountId) {
      loadedForUser = null;
      commit(INITIAL);
      return;
    }
    void loadFollows(accountId);
  }, [accountId, ready]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => INITIAL,
  );
}

export const isFollowing = (st: State, id: string) => st.follows[id.toLowerCase()] ?? false;

export function toast(message: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("explore-toast", { detail: message }));
}

export async function toggleFollow(profileId: string): Promise<void> {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(profileId)) throw new Error("This profile cannot be followed.");
  const normalized = profileId.toLowerCase();
  const previous = state;
  const following = !isFollowing(previous, normalized);
  commit({ follows: { ...previous.follows, [normalized]: following } });
  try {
    await apiRequest(`/sac/follows/${encodeURIComponent(normalized)}`, { method: following ? "PUT" : "DELETE" });
  } catch (error) {
    commit(previous);
    throw error;
  }
}
