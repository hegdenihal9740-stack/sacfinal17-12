import { useEffect, useState, useSyncExternalStore } from "react";
import type { Category, SacEvent } from "@/lib/data";
import { canonicalAudienceSelection } from "@/lib/event-filters";
import { apiRequest } from "@/lib/api";
import { isBusinessAccount, useSacAccount } from "@/lib/auth";

export type EventListingValues = Record<string, string | string[]> & {
  eventName?: string;
  domain?: string;
  eventCategory?: string;
  eventDate?: string;
  eventEndDate?: string;
  startTime?: string;
  endTime?: string;
  city?: string;
  state?: string;
  venue?: string;
  organizerName?: string;
  contactEmail?: string;
  contactPhone?: string;
  description?: string;
  ticketPrice?: string;
  generalTicketPrice?: string;
  vipTicketPrice?: string;
  registrationInfo?: string;
  registrationLink?: string;
  locationLink?: string;
  mode?: string;
  audiences?: string[];
  sports?: string[];
  artsMedia?: string[];
  gamingPlatforms?: string[];
  accessibility?: string[];
  availability?: string[];
};

export function sanitizeContactPhone(value: string): string {
  return value.replace(/\D/g, "").slice(0, 10);
}

export type EventListingDraft = {
  id: string;
  slug?: string;
  values: EventListingValues;
  paid: "free" | "paid";
  savedAt: string;
  status: "draft" | "pending_review" | "published" | "needs_changes" | "cancelled";
  imageDataUrl?: string;
  imageDataUrls?: string[];
  imageUrls?: string[];
  reviewNote?: string;
  ownerUsername?: string;
  ownerUserId?: string;
  hasPublishedVersion?: boolean;
  createdAt?: string;
  popularity?: number;
  verifiedOrganizer?: boolean;
};

export function eventListingValuesFromForm(form: HTMLFormElement): EventListingValues {
  const checkboxFields = new Set(
    Array.from(form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name]'), (field) => field.name),
  );
  const values: EventListingValues = {};
  new FormData(form).forEach((value, key) => {
    if (typeof value !== "string") return;
    const current = values[key];
    if (checkboxFields.has(key)) {
      values[key] = Array.isArray(current) ? [...current, value] : current === undefined ? [value] : [current, value];
    } else if (current === undefined) {
      values[key] = value;
    } else if (Array.isArray(current)) {
      values[key] = [...current, value];
    } else {
      values[key] = [current, value];
    }
  });
  if (Array.isArray(values.audiences)) {
    values.audiences = canonicalAudienceSelection(values.audiences);
  }
  return values;
}

export function isEventVisible(draft: EventListingDraft): boolean {
  return draft.status === "published";
}

export function eventListingSlug(id: string): string {
  return `submitted-${id}`;
}

function normalizeListingCity(city: string | undefined): string {
  const normalized = city?.trim().replace(/\s+/g, " ") ?? "";
  if (/^(?:managlore|mangalore)$/i.test(normalized)) return "Mangalore";
  return normalized || "City to be announced";
}

function isValidISODate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function formatEventDateRange(startDate: string | undefined, endDate: string | undefined): string {
  if (!startDate) return "";
  const formatDate = (date: string) =>
    isValidISODate(date)
      ? new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : date;
  const validEndDate =
    isValidISODate(startDate) && isValidISODate(endDate) && endDate > startDate
      ? endDate
      : undefined;
  return `${formatDate(startDate)}${validEndDate ? ` – ${formatDate(validEndDate)}` : ""}`;
}

