import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { sections } from "@/components/site/MySacMenu";
import { openAccountEditProfile } from "@/components/site/AccountEditProfile";
import { cn } from "@/lib/utils";
import { isBusinessAccount, logoutAccount, useSacAccount } from "@/lib/auth";
import { useAccountProfile } from "@/lib/account-profile";
import { useExploreState } from "@/lib/explore-service";
import { apiRequest } from "@/lib/api";
import { Avatar } from "@/components/explore/shared";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  cancelEventListing,
  deleteEventListing,
  duplicateEventListingOnServer,
  formatEventDateRange,
  useEventListingDrafts,
} from "@/lib/event-listings";
import { useRef, useState } from "react";

type ConnectionPerson = {
  id: string;
  name: string;
  username: string;
  photo: string | null;
};

type ConnectionListType = "connections" | "connected" | "connect";
type ConnectionTab = "connected" | "connect";

function renderConnectionPeople(
  people: ConnectionPerson[],
  loading: boolean,
  error: string,
) {
  if (loading) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Loading connections…</p>;
  }
  if (error) {
    return <p role="alert" className="py-8 text-center text-sm text-destructive">{error}</p>;
  }
  if (!people.length) {
    return <p className="py-12 text-center text-sm text-muted-foreground">No connections yet.</p>;
  }
  return (
    <ul className="divide-y divide-border">
      {people.map((person) => (
        <li key={person.id}>
          <Link
            to="/u/$handle"
            params={{ handle: person.id }}
            className="flex items-center gap-3 px-2 py-3 transition-colors hover:bg-muted/60"
          >
            <Avatar name={person.name} size={42} src={person.photo} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{person.name}</span>
              <span className="block truncate text-xs text-muted-foreground">@{person.username}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export const Route = createFileRoute("/my-sac")({
  head: () => ({
    meta: [
      { title: "My Profile — SAC COMMUNITY" },
      { name: "description", content: "Your SAC account: event drafts, tickets and saved events." },
      { property: "og:title", content: "My Profile — SAC COMMUNITY" },
      { property: "og:description", content: "Your SAC account: event drafts, tickets and saved events." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MySacPage,
});

const rowCls = "flex min-h-12 w-full items-center justify-between px-4 text-left text-[15px] font-medium transition-colors active:bg-foreground/5 hover:text-primary";

function MySacPage() {
  const account = useSacAccount();
  const profile = useAccountProfile();
  const explore = useExploreState();
  const canListEvents = isBusinessAccount(account);
  const eventDrafts = useEventListingDrafts();
  const displayName = profile?.fullName || account?.name || "You";
  const initials = displayName.trim().slice(0, 2).toUpperCase() || "Y";
  const username = account?.username || profile?.username || account?.email.split("@")[0] || "you";
  const postCount = canListEvents ? eventDrafts.filter((draft) => draft.status === "published").length : 0;
  const myEventRows = (sections.find((section) => section.title === "My Events")?.rows ?? [])
    .filter((row) => row.label !== "Organizer Dashboard");
  const [eventDraftError, setEventDraftError] = useState("");
  const [busyEventAction, setBusyEventAction] = useState<{ id: string; action: "copy" | "cancel" | "delete" } | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const [connectionListType, setConnectionListType] = useState<ConnectionListType | null>(null);
  const [connectionTab, setConnectionTab] = useState<ConnectionTab>("connected");
  const [connectionLists, setConnectionLists] = useState<{
    connected: ConnectionPerson[];
    connect: ConnectionPerson[];
  }>({ connected: [], connect: [] });
  const [connectionListLoading, setConnectionListLoading] = useState(false);
  const [connectionListError, setConnectionListError] = useState("");
  const connectionRequestId = useRef(0);

  const openConnectionList = async (type: ConnectionListType) => {
    const requestId = ++connectionRequestId.current;
    setConnectionListType(type);
    setConnectionTab(type === "connect" ? "connect" : "connected");
    setConnectionListLoading(true);
    setConnectionListError("");
    try {
      const result = await apiRequest<{
        connected: ConnectionPerson[];
        connect: ConnectionPerson[];
      }>("/sac/follows/people");
      if (requestId === connectionRequestId.current) setConnectionLists(result);
    } catch (error) {
      if (requestId === connectionRequestId.current) {
        setConnectionListError(error instanceof Error ? error.message : "Could not load connections.");
      }
    } finally {
      if (requestId === connectionRequestId.current) setConnectionListLoading(false);
    }
  };

  const handleEventAction = async (id: string, action: "copy" | "cancel" | "delete") => {
    if (busyEventAction) return;
    if (action === "cancel" && !window.confirm("Cancel this event? It will no longer appear as an upcoming event.")) return;
    if (action === "delete" && !window.confirm("Permanently delete this event listing? This cannot be undone. Listings with booking history cannot be deleted.")) return;

    setBusyEventAction({ id, action });
    setEventDraftError("");
    try {
      if (action === "copy") await duplicateEventListingOnServer(id);
      if (action === "cancel") await cancelEventListing(id);
      if (action === "delete") await deleteEventListing(id);
    } catch (error) {
      const fallback = action === "copy"
        ? "Could not copy this event."
        : action === "cancel"
          ? "Could not cancel this event."
          : "Could not delete this event.";
      setEventDraftError(error instanceof Error ? error.message : fallback);
    } finally {
      setBusyEventAction(null);
    }
  };

  return (
    <div className="min-h-[100svh] overflow-x-hidden bg-gradient-to-b from-muted/45 via-background to-background px-4 pb-16 pt-[calc(72px+env(safe-area-inset-top))] text-foreground">
      <div className="mx-auto max-w-[960px]">
        <section className="relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-border/70 bg-card shadow-xl shadow-foreground/5">
          <div aria-hidden="true" className="relative h-28 overflow-hidden bg-gradient-to-r from-primary/15 via-amber-100 to-violet-200 sm:h-40">
            <div className="absolute -right-10 -top-20 size-56 rounded-full bg-white/40 blur-3xl" />
            <div className="absolute -bottom-20 left-1/3 size-48 rounded-full bg-primary/15 blur-3xl" />
            <div className="absolute inset-0 bg-[linear-gradient(120deg,transparent_35%,rgba(255,255,255,0.32)_50%,transparent_65%)]" />
            <span className="absolute right-4 top-4 rounded-full border border-white/50 bg-white/55 px-3 py-1 text-[9px] font-bold uppercase tracking-[0.18em] text-foreground/70 backdrop-blur-sm sm:right-6 sm:top-5">
              SAC profile
            </span>
          </div>

          <div className="px-5 pb-5 sm:px-8 sm:pb-8">
            <div className="flex items-end justify-between gap-3">
              <div className="-mt-12 sm:-mt-16">
                <div className="size-24 shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-primary to-violet-600 p-[3px] shadow-lg shadow-primary/10 sm:size-32">
                  <div className="size-full rounded-full bg-background p-1">
                    {profile?.photo ? (
                      <img src={profile.photo} alt={`${displayName}'s profile`} className="size-full rounded-full object-cover" />
                    ) : (
                      <div className="grid size-full place-items-center rounded-full bg-gradient-to-br from-primary/15 via-muted to-accent/30 font-display text-3xl font-bold text-primary sm:text-4xl">
                        {initials}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={openAccountEditProfile}
                className="mb-1 inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-5 sm:text-sm"
              >
                Edit profile
              </button>
            </div>

            <h1 className="mt-3 break-words font-sans text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              {displayName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground sm:text-base">
              <span>@{username.replace(/^@/, "")}</span>
              <span className="rounded-full bg-muted px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                {canListEvents ? "Business" : "Personal"}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-4 overflow-hidden rounded-2xl border border-border/80 bg-background/80 text-center">
              <button
                type="button"
                onClick={() => void openConnectionList("connections")}
                aria-haspopup="dialog"
                className="flex cursor-pointer flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:text-sm"
              >
                <strong className="font-display text-base text-foreground sm:text-2xl">{explore.connectionsCount}</strong>
                Connections
              </button>
              <button
                type="button"
                onClick={() => void openConnectionList("connected")}
                aria-haspopup="dialog"
                className="flex cursor-pointer flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:text-sm"
              >
                <strong className="font-display text-base text-foreground sm:text-2xl">{explore.connectedCount}</strong>
                Connected
              </button>
              <button
                type="button"
                onClick={() => void openConnectionList("connect")}
                aria-haspopup="dialog"
                className="flex cursor-pointer flex-col items-center justify-center gap-1 border-r border-border px-1 py-3 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:text-sm"
              >
                <strong className="font-display text-base text-foreground sm:text-2xl">{explore.connectCount}</strong>
                Connect
              </button>
              <div className="flex flex-col items-center justify-center gap-1 px-1 py-3 text-[10px] font-semibold text-muted-foreground sm:text-sm">
                <strong className="font-display text-base text-foreground sm:text-2xl">{postCount}</strong>
                Posts
              </div>
            </div>
          </div>
        </section>

        <Dialog
          open={connectionListType !== null}
          onOpenChange={(open) => {
            if (!open) {
              connectionRequestId.current += 1;
              setConnectionListType(null);
            }
          }}
        >
          <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-hidden p-5 sm:p-6">
            <DialogTitle className="pr-8 font-sans text-xl font-bold leading-7 tracking-tight">
              {connectionListType === "connected"
                ? connectionTab === "connected"
                  ? `Connected · ${explore.connectedCount}`
                  : `Connect · ${explore.connectCount}`
                : connectionListType === "connect"
                  ? connectionTab === "connected"
                    ? `Connected · ${explore.connectedCount}`
                    : `Connect · ${explore.connectCount}`
                  : `Connections · ${explore.connectionsCount}`}
            </DialogTitle>
            <Tabs
              value={connectionTab}
              onValueChange={(value) => setConnectionTab(value === "connect" ? "connect" : "connected")}
              className="flex min-h-0 flex-col"
            >
              <TabsList className="mt-4 w-fit">
                <TabsTrigger value="connected">Connected ({explore.connectedCount})</TabsTrigger>
                <TabsTrigger value="connect">Connect ({explore.connectCount})</TabsTrigger>
              </TabsList>
              <TabsContent value="connected" className="mt-3 min-h-40 overflow-y-auto">
                {renderConnectionPeople(connectionLists.connected, connectionListLoading, connectionListError)}
              </TabsContent>
              <TabsContent value="connect" className="mt-3 min-h-40 overflow-y-auto">
                {renderConnectionPeople(connectionLists.connect, connectionListLoading, connectionListError)}
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>

        <section className="mt-3 border-t border-border pt-7">
          <h2 className="px-1 pb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">My Events</h2>
          <div className="overflow-hidden rounded-xl border border-border">
            {eventDrafts.length ? (
              <ul className="divide-y divide-border">
                {eventDrafts.map((draft) => (
                  <li key={draft.id} className="px-4 py-3">
                    <p className="font-semibold">{draft.values["eventName"] || "Untitled event"}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[
                        draft.values.domain,
                        formatEventDateRange(
                          draft.values.eventDate,
                          draft.values.eventEndDate,
                        ),
                        draft.values.city,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">
                      {draft.status === "pending_review" ? "Pending review" : draft.status === "needs_changes" ? "Needs changes" : draft.status === "published" ? "Published" : draft.status === "cancelled" ? "Cancelled" : "Draft"}
                      {" · "}Saved {new Date(draft.savedAt).toLocaleDateString()}
                    </p>
                    {draft.reviewNote && <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Review note:</strong> {draft.reviewNote}</p>}
                    {canListEvents && <div className="mt-3 flex flex-wrap gap-2">
                      {draft.status !== "cancelled" && (
                        <Link to="/list-event" search={{ draft: draft.id }} className="border border-border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] hover:border-primary hover:text-primary">
                          Edit
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={busyEventAction !== null}
                        onClick={() => void handleEventAction(draft.id, "copy")}
                        title="Creates a separate draft with these details. The original event stays unchanged."
                        className="border border-border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] hover:border-primary hover:text-primary"
                      >
                        {busyEventAction?.id === draft.id && busyEventAction.action === "copy" ? "Copying…" : "Copy to draft"}
                      </button>
                      {draft.status !== "cancelled" && (
                        <button
                          type="button"
                          disabled={busyEventAction !== null}
                          onClick={() => void handleEventAction(draft.id, "cancel")}
                          className="border border-border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] hover:border-destructive hover:text-destructive"
                        >
                          {busyEventAction?.id === draft.id && busyEventAction.action === "cancel" ? "Cancelling…" : "Cancel"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyEventAction !== null}
                        onClick={() => void handleEventAction(draft.id, "delete")}
                        className="border border-border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] hover:border-destructive hover:text-destructive"
                      >
                        {busyEventAction?.id === draft.id && busyEventAction.action === "delete" ? "Deleting…" : "Delete"}
                      </button>
                    </div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">No event drafts saved yet.</p>
            )}
            {canListEvents && (
              <Link to="/list-event" className={cn(rowCls, "border-t border-border text-sm")}>
                Create event draft
                <ChevronRight className="h-4 w-4 opacity-40" />
              </Link>
            )}
          </div>
          <div className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
            {myEventRows.map((r) =>
              r.to ? (
                <Link key={r.label} to={r.to} search={({ tab: r.tab }) as never} className={rowCls}>
                  {r.label}
                  <ChevronRight className="h-4 w-4 opacity-40" />
                </Link>
              ) : (
                <button key={r.label} type="button" className={rowCls}>
                  {r.label}
                  <ChevronRight className="h-4 w-4 opacity-40" />
                </button>
              ),
            )}
          </div>
          {eventDraftError && <p role="alert" className="mt-2 text-sm text-destructive">{eventDraftError}</p>}
          {logoutError && <p role="alert" className="mt-4 text-sm text-destructive">{logoutError}</p>}
          <button type="button" onClick={() => { void logoutAccount().then(() => window.location.assign("/login")).catch((error) => setLogoutError(error instanceof Error ? error.message : "Could not sign out.")); }} className={cn(rowCls, "mt-6 justify-center rounded-xl border border-border font-semibold")}>
            Logout
          </button>
        </section>
      </div>
    </div>
  );
}
