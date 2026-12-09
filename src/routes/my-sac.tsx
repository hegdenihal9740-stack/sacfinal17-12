import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { sections } from "@/components/site/MySacMenu";
import { MyAvatar } from "@/components/site/MyAvatar";
import { useHasCommunityProfile } from "@/lib/community-profile";
import { openAccountEditProfile } from "@/components/site/AccountEditProfile";
import { openAccountInformation } from "@/components/site/AccountInformation";
import { cn } from "@/lib/utils";
import { logoutAccount, useSacAccount } from "@/lib/auth";
import {
  cancelEventListing,
  deleteEventListing,
  duplicateEventListingOnServer,
  formatEventDateRange,
  useEventListingDrafts,
} from "@/lib/event-listings";
import { useState } from "react";

export const Route = createFileRoute("/my-sac")({
  head: () => ({
    meta: [
      { title: "My Profile — SAC COMMUNITY" },
      { name: "description", content: "Your SAC account: event drafts, tickets, saved events and account settings." },
      { property: "og:title", content: "My Profile — SAC COMMUNITY" },
      { property: "og:description", content: "Your SAC account: event drafts, tickets, saved events and account settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MySacPage,
});

const rowCls = "flex min-h-12 w-full items-center justify-between px-4 text-left text-[15px] font-medium transition-colors active:bg-foreground/5 hover:text-primary";

function MySacPage() {
  const hasCommunity = useHasCommunityProfile();
  const account = useSacAccount();
  const eventDrafts = useEventListingDrafts();
  const myEventRows = sections.find((section) => section.title === "My Events")?.rows ?? [];
  const [eventDraftError, setEventDraftError] = useState("");
  const [busyEventAction, setBusyEventAction] = useState<{ id: string; action: "copy" | "cancel" | "delete" } | null>(null);
  const [logoutError, setLogoutError] = useState("");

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
    <div className="min-h-[100svh] overflow-x-hidden bg-background px-4 pb-16 pt-20 text-foreground">
      <div className="mx-auto max-w-md">
        <div className="flex items-center gap-3 py-4">
          <MyAvatar size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl">{account?.name || "You"}</h1>
            <div className="truncate text-sm text-muted-foreground">{account?.email || "@you"}</div>
            {account?.username && <p className="mt-1 truncate text-sm font-semibold text-primary">@{account.username}</p>}
          </div>
          <button type="button" onClick={openAccountEditProfile} className="inline-flex min-h-11 shrink-0 items-center border border-border px-3 text-[11px] font-bold uppercase tracking-[0.12em] transition-colors hover:border-primary hover:text-primary">
            Edit Profile
          </button>
        </div>

        <section className="mt-4">
          <h2 className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">My Events</h2>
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
                    <div className="mt-3 flex flex-wrap gap-2">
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
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">No event drafts saved yet.</p>
            )}
            <Link to="/list-event" className={cn(rowCls, "border-t border-border text-sm")}>
              Create event draft
              <ChevronRight className="h-4 w-4 opacity-40" />
            </Link>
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
        </section>

        {sections.filter((s) => s.title !== "My Events").map((s) => (
          <section key={s.title} className="mt-4">
            <h2 className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{s.title}</h2>
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {s.rows.map((r) =>
                r.community ? (
                  <Link key={r.label} to="/community-profile" className={rowCls}>
                    {hasCommunity ? "Manage Community Profile" : "Create Community Profile"}
                    <ChevronRight className="h-4 w-4 opacity-40" />
                  </Link>
                ) : r.to ? (
                  <Link key={r.label} to={r.to} search={({ tab: r.tab }) as never} className={rowCls}>
                    {r.label}
                    <ChevronRight className="h-4 w-4 opacity-40" />
                  </Link>
                ) : (
                  <button key={r.label} type="button" onClick={r.accountInfo ? openAccountInformation : undefined} className={rowCls}>
                    {r.label}
                    <ChevronRight className="h-4 w-4 opacity-40" />
                  </button>
                ),
              )}
            </div>
          </section>
        ))}

        {logoutError && <p role="alert" className="mt-4 text-sm text-destructive">{logoutError}</p>}
        <button type="button" onClick={() => { void logoutAccount().then(() => window.location.assign("/login")).catch((error) => setLogoutError(error instanceof Error ? error.message : "Could not sign out.")); }} className={cn(rowCls, "mt-6 justify-center rounded-xl border border-border font-semibold")}>
          Logout
        </button>
      </div>
    </div>
  );
}
