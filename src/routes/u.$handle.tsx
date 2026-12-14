import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, BadgeCheck, CalendarDays, CalendarPlus, Grid3X3, MapPin } from "lucide-react";
import { EventArtwork } from "@/components/site/EventArtwork";
import type { SacEvent } from "@/lib/data";
import { loadPublicOrganizerProfile } from "@/lib/event-listings";
import { isFollowing, toggleFollow, useExploreState } from "@/lib/explore-service";
import { AUTH_RETURN_KEY, isBusinessAccount, useSacAuth } from "@/lib/auth";

export const Route = createFileRoute("/u/$handle")({
  head: () => ({
    meta: [
      { title: "Organizer Profile — SAC COMMUNITY" },
      { name: "description", content: "Explore an event organizer's public profile and events on SAC COMMUNITY." },
      { property: "og:title", content: "Organizer Profile — SAC COMMUNITY" },
      { property: "og:description", content: "Explore an event organizer's public profile and events on SAC COMMUNITY." },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrganizerProfilePage,
});

function OrganizerAvatar({ name, photo }: { name: string; photo: string | null }) {
  const [photoUnavailable, setPhotoUnavailable] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase() || "S";

  return (
    <div className="size-24 shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-primary to-violet-600 p-[3px] shadow-lg shadow-primary/10 sm:size-32">
      <div className="size-full rounded-full bg-background p-1">
        {photo && !photoUnavailable ? (
          <img
            src={photo}
            alt={`${name}'s profile`}
            className="size-full rounded-full object-cover"
            onError={() => setPhotoUnavailable(true)}
          />
        ) : (
          <div className="grid size-full place-items-center rounded-full bg-gradient-to-br from-primary/15 via-muted to-accent/30 font-display text-3xl font-bold text-primary sm:text-4xl">
            {initials}
          </div>
        )}
      </div>
    </div>
  );
}

function OrganizerEventTile({ event }: { event: SacEvent }) {
  return (
    <Link
      to="/event/$slug"
      params={{ slug: event.slug }}
      className="group relative aspect-square overflow-hidden rounded-xl bg-muted focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:rounded-2xl"
      aria-label={`${event.name}, ${event.city}`}
    >
      <EventArtwork
        src={event.img}
        sources={event.gallery}
        alt={event.name}
        loading="lazy"
        className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:p-3">
        <span className="rounded-full border border-white/20 bg-black/35 px-2 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-white backdrop-blur-sm sm:text-[9px]">
          {event.category}
        </span>
        <span className="max-w-[55%] truncate rounded-full border border-white/20 bg-black/35 px-2 py-1 text-[8px] font-semibold text-white backdrop-blur-sm sm:text-[9px]">
          {event.date}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 p-2.5 text-white sm:p-4">
        <p className="truncate text-xs font-bold sm:text-sm">{event.name}</p>
        <p className="mt-1 flex items-center gap-1 truncate text-[10px] text-white/80 sm:text-xs">
          <MapPin className="size-3 shrink-0" />
          {event.city}
        </p>
      </div>
      <div className="absolute inset-0 hidden items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:flex group-hover:opacity-100 group-focus-visible:flex group-focus-visible:opacity-100 sm:flex">
        <span className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-xs font-bold text-foreground shadow-lg">
          View event <ArrowUpRight className="size-3.5" />
        </span>
      </div>
    </Link>
  );
}

function OrganizerProfilePage() {
  const { handle } = Route.useParams();
  const router = useRouter();
  const auth = useSacAuth();
  const explore = useExploreState();
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadPublicOrganizerProfile>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [followError, setFollowError] = useState("");
  const [updatingFollow, setUpdatingFollow] = useState(false);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    setLoading(true);
    void loadPublicOrganizerProfile(handle)
      .then((profile) => { if (active) setResult(profile); })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load this organizer profile.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [handle]);

  const back = () => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/" }));
  const eventCount = result?.events.length ?? 0;
  const organizerCategories = [...new Set(result?.events.map((event) => event.category) ?? [])];
  const followTarget = result?.profile.username || result?.profile.id || handle;
  const connected = isFollowing(explore, followTarget);
  const isOwner = auth.account?.id === result?.profile.id;
  const canListEvents = auth.ready && (!auth.account || isBusinessAccount(auth.account));

  const handleFollowToggle = async () => {
    if (!result || !auth.account || updatingFollow) return;
    setUpdatingFollow(true);
    setFollowError("");
    try {
      const { connectionsCount, connectedCount, connectCount, notificationsAvailable } = await toggleFollow(followTarget);
      setResult((current) => current
        ? { ...current, profile: { ...current.profile, connectionsCount, connectedCount, connectCount } }
        : current);
      if (!notificationsAvailable) {
        setFollowError("Connection saved, but notification alerts need the database setup to be completed.");
      }
    } catch (cause) {
      setFollowError(cause instanceof Error ? cause.message : "Could not update your connections.");
    } finally {
      setUpdatingFollow(false);
    }
  };

  return (
    <div className="min-h-[100svh] bg-gradient-to-b from-muted/45 via-background to-background px-4 pb-16 text-foreground sm:px-6">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/90 shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center py-2">
          <button
            type="button"
            onClick={back}
            aria-label="Go back"
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="size-5" />
          </button>
          <Link
            to="/"
            className="ml-2 whitespace-nowrap font-display text-base leading-[0.9] tracking-wide min-[360px]:text-lg sm:text-[1.375rem]"
          >
            SAC <span className="text-primary">COMMUNITY</span>
          </Link>
          <span className="ml-auto hidden text-xs font-medium text-muted-foreground sm:block">Organizer profile</span>
          {canListEvents && (
            <Link
              to="/list-event"
              aria-label="List an event"
              className="ml-auto inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-[10px] font-bold uppercase text-primary-foreground transition-opacity hover:opacity-90 sm:ml-3 sm:h-10 sm:px-4 sm:text-xs"
            >
              <CalendarPlus aria-hidden="true" className="size-4" />
              List an event
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl pb-8 pt-5 sm:pt-8">
        {loading && <p className="py-24 text-center text-sm text-muted-foreground">Loading profile…</p>}
        {!loading && error && (
          <div className="py-24 text-center">
            <p role="alert" className="font-semibold">{error}</p>
            <button type="button" onClick={() => void router.navigate({ to: "/" })} className="mt-4 text-sm font-bold text-primary">Back to events</button>
          </div>
        )}
        {!loading && result && (
          <>
            <section aria-labelledby="organizer-name" className="relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-border/70 bg-card shadow-xl shadow-foreground/5">
              <div aria-hidden="true" className="relative h-28 overflow-hidden bg-gradient-to-r from-primary/15 via-amber-100 to-violet-200 sm:h-40">
                <div className="absolute -right-10 -top-20 size-56 rounded-full bg-white/40 blur-3xl" />
                <div className="absolute -bottom-20 left-1/3 size-48 rounded-full bg-primary/15 blur-3xl" />
                <div className="absolute inset-0 bg-[linear-gradient(120deg,transparent_35%,rgba(255,255,255,0.32)_50%,transparent_65%)]" />
                <span className="absolute right-4 top-4 rounded-full border border-white/50 bg-white/55 px-3 py-1 text-[9px] font-bold uppercase tracking-[0.18em] text-foreground/70 backdrop-blur-sm sm:right-6 sm:top-5">
                  SAC organizer
                </span>
              </div>

              <div className="px-5 pb-5 sm:px-8 sm:pb-8">
                <div className="flex items-end justify-between gap-3">
                  <div className="-mt-12 sm:-mt-16">
                    <OrganizerAvatar name={result.profile.name} photo={result.profile.photo} />
                  </div>
                  <Link
                    to="/"
                    className="mb-1 inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 transition-transform hover:-translate-y-0.5 sm:px-5 sm:text-sm"
                  >
                    Explore events <ArrowUpRight className="size-4" />
                  </Link>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <h1 id="organizer-name" className="font-sans text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                    {result.profile.name}
                  </h1>
                  {result.profile.verifiedOrganizer && (
                    <BadgeCheck aria-label="Verified organizer" className="size-5 text-primary sm:size-6" />
                  )}
                  {result.profile.verifiedOrganizer && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-primary">
                      Verified
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold text-muted-foreground sm:text-base">
                  @{(result.profile.username || handle).replace(/^@/, "")}
                </p>

                <div className="mt-5 grid grid-cols-4 overflow-hidden rounded-2xl border border-border/80 bg-background/80">
                  <div className="flex flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-center">
                    <strong className="font-display text-2xl text-foreground">{result.profile.connectionsCount}</strong>
                    <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground sm:text-xs">Connections</span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-center">
                    <strong className="font-display text-2xl text-foreground">{result.profile.connectedCount}</strong>
                    <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground sm:text-xs">Connected</span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-center">
                    <strong className="font-display text-2xl text-foreground">{result.profile.connectCount}</strong>
                    <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground sm:text-xs">Connect</span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1 px-1 py-3 text-center">
                    <strong className="font-display text-2xl text-foreground">{eventCount}</strong>
                    <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground sm:text-xs">Posts</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!isOwner && (auth.account ? (
                    <button
                      type="button"
                      onClick={() => void handleFollowToggle()}
                      disabled={updatingFollow}
                      aria-pressed={connected}
                      aria-busy={updatingFollow}
                      className={`inline-flex min-h-10 min-w-28 items-center justify-center rounded-xl px-5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60 ${
                        connected ? "bg-muted text-foreground hover:bg-accent" : "bg-primary text-primary-foreground hover:opacity-90"
                      }`}
                    >
                      {updatingFollow ? "Updating…" : connected ? "Connected" : "Connect"}
                    </button>
                  ) : (
                    <Link
                      to="/login"
                      onClick={() => localStorage.setItem(AUTH_RETURN_KEY, window.location.pathname)}
                      className="inline-flex min-h-10 min-w-28 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:opacity-90"
                    >
                      Connect
                    </Link>
                  ))}
                  {followError && <p role="alert" className="self-center text-xs text-destructive">{followError}</p>}
                </div>

                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-foreground/90 sm:text-[15px]">
                  {result.profile.bio || "Discover events hosted by this organizer."}
                </p>
                {result.profile.location && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                    <MapPin className="size-3.5 text-primary" />
                    {result.profile.location}
                  </p>
                )}
                {organizerCategories.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {organizerCategories.map((category) => (
                      <span key={category} className="rounded-full border border-primary/15 bg-primary/5 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-primary">
                        {category}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section aria-labelledby="organizer-events" className="mx-auto mt-8 max-w-4xl sm:mt-10">
              <div className="mb-4 flex items-end justify-between gap-3 px-1">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-primary">Organizer collection</p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl">Event posts</h2>
                </div>
                <span className="pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  {eventCount} {eventCount === 1 ? "post" : "posts"}
                </span>
              </div>
              <div className="rounded-3xl border border-border/70 bg-card p-3 shadow-lg shadow-foreground/5 sm:p-5">
                <div className="mb-3 flex justify-center border-b border-border">
                  <h3 id="organizer-events" className="inline-flex items-center gap-2 border-b-2 border-foreground px-4 py-3 text-[10px] font-bold uppercase tracking-[0.18em]">
                    <Grid3X3 className="size-3.5" />
                    Posts
                  </h3>
                </div>
              {result.events.length ? (
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {result.events.map((event) => <OrganizerEventTile key={event.slug} event={event} />)}
                </div>
              ) : (
                <div className="mx-auto flex max-w-sm flex-col items-center py-12 text-center sm:py-16">
                  <div className="grid size-16 place-items-center rounded-full border border-primary/20 bg-primary/5 text-primary">
                    <CalendarDays className="size-6" />
                  </div>
                  <p className="mt-4 font-display text-xl">No event posts yet</p>
                  <p className="mt-1 text-sm text-muted-foreground">New events from this organizer will appear here.</p>
                </div>
              )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
