import { Link, useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/api";

/** Header search: closed by default (animated glass icon only); opens inline on large screens, drops below the header on smaller ones. */
type SiteSearchUser = { id: string; name: string; username: string | null };
type SiteSearchEvent = { slug: string; name: string; city: string };
type SiteSearchResults = { users: SiteSearchUser[]; events: SiteSearchEvent[] };

export function SearchBar() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SiteSearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim();

  useEffect(() => {
    if (!open || query.length < 2) {
      setResults(null);
      setSearching(false);
      setSearchError("");
      return;
    }

    let active = true;
    setResults(null);
    setSearching(true);
    setSearchError("");
    const timer = window.setTimeout(() => {
      void apiRequest<SiteSearchResults>(`/sac/search?q=${encodeURIComponent(query)}`)
        .then((response) => {
          if (active) setResults(response);
        })
        .catch((cause: unknown) => {
          console.error("Could not search users and events.", cause);
          if (active) {
            setResults(null);
            setSearchError(
              cause instanceof Error ? cause.message : "Could not search users and events.",
            );
          }
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => input.current?.focus(), 120);
    const away = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative flex items-center">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          const normalizedQuery = query.replace(/^@/, "").toLocaleLowerCase();
          const exactUser = results?.users.find(
            (user) =>
              user.id.toLocaleLowerCase() === normalizedQuery ||
              user.username?.toLocaleLowerCase() === normalizedQuery,
          );
          if (exactUser) {
            void navigate({ to: "/u/$handle", params: { handle: exactUser.id } });
          } else {
            void navigate({ to: "/events", search: { q: query || undefined } });
          }
        }}
        className={cn(
          "search-glow search-expand overflow-hidden rounded-full p-[2px] text-foreground",
          // below lg: viewport-aligned dropdown under the fixed header
          "fixed inset-x-4 top-[calc(var(--site-header-height)+0.5rem)] w-auto origin-top sm:left-auto sm:right-4 sm:w-[min(380px,calc(100vw-2rem))]",
          // lg+: inline inside the header, growing leftward from the icon
          "lg:static lg:top-auto lg:mr-2 lg:w-auto lg:origin-right",
          open ? "is-open visible lg:max-w-[320px]" : "pointer-events-none invisible lg:max-w-0",
        )}
      >
        <div className="flex h-10 items-center gap-2.5 rounded-full bg-background pl-4 pr-1 lg:h-9 lg:w-[300px] lg:min-w-[300px]">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={input}
            id="site-search"
            name="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search user ID or event name..."
            aria-label="Search users and events"
            aria-controls="site-search-results"
            tabIndex={open ? 0 : -1}
            className="h-full w-full min-w-0 bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground"
          />
        </div>
      </form>
      {open && query.length >= 2 && (
        <div
          id="site-search-results"
          role="region"
          aria-label="Search suggestions"
          className="fixed inset-x-4 top-[calc(var(--site-header-height)+3.5rem)] z-[70] max-h-[min(60vh,420px)] overflow-y-auto rounded-2xl border border-border bg-background text-foreground shadow-xl sm:left-auto sm:right-4 sm:w-[min(380px,calc(100vw-2rem))] lg:absolute lg:inset-x-auto lg:right-0 lg:top-[calc(100%+1rem)] lg:w-[320px]"
        >
          {searching && !results && (
            <p role="status" className="px-4 py-4 text-sm text-muted-foreground">
              Searching…
            </p>
          )}
          {searchError && (
            <p role="alert" className="px-4 py-4 text-sm text-destructive">
              {searchError}
            </p>
          )}
          {results?.users.length ? (
            <section aria-label="People" className="border-b border-border last:border-b-0">
              <h2 className="px-4 pb-2 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                People
              </h2>
              {results.users.map((user) => (
                <Link
                  key={user.id}
                  to="/u/$handle"
                  params={{ handle: user.id }}
                  onClick={() => setOpen(false)}
                  className="block px-4 py-2.5 transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none"
                >
                  <span className="block truncate text-sm font-semibold">{user.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {user.username ? `@${user.username} · ` : ""}ID: {user.id}
                  </span>
                </Link>
              ))}
            </section>
          ) : null}
          {results?.events.length ? (
            <section aria-label="Events" className="border-b border-border last:border-b-0">
              <h2 className="px-4 pb-2 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                Events
              </h2>
              {results.events.map((event) => (
                <Link
                  key={event.slug}
                  to="/event/$slug"
                  params={{ slug: event.slug }}
                  onClick={() => setOpen(false)}
                  className="block px-4 py-2.5 transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none"
                >
                  <span className="block truncate text-sm font-semibold">{event.name}</span>
                  {event.city && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {event.city}
                    </span>
                  )}
                </Link>
              ))}
            </section>
          ) : null}
          {!searching &&
            !searchError &&
            results &&
            !results.users.length &&
            !results.events.length && (
              <p role="status" className="px-4 py-4 text-sm text-muted-foreground">
                No matching people or events.
              </p>
            )}
        </div>
      )}
      <button
        type="button"
        aria-label={open ? "Close search" : "Open search"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid h-9 w-9 shrink-0 place-items-center text-foreground transition-colors hover:text-primary md:h-10 md:w-10 lg:h-9 lg:w-9"
      >
        {open ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
      </button>
    </div>
  );
}
