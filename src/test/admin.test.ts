import { describe, expect, it } from "vitest";
import { filterAdminEvents, hasAdminAccess, type AdminEvent } from "@/lib/admin";

const makeEvent = (overrides: Partial<AdminEvent> = {}): AdminEvent => ({
  id: "event-1",
  values: { eventName: "City Run", eventCategory: "Running", domain: "Sports", city: "Pune", venue: "Central Park", eventDate: "2026-12-20" },
  status: "pending_review",
  paid: false,
  ownerName: "Asha",
  ownerEmail: "asha@example.com",
  verifiedOrganizer: false,
  ...overrides,
});

describe("admin panel access", () => {
  it("allows accounts with the admin role", () => {
    expect(hasAdminAccess({ roles: ["member", "admin"] })).toBe(true);
  });
  it("denies members and organizers without the admin role", () => {
    expect(hasAdminAccess({ roles: ["member", "organizer", "verified_organizer"] })).toBe(false);
  });
  it("denies signed-out visitors", () => {
    expect(hasAdminAccess(null)).toBe(false);
  });
});

describe("admin event filters", () => {
  const events = [
    makeEvent(),
    makeEvent({
      id: "event-2",
      values: { eventName: "City Marathon", eventCategory: "Running", domain: "Sports", city: "Mumbai", venue: "Marine Drive", eventDate: "2026-12-12" },
      status: "published",
      paid: true,
    }),
    makeEvent({
      id: "event-3",
      values: { eventName: "Art Fair", eventCategory: "Visual arts", domain: "Arts", city: "Pune", venue: "Gallery", eventDate: "2026-12-15" },
    }),
  ];

  it("combines status, category, city, price, and search filters", () => {
    expect(filterAdminEvents(events, {
      status: "pending_review",
      search: "central",
      category: "Sports",
      city: "Pune",
      ticketType: "free",
      sortBy: "soonest",
    }).map(event => event.id)).toEqual(["event-1"]);
  });

  it("filters by the top-level domain, not the free-text event category", () => {
    expect(filterAdminEvents(events, {
      status: "all",
      search: "",
      category: "Sports",
      city: "all",
      ticketType: "all",
      sortBy: "soonest",
    }).map(event => event.id)).toEqual(["event-2", "event-1"]);
  });

  it("sorts matching events by date and name", () => {
    const filters = { status: "all" as const, search: "", category: "all", city: "all", ticketType: "all" as const };
    expect(filterAdminEvents(events, { ...filters, sortBy: "soonest" }).map(event => event.id))
      .toEqual(["event-2", "event-3", "event-1"]);
    expect(filterAdminEvents(events, { ...filters, sortBy: "name" }).map(event => event.values.eventName))
      .toEqual(["Art Fair", "City Marathon", "City Run"]);
  });
});