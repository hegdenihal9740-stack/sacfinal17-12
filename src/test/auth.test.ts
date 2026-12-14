import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAccountUsernameAvailability, decodeGoogleRegistrationPrefill, loginAccount, registerAccount } from "@/lib/auth";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Google account registration", () => {
  it("decodes account details from the registration token for form prefill", () => {
    const encoded = btoa(JSON.stringify({ name: "New User", email: "new@example.test" }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    expect(decodeGoogleRegistrationPrefill(`${encoded}.signature`)).toEqual({
      name: "New User",
      email: "new@example.test",
    });

  });

  it("rejects malformed registration tickets", () => {
    expect(decodeGoogleRegistrationPrefill("not-a-token")).toBeNull();
    expect(decodeGoogleRegistrationPrefill("bm90LWpzb24.signature")).toBeNull();
  });

  it("checks username availability through the PHP API", async () => {
    const originalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      },
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => new Response(
      JSON.stringify({ available: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(checkAccountUsernameAvailability("taken_name")).resolves.toBe(false);
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
        "/auth/username-availability?username=taken_name",
      );
    } finally {
      if (originalStorage) Object.defineProperty(window, "localStorage", originalStorage);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });

  it("creates a Business account directly without an email verification step", async () => {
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
    const user = {
      id: "business-user",
      name: "Business User",
      email: "business@example.test",
      username: "business_user",
      roles: ["organizer"],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/register")) {
        return new Response(JSON.stringify({ token: "session-token", user }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/auth/me")) {
        return new Response(JSON.stringify({ user }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(registerAccount({
        name: user.name,
        email: user.email,
        username: user.username,
        password: "a-secure-password",
        accountType: "business",
      })).resolves.toBeUndefined();
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
        expect.stringContaining("/auth/register"),
        expect.stringContaining("/auth/me"),
      ]);
    } finally {
      if (originalStorage) Object.defineProperty(window, "localStorage", originalStorage);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });
});

describe("account login", () => {
  it("logs in using the saved account type without sending a type selector", async () => {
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
    const user = {
      id: "business-user",
      name: "Business User",
      email: "business@example.test",
      username: "business_user",
      roles: ["organizer"],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/auth/login")) {
        expect(JSON.parse(String(init?.body))).toEqual({
          identifier: "business@example.test",
          password: "a-secure-password",
        });
        return new Response(JSON.stringify({ token: "session-token", user }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/auth/me")) {
        return new Response(JSON.stringify({ user }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(loginAccount("business@example.test", "a-secure-password")).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      if (originalStorage) Object.defineProperty(window, "localStorage", originalStorage);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });
});