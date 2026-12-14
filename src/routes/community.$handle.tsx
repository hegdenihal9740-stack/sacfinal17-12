import { createFileRoute, Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { useState } from "react";
import { isFollowing, toggleFollow, useExploreState } from "@/lib/explore-service";
import { usePublicEventListings } from "@/lib/event-listings";
import { disciplineOf, useCommunityProfile, usePublicCommunityProfile } from "@/lib/community-profile";
import { cn } from "@/lib/utils";

const CURRENT_PROFILE_HANDLE = "you";

export const Route = createFileRoute("/community/$handle")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.handle} — Community profile | SAC COMMUNITY` },
      { name: "description", content: `About, achievements and upcoming events for ${params.handle} on SAC COMMUNITY.` },
      { property: "og:title", content: `${params.handle} — Community profile | SAC COMMUNITY` },
      { property: "og:description", content: `About, achievements and upcoming events for ${params.handle} on SAC COMMUNITY.` },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CommunityProfile,
});

function CommunityProfile() {
  const { handle } = Route.useParams();
  const isOwner = handle.toLowerCase() === CURRENT_PROFILE_HANDLE;
  const own = useCommunityProfile();
  const publicState = usePublicCommunityProfile(isOwner ? null : handle);
  const profile = isOwner ? own : publicState.profile;
  const eventListings = usePublicEventListings();
  const st = useExploreState();
  const [followError, setFollowError] = useState("");
  const [isUpdatingFollow, setIsUpdatingFollow] = useState(false);
  const [followerCountOverrides, setFollowerCountOverrides] = useState<Record<string, number>>({});
  const followersCount = isOwner
    ? st.followersCount
    : followerCountOverrides[handle.toLowerCase()] ?? profile?.followersCount ?? 0;
  const followingCount = isOwner ? st.followingCount : profile?.followingCount ?? 0;

  const handleFollowToggle = async () => {
    if (isUpdatingFollow) return;
    setIsUpdatingFollow(true);
    setFollowError("");
    try {
      const { followersCount, notificationsAvailable } = await toggleFollow(handle);
      setFollowerCountOverrides((current) => ({ ...current, [handle.toLowerCase()]: followersCount }));
      if (!notificationsAvailable) {
        setFollowError("Connection saved, but notification alerts need the database setup to be completed.");
      }
    } catch (error) {
      setFollowError(error instanceof Error ? error.message : "Could not update your follows.");
    } finally {
      setIsUpdatingFollow(false);
    }
  };

  if (!isOwner && publicState.loading) {
    return <p className="px-5 py-40 text-center text-muted-foreground">Loading profile…</p>;
  }
  if (!isOwner && publicState.error) {
    return <p role="alert" className="px-5 py-40 text-center text-destructive">{publicState.error}</p>;
  }
  if (!isOwner && !profile) {
    return (
      <div className="grid min-h-[100svh] place-items-center bg-ink px-5 pt-20 text-center text-ink-foreground">
        <div>
          <h1 className="font-display text-4xl">Profile not found</h1>
          <p className="mt-2 text-sm text-ink-muted">We couldn't find “{handle}” in the community.</p>
          <Link to="/athletes" className="mt-6 inline-flex h-11 items-center bg-primary px-5 text-[12px] font-bold uppercase tracking-[0.14em] text-primary-foreground">Browse community</Link>
        </div>
      </div>
    );
  }
  if (isOwner && !profile) {
    return (
      <div className="grid min-h-[100svh] place-items-center bg-ink px-5 pt-20 text-center text-ink-foreground">
        <div>
          <h1 className="font-display text-4xl">Create your community profile</h1>
          <p className="mt-2 text-sm text-ink-muted">Add your details to introduce yourself to the SAC community.</p>
          <Link to="/community-profile" className="mt-6 inline-flex h-11 items-center bg-primary px-5 text-[12px] font-bold uppercase tracking-[0.14em] text-primary-foreground">Create profile</Link>
        </div>
      </div>
    );
  }

  const on = isOwner ? false : isFollowing(st, handle);
  const upcoming = (profile?.eventSlugs ?? [])
    .map((slug) => eventListings.find((event) => event.slug === slug))
    .filter((event): event is NonNullable<typeof event> => !!event);
  const heading = "font-display text-lg uppercase sm:text-2xl";

  return (
    <div className="min-h-[100svh] overflow-x-hidden bg-ink pb-16 pt-[calc(3.5rem+env(safe-area-inset-top))] text-ink-foreground">
      <div className="mx-auto w-full max-w-[960px] px-5 pt-6 md:px-8 md:pt-10">
        <section className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-7">
          <div className="grid aspect-square h-24 w-24 flex-none shrink-0 grow-0 self-start place-items-center overflow-hidden rounded-full border-2 border-ink-border bg-ink-soft font-display text-4xl sm:h-32 sm:w-32 sm:self-center">
            {profile?.photo ? <img src={profile.photo} alt={profile.name} className="h-full w-full object-cover" /> : profile?.name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-2xl leading-tight sm:text-4xl md:text-5xl">{profile?.name}</h1>
            {profile && <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.16em] text-gold sm:text-[12px]">{[profile.type, disciplineOf(profile)].filter(Boolean).join(" · ")}</p>}
            {profile?.city && <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink-muted sm:text-[14px]"><MapPin className="h-4 w-4" />{profile.city}</p>}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-foreground">
              <span><strong>{followersCount}</strong> Followers</span>
              <span><strong>{followingCount}</strong> Following</span>
            </div>
            <div className="mt-4">
              {isOwner ? (
                <Link to="/community-profile" className="inline-flex h-10 items-center rounded-lg bg-ink-soft px-6 text-[12px] font-bold uppercase tracking-[0.14em] hover:opacity-80">
                  Manage Community Profile
                </Link>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => void handleFollowToggle()}
                    disabled={isUpdatingFollow}
                    aria-pressed={on}
                    aria-busy={isUpdatingFollow}
                    className={cn(
                      "inline-flex min-h-12 min-w-36 items-center justify-center rounded-2xl px-7 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60",
                      on ? "bg-ink-soft hover:bg-ink-soft/80" : "bg-primary text-primary-foreground hover:opacity-90",
                    )}
                  >
                    {isUpdatingFollow ? (on ? "Disconnecting…" : "Connecting…") : on ? "Connected" : "Connect"}
                  </button>
                  {followError && <p role="alert" className="mt-2 text-xs text-destructive">{followError}</p>}
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="mt-10 space-y-10 break-words">
          {profile?.about && (
            <section>
              <h2 className={heading}>About</h2>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-foreground/85">{profile.about}</p>
            </section>
          )}
          {!!profile?.achievements?.length && (
            <section>
              <h2 className={heading}>Achievements</h2>
              <ul className="mt-3 space-y-2">
                {profile.achievements.map((achievement) => (
                  <li key={`${achievement.title}-${achievement.year}`} className="border-l-2 border-primary pl-3 text-[15px] text-ink-foreground/90">
                    {[achievement.title, achievement.event, achievement.year, achievement.detail].filter(Boolean).join(" · ")}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {upcoming.length > 0 && (
            <section>
              <h2 className={heading}>Upcoming events</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {upcoming.map((event) => (
                  <li key={event.slug} className="rounded-lg border border-ink-border p-4">
                    <p className="text-[15px] font-semibold">{event.name}</p>
                    <p className="mt-1 text-[12px] uppercase tracking-[0.1em] text-ink-muted">{event.date} · {event.city}</p>
                    <Link to="/event/$slug" params={{ slug: event.slug }} className="mt-3 inline-block text-[12px] font-bold uppercase tracking-[0.14em] text-primary">View event →</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!profile?.about && !profile?.achievements?.length && upcoming.length === 0 && (
            <p className="text-[14px] text-ink-muted">{isOwner ? "Your community profile has no additional details yet." : "No further details shared yet."}</p>
          )}
        </div>
      </div>
    </div>
  );
}
