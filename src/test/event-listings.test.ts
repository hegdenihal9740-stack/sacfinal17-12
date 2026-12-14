import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSacAccount } from "@/lib/auth";
import type { EventListingDraft } from "@/lib/event-listings";
import {
  appendEventListingImages,
  deleteEventListing,
  duplicateEventListing,
  formatEventDateRange,
  eventListingSlug,
  eventListingToSacEvent,
  eventListingValuesFromForm,
  getCenterCropRect,
  imageFileToDataUrl,
  isEventVisible,
  loadMyEventListings,
  readEventListingDrafts,
  sanitizeContactPhone,
  saveEventListingDraft,
  syncEventListingDraft,
  updateEventListingStatus,
  useEventListingDrafts,
} from "@/lib/event-listings";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, useSacAccount: vi.fn() };
});

const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    get length() {
      return storage.size;
    },
    clear: () => storage.clear(),
    getItem: (key: string) => storage.get(key) ?? null,
    key: (index: number) => [...storage.keys()][index] ?? null,
    removeItem: (key: string) => storage.delete(key),
    setItem: (key: string, value: string) => storage.set(key, String(value)),
  } satisfies Storage,
});

describe("event listing drafts", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not request private event listings for personal accounts", () => {
    vi.mocked(useSacAccount).mockReturnValue({
      id: "account-1",
      name: "Personal account",
      email: "personal@example.com",
      roles: ["member"],
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    try {
      const { result } = renderHook(() => useEventListingDrafts());

      expect(result.current).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.mocked(useSacAccount).mockReset();
    }
  });

  it("keeps contact phone input to the first 10 digits", () => {
    expect(sanitizeContactPhone("98ab76 54-3210")).toBe("9876543210");
    expect(sanitizeContactPhone("123456789012")).toBe("1234567890");
  });

  it("formats single-day and multi-day event dates for display", () => {
    expect(formatEventDateRange("2026-02-25", undefined)).toBe("25 Feb 2026");
    expect(formatEventDateRange("2026-02-25", "2026-02-28")).toBe("25 Feb 2026 – 28 Feb 2026");
  });

  it("saves a draft, updates it to pending review, and duplicates it", () => {
    const values = { eventName: "City Marathon" };
    const id = saveEventListingDraft(values, "free");

    expect(readEventListingDrafts()[0]).toMatchObject({
      id,
      values,
      paid: "free",
      status: "draft",
    });

    saveEventListingDraft(
      { ...values, eventName: "Updated Marathon" },
      "paid",
      "pending_review",
      id,
    );
    expect(readEventListingDrafts()[0]).toMatchObject({
      id,
      values: { eventName: "Updated Marathon" },
      paid: "paid",
      status: "pending_review",
    });
    updateEventListingStatus(id, "cancelled");
    expect(readEventListingDrafts()[0]?.status).toBe("cancelled");

    const duplicateId = duplicateEventListing(id);
    expect(readEventListingDrafts()).toHaveLength(2);
    expect(readEventListingDrafts()[0]).toMatchObject({
      id: duplicateId,
      values: { eventName: "Updated Marathon" },
      status: "draft",
    });
  });

  it("creates a secure draft ID when crypto.randomUUID is unavailable", () => {
    const descriptor = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
    Object.defineProperty(crypto, "randomUUID", { configurable: true, value: undefined });

    try {
      const id = saveEventListingDraft({ eventName: "Legacy browser event" }, "free");
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      if (descriptor) Object.defineProperty(crypto, "randomUUID", descriptor);
      else Reflect.deleteProperty(crypto, "randomUUID");
    }
  });

  it("migrates existing drafts without a status to Draft", () => {
    localStorage.setItem(
      "sac-event-listing-drafts",
      JSON.stringify([
        {
          id: "legacy",
          values: { eventName: "Old event" },
          paid: "free",
          savedAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );

    expect(readEventListingDrafts()[0]?.status).toBe("draft");
  });

  it("keeps local-only event details and photos when refreshing an existing server listing", async () => {
    const images = ["data:image/jpeg;base64,dGVzdA=="];
    const id = saveEventListingDraft(
      { eventName: "Saved event", contactPhone: "+91 9876543210" },
      "free",
      "published",
      undefined,
      images,
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const payload = String(input).endsWith("/auth/csrf")
        ? { csrfToken: "test-csrf-token" }
        : {
            items: [
              {
                id,
                values: { eventName: "Saved event" },
                paid: false,
                savedAt: "2026-01-01T00:00:00.000Z",
                status: "published",
                imageUrls: [],
              },
            ],
          };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const [draft] = await loadMyEventListings("account-1");

      expect(draft?.values.contactPhone).toBe("+91 9876543210");
      expect(draft?.imageDataUrls).toEqual(images);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps a single selected checkbox value as an array for the event preview", () => {
    const form = document.createElement("form");
    form.innerHTML = `
      <input name="eventName" value="City Marathon">
      <input type="checkbox" name="audiences" value="Students" checked>
      <input type="checkbox" name="audiences" value="Families">
    `;

    expect(eventListingValuesFromForm(form)).toMatchObject({
      eventName: "City Marathon",
      audiences: ["Students"],
    });
  });

  it("migrates local event drafts as private server drafts only once per account", async () => {
    const id = saveEventListingDraft(
      { eventName: "Legacy listing", description: "Saved before backend migration." },
      "free",
      "published",
      undefined,
      "data:image/jpeg;base64,dGVzdA==",
    );
    const serverItems: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let payload: Record<string, unknown>;
      if (url.endsWith("/auth/csrf")) {
        payload = { csrfToken: "test-csrf-token" };
      } else if (url.endsWith("/sac/events/mine")) {
        payload = { items: serverItems };
      } else {
        const requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const item = {
          ...requestBody,
          paid: false,
          savedAt: "2026-01-01T00:00:00.000Z",
          imageUrls: [],
        };
        serverItems.push(item);
        payload = { item };
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await loadMyEventListings("account-1");
    await loadMyEventListings("account-1");

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/sac/events")),
    ).toHaveLength(1);
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ id, status: "draft" });
    expect(readEventListingDrafts()[0]?.status).toBe("draft");
  });

  it("keeps events pending review private until published", () => {
    const id = saveEventListingDraft(
      {
        eventName: "Tech Meetup",
        domain: "Tech",
        city: "Pune",
        eventDate: "2027-01-20",
        startTime: "10:00",
        endTime: "12:00",
        ticketPrice: "500",
      },
      "paid",
      "published",
      undefined,
      "data:image/jpeg;base64,dGVzdA==",
    );
    const submitted = readEventListingDrafts()[0]!;
    const card = eventListingToSacEvent(submitted);

    expect(isEventVisible(submitted)).toBe(true);
    expect(card).toMatchObject({
      slug: eventListingSlug(id),
      name: "Tech Meetup",
      category: "Tech",
      city: "Pune",
      price: 500,
      ticketTiers: [{ type: "general", label: "General", price: 500 }],
      endTime: "12:00",
      img: "data:image/jpeg;base64,dGVzdA==",
    });

    saveEventListingDraft({ eventName: "Private draft" }, "free");
    expect(readEventListingDrafts().filter(isEventVisible)).toHaveLength(1);
    const pending = saveEventListingDraft(
      { eventName: "Awaiting review" },
      "free",
      "pending_review",
    );
    expect(isEventVisible(readEventListingDrafts().find((draft) => draft.id === pending)!)).toBe(
      false,
    );
  });

  it("shows the submitting account's username and ID on its public event", () => {
    const id = saveEventListingDraft(
      { eventName: "Community Run", organizerName: "SAC Runners" },
      "free",
      "published",
    );
    const listing = readEventListingDrafts().find((draft) => draft.id === id)!;

    expect(
      eventListingToSacEvent({
        ...listing,
        ownerUsername: "sac_runners",
        ownerUserId: "7b204df8-1b77-43c8-a629-5d5fd61cedc3",
      }),
    ).toMatchObject({
      organizerUsername: "sac_runners",
      organizerUserId: "7b204df8-1b77-43c8-a629-5d5fd61cedc3",
    });
  });

  it("preserves a published seed event slug for booking and saved-event links", () => {
    const event = eventListingToSacEvent({
      id: "national-athletics-championship",
      slug: "national-athletics-championship",
      values: {
        eventName: "National Athletics Championship",
        domain: "Sports",
        city: "Bhubaneswar",
        ticketPrice: "199",
      },
      paid: "paid",
      savedAt: "2026-01-01T00:00:00.000Z",
      status: "published",
    });

    expect(event.slug).toBe("national-athletics-championship");
    expect(event.price).toBe(199);
  });

  it("preserves separate General and VIP prices for public event booking", () => {
    const listing = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      values: { eventName: "Tiered event", generalTicketPrice: "500", vipTicketPrice: "999" },
      paid: "paid" as const,
      savedAt: "2026-01-01T00:00:00.000Z",
      status: "published" as const,
    };

    expect(eventListingToSacEvent(listing)).toMatchObject({
      price: 500,
      ticketTiers: [
        { type: "general", label: "General", price: 500 },
        { type: "vip", label: "VIP", price: 999 },
      ],
    });
  });

  it("publishes a submitted event immediately through the server", async () => {
    const id = saveEventListingDraft(
      {
        eventName: "City Marathon",
        domain: "Sports",
        eventDate: "2027-01-20",
        city: "Pune",
        venue: "Central Park",
        organizerName: "City Runners",
        contactEmail: "events@example.com",
        description: "A city marathon.",
      },
      "free",
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-csrf-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      const requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          item: {
            ...requestBody,
            paid: false,
            savedAt: "2026-01-01T00:00:00.000Z",
            status: "published",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const published = await syncEventListingDraft(id, "published");

      expect(
        fetchMock.mock.calls.some(([, init]) => {
          if (typeof init?.body !== "string") return false;
          return (JSON.parse(init.body) as { status?: string }).status === "published";
        }),
      ).toBe(true);
      expect(published.status).toBe("published");
      expect(isEventVisible(published)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("publishes edits to an already published event immediately", async () => {
    const id = saveEventListingDraft({ eventName: "Published event" }, "free", "published");
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-csrf-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      const requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          item: {
            ...requestBody,
            paid: false,
            savedAt: "2026-01-01T00:00:00.000Z",
            status: "published",
            hasPublishedVersion: true,
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const updated = await syncEventListingDraft(id, "published");
      const post = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/sac/events"));

      expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ id, status: "published" });
      expect(updated.status).toBe("published");
      expect(updated.hasPublishedVersion).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("deletes a listing from the server before removing its local copy", async () => {
    const id = saveEventListingDraft({ eventName: "Event to delete" }, "free");
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const payload = String(input).endsWith("/auth/csrf")
        ? { csrfToken: "test-csrf-token" }
        : { ok: true };
      if (!String(input).endsWith("/auth/csrf")) expect(init?.method).toBe("DELETE");
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await deleteEventListing(id);

      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => String(url).endsWith(`/sac/events/${id}`) && init?.method === "DELETE",
        ),
      ).toBe(true);
      expect(readEventListingDrafts()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps a listing locally when the server rejects deletion", async () => {
    const id = saveEventListingDraft({ eventName: "Booked event" }, "free");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const isCsrf = String(input).endsWith("/auth/csrf");
      return new Response(
        JSON.stringify(
          isCsrf ? { csrfToken: "test-csrf-token" } : { error: "This event has booking history." },
        ),
        {
          status: isCsrf ? 200 : 409,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(deleteEventListing(id)).rejects.toThrow("This event has booking history.");
      expect(readEventListingDrafts()).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("maps submitted filter metadata and server-owned organizer status to public events", () => {
    const id = saveEventListingDraft(
      {
        eventName: "Accessible football meetup",
        domain: "Sports",
        eventDate: "2026-10-12",
        eventEndDate: "2026-10-14",
        startTime: "10:00",
        city: "Pune",
        mode: "Hybrid",
        audiences: ["Students"],
        sports: ["Football"],
        accessibility: ["Wheelchair access"],
        availability: ["Tickets left"],
      },
      "free",
      "published",
    );
    const saved = readEventListingDrafts()[0]!;
    const listing = eventListingToSacEvent({
      ...saved,
      createdAt: "2026-08-03T10:00:00.000Z",
      popularity: 4,
      verifiedOrganizer: true,
    });

    expect(listing).toMatchObject({
      mode: "Hybrid",
      eventDateISO: "2026-10-12",
      eventEndDateISO: "2026-10-14",
      date: "12 Oct 2026 – 14 Oct 2026",
      createdAt: "2026-08-03T10:00:00.000Z",
      popularity: 4,
      verifiedOrganizer: true,
      audiences: ["Students"],
      sports: ["Football"],
      accessibility: ["Wheelchair access"],
      availability: ["Tickets left"],
    });
    expect(listing.slug).toBe(eventListingSlug(id));
  });

  it("normalizes common Mangalore spellings so listings share one city label", () => {
    const makeListing = (city: string): EventListingDraft => ({
      id: city,
      values: { eventName: "City event", domain: "Culture", city },
      paid: "free",
      savedAt: "2026-01-01T00:00:00.000Z",
      status: "published",
    });

    expect(eventListingToSacEvent(makeListing("managlore")).city).toBe("Mangalore");
    expect(eventListingToSacEvent(makeListing(" MANGALORE ")).city).toBe("Mangalore");
  });

  it("stores up to six event photos and uses the first photo as the event card image", () => {
    const images = Array.from({ length: 6 }, (_, index) => `data:image/jpeg;base64,photo-${index}`);
    const id = saveEventListingDraft(
      { eventName: "Photo gallery" },
      "free",
      "published",
      undefined,
      images,
    );
    const listing = readEventListingDrafts()[0]!;

    expect(listing.imageDataUrls).toEqual(images);
    expect(eventListingToSacEvent(listing).img).toBe(images[0]);
    expect(eventListingToSacEvent(listing).gallery).toEqual(images);
    expect(() =>
      saveEventListingDraft({ eventName: "Too many photos" }, "free", "draft", undefined, [
        ...images,
        "seventh",
      ]),
    ).toThrow("Choose no more than 6 event images.");
    expect(readEventListingDrafts()[0]?.id).toBe(id);
  });

  it("appends newly selected event photos without replacing the existing gallery", () => {
    const currentImages = ["saved-one", "saved-two"];
    const selectedImages = ["new-one"];

    expect(appendEventListingImages(currentImages, selectedImages)).toEqual([
      "saved-one",
      "saved-two",
      "new-one",
    ]);
    expect(() =>
      appendEventListingImages(
        Array.from({ length: 6 }, (_, index) => `saved-${index}`),
        ["new-one"],
      ),
    ).toThrow("Choose no more than 6 event images.");
  });

  it("clears the saved gallery when all event photos are removed", () => {
    const images = ["data:image/jpeg;base64,photo-one"];
    const replacementImages = ["data:image/jpeg;base64,photo-two"];
    const id = saveEventListingDraft(
      { eventName: "Photo gallery" },
      "free",
      "published",
      undefined,
      images,
    );
    saveEventListingDraft(
      { eventName: "Photo gallery" },
      "free",
      "published",
      id,
      replacementImages,
    );
    expect(readEventListingDrafts()[0]?.imageDataUrls).toEqual(replacementImages);

    saveEventListingDraft({ eventName: "Photo gallery" }, "free", "published", id, []);
    const listing = readEventListingDrafts()[0]!;

    expect(listing.imageDataUrls).toEqual([]);
    expect(eventListingToSacEvent(listing)).not.toHaveProperty("img");
    expect(eventListingToSacEvent(listing)).not.toHaveProperty("gallery");
  });

  it("maps server-uploaded event photos into the public event gallery", () => {
    saveEventListingDraft({ eventName: "Photo gallery" }, "free", "published");
    const listing = readEventListingDrafts()[0]!;
    const images = ["/php-api/media/photo-one", "/php-api/media/photo-two"];

    expect(eventListingToSacEvent({ ...listing, imageUrls: images })).toMatchObject({
      img: images[0],
      gallery: images,
    });
  });

  it("center-crops uploaded photo dimensions to the 3:4 gallery ratio", () => {
    expect(getCenterCropRect(1600, 900)).toEqual({ x: 462.5, y: 0, width: 675, height: 900 });
    expect(getCenterCropRect(600, 1000)).toEqual({ x: 0, y: 100, width: 600, height: 800 });
    expect(getCenterCropRect(768, 1024)).toEqual({ x: 0, y: 0, width: 768, height: 1024 });
  });

  it("resizes uploaded photos into an exact 3:4 JPEG", async () => {
    const bitmap = { width: 1600, height: 900, close: vi.fn() } as unknown as ImageBitmap;
    const context = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toDataURL: vi.fn(() => "data:image/jpeg;base64,dGVzdA=="),
    } as unknown as HTMLCanvasElement;
    const createElement = vi.spyOn(document, "createElement").mockReturnValue(canvas);
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));

    try {
      const result = await imageFileToDataUrl(
        new File(["image"], "photo.png", { type: "image/png" }),
      );

      expect(result).toBe("data:image/jpeg;base64,dGVzdA==");
      expect(canvas.width / canvas.height).toBe(3 / 4);
      expect(context.drawImage).toHaveBeenCalledWith(bitmap, 462.5, 0, 675, 900, 0, 0, 675, 900);
      expect(bitmap.close).toHaveBeenCalledOnce();
    } finally {
      createElement.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("does not add a sample image when a published listing has no uploaded image", () => {
    const event = eventListingToSacEvent({
      id: "image-free",
      values: { eventName: "Image-free event", domain: "Sports" },
      paid: "free",
      savedAt: "2026-01-01T00:00:00.000Z",
      status: "published",
    });

    expect(event.img).toBeUndefined();
    expect(event.gallery).toBeUndefined();
  });
});
