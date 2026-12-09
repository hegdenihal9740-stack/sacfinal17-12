import { describe, expect, it } from "vitest";
import {
  deriveDefaultUsername,
  parseTicketPrice,
  ticketPriceFromValues,
  validateListing,
} from "@/lib/listing-validation";

describe("ticket prices", () => {
  it("accepts rupee amounts with commas", () => {
    expect(parseTicketPrice("₹ 1,499")).toBe(1499);
  });
  it("rejects zero and malformed prices", () => {
    expect(parseTicketPrice("0")).toBeNull();
    expect(parseTicketPrice("12.345")).toBeNull();
  });
  it("falls back to ticketPrice for General but not VIP", () => {
    expect(ticketPriceFromValues({ ticketPrice: "250" }, "general")).toBe(250);
    expect(ticketPriceFromValues({ ticketPrice: "250" }, "vip")).toBeNull();
  });
});

describe("event listing validation", () => {
  const complete = {
    eventName: "Run",
    domain: "Sports",
    eventDate: "2026-12-20",
    city: "Pune",
    venue: "Track",
    organizerName: "SAC",
    contactEmail: "a@b.co",
    contactPhone: "9876543210",
    description: "Fun",
  };
  it("requires all details before publishing", () => {
    expect(() => validateListing({ eventName: "Run" }, true, false)).toThrow(
      "Complete all required event details before publishing.",
    );
  });
  it("requires a General price for a paid event being published", () => {
    expect(() => validateListing(complete, true, true)).toThrow(
      "Enter a General ticket price before publishing a paid event.",
    );
  });
  it("rejects an impossible date", () => {
    expect(() => validateListing({ ...complete, eventDate: "2026-02-30" }, false, false)).toThrow(
      "Enter a valid event date.",
    );
  });
  it("rejects an invalid end date or an end date before the start date", () => {
    expect(() =>
      validateListing({ ...complete, eventEndDate: "2026-02-30" }, false, false),
    ).toThrow("Enter a valid event end date.");
    expect(() =>
      validateListing({ ...complete, eventEndDate: "2026-12-19" }, false, false),
    ).toThrow("The event end date must be on or after the start date.");
  });
  it("allows blank optional date, time, and link fields for one-day events", () => {
    expect(
      validateListing(
        {
          ...complete,
          eventEndDate: "",
          endTime: "",
          registrationLink: "",
          locationLink: "",
        },
        true,
        false,
      ),
    ).toMatchObject({
      eventDate: "2026-12-20",
      eventEndDate: "",
      endTime: "",
      registrationLink: "",
      locationLink: "",
    });
  });
  it("only compares the end date when a start date is present", () => {
    expect(
      validateListing({ eventEndDate: "2026-12-22" }, false, false),
    ).toMatchObject({ eventEndDate: "2026-12-22" });
  });
  it("rejects publishing an event dated in the past", () => {
    expect(() =>
      validateListing({ ...complete, eventDate: "2000-01-01" }, true, false),
    ).toThrow("Choose today or a future event date.");
  });
  it("rejects unsupported event domains and malformed times", () => {
    expect(() => validateListing({ ...complete, domain: "Unknown" }, false, false)).toThrow(
      "Choose a valid event domain.",
    );
    expect(() => validateListing({ ...complete, startTime: "25:99" }, false, false)).toThrow(
      "Enter a valid start time.",
    );
    expect(() => validateListing({ ...complete, endTime: "noon" }, false, false)).toThrow(
      "Enter a valid end time.",
    );
  });
  it("accepts a valid multi-day listing with start and end times", () => {
    expect(
      validateListing(
        { ...complete, eventEndDate: "2026-12-22", startTime: "09:30", endTime: "18:00" },
        true,
        false,
      ),
    ).toMatchObject({
      eventDate: "2026-12-20",
      eventEndDate: "2026-12-22",
      startTime: "09:30",
      endTime: "18:00",
    });
  });
});

describe("default community usernames", () => {
  it("derives distinct valid handles for different users without colliding on 'member'", () => {
    const a = deriveDefaultUsername(
      "alice+test@example.com",
      "11111111-2222-3333-4444-555555555555",
    );
    const b = deriveDefaultUsername(
      "alice+test@example.com",
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    );
    expect(a).toMatch(/^[a-z0-9._-]{1,40}$/);
    expect(b).toMatch(/^[a-z0-9._-]{1,40}$/);
    expect(a).not.toBe(b);
    expect(a).not.toBe("member");
  });
});
