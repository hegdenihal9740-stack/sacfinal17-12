import { describe, expect, it } from "vitest";
import type { SacEvent } from "@/lib/data";
import { canonicalAudienceSelection, filterAndSortEvents, getDomainMetadataFields, getEventTiming, normalizeAudienceSelection } from "@/lib/event-filters";

const makeEvent = (overrides: Partial<SacEvent>): SacEvent => ({
  slug: "",
  name: "",
  category: "Sports",
  city: "",
  state: "",
  venue: "",
  date: "",
  time: "",
  price: 0,
  w: 0,
  h: 0,
  mode: "Offline",
  organizer: "",
  description: "",
  ...overrides,
});

const fixtures: SacEvent[] = [
  {
    ...makeEvent({}),
    slug: "verified-sports",
    name: "National Athletics",
    city: "Pune",
    price: 250,
    eventDateISO: "2026-10-12",
    createdAt: "2026-08-03T10:00:00.000Z",
    popularity: 3,
    verifiedOrganizer: true,
    mode: "Hybrid",
    audiences: ["Students"],
    sports: ["Football"],
    accessibility: ["Wheelchair access"],
  },
  {
    ...makeEvent({ category: "Arts" }),
    slug: "online-arts",
    name: "Online arts session",
    city: "Pune",
    price: 700,
    eventDateISO: "2026-10-13",
    createdAt: "2026-08-05T10:00:00.000Z",
    popularity: 8,
    verifiedOrganizer: false,
    mode: "Online",
    audiences: ["All ages"],
    artsMedia: ["Music"],
  },
  {
    ...makeEvent({ category: "Culture" }),
    slug: "free-family-event",
    name: "Family cultural event",
    price: 0,
    eventDateISO: "2026-10-10",
    createdAt: "2026-08-01T10:00:00.000Z",
    popularity: 1,
    verifiedOrganizer: true,
    mode: "Offline",
    audiences: ["Families"],
  },
];

describe("event filters", () => {
  it("selects all audience categories with All ages and clears the group when deselected", () => {
    expect(normalizeAudienceSelection(["All ages"], "All ages", true)).toEqual([
      "All ages",
      "Students",
      "Professionals",
      "Families",
    ]);
    expect(normalizeAudienceSelection(["All ages", "Students", "Professionals", "Families"], "All ages", false)).toEqual([]);
  });

  it("keeps All ages synchronized with manually selected audiences", () => {
    expect(normalizeAudienceSelection(["Students", "Professionals", "Families"], "Families", true)).toEqual([
      "All ages",
      "Students",
      "Professionals",
      "Families",
    ]);
    expect(normalizeAudienceSelection(["All ages", "Students", "Professionals", "Families"], "Students", false)).toEqual([
      "Professionals",
      "Families",
    ]);
    expect(canonicalAudienceSelection(["All ages", "Students", "Professionals", "Families"])).toEqual(["All ages"]);
  });

  it("shows only domain-specific metadata for the selected event domain", () => {
    expect(getDomainMetadataFields("Sports")).toEqual(["sports"]);
    expect(getDomainMetadataFields("Arts")).toEqual(["artsMedia"]);
    expect(getDomainMetadataFields("Gaming")).toEqual(["gamingPlatforms"]);
    expect(getDomainMetadataFields("Tech")).toEqual([]);
    expect(getDomainMetadataFields("")).toEqual([]);
  });

  it("combines search, date, city, price, metadata and organizer verification filters", () => {
    expect(
      filterAndSortEvents(fixtures, {
        q: "national",
        city: "Pune",
        date: "2026-10-12",
        maxPrice: 250,
        modes: ["Hybrid"],
        audiences: ["Students"],
        sports: ["Football"],
        accessibility: ["Wheelchair access"],
        verifiedOnly: true,
      }).map((event) => event.slug),
    ).toEqual(["verified-sports"]);
  });

  it("includes All ages events for every specific audience filter", () => {
    expect(
      filterAndSortEvents(fixtures, { audiences: ["Students"] }).map((event) => event.slug),
    ).toEqual(["verified-sports", "online-arts"]);
  });

  it("treats multiple selected values as alternatives and free as an exact zero price", () => {
    expect(
      filterAndSortEvents(fixtures, { audiences: ["Students", "Families"] }).map(
        (event) => event.slug,
      ),
    ).toEqual(["verified-sports", "online-arts", "free-family-event"]);
    expect(filterAndSortEvents(fixtures, { free: true }).map((event) => event.slug)).toEqual([
      "free-family-event",
    ]);
  });

  it("sorts by soonest date, submission time, price and saved-event popularity", () => {
    expect(filterAndSortEvents(fixtures, { sort: "soonest" }).map((event) => event.slug)).toEqual([
      "free-family-event",
      "verified-sports",
      "online-arts",
    ]);
    expect(filterAndSortEvents(fixtures, { sort: "newest" }).map((event) => event.slug)).toEqual([
      "online-arts",
      "verified-sports",
      "free-family-event",
    ]);
    expect(filterAndSortEvents(fixtures, { sort: "price" }).map((event) => event.slug)).toEqual([
      "free-family-event",
      "verified-sports",
      "online-arts",
    ]);
    expect(
      filterAndSortEvents(fixtures, { sort: "popularity" }).map((event) => event.slug),
    ).toEqual(["online-arts", "verified-sports", "free-family-event"]);
  });

  it("classifies events as ongoing, upcoming, or past without overlapping statuses", () => {
    const now = new Date(2026, 11, 3, 12, 0);

    expect(getEventTiming(makeEvent({
      eventDateISO: "2026-12-03",
      time: "09:00",
      endTime: "15:00",
    }), now)).toBe("ongoing");
    expect(getEventTiming(makeEvent({
      eventDateISO: "2026-12-03",
      time: "18:00",
      endTime: "20:00",
    }), now)).toBe("upcoming");
    expect(getEventTiming(makeEvent({
      eventDateISO: "2026-12-03",
      time: "09:00",
      endTime: "11:00",
    }), now)).toBe("past");
    expect(getEventTiming(makeEvent({
      eventDateISO: "2026-12-02",
      time: "23:00",
      endTime: "02:00",
    }), new Date(2026, 11, 3, 1, 0))).toBe("ongoing");
  });

  it("keeps a multi-day event ongoing and matches every date in its range", () => {
    const event = makeEvent({
      slug: "multi-day",
      eventDateISO: "2026-12-02",
      eventEndDateISO: "2026-12-04",
      time: "09:00",
      endTime: "18:00",
    });

    expect(getEventTiming(event, new Date(2026, 11, 3, 12, 0))).toBe("ongoing");
    expect(getEventTiming(event, new Date(2026, 11, 4, 19, 0))).toBe("past");
    expect(filterAndSortEvents([event], { date: "2026-12-03" })).toEqual([event]);
    expect(filterAndSortEvents([event], { date: "2026-12-05" })).toEqual([]);
  });
});
