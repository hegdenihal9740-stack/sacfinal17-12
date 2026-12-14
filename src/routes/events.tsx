import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useMemo } from "react";
import { PageHero } from "@/components/site/PageHero";
import { EventGrid } from "@/components/site/EventGrid";
import { categories } from "@/lib/data";
import { eventMetadataOptions, filterAndSortEvents, type EventSort } from "@/lib/event-filters";
import { usePublicEventListingsState } from "@/lib/event-listings";
import { isBusinessAccount, useSacAuth } from "@/lib/auth";

const schema = z.object({
  q: z.string().optional(),
  city: z.string().optional(),
  category: z.string().optional(),
  date: z.iso.date().optional(),
  maxPrice: z.coerce.number().int().min(0).max(5000).optional(),
  sort: z.enum(["relevance", "soonest", "newest", "price", "popularity"]).optional(),
  free: z.boolean().optional(),
  modes: z.array(z.enum(eventMetadataOptions.modes)).optional(),
  audiences: z.array(z.enum(eventMetadataOptions.audiences)).optional(),
  sports: z.array(z.enum(eventMetadataOptions.sports)).optional(),
  artsMedia: z.array(z.enum(eventMetadataOptions.artsMedia)).optional(),
  gamingPlatforms: z.array(z.enum(eventMetadataOptions.gamingPlatforms)).optional(),
  accessibility: z.array(z.enum(eventMetadataOptions.accessibility)).optional(),
  availability: z.array(z.enum(eventMetadataOptions.availability)).optional(),
  verifiedOnly: z.boolean().optional(),
});

