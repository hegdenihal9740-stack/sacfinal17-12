import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Hero } from "@/components/site/Hero";
import { SaveEventButton } from "@/components/site/SaveEventButton";
import { EventArtwork } from "@/components/site/EventArtwork";
import { OrganizerProfileLink } from "@/components/site/OrganizerProfileLink";
import { heroCriticalCss, heroScrollResetScript } from "@/components/site/hero/critical";
import { useScrollMotion } from "@/components/site/motion";
import { categories } from "@/lib/data";
import { formatEventDateRange, usePublicEventListings } from "@/lib/event-listings";
import { getEventTiming } from "@/lib/event-filters";
import { formatTimeForDisplay } from "@/lib/event-inputs";
import indiaMap from "@/assets/india-map.png";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SAC COMMUNITY — One platform. Every event. Across India." },
      { name: "description", content: "Discover sports, arts, culture, gaming, festivals and live events across India on SAC COMMUNITY." },
      { property: "og:title", content: "SAC COMMUNITY — One platform. Every event. Across India." },
      { property: "og:description", content: "Discover sports, arts, culture, gaming, festivals and live events across India." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    styles: [{ children: heroCriticalCss }],
    scripts: [{ children: heroScrollResetScript }],
  }),
  component: Home,
});

function Lines({ text, className = "" }: { text: string[]; className?: string }) {
  return (
    <h2 data-lines className={`font-display ${className}`}>
      {text.map((t, i) => (
        <span key={i} className="block overflow-hidden pb-[0.04em]">
          <span data-l className="block">{t}</span>
        </span>
      ))}
    </h2>
  );
}

function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`mb-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.28em] ${dark ? "text-gold" : "text-muted-foreground"}`}>
      <span className="h-px w-8 bg-primary" />
      {children}
    </p>
  );
}