export function eventListingToSacEvent(draft: EventListingDraft): SacEvent {
  const values = draft.values;
  const rawDate = values.eventDate ?? "";
  const eventDateISO = isValidISODate(rawDate) ? rawDate : undefined;
  const rawEndDate = values.eventEndDate ?? "";
  const eventEndDateISO =
    eventDateISO &&
    rawEndDate > rawDate &&
    isValidISODate(rawEndDate)
      ? rawEndDate
      : undefined;
  const date = eventDateISO
    ? formatEventDateRange(eventDateISO, eventEndDateISO)
    : rawDate || "Date to be announced";
  const category = values.domain as Category;
  const parseTicketPrice = (value: string | undefined) => {
    const price = Number((value ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(price) && price > 0 ? price : 0;
  };
  const generalPrice = parseTicketPrice(values.generalTicketPrice ?? values.ticketPrice);
  const vipPrice = parseTicketPrice(values.vipTicketPrice);
  const ticketTiers = draft.paid === "paid" && generalPrice
    ? [
        { type: "general" as const, label: "General" as const, price: generalPrice },
        ...(vipPrice ? [{ type: "vip" as const, label: "VIP" as const, price: vipPrice }] : []),
      ]
    : [];
  const price = ticketTiers.length ? Math.min(...ticketTiers.map((tier) => tier.price)) : 0;
  const listValue = (value: string | string[] | undefined): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : typeof value === "string"
        ? [value]
        : [];
  const audiences = canonicalAudienceSelection(listValue(values.audiences));
  const images = draft.imageUrls?.length
    ? draft.imageUrls
    : draft.imageDataUrls?.length
      ? draft.imageDataUrls
      : draft.imageDataUrl
        ? [draft.imageDataUrl]
        : [];

  return {
    slug: draft.slug ?? eventListingSlug(draft.id),
    name: values.eventName || "Untitled event",
    category,
    city: normalizeListingCity(values.city),
    state: values.state || "State to be announced",
    venue: values.venue || "Venue to be announced",
    date,
    time: values.startTime || "Time to be announced",
    ...(values.endTime ? { endTime: values.endTime } : {}),
    price,
    ...(ticketTiers.length ? { ticketTiers } : {}),
    ...(images[0] ? { img: images[0] } : {}),
    ...(images.length > 1 ? { gallery: images } : {}),
    w: 768,
    h: 1024,
    mode: values.mode === "Online" || values.mode === "Hybrid" ? values.mode : "Offline",
    organizer: values.organizerName || "Event organizer",
    description: values.description || "",
    ...(values.registrationLink ? { registrationLink: values.registrationLink } : {}),
    ...(eventDateISO ? { eventDateISO } : {}),
    ...(eventEndDateISO ? { eventEndDateISO } : {}),
    ...(draft.createdAt ? { createdAt: draft.createdAt } : { createdAt: draft.savedAt }),
    popularity: draft.popularity ?? 0,
    verifiedOrganizer: draft.verifiedOrganizer ?? false,
    ...(draft.ownerUsername ? { organizerUsername: draft.ownerUsername } : {}),
    ...(draft.ownerUserId ? { organizerUserId: draft.ownerUserId } : {}),
    audiences,
    sports: listValue(values.sports),
    artsMedia: listValue(values.artsMedia),
    gamingPlatforms: listValue(values.gamingPlatforms),
    accessibility: listValue(values.accessibility),
    availability: listValue(values.availability),
  };
}

export function getCenterCropRect(width: number, height: number) {
  const aspectRatio = 3 / 4;
  const sourceAspectRatio = width / height;

  if (sourceAspectRatio > aspectRatio) {
    const cropWidth = height * aspectRatio;
    return { x: (width - cropWidth) / 2, y: 0, width: cropWidth, height };
  }

  if (sourceAspectRatio < aspectRatio) {
    const cropHeight = width / aspectRatio;
    return { x: 0, y: (height - cropHeight) / 2, width, height: cropHeight };
  }

  return { x: 0, y: 0, width, height };
}

export function appendEventListingImages(
  current: readonly string[],
  added: readonly string[],
): string[] {
  const images = [...current, ...added];
  if (images.length > 6) throw new Error("Choose no more than 6 event images.");
  return images;
}

export async function imageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a valid image file.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image smaller than 5 MB.");

  const bitmap = await createImageBitmap(file);
  try {
    const crop = getCenterCropRect(bitmap.width, bitmap.height);
    const maxDimension = 1440;
    const scale = Math.min(1, maxDimension / crop.height);
    const outputHeight = Math.max(4, Math.floor((crop.height * scale) / 4) * 4);
    const canvas = document.createElement("canvas");
    canvas.width = (outputHeight * 3) / 4;
    canvas.height = outputHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not process this image.");
    context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.68, 0.54, 0.4, 0.3]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= 400_000) return dataUrl;
    }
    throw new Error("This image is too large to save locally. Choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

const AUTOSAVE_KEY = "sac-event-listing-autosave";
const DRAFTS_KEY = "sac-event-listing-drafts";
const CHANGE_EVENT = "sac-event-listings-change";

export type ApiEventListing = {
  id: string;
  slug?: string;
  values: EventListingValues;
  paid: boolean;
  savedAt: string;
  status: EventListingDraft["status"];
  imageUrls?: string[];
  reviewNote?: string;
  ownerUsername?: string | null;
  ownerUserId?: string | null;
  hasPublishedVersion?: boolean;
  createdAt?: string;
  popularity?: number;
  verifiedOrganizer?: boolean;
};

function isDraft(value: unknown): value is EventListingDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<EventListingDraft>;
  return typeof draft.id === "string"
    && typeof draft.values === "object"
    && draft.values !== null
    && (draft.paid === "free" || draft.paid === "paid")
    && typeof draft.savedAt === "string"
    && (draft.reviewNote === undefined || typeof draft.reviewNote === "string")
    && (draft.imageDataUrl === undefined || typeof draft.imageDataUrl === "string")
    && (draft.hasPublishedVersion === undefined || typeof draft.hasPublishedVersion === "boolean")
    && (draft.imageDataUrls === undefined || (Array.isArray(draft.imageDataUrls) && draft.imageDataUrls.length <= 6 && draft.imageDataUrls.every((image) => typeof image === "string")))
    && (draft.imageUrls === undefined || (Array.isArray(draft.imageUrls) && draft.imageUrls.length <= 6 && draft.imageUrls.every((image) => typeof image === "string")))
    && ["draft", "pending_review", "published", "needs_changes", "cancelled"].includes(draft.status ?? "");
}

