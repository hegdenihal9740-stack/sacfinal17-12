import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Bookmark, CalendarDays, MapPin, Share2, Clock, ArrowLeft, Heart } from "lucide-react";
import { formatPrice, type EventTicketTier, type TicketType } from "@/lib/data";
import { toggleSaved, useSaved } from "@/lib/saved";
import { usePublicEventListingsState } from "@/lib/event-listings";
import { createBooking } from "@/lib/bookings";
import { AUTH_RETURN_KEY, useSacAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { OrganizerProfileLink } from "@/components/site/OrganizerProfileLink";

export const Route = createFileRoute("/event/$slug")({
  head: () => ({ meta: [{ title: "Event — SAC COMMUNITY" }, { name: "description", content: "View event details on SAC COMMUNITY." }, { property: "og:title", content: "Event — SAC COMMUNITY" }, { property: "og:description", content: "View event details on SAC COMMUNITY." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  notFoundComponent: EventNotFound,
  component: EventDetail,
});

function EventNotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-40 text-center">
      <p className="font-display text-5xl">Event not found</p>
      <Link to="/events" className="mt-6 inline-block text-primary">Browse all events →</Link>
    </div>
  );
}

function EventImageCarousel({ images, name }: { images: string[]; name: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [transition, setTransition] = useState<{ from: number; to: number; direction: "next" | "previous" } | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const activeImage = images[activeIndex] ?? images[0];
  useEffect(() => {
    if (!transition) return;
    const timeout = window.setTimeout(() => setTransition(null), 320);
    return () => window.clearTimeout(timeout);
  }, [transition]);

  const showPhoto = (index: number, direction: "next" | "previous") => {
    if (index === activeIndex || transition) return;
    setTransition({ from: activeIndex, to: index, direction });
    setActiveIndex(index);
  };

  return (
    <section
      aria-label={`${name} photos`}
      aria-roledescription="carousel"
      onPointerDown={(event) => { pointerStart.current = { x: event.clientX, y: event.clientY }; }}
      onPointerUp={(event) => {
        const start = pointerStart.current;
        pointerStart.current = null;
        if (!start || images.length < 2) return;
        const deltaX = event.clientX - start.x;
        const deltaY = event.clientY - start.y;
        if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
        if (deltaX < 0) showPhoto((activeIndex + 1) % images.length, "next");
        else showPhoto((activeIndex - 1 + images.length) % images.length, "previous");
      }}
      onPointerCancel={() => { pointerStart.current = null; }}
      className="relative mx-auto aspect-[3/4] w-full max-w-[min(100vw,63.75svh)] touch-pan-y select-none overflow-hidden bg-ink md:w-[94%]"
    >
      {transition ? (
        <>
          <img
            key={`leaving-${transition.from}`}
            src={images[transition.from]}
            draggable={false}
            alt=""
            aria-hidden="true"
            className={`event-gallery-slide-exit-${transition.direction} absolute inset-0 h-full w-full object-cover`}
          />
          <img
            key={`entering-${transition.to}`}
            src={images[transition.to]}
            draggable={false}
            alt={`${name} — photo ${transition.to + 1} of ${images.length}`}
            className={`event-gallery-slide-enter-${transition.direction} absolute inset-0 h-full w-full object-cover`}
            onAnimationEnd={() => setTransition(null)}
          />
        </>
      ) : (
        <img
          key={activeIndex}
          src={activeImage}
          draggable={false}
          alt={`${name} — photo ${activeIndex + 1} of ${images.length}`}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {images.length > 1 && (
        <>
          <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/60 px-3 py-2">
            {images.map((_, index) => (
              <button key={index} type="button" aria-label={`Show photo ${index + 1}`} aria-current={index === activeIndex} onClick={() => showPhoto(index, index > activeIndex ? "next" : "previous")} className={`h-2.5 w-2.5 rounded-full ${index === activeIndex ? "bg-white" : "bg-white/50"}`} />
            ))}
          </div>
          <span className="absolute bottom-5 right-5 rounded bg-ink/70 px-2 py-1 text-xs text-white">{activeIndex + 1} / {images.length}</span>
        </>
      )}
    </section>
  );
}

type EventLikeState = { count: number; liked: boolean };

function EventLikeButton({ slug }: { slug: string }) {
  const { account, ready } = useSacAuth();
  const [likes, setLikes] = useState<EventLikeState | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLikes(null);
    setError("");
    void apiRequest<EventLikeState>(`/sac/events/${encodeURIComponent(slug)}/likes`)
      .then((result) => {
        if (!Number.isInteger(result.count) || result.count < 0 || typeof result.liked !== "boolean") {
          throw new Error("The event likes response was invalid.");
        }
        if (active) setLikes(result);
      })
      .catch((cause) => {
        console.error("Could not load event likes.", cause);
        if (active) setError(cause instanceof Error ? cause.message : "Could not load likes.");
      });
    return () => { active = false; };
  }, [slug, account?.id, reload]);

  const toggleLike = async () => {
    if (!account) {
      localStorage.setItem(AUTH_RETURN_KEY, window.location.pathname);
      window.location.assign("/login");
      return;
    }
    if (!likes || pending) return;

    const previous = likes;
    const liked = !previous.liked;
    setLikes({ count: Math.max(0, previous.count + (liked ? 1 : -1)), liked });
    setPending(true);
    setError("");
    try {
      const result = await apiRequest<EventLikeState>(`/sac/events/${encodeURIComponent(slug)}/likes`, {
        method: liked ? "PUT" : "DELETE",
      });
      setLikes(result);
    } catch (cause) {
      console.error("Could not update event like.", cause);
      setLikes(previous);
      setError(cause instanceof Error ? cause.message : "Could not update your like.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => { void toggleLike(); }}
        disabled={!ready || !likes || pending}
        aria-label={`${likes?.liked ? "Unlike" : "Like"} this event${likes ? `; ${likes.count} likes` : ""}`}
        aria-pressed={likes?.liked ?? false}
        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-foreground/15 px-4 text-sm font-semibold transition-[background-color,border-color,transform] hover:border-primary/40 hover:bg-primary/5 active:scale-95 disabled:cursor-wait disabled:opacity-60"
      >
        <Heart className={cn("h-4 w-4 transition-transform", likes?.liked ? "scale-110 fill-primary text-primary" : "text-primary")} />
        <span>{likes ? `${likes.count} ${likes.count === 1 ? "like" : "likes"}` : "Like"}</span>
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
          {!likes && (
            <button type="button" onClick={() => setReload((value) => value + 1)} className="ml-2 font-semibold underline">
              Try again
            </button>
          )}
        </span>
      )}
    </div>
  );
}

function EventDetail() {
  const { slug } = Route.useParams();
  const saved = useSaved();
  const { account } = useSacAuth();
  const listings = usePublicEventListingsState();
  const event = listings.events.find((item) => item.slug === slug);
  const isSubmittedEvent = slug.startsWith("submitted-");
  const e = event ?? null;
  const [notice, setNotice] = useState("");
  const [selectedTicketType, setSelectedTicketType] = useState<TicketType>("general");
  if (!e) {
    if (listings.loading) return <p className="px-5 py-40 text-center text-muted-foreground">Loading event…</p>;
    if (listings.error) return <p role="alert" className="px-5 py-40 text-center text-destructive">{listings.error}</p>;
    return <EventNotFound />;
  }
  const organizerVerified = isSubmittedEvent && e.verifiedOrganizer === true;
  const locationHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.venue}, ${e.city}, ${e.state}`)}`;
  const images = e.gallery?.length ? e.gallery : e.img ? [e.img] : [];
  const hasImages = images.length > 0;
  const fallbackTier: EventTicketTier = { type: "general", label: "General", price: e.price };
  const ticketTiers = e.ticketTiers?.length ? e.ticketTiers : [fallbackTier];
  const selectedTier = ticketTiers.find((tier) => tier.type === selectedTicketType) ?? ticketTiers[0]!;
  const isSaved = saved.includes(e.slug) || saved.includes(`event:${e.slug}`);
  const schedule = [["Opening", e.time], ["Main programme", "+90 min"], ["Close", "+4 hrs"]];
  const bookEvent = () => {
    if (!account) {
      localStorage.setItem(AUTH_RETURN_KEY, window.location.pathname);
      window.location.assign("/login");
      return;
    }
    setNotice("");
    void createBooking(e.slug, selectedTier.type).then((booking) => {
      setNotice(`${selectedTier.label} ticket request ${booking.code} received for ${formatPrice(booking.totalPrice)}. Payment is not collected on this site; your booking is pending confirmation.`);
    }).catch((error) => {
      setNotice(error instanceof Error ? error.message : "Could not reserve this event.");
    });
  };

  return (
    <>
      <div className={cn("mx-auto grid max-w-[1480px] items-start gap-3 px-5 pt-16 pb-8 md:gap-5 md:px-8 md:pt-20 md:pb-10 lg:gap-6", hasImages ? "md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]" : "md:grid-cols-1")}>
        <div className={cn("contents", hasImages && "md:col-start-1 md:row-start-1 md:flex md:min-w-0 md:flex-col md:gap-4")}>
          <div className={cn("order-1 min-w-0", hasImages && "md:order-none")}>
            {images.length > 0 && <EventImageCarousel key={slug} images={images} name={e.name} />}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <EventLikeButton slug={e.slug} />
              {e.organizerUserId && <OrganizerProfileLink userId={e.organizerUserId} username={e.organizerUsername} className="text-sm text-primary" />}
            </div>
          </div>

          <aside className={cn("order-3 mx-auto w-full max-w-[320px]", hasImages && "md:order-none")}>
            <div className="border-2 border-foreground p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Tickets from</p>
              <p className="font-display text-6xl text-primary">{formatPrice(e.price)}</p>
              {ticketTiers.length > 1 && (
                <fieldset className="mt-4 space-y-2">
                  <legend className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Choose ticket type</legend>
                  {ticketTiers.map((tier) => (
                    <label key={tier.type} className="flex cursor-pointer items-center justify-between gap-3 border p-3 text-sm">
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="ticketType"
                          value={tier.type}
                          checked={selectedTier.type === tier.type}
                          onChange={() => setSelectedTicketType(tier.type)}
                          className="accent-primary"
                        />
                        {tier.label}
                      </span>
                      <span className="font-semibold">{formatPrice(tier.price)}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {e.registrationLink && (
                <a href={e.registrationLink} target="_blank" rel="noreferrer" className="mt-3 block border border-primary py-3 text-center text-[12px] font-bold uppercase tracking-[0.16em] text-primary">Organizer registration</a>
              )}
              {(!e.registrationLink || e.ticketTiers?.length) && (
                <button type="button" onClick={bookEvent} className="mt-3 block w-full bg-primary py-3 text-center text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground">
                  {e.price === 0 ? "Register free" : `Request ${selectedTier.label} ticket`}
                </button>
              )}
              {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={isSaved}
                  onClick={() => {
                    if (!account) {
                      localStorage.setItem(AUTH_RETURN_KEY, window.location.pathname);
                      window.location.assign("/login");
                      return;
                    }
                    void toggleSaved(e.slug).then(() => setNotice("")).catch((error) => {
                      setNotice(error instanceof Error ? error.message : "Could not update your saved events.");
                    });
                  }}
                  className={`flex items-center justify-center gap-2 border py-3 text-[11px] font-bold uppercase tracking-[0.14em]${isSaved ? " text-primary" : ""}`}
                ><Bookmark className={`h-4 w-4${isSaved ? " fill-current" : ""}`} /> {isSaved ? "Saved" : "Save"}</button>
                <button onClick={() => navigator.share?.({ title: e.name, url: location.href })} className="flex items-center justify-center gap-2 border py-3 text-[11px] font-bold uppercase tracking-[0.14em]"><Share2 className="h-4 w-4" /> Share</button>
              </div>
            </div>
          </aside>
        </div>

        <section className={cn("order-2 min-w-0", hasImages && "md:col-start-2 md:row-start-1 md:order-none")}>
          <Link to="/events" className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground sm:mb-4"><ArrowLeft className="h-4 w-4" /> All events</Link>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-primary">{e.category} · {e.mode}</p>
          <h1 className="mt-2 max-w-5xl font-sans text-[7vw] font-extrabold uppercase leading-[1.05] tracking-tight md:text-[3.5vw] xl:text-[56px]">{e.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground"><BadgeCheck className="h-4 w-4 shrink-0 text-primary" /> {e.organizer} · {organizerVerified ? "Verified organizer" : "Organizer-submitted"}{e.organizerUserId && <OrganizerProfileLink userId={e.organizerUserId} username={e.organizerUsername} className="text-primary" />}</div>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-y py-3">
            <p className="flex min-w-0 items-start gap-2"><CalendarDays className="mt-1 h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><b className="block text-sm">{e.date}</b><span className="text-xs text-muted-foreground">Date</span></span></p>
            <p className="flex min-w-0 items-start gap-2"><Clock className="mt-1 h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><b className="block text-sm">{e.time}</b><span className="text-xs text-muted-foreground">Start time</span></span></p>
            <p className="col-span-2 flex min-w-0 items-start gap-2"><MapPin className="mt-1 h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><a href={locationHref} target="_blank" rel="noreferrer" className="block break-words text-sm font-bold underline decoration-transparent underline-offset-4 hover:text-primary hover:decoration-current [overflow-wrap:anywhere]">{e.venue}</a><span className="text-xs text-muted-foreground">{e.city}, {e.state}</span></span></p>
          </div>
          <div className="mt-4 grid items-start gap-x-6 gap-y-3 xl:grid-cols-2">
            <div className="xl:col-span-2">
              <h2 className="font-sans text-xl font-bold tracking-tight sm:text-2xl">About</h2>
              <p className="mt-2 w-full max-w-[75ch] text-left text-base leading-6 text-muted-foreground sm:text-[17px]">{e.description}</p>
            </div>
            {[
              ["Audience", e.audiences],
              ["Sports", e.sports],
              ["Arts medium", e.artsMedia],
              ["Gaming platform", e.gamingPlatforms],
              ["Accessibility", e.accessibility],
              ["Availability", e.availability],
            ].some(([, values]) => values?.length) && (
              <div>
                <h2 className="font-sans text-xl font-bold tracking-tight sm:text-2xl">Event details</h2>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  {([
                    ["Audience", e.audiences],
                    ["Sports", e.sports],
                    ["Arts medium", e.artsMedia],
                    ["Gaming platform", e.gamingPlatforms],
                    ["Accessibility", e.accessibility],
                    ["Availability", e.availability],
                  ] as Array<[string, string[] | undefined]>).filter(([, values]) => values?.length).map(([label, values]) => (
                    <div key={label}>
                      <dt className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
                      <dd className="mt-1 text-sm">{values?.join(", ")}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div>
              <h2 className="font-sans text-xl font-bold tracking-tight sm:text-2xl">Schedule</h2>
              <div className="mt-2 grid grid-cols-1 gap-x-3 border-t">
                {schedule.map(([a, b]) => (
                  <div key={a} className="flex min-w-0 justify-between gap-2 border-b py-2 text-sm"><span className="font-semibold">{a}</span><span className="shrink-0 text-muted-foreground">{b}</span></div>
                ))}
              </div>
            </div>
            <div>
              <h2 className="font-sans text-xl font-bold tracking-tight sm:text-2xl">Venue</h2>
              <p className="mt-2 text-sm text-muted-foreground">{e.venue}, {e.city}, {e.state}, India.</p>
              <a href={locationHref} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4">Open live location</a>
            </div>
            <div className="bg-muted p-3 xl:col-span-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Organizer</p>
              <p className="mt-1 break-words font-display text-2xl">{e.organizer}</p>
              {e.organizerUserId && <p className="mt-2"><OrganizerProfileLink userId={e.organizerUserId} username={e.organizerUsername} className="text-sm text-primary" /></p>}
              {e.organizerUserId && <p className="mt-1 break-all text-xs text-muted-foreground"><span className="font-semibold">User ID:</span> {e.organizerUserId}</p>}
              <p className="mt-1 text-sm text-muted-foreground">{organizerVerified ? "Verified by SAC COMMUNITY" : "Published by the event organiser"}</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
