import { Bookmark } from "lucide-react";
import { useState } from "react";
import { AUTH_RETURN_KEY, useSacAuth } from "@/lib/auth";
import { toggleSaved, useSaved } from "@/lib/saved";
import { cn } from "@/lib/utils";

export function SaveEventButton({
  eventSlug,
  eventName,
  className,
}: {
  eventSlug: string;
  eventName: string;
  className?: string;
}) {
  const { account, ready } = useSacAuth();
  const saved = useSaved();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isSaved = saved.includes(eventSlug) || saved.includes(`event:${eventSlug}`);

  const saveEvent = async () => {
    if (!ready || busy) return;
    if (!account) {
      localStorage.setItem(AUTH_RETURN_KEY, window.location.pathname + window.location.search);
      window.location.assign("/login");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await toggleSaved(eventSlug);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update saved events.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={isSaved ? `Remove ${eventName} from saved events` : `Save ${eventName}`}
        aria-pressed={isSaved}
        aria-busy={busy}
        title={isSaved ? "Remove from saved events" : "Save event"}
        disabled={!ready || busy}
        onClick={() => void saveEvent()}
        className={cn(
          "absolute right-3 top-3 z-10 inline-flex size-10 items-center justify-center rounded-full bg-background/95 text-foreground shadow-md backdrop-blur transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-70",
          className,
        )}
      >
        <Bookmark className={cn("h-5 w-5", isSaved && "fill-current text-primary")} aria-hidden />
      </button>
      {error && (
        <span role="alert" className="absolute right-3 top-14 z-10 max-w-48 rounded bg-background px-2 py-1 text-xs text-destructive shadow-md">
          {error}
        </span>
      )}
    </>
  );
}
