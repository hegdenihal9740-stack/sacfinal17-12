type Row = Record<string, unknown>;
type ListingValues = Record<string, string | string[]>;

const fail = (message: string): never => {
  throw new Error(message);
};

export function parseTicketPrice(value: string): number | null {
  const v = value.trim();
  if (!/^(?:₹\s*)?[0-9][0-9,]*(?:\.[0-9]{1,2})?$/u.test(v)) return null;
  const normalized = v.replace(/[,₹ ]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const price = Number(normalized);
  return price >= 1 && price <= 99999999 ? price : null;
}

export function ticketPriceFromValues(values: Row, type: string): number | null {
  const key = type === "vip" ? "vipTicketPrice" : "generalTicketPrice";
  const value = values[key] ?? (type === "general" ? (values["ticketPrice"] ?? "") : "");
  return typeof value === "string" && value.trim() !== "" ? parseTicketPrice(value) : null;
}

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function validTime(time: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(time);
}

const VALID_DOMAINS = ["Sports", "Music", "Culture", "Gaming", "Arts", "Festivals", "Tech"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateListing(
  values: Row,
  requireComplete: boolean,
  paid: boolean,
): ListingValues {
  const limits: Record<string, number> = {
    eventName: 160,
    domain: 40,
    eventCategory: 100,
    eventDate: 40,
    eventEndDate: 40,
    startTime: 40,
    endTime: 40,
    city: 100,
    state: 100,
    venue: 200,
    organizerName: 160,
    contactEmail: 255,
    contactPhone: 20,
    description: 4000,
    ticketPrice: 30,
    generalTicketPrice: 30,
    vipTicketPrice: 30,
    registrationInfo: 1000,
    registrationLink: 500,
    locationLink: 500,
    mode: 20,
  };
  const multi: Record<string, string[]> = {
    audiences: ["All ages", "Students", "Professionals", "Families"],
    sports: ["Athletics", "Football", "Kabaddi", "Cricket"],
    artsMedia: ["Theatre", "Music", "Visual", "Dance"],
    gamingPlatforms: ["PC", "Mobile", "Console"],
    accessibility: ["Wheelchair access", "Sign language"],
    availability: ["Tickets left", "Waitlist"],
  };
  const out: ListingValues = {};
  for (const [key, raw] of Object.entries(values)) {
    const options = multi[key];
    if (options) {
      if (!Array.isArray(raw) || raw.length > options.length)
        fail("One or more event filters are invalid.");
      for (const option of raw as unknown[]) {
        if (typeof option !== "string" || !options.includes(option))
          fail("One or more event filters are invalid.");
      }
      out[key] = [...new Set(raw as string[])];
      continue;
    }
    const limit = limits[key];
    if (limit === undefined || typeof raw !== "string") continue;
    const value = raw.trim();
    if ([...value].length > limit) fail("One or more event fields are too long.");
    out[key] = value;
  }
  if (typeof out["mode"] === "string" && !["Offline", "Online", "Hybrid"].includes(out["mode"]))
    fail("Choose a valid event format.");
  if (typeof out["domain"] === "string" && !VALID_DOMAINS.includes(out["domain"]))
    fail("Choose a valid event domain.");
  if (typeof out["eventDate"] === "string" && !validDate(out["eventDate"]))
    fail("Enter a valid event date.");
  if (typeof out["eventEndDate"] === "string" && out["eventEndDate"] !== "") {
    if (!validDate(out["eventEndDate"])) fail("Enter a valid event end date.");
    if (
      typeof out["eventDate"] === "string" &&
      out["eventDate"] !== "" &&
      out["eventEndDate"] < out["eventDate"]
    )
      fail("The event end date must be on or after the start date.");
  }
  if (typeof out["startTime"] === "string" && !validTime(out["startTime"]))
    fail("Enter a valid start time.");
  if (typeof out["endTime"] === "string" && out["endTime"] !== "" && !validTime(out["endTime"]))
    fail("Enter a valid end time.");
  if (requireComplete) {
    for (const required of [
      "eventName",
      "domain",
      "eventDate",
      "city",
      "venue",
      "organizerName",
      "contactEmail",
      "contactPhone",
      "description",
    ]) {
      if (typeof out[required] !== "string" || !out[required])
        fail("Complete all required event details before publishing.");
    }
    if (typeof out["eventDate"] === "string" && out["eventDate"] < localDateISO())
      fail("Choose today or a future event date.");
  }
  for (const field of ["generalTicketPrice", "vipTicketPrice", "ticketPrice"]) {
    if (typeof out[field] === "string" && out[field] && parseTicketPrice(out[field]) === null)
      fail("Enter a valid ticket price.");
  }
  if (paid && requireComplete && ticketPriceFromValues(out, "general") === null)
    fail("Enter a General ticket price before publishing a paid event.");
  if (typeof out["contactEmail"] === "string" && !EMAIL.test(out["contactEmail"]))
    fail("Enter a valid organizer email address.");
  if (typeof out["contactPhone"] === "string" && !/^[0-9+\s-]{7,20}$/.test(out["contactPhone"]))
    fail("Enter a valid contact phone number.");
  if (
    typeof out["registrationLink"] === "string" &&
    out["registrationLink"] !== "" &&
    !isHttpUrl(out["registrationLink"])
  )
    fail("Enter a valid registration link.");
  if (
    typeof out["locationLink"] === "string" &&
    out["locationLink"] !== "" &&
    !isHttpUrl(out["locationLink"])
  )
    fail("Enter a valid location link.");
  return out;
}

function localDateISO(): string {
  const date = new Date();
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function deriveDefaultUsername(email: string, userId: string): string {
  const local = (email.split("@")[0] ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 28);
  const suffix =
    userId
      .replace(/[^a-f0-9]/gi, "")
      .slice(0, 6)
      .toLowerCase() || "member";
  return local ? `${local}-${suffix}` : `member-${suffix}`;
}
