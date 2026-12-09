import { queryOptions } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import type { EventListingDraft, EventListingValues } from "@/lib/event-listings";
import type { SupportIssueType } from "@/lib/support";

export type AdminEvent = {
  id: string;
  values: EventListingValues;
  status: EventListingDraft["status"];
  paid: boolean;
  imageUrls?: string[];
  ownerName: string;
  ownerEmail: string;
  ownerUsername?: string | null;
  verifiedOrganizer: boolean;
  reviewNote?: string;
};

export type AdminEventFilters = {
  status: AdminEvent["status"] | "all";
  search: string;
  category: string;
  city: string;
  ticketType: "all" | "free" | "paid";
  sortBy: "soonest" | "latest" | "name";
};

export type AdminSupportRequest = {
  id: string;
  userId: string | null;
  name: string;
  phone: string;
  email: string;
  place: string;
  issueType: SupportIssueType;
  description: string;
  status: "new" | "in_progress" | "resolved";
  createdAt: string;
};

export function filterAdminEvents(events: AdminEvent[], filters: AdminEventFilters): AdminEvent[] {
  const search = filters.search.trim().toLocaleLowerCase();
  const items = events.filter((item) => {
    const category = item.values.domain?.trim() || item.values.eventCategory?.trim() || "";
    const city = item.values.city?.trim() || "";
    const searchableText = [
      item.values.eventName,
      item.ownerName,
      item.ownerEmail,
      item.values.organizerName,
      item.values.city,
      item.values.venue,
      item.values.eventCategory,
      category,
    ].filter(Boolean).join(" ").toLocaleLowerCase();

    return (filters.status === "all" || item.status === filters.status)
      && (filters.category === "all" || category === filters.category)
      && (filters.city === "all" || city === filters.city)
      && (filters.ticketType === "all" || item.paid === (filters.ticketType === "paid"))
      && (!search || searchableText.includes(search));
  });

  return items.sort((a, b) => {
    if (filters.sortBy === "name") {
      return (a.values.eventName ?? "").localeCompare(b.values.eventName ?? "");
    }

    const aDate = a.values.eventDate ?? "";
    const bDate = b.values.eventDate ?? "";
    if (!aDate || !bDate) return aDate ? -1 : bDate ? 1 : 0;
    const order = aDate.localeCompare(bDate);
    return filters.sortBy === "latest" ? -order : order;
  });
}

export function hasAdminAccess(account: { roles: string[] } | null): boolean {
  return account?.roles.includes("admin") ?? false;
}

export const adminEventsQuery = queryOptions({
  queryKey: ["admin", "events"],
  queryFn: () => apiRequest<{ items: AdminEvent[] }>("/sac/admin/events"),
  staleTime: 0,
});

export function moderateEvent(id: string, status: "published" | "needs_changes" | "cancelled", reviewNote: string) {
  return apiRequest(`/sac/admin/events/${id}/status`, { method: "POST", body: { status, reviewNote } });
}

export function verifyOrganizer(id: string, verified: boolean) {
  return apiRequest(`/sac/admin/events/${id}/organizer-verification`, { method: "POST", body: { verified } });
}

export const supportRequestsQuery = queryOptions({
  queryKey: ["admin", "support-requests"],
  queryFn: () => apiRequest<{ items: AdminSupportRequest[] }>("/sac/admin/support-requests"),
  staleTime: 0,
});

export function updateSupportRequestStatus(id: string, status: AdminSupportRequest["status"]) {
  return apiRequest(`/sac/admin/support-requests/${id}/status`, { method: "PATCH", body: { status } });
}