function Home() {
  const ref = useRef<HTMLDivElement>(null);
  useScrollMotion(ref);
  const submittedEvents = usePublicEventListings();
  const now = new Date();
  const ongoingEvents = submittedEvents.filter((event) => getEventTiming(event, now) === "ongoing");
  const upcomingEvents = submittedEvents
    .filter((event) => getEventTiming(event, now) === "upcoming")
    .sort((a, b) =>
      (a.eventDateISO ?? "9999-12-31").localeCompare(b.eventDateISO ?? "9999-12-31") ||
      a.time.localeCompare(b.time),
    );
  const cities = [...new Set(submittedEvents.map((event) => event.city).filter(Boolean))].slice(0, 9);

  return (
    <div ref={ref}>
      <Hero />

      {/* marquee strip */}
      <div className="overflow-hidden border-y bg-background py-4">
        <div className="flex w-max animate-[marquee_40s_linear_infinite] gap-10 whitespace-nowrap font-display text-2xl motion-reduce:animate-none">
          {Array.from({ length: 2 }).flatMap((_, k) =>
            ["Sports", "Music", "Culture", "Gaming", "Arts", "Festivals", "Across India"].map((w) => (
              <span key={w + k} className="flex items-center gap-10">
                {w} <span className="text-primary">✦</span>
              </span>
            )),
          )}
        </div>
      </div>


      {/* WHAT'S NEXT */}
      <section className="live-stage py-12 md:py-16">
        <div className="relative z-10 mx-auto max-w-[1480px] px-5 md:px-8">
          <div className="mb-8 flex items-end justify-between gap-4 border-b-2 border-foreground pb-5">
            <div>
              <Eyebrow>Happening now</Eyebrow>
              <Lines text={["ONGOING EVENTS"]} className="text-[10vw] md:text-[3.2vw] xl:text-[48px]" />
            </div>
            <Link to="/events" className="group inline-flex shrink-0 items-center gap-2 border-b-2 border-primary pb-1 text-[12px] font-bold uppercase tracking-[0.16em]">
              More <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 lg:grid-cols-5">
            {ongoingEvents.slice(0, 5).map((event, index) => (
              <div key={event.slug} data-reveal className="group relative">
                <Link to="/event/$slug" params={{ slug: event.slug }} className="block">
                  <div className="relative aspect-[4/5] overflow-hidden bg-muted">
                    <EventArtwork src={event.img} sources={event.gallery} alt={event.name} width={event.w || 768} height={event.h || 1024} loading={index < 2 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-105" />
                    <span className="event-badge event-badge-live absolute left-3 top-3 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em]">ONGOING</span>
                  </div>
                  <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">{event.category} · {event.date}</p>
                  <h3 className="mt-1 font-display text-base leading-snug md:text-lg">{event.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{event.venue}, {event.city}</p>
                </Link>
                {event.organizerUserId && <p className="mt-2"><OrganizerProfileLink userId={event.organizerUserId} username={event.organizerUsername} /></p>}
                <SaveEventButton eventSlug={event.slug} eventName={event.name} />
              </div>
            ))}
          </div>
          {ongoingEvents.length === 0 && <p className="py-8 text-sm text-muted-foreground">No events are happening right now.</p>}
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="mx-auto max-w-[1480px] px-5 py-6 md:px-8 md:py-10">
        <div className="mb-5 grid gap-4 md:grid-cols-[1.3fr_1fr] md:items-end">
          <div>
            <Eyebrow>Seven worlds. One platform.</Eyebrow>
            <Lines text={["CATEGORIES", "\n"]} className="text-[6vw] md:text-[2.3vw] xl:text-[34px]" />
          </div>
          <p data-reveal className="max-w-sm text-[11px] text-muted-foreground md:justify-self-end md:text-xs">
            {"\n"}
          </p>
        </div>
        <div className="mx-auto grid max-w-[560px] grid-cols-2 gap-2 md:max-w-[1200px] md:grid-cols-12 md:auto-rows-[clamp(150px,calc((100svh-200px)/3),260px)] md:gap-2.5">
          {categories.map((c, i) => {
            const layout = [
              "col-span-2 md:col-span-5 md:row-span-2 aspect-[16/10] md:aspect-auto",
              "aspect-[4/5] md:col-span-7 md:aspect-auto",
              "aspect-[4/5] md:col-span-3 md:aspect-auto",
              "aspect-[4/5] md:col-span-4 md:aspect-auto",
              "aspect-[4/5] md:col-span-4 md:aspect-auto",
              "col-span-2 md:col-span-8 aspect-[16/9] md:aspect-auto",
              "col-span-2 md:col-span-4 aspect-[16/9] md:aspect-auto",
            ][i];
            return (
              <Link key={c.name} to="/events" search={{ category: c.name }} data-reveal className={`group relative overflow-hidden bg-ink ${layout}`}>
                <img src={c.img} alt={c.name} width={c.w} height={c.h} loading="lazy" data-zoom className="absolute inset-0 h-full w-full object-cover transition-[filter] duration-700 group-hover:brightness-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-3 text-ink-foreground md:p-4">
                  <div>
                    <p className="text-[9px] md:text-[10px] font-bold uppercase tracking-[0.18em] text-gold">{submittedEvents.filter((event) => event.category === c.name).length} events</p>
                    <p className="mt-1 font-display text-lg md:text-2xl">{c.name}</p>
                    <p className="mt-1 hidden text-xs text-ink-muted md:block">{c.blurb}</p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-primary" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* FEATURED EVENTS */}
      <section className="border-t bg-card py-12 md:py-20">
        <div className="mx-auto max-w-[1480px] px-5 md:px-8">
          <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <Eyebrow>Coming up next</Eyebrow>
              <Lines text={["UPCOMING EVENTS"]} className="text-[9vw] md:text-[4.4vw] xl:text-[64px]" />
              <p data-reveal className="mt-2 text-sm text-muted-foreground md:text-base">Published events that are still to come.</p>
            </div>
            <Link to="/events" className="group inline-flex items-center gap-2 self-start border-b-2 border-primary pb-1 text-[12px] font-bold uppercase tracking-[0.16em] md:self-auto">
              View all events <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 lg:grid-cols-5">
            {upcomingEvents.map((e, index) => {
              const eventDate = e.eventDateISO
                ? formatEventDateRange(e.eventDateISO, e.eventEndDateISO)
                : e.date === "Date to be announced"
                  ? "Date TBA"
                  : e.date;
              return (
                <div key={e.slug} data-reveal className="group relative">
                  <Link to="/event/$slug" params={{ slug: e.slug }} className="block">
                    <div className="relative aspect-[4/5] overflow-hidden bg-muted">
                    <EventArtwork src={e.img} sources={e.gallery} alt={e.name} width={e.w || 768} height={e.h || 1024} loading={index < 2 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-105" />
                    <span className="event-badge event-badge-upcoming absolute left-3 top-3 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em]">UPCOMING</span>
                    </div>
                    <div className="mt-3 leading-4">
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-primary">
                        {e.category} · {eventDate}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Starts {formatTimeForDisplay(e.time)}
                      </p>
                    </div>
                    <h3 className="mt-1 font-display text-base leading-snug md:text-lg">{e.name}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{e.venue}, {e.city}</p>
                  </Link>
                  {e.organizerUserId && <p className="mt-2"><OrganizerProfileLink userId={e.organizerUserId} username={e.organizerUsername} /></p>}
                  <SaveEventButton eventSlug={e.slug} eventName={e.name} />
                </div>
              );
            })}
          </div>
          {upcomingEvents.length === 0 && <p className="py-8 text-sm text-muted-foreground">No upcoming events yet.</p>}
        </div>
      </section>

      {/* DISCOVER INDIA */}
      <section className="relative overflow-hidden bg-ink-soft text-ink-foreground">
        <div className="mx-auto grid max-w-[1480px] items-center gap-6 px-5 py-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:gap-6 md:px-8 md:py-10">
          <div className="relative z-10">
            <Eyebrow dark>Across India</Eyebrow>
            <Lines text={["Discover", "EVENTS IN YOUR LOCALITY"]} className="text-[12vw] md:text-[6vw] xl:text-[96px]" />
            <p data-reveal className="mt-4 max-w-md text-lg text-ink-muted">
              Explore experiences across India and discover what's happening near you.
            </p>
            <ul data-reveal className="mt-6 grid grid-cols-2 border-t border-ink-border sm:grid-cols-3">
              {cities.map((c) => (
                <li key={c} className="border-b border-ink-border">
                  <Link to="/events" search={{ city: c }} className="group flex items-center justify-between py-3.5 pr-4 text-sm font-semibold uppercase tracking-[0.14em] hover:text-primary">
                    {c} <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                  </Link>
                </li>
              ))}
              {cities.length === 0 && <li className="col-span-2 py-4 text-sm text-ink-muted sm:col-span-3">Event locations will appear here as listings are published.</li>}
            </ul>
            <Link to="/events" className="mt-6 inline-flex items-center gap-3 bg-primary px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground">
              Explore events near you <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="relative w-full max-w-[560px] md:justify-self-end">
            <img src={indiaMap} alt="Illustrated map of India" width={1024} height={1152} loading="lazy" data-parallax="6" className="h-auto w-full drop-shadow-[0_0_40px_rgba(239,68,68,0.18)]" />
          </div>
        </div>
      </section>

      {/* ORGANIZER CTA */}
      <section className="grain relative overflow-hidden bg-ink text-ink-foreground">
        <div aria-hidden className="absolute -right-[10vw] top-1/2 h-[60vw] w-[60vw] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--color-primary)_0%,transparent_60%)] opacity-25" />
        <div className="relative mx-auto max-w-[1480px] px-5 py-16 md:px-8 md:py-20">
          <Lines text={["Have an event?", "Put it on the map."]} className="text-[13vw] md:text-[8vw] xl:text-[132px] [&_span:last-child_span]:text-primary" />
          <div className="mt-6 flex flex-col gap-6 md:mt-8 md:flex-row md:items-end md:justify-between">
            <p data-reveal className="max-w-md text-lg text-ink-muted">Publish your event, reach your audience, manage registrations and grow your community.</p>
            <div data-reveal className="flex flex-wrap gap-3">
              <Link to="/list-event" className="bg-primary px-6 py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground">List an event</Link>
              <Link to="/organizers" className="border border-ink-border px-6 py-4 text-[12px] font-bold uppercase tracking-[0.16em] hover:border-ink-foreground">For organizers</Link>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}
