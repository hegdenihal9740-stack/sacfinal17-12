import { afterEach, describe, expect, it, vi } from "vitest";
import { toggleFollow } from "@/lib/explore-service";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("profile follows", () => {
  it("keeps mutual follows in the connected and connect totals", async () => {
    const originalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
    const storage = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
    });
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({
        ok: true,
        followersCount: 1,
        followingCount: 2,
        connectionsCount: 1,
        connectedCount: 1,
        connectCount: 2,
        notificationsAvailable: true,
        currentUserCounts: {
          followersCount: 1,
          followingCount: 2,
          connectionsCount: 1,
          connectedCount: 1,
          connectCount: 2,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(toggleFollow("organizer_name")).resolves.toEqual({
        followersCount: 1,
        followingCount: 2,
        connectionsCount: 1,
        connectedCount: 1,
        connectCount: 2,
        notificationsAvailable: true,
      });
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      if (originalStorage) Object.defineProperty(window, "localStorage", originalStorage);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });
});
