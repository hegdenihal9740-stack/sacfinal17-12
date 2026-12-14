import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { isBusinessAccount, useSacAuth } from "@/lib/auth";

type EventAnalytics = {
  id: string;
  eventName: string;
  status: string;
  registrations: number;
  tickets: number;
  pending: number;
  confirmed: number;
  cancelled: number;
};

export const Route = createFileRoute("/organizer-dashboard")({
  head: () => ({
    meta: [
      { title: "Organizer dashboard — SAC COMMUNITY" },
      { name: "description", content: "Track registrations and ticket bookings for your SAC events." },
      { property: "og:title", content: "Organizer dashboard — SAC COMMUNITY" },
      { property: "og:description", content: "Track registrations and ticket bookings for your SAC events." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrganizerDashboardPage,
});

function OrganizerDashboardPage() {
  const { account, ready } = useSacAuth();
  const [events, setEvents] = useState<EventAnalytics[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!ready) return;
    if (!account || !isBusinessAccount(account)) {
      setEvents([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError("");
    void apiRequest<{ items: EventAnalytics[] }>("/sac/events/analytics")
      .then(({ items }) => {
        if (active) setEvents(items);
      })
      .catch((cause) => {
        console.error("Could not load organizer analytics.", cause);
        if (active) setError(cause instanceof Error ? cause.message : "Could not load organizer analytics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ready, account, reloadKey]);

  const totals = events.reduce(
    (result, event) => ({
      registrations: result.registrations + event.registrations,
      tickets: result.tickets + event.tickets,
      pending: result.pending + event.pending,
      confirmed: result.confirmed + event.confirmed,
    }),
    { registrations: 0, tickets: 0, pending: 0, confirmed: 0 },
  );
  const canListEvents = isBusinessAccount(account);

  return (
    <div className="min-h-[100svh] bg-background px-4 pb-16 pt-20 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">For organizers</p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl">Event dashboard</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Track registrations and tickets booked for events you have listed on SAC.
            </p>
          </div>
          {canListEvents && <Link to="/list-event" className="inline-flex min-h-11 items-center bg-primary px-4 text-xs font-bold uppercase tracking-[0.12em] text-primary-foreground">
            List an event
          </Link>}
        </div>

        {!ready || loading ? (
          <p role="status" className="py-10 text-sm text-muted-foreground">Loading your event analytics…</p>
        ) : !account ? (
          <div className="mt-8 rounded-lg border border-border bg-card p-6">
            <p className="font-semibold">Sign in to view your dashboard.</p>
            <Link to="/login" className="mt-4 inline-flex min-h-11 items-center border border-border px-4 text-xs font-bold uppercase tracking-[0.12em] hover:border-primary hover:text-primary">
              Sign in
            </Link>
          </div>
        ) : !canListEvents ? (
          <div className="mt-8 rounded-lg border border-border bg-card p-6">
            <p className="font-semibold">Business account required.</p>
            <p className="mt-2 text-sm text-muted-foreground">Personal accounts can browse events but cannot manage event listings.</p>
          </div>
        ) : error ? (
          <div className="mt-8 rounded-lg border border-destructive/30 bg-card p-6">
            <p role="alert" className="text-sm text-destructive">{error}</p>
            <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="mt-4 min-h-11 border border-border px-4 text-xs font-bold uppercase tracking-[0.12em] hover:border-primary hover:text-primary">
              Try again
            </button>
          </div>
        ) : (
          <>
            <section aria-label="Overall event analytics" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Events", events.length],
                ["Registrations", totals.registrations],
                ["Tickets booked", totals.tickets],
                ["Pending bookings", totals.pending],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-card p-4 sm:p-5">
                  <p className="text-xs font-medium text-muted-foreground">{label}</p>
                  <p className="mt-2 font-display text-3xl sm:text-4xl">{Number(value).toLocaleString("en-IN")}</p>
                </div>
              ))}
            </section>

            <section className="mt-8">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl">Your events</h2>
                <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="min-h-11 px-3 text-xs font-bold uppercase tracking-[0.1em] text-primary hover:bg-primary/5">
                  Refresh
                </button>
              </div>

              {events.length ? (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {events.map((event) => (
                    <article key={event.id} className="rounded-lg border border-border bg-card p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="min-w-0 flex-1 font-semibold">{event.eventName}</h3>
                        <span className="rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                          {event.status.replaceAll("_", " ")}
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <p><span className="text-muted-foreground">Registrations</span><strong className="mt-1 block text-lg">{event.registrations}</strong></p>
                        <p><span className="text-muted-foreground">Tickets booked</span><strong className="mt-1 block text-lg">{event.tickets}</strong></p>
                        <p><span className="text-muted-foreground">Confirmed</span><strong className="mt-1 block">{event.confirmed}</strong></p>
                        <p><span className="text-muted-foreground">Pending</span><strong className="mt-1 block">{event.pending}</strong></p>
                      </div>
                      {event.cancelled > 0 && (
                        <p className="mt-3 text-xs text-muted-foreground">Cancelled bookings: {event.cancelled}</p>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-lg border border-border bg-card p-6">
                  <p className="font-medium">You haven’t listed an event yet.</p>
                  <p className="mt-1 text-sm text-muted-foreground">Once people book through SAC, their registration and ticket totals will appear here.</p>
                </div>
              )}
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                Counts include bookings made through SAC. Registrations handled through an external link are not tracked here.
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