export const Route = createFileRoute("/events")({
  validateSearch: (s) => schema.parse(s),
  head: () => ({
    meta: [
      { title: "Events across India — SAC COMMUNITY" },
      { name: "description", content: "Browse and filter sports, music, arts, culture, gaming and festival events across India." },
      { property: "og:title", content: "Events across India — SAC COMMUNITY" },
      { property: "og:description", content: "Filter by category, city, date, price and more." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EventsPage,
});

function toggleValue<T extends string>(selected: readonly T[] | undefined, value: T): T[] | undefined {
  const next = selected?.includes(value) ? selected.filter((item) => item !== value) : [...(selected ?? []), value];
  return next.length ? next : undefined;
}

function FilterCheckboxGroup<T extends string>({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: readonly T[];
  selected?: readonly T[] | undefined;
  onToggle: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      {options.map((option) => (
        <label key={option} className="flex items-center gap-2 py-0.5 text-sm">
          <input type="checkbox" name={label.toLowerCase().replace(/\s+/g, "-")} checked={selected?.includes(option) ?? false} onChange={() => onToggle(option)} className="accent-[var(--color-primary)]" />
          {option}
        </label>
      ))}
    </div>
  );
}

function EventsPage() {
  const s = Route.useSearch();
  const { account, ready } = useSacAuth();
  const canListEvents = ready && (!account || isBusinessAccount(account));
  const navigate = useNavigate({ from: "/events" });
  const set = (patch: Partial<z.infer<typeof schema>>) => navigate({ to: ".", search: { ...s, ...patch } });
  const listingsState = usePublicEventListingsState();
  const submittedEvents = listingsState.events;
  const list = useMemo(() => filterAndSortEvents(submittedEvents, s), [s, submittedEvents]);
  const sel = "w-full border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-primary";
  const filtersActive = !!(
    s.q || s.city || s.category || s.date || s.maxPrice !== undefined || s.free
    || s.modes?.length || s.audiences?.length || s.sports?.length || s.artsMedia?.length
    || s.gamingPlatforms?.length || s.accessibility?.length || s.availability?.length || s.verifiedOnly
  );

  return (
    <>
      <PageHero eyebrow="India → State → City → Area → Venue" title="All events" text="Every sport, stage and celebration — filtered your way." />
      <div className="mx-auto grid max-w-[1480px] gap-10 px-5 py-10 md:px-8 md:py-14 lg:grid-cols-[280px_1fr]">
        <aside className="grid grid-cols-4 items-start gap-x-3 gap-y-6 lg:sticky lg:top-20 lg:block lg:space-y-6 lg:self-start">
          <input
            id="events-search"
            name="q"
            value={s.q ?? ""}
            onChange={(event) => set({ q: event.target.value || undefined })}
            placeholder="Search events, artists, sports..."
            aria-label="Search events"
            className={`${sel} col-span-4`}
          />
          <div className="col-span-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em]">Category</p>
            <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4 lg:grid-cols-2">
              {["All", ...categories.map((category) => category.name)].map((category) => {
                const active = (category === "All" && !s.category) || s.category === category;
                return <button key={category} type="button" onClick={() => set({ category: category === "All" ? undefined : category })} className={`w-full border px-2 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] ${active ? "border-primary bg-primary text-primary-foreground" : ""}`}>{category}</button>;
              })}
            </div>
          </div>
          <div className="col-span-4 grid w-full grid-cols-2 gap-3">
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em]">Location</p>
              <select id="event-city" name="city" aria-label="Filter by city" value={s.city ?? ""} onChange={(event) => set({ city: event.target.value || undefined })} className={sel}>
                <option value="">All India</option>
                {[...new Set(submittedEvents.map((event) => event.city).filter(Boolean))].map((city) => <option key={city}>{city}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="event-date" className="mb-2 block text-[11px] font-bold uppercase tracking-[0.2em]">Date</label>
              <input id="event-date" name="date" type="date" value={s.date ?? ""} onChange={(event) => set({ date: event.target.value || undefined })} className={sel} />
            </div>
          </div>
          <label className="col-span-4 flex items-center gap-2 text-sm font-semibold">
            <input id="free-events" name="free" type="checkbox" checked={!!s.free} onChange={(event) => set({ free: event.target.checked || undefined })} className="accent-[var(--color-primary)]" /> Free events only
          </label>
          <details className="col-span-4 border-t pt-4">
            <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-[0.2em]">More filters</summary>
            <div className="mt-4 grid grid-cols-2 gap-5 min-[400px]:grid-cols-4 lg:block lg:space-y-5">
              <FilterCheckboxGroup label="Mode" options={eventMetadataOptions.modes} selected={s.modes} onToggle={(value) => set({ modes: toggleValue(s.modes, value) })} />
              <FilterCheckboxGroup label="Audience" options={eventMetadataOptions.audiences} selected={s.audiences} onToggle={(value) => set({ audiences: toggleValue(s.audiences, value) })} />
              <FilterCheckboxGroup label="Sport" options={eventMetadataOptions.sports} selected={s.sports} onToggle={(value) => set({ sports: toggleValue(s.sports, value) })} />
              <FilterCheckboxGroup label="Arts medium" options={eventMetadataOptions.artsMedia} selected={s.artsMedia} onToggle={(value) => set({ artsMedia: toggleValue(s.artsMedia, value) })} />
              <FilterCheckboxGroup label="Gaming platform" options={eventMetadataOptions.gamingPlatforms} selected={s.gamingPlatforms} onToggle={(value) => set({ gamingPlatforms: toggleValue(s.gamingPlatforms, value) })} />
              <FilterCheckboxGroup label="Accessibility" options={eventMetadataOptions.accessibility} selected={s.accessibility} onToggle={(value) => set({ accessibility: toggleValue(s.accessibility, value) })} />
              <FilterCheckboxGroup label="Availability" options={eventMetadataOptions.availability} selected={s.availability} onToggle={(value) => set({ availability: toggleValue(s.availability, value) })} />
              <label className="flex items-center gap-2 text-sm">
                <input id="verified-organizers" name="verifiedOnly" type="checkbox" checked={!!s.verifiedOnly} onChange={(event) => set({ verifiedOnly: event.target.checked || undefined })} className="accent-[var(--color-primary)]" />
                Verified organizers only
              </label>
            </div>
          </details>
          {filtersActive && (
            <button
              type="button"
              onClick={() => set({
                q: undefined,
                city: undefined,
                category: undefined,
                date: undefined,
                maxPrice: undefined,
                free: undefined,
                modes: undefined,
                audiences: undefined,
                sports: undefined,
                artsMedia: undefined,
                gamingPlatforms: undefined,
                accessibility: undefined,
                availability: undefined,
                verifiedOnly: undefined,
              })}
              className="text-sm font-semibold text-primary underline underline-offset-4"
            >
              Clear filters
            </button>
          )}
        </aside>
        <div>
          <div className="mb-8 flex items-center justify-between border-b-2 border-foreground pb-4">
            <p className="font-display text-2xl">{list.length} events</p>
            {list.length > 0 && (
              <select id="event-sort" name="sort" value={s.sort ?? "relevance"} onChange={(event) => set({ sort: event.target.value as EventSort })} aria-label="Sort events" className="bg-transparent text-sm font-bold uppercase tracking-widest outline-none">
                {(["relevance", "soonest", "newest", "price", "popularity"] as const).map((option) => <option key={option} value={option}>Sort: {option}</option>)}
              </select>
            )}
          </div>
          {listingsState.error ? (
            <div role="alert" className="border border-destructive/30 px-6 py-12 text-center">
              <h2 className="font-display text-3xl text-destructive">Could not load events</h2>
              <p className="mt-2 text-sm text-muted-foreground">{listingsState.error}</p>
            </div>
          ) : listingsState.loading ? (
            <p role="status" className="py-12 text-center text-sm text-muted-foreground">Loading events…</p>
          ) : list.length > 0 ? (
            <>
              <p className="mb-6 text-xs text-muted-foreground">Only approved events are shown here. Apply filters to narrow the published listings.</p>
              <EventGrid items={list} />
            </>
          ) : (
            <div className="border border-border px-6 py-12 text-center">
              <h2 className="font-display text-3xl">{submittedEvents.length ? "No events match these filters" : "No events listed yet"}</h2>
              <p className="mt-2 text-sm text-muted-foreground">Published events matching these filters will appear here.</p>
              {filtersActive && <button type="button" onClick={() => set({ q: undefined, city: undefined, category: undefined, date: undefined, maxPrice: undefined, free: undefined, modes: undefined, audiences: undefined, sports: undefined, artsMedia: undefined, gamingPlatforms: undefined, accessibility: undefined, availability: undefined, verifiedOnly: undefined })} className="col-span-4 mt-5 text-sm font-semibold text-primary underline underline-offset-4">Clear filters</button>}
              {canListEvents && <div><Link to="/list-event" className="mt-6 inline-block bg-primary px-6 py-3 text-[11px] font-bold uppercase tracking-[0.14em] text-primary-foreground">List an event</Link></div>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
