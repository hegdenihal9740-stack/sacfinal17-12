import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { useSacAuth } from "./auth";
import type { TicketType } from "./data";

export type SacBooking = {
  id: string;
  code: string;
  eventSlug: string;
  eventName?: string;
  ticketType: TicketType;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status: "pending" | "confirmed" | "cancelled";
  createdAt: string;
};

const EMPTY: SacBooking[] = [];
let bookings: SacBooking[] = EMPTY;
let loadedForUser: string | null = null;
const listeners = new Set<() => void>();

function publish(items: SacBooking[]) {
  bookings = items;
  listeners.forEach((listener) => listener());
}

async function loadBookings(userId: string) {
  if (loadedForUser === userId) return;
  loadedForUser = userId;
  publish(EMPTY);
  try {
    const result = await apiRequest<{ items: Array<{
      id: string;
      booking_code: string;
      event_slug: string;
      event_name?: string;
      ticket_type: TicketType;
      quantity: number;
      unit_price: string | number;
      total_price: string | number;
      status: SacBooking["status"];
      created_at: string;
    }> }>("/sac/bookings");
    if (loadedForUser === userId) {
      publish(result.items.map((row) => ({
        id: row.id,
        code: row.booking_code,
        eventSlug: row.event_slug,
        ...(row.event_name ? { eventName: row.event_name } : {}),
        ticketType: row.ticket_type,
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
        totalPrice: Number(row.total_price),
        status: row.status,
        createdAt: row.created_at,
      })));
    }
  } catch (error) {
    loadedForUser = null;
    console.error("Could not load your bookings.", error);
  }
}

export function useBookings(): SacBooking[] {
  const { account, ready } = useSacAuth();
  const accountId = account?.id;
  useEffect(() => {
    if (!ready) return;
    if (!accountId) {
      loadedForUser = null;
      publish(EMPTY);
      return;
    }
    void loadBookings(accountId);
  }, [accountId, ready]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => bookings,
    () => EMPTY,
  );
}

export async function createBooking(eventSlug: string, ticketType: TicketType = "general", quantity = 1): Promise<SacBooking> {
  const result = await apiRequest<{ booking: SacBooking }>("/sac/bookings", {
    method: "POST",
    body: { eventSlug, ticketType, quantity },
  });
  publish([result.booking, ...bookings.filter((booking) => booking.id !== result.booking.id)]);
  return result.booking;
}

export async function cancelBooking(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/sac/bookings/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
  publish(bookings.map((booking) => (booking.id === id ? { ...booking, status: "cancelled" } : booking)));
}
