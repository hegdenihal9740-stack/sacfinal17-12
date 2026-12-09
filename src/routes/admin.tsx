import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/site/PasswordInput";
import { AdminPanel } from "@/components/admin/AdminPanel";
import { apiRequest } from "@/lib/api";
import { hasAdminAccess } from "@/lib/admin";
import { loginAdminWithKey, logoutAccount, type SacAccount } from "@/lib/auth";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Admin sign in — SAC COMMUNITY" },
    { name: "description", content: "Administrator sign in for SAC Community." },
    { property: "og:title", content: "Admin sign in — SAC COMMUNITY" },
    { property: "og:description", content: "Administrator sign in for SAC Community." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: AdminGate,
});

// Every visit to /admin starts locked: the admin must enter their credentials each time.
function AdminGate() {
  const queryClient = useQueryClient();
  const [unlocked, setUnlocked] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signedInHere = useRef(false);
  // Leaving /admin ends the admin session, so the public site shows the normal Log in again.
  useEffect(() => () => { if (signedInHere.current) void logoutAccount().then(() => queryClient.invalidateQueries()); }, [queryClient]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await loginAdminWithKey(adminKey);
      signedInHere.current = true;
      const { user } = await apiRequest<{ user: SacAccount | null }>("/auth/me");
      if (!hasAdminAccess(user)) {
        await logoutAccount();
        throw new Error("This account does not have administrator access.");
      }
      queryClient.removeQueries({ queryKey: ["admin"] });
      setUnlocked(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setAdminKey("");
      setBusy(false);
    }
  }

  async function signOut() {
    await logoutAccount();
    queryClient.removeQueries({ queryKey: ["admin"] });
    setUnlocked(false);
  }

  if (unlocked) {
    return <Suspense fallback={<p className="pt-32 text-center text-muted-foreground">Loading admin panel…</p>}><AdminPanel onSignOut={() => void signOut()} /></Suspense>;
  }

  return <div className="grid min-h-screen place-items-center bg-ink px-4 py-24 text-ink-foreground">
    <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-5 border border-white/15 bg-background p-8 text-foreground">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary"><ShieldCheck className="h-4 w-4" />SAC Administration</p>
      <h1 className="font-display text-4xl">Admin sign in</h1>
      <p className="text-sm text-muted-foreground">Restricted area. Enter your administrator key (at least 15 characters).</p>
      <label className="block space-y-1 text-sm font-semibold">Admin key<PasswordInput autoComplete="current-password" minLength={15} required value={adminKey} onChange={(e) => setAdminKey(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm" /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}><KeyRound />{busy ? "Checking…" : "Enter admin panel"}</Button>
      <p className="text-xs leading-relaxed text-muted-foreground">The administrator key is verified on the server and is never displayed here.</p>
    </form>
  </div>;
}
