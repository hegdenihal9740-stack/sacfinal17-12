import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Mail, MapPin, Phone, RefreshCw, Search, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { supportRequestsQuery, updateSupportRequestStatus, type AdminSupportRequest } from "@/lib/admin";
import { supportIssueTypes } from "@/lib/support";

const statusLabels: Record<AdminSupportRequest["status"], string> = {
  new: "New",
  in_progress: "In progress",
  resolved: "Resolved",
};

function isRequestStatus(value: string): value is AdminSupportRequest["status"] {
  return value === "new" || value === "in_progress" || value === "resolved";
}

function formatCreatedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function SupportInbox() {
  const queryClient = useQueryClient();
  const { data, isLoading, isFetching, error } = useQuery(supportRequestsQuery);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | AdminSupportRequest["status"]>("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const requests = data?.items ?? [];
  const filteredRequests = requests.filter((request) => {
    const query = search.trim().toLocaleLowerCase();
    const issueLabel = supportIssueTypes.find((issue) => issue.value === request.issueType)?.label ?? "Other";
    const text = [request.userId, request.name, request.phone, request.email, request.place, issueLabel, request.description]
      .join(" ")
      .toLocaleLowerCase();
    return (statusFilter === "all" || request.status === statusFilter) && (!query || text.includes(query));
  });

  async function changeStatus(id: string, value: string) {
    if (!isRequestStatus(value)) return;
    setUpdatingId(id);
    setActionError("");
    try {
      await updateSupportRequestStatus(id, value);
      await queryClient.invalidateQueries({ queryKey: supportRequestsQuery.queryKey });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not update the support request.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section id="support-inbox" aria-labelledby="support-inbox-heading" className="mt-12 border-t pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">Customer care</p>
          <h2 id="support-inbox-heading" className="font-display text-4xl">Support inbox</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {requests.filter((request) => request.status === "new").length} new · {requests.length} total requests
          </p>
        </div>
        <button
          type="button"
          onClick={() => void queryClient.invalidateQueries({ queryKey: supportRequestsQuery.queryKey })}
          disabled={isFetching}
          className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="my-5 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Search requests
          <span className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4" />
            <Input aria-label="Search support requests" placeholder="Name, email, issue…" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
          </span>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Status
          <select
            aria-label="Filter support requests by status"
            className="h-9 min-w-40 rounded-md border border-input bg-background px-3 text-sm text-foreground"
            value={statusFilter}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "all" || isRequestStatus(value)) setStatusFilter(value);
            }}
          >
            <option value="all">All requests</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="pb-2 text-sm text-muted-foreground" aria-live="polite">
          Showing {filteredRequests.length} of {requests.length}
        </p>
      </div>

      {actionError && <p role="alert" className="mb-4 text-sm text-destructive">{actionError}</p>}
      {isLoading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Loading support requests…</p>
      ) : error ? (
        <p role="alert" className="py-12 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load support requests."}
        </p>
      ) : filteredRequests.length ? (
        <div className="divide-y border-y">
          {filteredRequests.map((request) => {
            const issue = supportIssueTypes.find((option) => option.value === request.issueType)?.label ?? "Other";
            return (
              <article key={request.id} className="grid gap-5 py-6 lg:grid-cols-[minmax(0,1fr)_180px]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-primary">{issue}</span>
                    <span className="text-xs text-muted-foreground">{formatCreatedAt(request.createdAt)}</span>
                  </div>
                  <h3 className="mt-3 break-words text-xl font-bold">{request.name}</h3>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                    <a className="inline-flex items-center gap-1.5 hover:text-foreground" href={`mailto:${request.email}`}><Mail className="h-4 w-4" />{request.email}</a>
                    <a className="inline-flex items-center gap-1.5 hover:text-foreground" href={`tel:${request.phone}`}><Phone className="h-4 w-4" />{request.phone}</a>
                    <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{request.place}</span>
                    {request.userId && <span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" />User ID: {request.userId}</span>}
                  </div>
                  <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{request.description}</p>
                </div>
                <label className="grid content-start gap-1.5 text-xs font-medium text-muted-foreground">
                  Request status
                  <select
                    aria-label={`Status for support request from ${request.name}`}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
                    disabled={updatingId === request.id}
                    value={request.status}
                    onChange={(event) => void changeStatus(request.id, event.target.value)}
                  >
                    {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="border-y py-16 text-center text-sm text-muted-foreground">
          {requests.length ? "No support requests match these filters." : "No support requests yet."}
        </div>
      )}
    </section>
  );
}
