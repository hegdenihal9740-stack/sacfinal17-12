
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BadgeCheck, Check, CircleSlash, ClipboardList, Mail, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { categories as eventCategories } from "@/lib/data";
import { adminEventsQuery, filterAdminEvents, moderateEvent, verifyOrganizer, type AdminEvent, type AdminEventFilters } from "@/lib/admin";
import { SupportInbox } from "./SupportInbox";
const statuses = ["pending_review", "needs_changes", "published", "cancelled"] as const;
const labels = { draft: "Draft", pending_review: "Pending review", needs_changes: "Needs changes", published: "Published", cancelled: "Cancelled" };

export function AdminPanel({ onSignOut }: { onSignOut: () => void }) {
  const { data, isFetching } = useSuspenseQuery(adminEventsQuery);
  const queryClient = useQueryClient();
  const hasPendingReviews = data.items.some(item => item.status === "pending_review");
  const [filter, setFilter] = useState<AdminEventFilters["status"]>(
    hasPendingReviews ? "pending_review" : "all",
  );
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [city, setCity] = useState("all");
  const [ticketType, setTicketType] = useState<"all" | "free" | "paid">("all");
  const [sortBy, setSortBy] = useState<"soonest" | "latest" | "name">("soonest");
  const [selected, setSelected] = useState<AdminEvent | null>(null);
  const [action, setAction] = useState<"published" | "needs_changes" | "cancelled" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const categories = [...new Set([
    ...eventCategories.map(({ name }) => name),
    ...data.items.map(item => item.values.domain?.trim() || ""),
  ].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const cities = [...new Set(data.items.map(item => item.values.city?.trim() || "").filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const items = filterAdminEvents(data.items, { status: filter, search, category, city, ticketType, sortBy });
  const tabStatuses = [
    ...statuses
      .filter(status => status !== "pending_review" || hasPendingReviews)
      .filter(status => status !== "needs_changes"),
    "all" as const,
    "needs_changes" as const,
  ];
  const refresh = () => queryClient.invalidateQueries({ queryKey: adminEventsQuery.queryKey });

  useEffect(() => {
    if (!hasPendingReviews && filter === "pending_review") setFilter("all");
  }, [filter, hasPendingReviews]);

  async function submit() {
    if (!selected || !action) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await moderateEvent(selected.id, action, note.trim());
      await refresh();
      setNotice(`${selected.values.eventName ?? "Event"}: ${labels[action]}.`);
      setSelected(null); setAction(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this event."); }
    finally { setBusy(false); }
  }

  async function verification(item: AdminEvent, verified: boolean) {
    setBusy(true); setError(""); setNotice("");
    try { await verifyOrganizer(item.id, verified); await refresh(); setNotice(verified ? "Organizer verified." : "Organizer verification removed."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update verification."); }
    finally { setBusy(false); }
  }

  function open(item: AdminEvent, next: typeof action) { setSelected(item); setAction(next); setNote(item.reviewNote ?? ""); setError(""); }

  return <section className="mx-auto min-h-screen max-w-[1280px] px-4 pb-20 pt-24 md:px-8">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-7">
      <div><p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase text-primary"><ShieldCheck className="h-4 w-4" />SAC Community / Administration</p><h1 className="font-display text-5xl tracking-normal">Admin panel</h1></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => document.getElementById("support-inbox")?.scrollIntoView({ behavior: "smooth" })}><Mail />Support inbox</Button><Button variant="ghost" onClick={onSignOut}>Sign out</Button><Button variant="outline" onClick={() => void refresh()} disabled={isFetching} aria-label="Refresh events"><RefreshCw className={isFetching ? "animate-spin" : ""} />Refresh</Button></div>
    </div>
    <div className="grid grid-cols-2 gap-4 border-b py-4">
      {[{ label: "Pending reviews", value: data.items.filter(i => i.status === "pending_review").length }, { label: "Published events", value: data.items.filter(i => i.status === "published").length }, { label: "Needs changes", value: data.items.filter(i => i.status === "needs_changes").length }, { label: "Organizers", value: new Set(data.items.map(i => i.ownerEmail)).size }].map(metric => <div key={metric.label}><p className="text-sm text-muted-foreground">{metric.label}</p><p className="mt-2 font-display text-4xl tracking-normal">{metric.value}</p></div>)}
    </div>
    <div className="my-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="flex items-center gap-2 text-lg font-bold"><ClipboardList className="h-5 w-5 text-primary" />Event submissions</h2><div className="relative w-full sm:w-72"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Search submissions" placeholder="Search events, organizers, venues" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" /></div></div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">Category
          <select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)} className="h-9 min-w-36 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">All categories</option>
            {categories.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">City
          <select aria-label="Filter by city" value={city} onChange={e => setCity(e.target.value)} className="h-9 min-w-36 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">All cities</option>
            {cities.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">Entry
          <select aria-label="Filter by entry type" value={ticketType} onChange={e => {
            const value = e.target.value;
            if (value === "all" || value === "free" || value === "paid") setTicketType(value);
          }} className="h-9 min-w-32 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">Any price</option>
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">Sort by
          <select aria-label="Sort submissions" value={sortBy} onChange={e => {
            const value = e.target.value;
            if (value === "soonest" || value === "latest" || value === "name") setSortBy(value);
          }} className="h-9 min-w-40 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="soonest">Soonest event</option>
            <option value="latest">Latest event</option>
            <option value="name">Event name</option>
          </select>
        </label>
        <Button variant="ghost" onClick={() => { setFilter("all"); setSearch(""); setCategory("all"); setCity("all"); setTicketType("all"); setSortBy("soonest"); }}>Clear filters</Button>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">Showing {items.length} of {data.items.length} submissions</p>
    </div>
    <Tabs value={filter} onValueChange={value => {
      const selectedStatus = tabStatuses.find(status => status === value);
      if (selectedStatus !== undefined) setFilter(selectedStatus);
    }}><TabsList className="mb-6 flex h-auto flex-wrap justify-start gap-1 bg-transparent p-0">{tabStatuses.map(status => <TabsTrigger key={status} value={status} className="border px-3 py-2 data-[state=active]:bg-ink data-[state=active]:text-ink-foreground">{status === "all" ? "All events" : labels[status]}</TabsTrigger>)}</TabsList></Tabs>
    {notice && <p role="status" className="mb-5 border-l-2 border-primary bg-muted p-3 text-sm">{notice}</p>}
    {error && !selected && <p role="alert" className="mb-5 text-sm text-destructive">{error}</p>}
    <div className="divide-y border-y">
      {items.map(item => <article key={item.id} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-4 py-4 md:grid-cols-[100px_minmax(0,1fr)_auto] md:gap-5 md:py-6">
        {item.imageUrls?.[0] ? <img src={item.imageUrls[0]} alt={item.values.eventName ?? "Event banner"} className="aspect-[3/4] w-24 rounded-sm object-cover" /> : <div className="grid aspect-[3/4] w-24 place-items-center bg-muted"><ClipboardList className="h-8 w-8 text-muted-foreground" /></div>}
        <div className="min-w-0"><p className="mb-2 text-xs font-bold uppercase text-primary">{labels[item.status]} · {item.values.domain}</p><h3 className="break-words text-xl font-bold">{item.values.eventName ?? "Untitled event"}</h3><p className="mt-2 text-sm text-muted-foreground">{item.values.eventDate} · {item.values.city} · {item.values.venue}</p><p className="mt-2 break-words text-sm">{item.ownerName || item.values.organizerName} <span className="text-muted-foreground">· {item.ownerEmail}</span></p>{item.ownerUsername && <p className="mt-1 text-xs font-semibold text-primary">@{item.ownerUsername}</p>}<p className="mt-2 text-sm">{item.paid ? `General: ₹${item.values.generalTicketPrice ?? item.values.ticketPrice ?? "—"}${item.values.vipTicketPrice ? ` · VIP: ₹${item.values.vipTicketPrice}` : ""}` : "Free entry"}</p>{item.reviewNote && <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground">{item.reviewNote}</p>}</div>
        <div className="col-span-full flex flex-col items-start gap-3 md:col-span-1 md:items-end"><Button variant="outline" size="sm" onClick={() => open(item, null)}>Review details</Button><label className="flex items-center gap-2 text-sm"><BadgeCheck className="h-4 w-4 text-primary" />Verified organizer<Switch aria-label={`Verify organizer for ${item.values.eventName}`} checked={item.verifiedOrganizer} disabled={busy} onCheckedChange={verified => void verification(item, verified)} /></label><div className="flex flex-wrap gap-2">{(item.status === "pending_review" || item.status === "needs_changes") && <Button size="sm" disabled={busy} onClick={() => open(item, "published")}><Check />Publish</Button>}{item.status !== "cancelled" && <><Button size="sm" variant="outline" disabled={busy} onClick={() => open(item, "needs_changes")}>Request changes</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => open(item, "cancelled")}><CircleSlash />Cancel</Button></>}</div></div>
      </article>)}
      {!items.length && <div className="py-20 text-center"><ClipboardList className="mx-auto mb-4 h-9 w-9 text-muted-foreground" /><p className="font-semibold">No {filter === "all" ? "matching events" : labels[filter as keyof typeof labels]?.toLowerCase()} submissions match these filters</p></div>}
    </div>
    <Dialog open={!!selected} onOpenChange={value => { if (!value && !busy) { setSelected(null); setAction(null); } }}><DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto"><DialogTitle>{action ? labels[action] : "Event details"}</DialogTitle><DialogDescription>{selected?.values.eventName}</DialogDescription>{selected && <><div className="flex flex-wrap gap-3">{selected.imageUrls?.map(url => <img key={url} src={url} alt="Event banner" className="h-40 w-28 object-cover" />)}</div><p className="whitespace-pre-wrap break-words text-sm">{selected.values.description}</p><dl className="grid grid-cols-2 gap-3 text-sm">{["organizerName", "contactEmail", "contactPhone", "eventDate", "startTime", "city", "venue", "registrationInfo"].map(key => <div key={key} className="min-w-0"><dt className="text-muted-foreground">{key.replace(/([A-Z])/g, " $1")}</dt><dd className="break-words">{selected.values[key] || "—"}</dd></div>)}</dl></>}{action === "needs_changes" && <label className="space-y-2 text-sm font-semibold">Review note<Textarea aria-label="Review note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Changes needed before publishing" /><span className="text-xs font-normal text-muted-foreground">{note.length}/1000</span></label>}{action === "cancelled" && <p className="text-sm">This event will no longer appear in public listings.</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{action && <Button onClick={() => void submit()} disabled={busy || (action === "needs_changes" && !note.trim())}>{busy ? "Saving…" : action === "published" ? "Confirm publish" : action === "cancelled" ? "Confirm cancellation" : "Send changes"}</Button>}</DialogContent></Dialog>
    <SupportInbox />
  </section>;
}