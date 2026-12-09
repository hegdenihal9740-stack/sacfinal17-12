import type { Category, SacEvent } from "@/lib/data";

export const eventMetadataOptions = {
  modes: ["Offline", "Online", "Hybrid"],
  audiences: ["All ages", "Students", "Professionals", "Families"],
  sports: ["Athletics", "Football", "Kabaddi", "Cricket"],
  artsMedia: ["Theatre", "Music", "Visual", "Dance"],
  gamingPlatforms: ["PC", "Mobile", "Console"],
  accessibility: ["Wheelchair access", "Sign language"],
  availability: ["Tickets left", "Waitlist"],
} as const;

const audienceCategories = eventMetadataOptions.audiences.filter((option) => option !== "All ages");
const allAudienceOptions: readonly string[] = eventMetadataOptions.audiences;

export function normalizeAudienceSelection(
  values: readonly string[],
  changedOption?: string,
  checked?: boolean,
): string[] {
  if (changedOption === "All ages") {
    return checked ? [...eventMetadataOptions.audiences] : [];
  }
  if (!changedOption && values.includes("All ages")) {
    return [...eventMetadataOptions.audiences];
  }

  const selected = new Set(values.filter((value) => allAudienceOptions.includes(value)));
  selected.delete("All ages");
  if (changedOption && checked) selected.add(changedOption);
  if (changedOption && !checked) selected.delete(changedOption);
  if (audienceCategories.every((option) => selected.has(option))) selected.add("All ages");
  return eventMetadataOptions.audiences.filter((option) => selected.has(option));
}

export function canonicalAudienceSelection(values: readonly string[]): string[] {
  const normalized = normalizeAudienceSelection(values);
  return normalized.includes("All ages") ? ["All ages"] : normalized;
}

export type EventMetadataField = "sports" | "artsMedia" | "gamingPlatforms";

const eventMetadataFieldsByDomain: Partial<Record<Category, readonly EventMetadataField[]>> = {
  Sports: ["sports"],
  Music: ["artsMedia"],
  Culture: ["artsMedia"],
  Gaming: ["gamingPlatforms"],
  Arts: ["artsMedia"],
  Festivals: ["artsMedia"],
};

export function getDomainMetadataFields(domain: Category | ""): readonly EventMetadataField[] {
  return domain ? (eventMetadataFieldsByDomain[domain] ?? []) : [];
}

export type EventSort = "relevance" | "soonest" | "newest" | "price" | "popularity";

export type EventFilterSearch = {
  q?: string | undefined;
  city?: string | undefined;
  category?: string | undefined;
  date?: string | undefined;
  maxPrice?: number | undefined;
  free?: boolean | undefined;
  modes?: string[] | undefined;
  audiences?: string[] | undefined;
  sports?: string[] | undefined;
  artsMedia?: string[] | undefined;
  gamingPlatforms?: string[] | undefined;
  accessibility?: string[] | undefined;
  availability?: string[] | undefined;
  verifiedOnly?: boolean | undefined;
  sort?: EventSort | undefined;
};

function hasSelectedValue(selected: string[] | undefined, values: string[] | undefined): boolean {
  return !selected?.length || !!values?.some((value) => selected.includes(value));
}

function matchesAudience(selected: string[] | undefined, values: string[] | undefined): boolean {
  if (!selected?.length) return true;
  if (values?.includes("All ages") && audienceCategories.some((option) => selected.includes(option))) return true;
  return hasSelectedValue(selected, values);
}

function eventSearchText(event: SacEvent): string {
  return [
    event.name,
    event.city,
    event.state,
    event.category,
    event.organizer,
    event.venue,
    event.description,
    ...(event.audiences?.includes("All ages") ? audienceCategories : event.audiences ?? []),
    ...(event.sports ?? []),
    ...(event.artsMedia ?? []),
    ...(event.gamingPlatforms ?? []),
  ]
    .join(" ")
    .toLocaleLowerCase();
}

export type EventTiming = "ongoing" | "upcoming" | "past";

function parseEventTime(value: string | undefined): { hours: number; minutes: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? "");
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null;
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isISODate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function eventOccursOnDate(event: SacEvent, date: string): boolean {
  const startDate = event.eventDateISO;
  if (!isISODate(startDate)) return false;
  const endDate =
    isISODate(event.eventEndDateISO) && event.eventEndDateISO >= startDate
      ? event.eventEndDateISO
      : startDate;
  return startDate <= date && date <= endDate;
}

export function getEventTiming(
  event: Pick<SacEvent, "eventDateISO" | "eventEndDateISO" | "time" | "endTime">,
  now = new Date(),
): EventTiming {
  const date = event.eventDateISO;
  if (!isISODate(date)) return "upcoming";

  const [, yearValue, monthValue, dayValue] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)!;
  const year = Number(yearValue);
  const month = Number(monthValue) - 1;
  const day = Number(dayValue);
  const endDate = isISODate(event.eventEndDateISO) && event.eventEndDateISO >= date
    ? event.eventEndDateISO
    : date;
  const start = parseEventTime(event.time);
  if (!start) {
    const today = localDateKey(now);
    if (today < date) return "upcoming";
    if (today > endDate) return "past";
    return today > date || endDate > date ? "ongoing" : "upcoming";
  }

  const startsAt = new Date(year, month, day, start.hours, start.minutes);
  const end = parseEventTime(event.endTime);
  const endDateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate)!;
  const endsAt = end
    ? new Date(
        Number(endDateParts[1]),
        Number(endDateParts[2]) - 1,
        Number(endDateParts[3]),
        end.hours,
        end.minutes,
      )
    : new Date(Number(endDateParts[1]), Number(endDateParts[2]) - 1, Number(endDateParts[3]) + 1);
  if (endsAt <= startsAt) endsAt.setDate(endsAt.getDate() + 1);

  if (now < startsAt) return "upcoming";
  if (now >= endsAt) return "past";
  return "ongoing";
}

export function filterAndSortEvents(events: SacEvent[], filters: EventFilterSearch): SacEvent[] {
  const query = filters.q?.trim().toLocaleLowerCase();
  const result = events.filter(
    (event) =>
      (!filters.category || event.category === filters.category) &&
      (!filters.city || event.city === filters.city) &&
      (!filters.date || eventOccursOnDate(event, filters.date)) &&
      (filters.maxPrice === undefined || event.price <= filters.maxPrice) &&
      (!filters.free || event.price === 0) &&
      hasSelectedValue(filters.modes, [event.mode]) &&
      matchesAudience(filters.audiences, event.audiences) &&
      hasSelectedValue(filters.sports, event.sports) &&
      hasSelectedValue(filters.artsMedia, event.artsMedia) &&
      hasSelectedValue(filters.gamingPlatforms, event.gamingPlatforms) &&
      hasSelectedValue(filters.accessibility, event.accessibility) &&
      hasSelectedValue(filters.availability, event.availability) &&
      (!filters.verifiedOnly || event.verifiedOrganizer === true) &&
      (!query || eventSearchText(event).includes(query)),
  );

  if (filters.sort === "price") return result.sort((a, b) => a.price - b.price);
  if (filters.sort === "soonest") {
    return result.sort((a, b) =>
      (a.eventDateISO ?? "9999-12-31").localeCompare(b.eventDateISO ?? "9999-12-31"),
    );
  }
  if (filters.sort === "newest") {
    return result.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  }
  if (filters.sort === "popularity") {
    return result.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  }
  return result;
}