function parseDrafts(raw: string): EventListingDraft[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved event drafts could not be read.");
  const migrated = parsed.map((value) => {
    if (value && typeof value === "object" && !("status" in value)) {
      return { ...value, status: "draft" };
    }
    return value;
  });
  return migrated.map((value) => {
    if (!isDraft(value)) throw new Error("Saved event drafts could not be read.");
    return value;
  });
}

export function readEventListingAutosave(): Pick<EventListingDraft, "values" | "paid" | "imageDataUrl" | "imageDataUrls" | "imageUrls"> | null {
  const raw = localStorage.getItem(AUTOSAVE_KEY);
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") throw new Error("The saved event form is invalid.");
  const draft = parsed as { values?: unknown; paid?: unknown; imageDataUrl?: unknown; imageDataUrls?: unknown };
  if (typeof draft.values !== "object" || draft.values === null || (draft.paid !== "free" && draft.paid !== "paid")) {
    throw new Error("The saved event form is invalid.");
  }
  if (draft.imageDataUrl !== undefined && typeof draft.imageDataUrl !== "string") throw new Error("The saved event image is invalid.");
  if (draft.imageDataUrls !== undefined && (!Array.isArray(draft.imageDataUrls) || draft.imageDataUrls.length > 6 || !draft.imageDataUrls.every((image) => typeof image === "string"))) {
    throw new Error("The saved event images are invalid.");
  }
  return {
    values: draft.values as EventListingValues,
    paid: draft.paid,
    ...(typeof draft.imageDataUrl === "string" ? { imageDataUrl: draft.imageDataUrl } : {}),
    ...(Array.isArray(draft.imageDataUrls) ? { imageDataUrls: draft.imageDataUrls as string[] } : {}),
  };
}

export function saveEventListingAutosave(values: EventListingValues, paid: "free" | "paid", imageDataUrls?: string | string[]): void {
  const images = typeof imageDataUrls === "string" ? [imageDataUrls] : imageDataUrls;
  if (images && images.length > 6) throw new Error("Choose no more than 6 event images.");
  localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ values, paid, imageDataUrls: images, imageDataUrl: images?.[0] }));
}

export function clearEventListingAutosave(): void {
  localStorage.removeItem(AUTOSAVE_KEY);
}

function createEventListingId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("Secure random IDs are not available in this browser.");
  }

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function readEventListingDrafts(): EventListingDraft[] {
  const raw = localStorage.getItem(DRAFTS_KEY);
  if (!raw) return [];
  return parseDrafts(raw);
}

export function readEventListingDraft(id: string): EventListingDraft | null {
  return readEventListingDrafts().find((draft) => draft.id === id) ?? null;
}

export function saveEventListingDraft(
  values: EventListingValues,
  paid: "free" | "paid",
  status: EventListingDraft["status"] = "draft",
  id?: string,
  imageDataUrls?: string | string[],
): string {
  const newImages = typeof imageDataUrls === "string" ? [imageDataUrls] : imageDataUrls;
  if (newImages && newImages.length > 6) throw new Error("Choose no more than 6 event images.");
  const drafts = readEventListingDrafts();
  const existing = id ? drafts.find((draft) => draft.id === id) : undefined;
  const images = newImages ?? existing?.imageDataUrls ?? (existing?.imageDataUrl ? [existing.imageDataUrl] : undefined);
  const record: EventListingDraft = {
    id: existing?.id ?? id ?? createEventListingId(),
    values,
    paid,
    savedAt: new Date().toISOString(),
    status,
    ...(images?.[0] ? { imageDataUrl: images[0] } : {}),
    ...(images ? { imageDataUrls: images } : {}),
    hasPublishedVersion: existing?.hasPublishedVersion ?? existing?.status === "published",
  };
  if (existing) drafts[drafts.indexOf(existing)] = record;
  else drafts.unshift(record);
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return record.id;
}

