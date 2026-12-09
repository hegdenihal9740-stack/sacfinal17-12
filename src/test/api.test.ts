import { afterEach, describe, expect, it, vi } from "vitest";

describe("apiUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults to same-origin /php-api even in production builds", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_PHP_API_URL", "");
    const { apiUrl } = await import("@/lib/api");

    expect(apiUrl("/health")).toBe("/php-api/health");
    expect(apiUrl("sac/events")).toBe("/php-api/sac/events");
  });

  it("uses VITE_PHP_API_URL without a trailing slash when configured", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_PHP_API_URL", "https://api.saccommunity.com/");
    const { apiUrl } = await import("@/lib/api");

    expect(apiUrl("/health")).toBe("https://api.saccommunity.com/health");
  });
});

describe("admin key login", () => {
  const originalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    if (originalStorage) {
      Object.defineProperty(window, "localStorage", originalStorage);
    } else {
      Reflect.deleteProperty(window, "localStorage");
    }
  });

  it("rejects keys shorter than 15 characters and accepts longer keys", async () => {
    const stored = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const user = { id: "admin-1", name: "Admin", email: "admin@example.com", roles: ["admin"] };
      return new Response(
        JSON.stringify(
          String(input).endsWith("/auth/admin-key")
            ? { token: "session-token", user }
            : { user },
        ),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const { loginAdminWithKey } = await import("@/lib/auth");

    await expect(loginAdminWithKey("12345678901234")).rejects.toThrow(
      "Admin key must be at least 15 characters.",
    );
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(loginAdminWithKey("1234567890123456")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/auth/admin-key");
  });
});
