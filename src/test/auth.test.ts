import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAccountUsernameAvailability, decodeGoogleRegistrationPrefill } from "@/lib/auth";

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
});