export function updateEventListingStatus(id: string, status: EventListingDraft["status"]): void {
  const drafts = readEventListingDrafts();
  const index = drafts.findIndex((draft) => draft.id === id);
  if (index < 0) throw new Error("The event draft could not be found.");
  const draft = drafts[index];
  if (!draft) throw new Error("The event draft could not be found.");
  drafts[index] = { ...draft, status };
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function duplicateEventListing(id: string): string {
  const original = readEventListingDrafts().find((draft) => draft.id === id);
  if (!original) throw new Error("The event draft could not be found.");
  return saveEventListingDraft(original.values, original.paid, "draft", undefined, original.imageDataUrls ?? (original.imageDataUrl ? [original.imageDataUrl] : undefined));
}

export function listingFromApi(item: ApiEventListing): EventListingDraft {
  return {
    id: item.id,
    ...(item.slug ? { slug: item.slug } : {}),
    values: item.values,
    paid: item.paid ? "paid" : "free",
    savedAt: item.savedAt,
    status: item.status,
    ...(item.imageUrls?.length ? { imageUrls: item.imageUrls } : {}),
    ...(item.reviewNote ? { reviewNote: item.reviewNote } : {}),
    ...(item.ownerUsername ? { ownerUsername: item.ownerUsername } : {}),
    ...(item.ownerUserId ? { ownerUserId: item.ownerUserId } : {}),
    hasPublishedVersion: item.hasPublishedVersion ?? item.status === "published",
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    popularity: item.popularity ?? 0,
    verifiedOrganizer: item.verifiedOrganizer ?? false,
  };
}

function replaceDrafts(drafts: EventListingDraft[]) {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export async function loadMyEventListings(userId: string): Promise<EventListingDraft[]> {
  const result = await apiRequest<{ items: ApiEventListing[] }>("/sac/events/mine");
  const remoteItems = [...result.items];
  const localDrafts = readEventListingDrafts();
  const migratedKey = `sac-event-listings-migrated-v1:${userId}`;
  let migratedIds: string[] = [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(migratedKey) ?? "[]");
    if (Array.isArray(stored)) migratedIds = stored.filter((id): id is string => typeof id === "string");
  } catch {
    migratedIds = [];
  }
  const migrated = new Set(migratedIds);
  const remoteIds = new Set(remoteItems.map((item) => item.id));
  for (const draft of localDrafts) {
    if (migrated.has(draft.id)) continue;
    if (remoteIds.has(draft.id)) {
      migrated.add(draft.id);
      continue;
    }
    const embeddedImages = draft.imageDataUrls ?? (draft.imageDataUrl ? [draft.imageDataUrl] : []);
    const body = {
      id: draft.id,
      values: draft.values,
      paid: draft.paid,
      status: "draft" as const,
      ...(embeddedImages.length && embeddedImages.every((image) => image.startsWith("data:image/"))
        ? { imageDataUrls: embeddedImages }
        : {}),
    };
    const imported = await apiRequest<{ item: ApiEventListing }>("/sac/events", { method: "POST", body });
    remoteItems.push(imported.item);
    remoteIds.add(imported.item.id);
    migrated.add(draft.id);
    localStorage.setItem(migratedKey, JSON.stringify([...migrated]));
  }
  const localDraftById = new Map(localDrafts.map((draft) => [draft.id, draft]));
  const drafts = remoteItems.map((item) => {
    const remoteDraft = listingFromApi(item);
    const localDraft = localDraftById.get(remoteDraft.id);
    if (!localDraft) return remoteDraft;

    const localImages = localDraft.imageDataUrls ?? (localDraft.imageDataUrl ? [localDraft.imageDataUrl] : []);
    return {
      ...remoteDraft,
      values: { ...localDraft.values, ...remoteDraft.values },
      ...(!remoteDraft.imageUrls?.length && localImages.length
        ? { imageDataUrls: localImages, imageDataUrl: localImages[0] }
        : {}),
    };
  });
  replaceDrafts(drafts);
  return drafts;
}

export async function syncEventListingDraft(id: string, status: "draft" | "pending_review" | "published"): Promise<EventListingDraft> {
  const draft = readEventListingDraft(id);
  if (!draft) throw new Error("The event draft could not be found.");
  const imageDataUrls = draft.imageDataUrls ?? (draft.imageDataUrl ? [draft.imageDataUrl] : draft.imageUrls);
  const result = await apiRequest<{ item: Parameters<typeof listingFromApi>[0] }>("/sac/events", {
    method: "POST",
    body: {
      id: draft.id,
      values: draft.values,
      paid: draft.paid,
      status,
      ...(imageDataUrls ? { imageDataUrls } : {}),
    },
  });
  const synced = listingFromApi(result.item);
  const drafts = readEventListingDrafts();
  const index = drafts.findIndex((entry) => entry.id === id);
  if (index >= 0) drafts[index] = synced;
  replaceDrafts(drafts);
  return synced;
}

export async function cancelEventListing(id: string): Promise<void> {
  await apiRequest(`/sac/events/${id}/status`, { method: "POST", body: { status: "cancelled" } });
  updateEventListingStatus(id, "cancelled");
}

export async function deleteEventListing(id: string): Promise<void> {
  await apiRequest(`/sac/events/${id}`, { method: "DELETE" });
  replaceDrafts(readEventListingDrafts().filter((draft) => draft.id !== id));
}

export async function duplicateEventListingOnServer(id: string): Promise<string> {
  const result = await apiRequest<{ item: Parameters<typeof listingFromApi>[0] }>("/sac/events/duplicate", {
    method: "POST",
    body: { id },
  });
  const duplicate = listingFromApi(result.item);
  replaceDrafts([duplicate, ...readEventListingDrafts()]);
  return duplicate.id;
}

export function usePublicEventListingsState(): { events: SacEvent[]; loading: boolean; error: string | null } {
  const [events, setEvents] = useState<SacEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void apiRequest<{ items: Array<Parameters<typeof listingFromApi>[0]> }>("/sac/events")
      .then(({ items }) => {
        if (active) setEvents(items.map(listingFromApi).filter(isEventVisible).map(eventListingToSacEvent));
      })
      .catch((cause) => {
        console.error("Could not load published SAC events.", cause);
        if (active) setError(cause instanceof Error ? cause.message : "Could not load published events.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return { events, loading, error };
}

export function usePublicEventListings(): SacEvent[] {
  return usePublicEventListingsState().events;
}

export type PublicOrganizerProfile = {
  id: string;
  name: string;
  username: string | null;
  bio: string;
  location: string;
  photo: string | null;
  connectionsCount: number;
  connectedCount: number;
  connectCount: number;
  followersCount: number;
  followingCount: number;
  verifiedOrganizer: boolean;
};

export async function loadPublicOrganizerProfile(userId: string): Promise<{
  profile: PublicOrganizerProfile;
  events: SacEvent[];
}> {
  const result = await apiRequest<{ profile: PublicOrganizerProfile; items: ApiEventListing[] }>(
    `/sac/users/${encodeURIComponent(userId)}/profile`,
  );
  return {
    profile: result.profile,
    events: result.items.map(listingFromApi).filter(isEventVisible).map(eventListingToSacEvent),
  };
}

export function useEventListingDrafts(): EventListingDraft[] {
  const account = useSacAccount();
  const accountId = account?.id;
  const accountCanListEvents = isBusinessAccount(account);
  const [loadedForUser, setLoadedForUser] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!accountId) {
      replaceDrafts([]);
      setLoadedForUser(null);
      return () => { active = false; };
    }
    if (!accountCanListEvents) {
      setLoadedForUser(accountId);
      return () => { active = false; };
    }
    setLoadedForUser(null);
    replaceDrafts([]);
    void loadMyEventListings(accountId)
      .then(() => { if (active) setLoadedForUser(accountId); })
      .catch((error) => {
        console.error("Could not load your event listings.", error);
        if (active) setLoadedForUser(accountId);
      });
    return () => { active = false; };
  }, [accountId, accountCanListEvents]);
  const raw = useSyncExternalStore(
    (callback) => {
      window.addEventListener(CHANGE_EVENT, callback);
      window.addEventListener("storage", callback);
      return () => {
        window.removeEventListener(CHANGE_EVENT, callback);
        window.removeEventListener("storage", callback);
      };
    },
    () => localStorage.getItem(DRAFTS_KEY),
    () => null,
  );
  if (!account || !accountCanListEvents || loadedForUser !== account.id) return [];
  if (!raw) return [];
  return parseDrafts(raw);
}
