import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { PasswordInput } from "@/components/site/PasswordInput";
import { EventArtwork } from "@/components/site/EventArtwork";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatPrice } from "@/lib/data";
import { useSaved } from "@/lib/saved";
import { cn } from "@/lib/utils";
import { apiUrl } from "@/lib/api";
import {
  AUTH_RETURN_KEY,
  checkAccountUsernameAvailability,
  completeGoogleLogin,
  decodeGoogleRegistrationPrefill,
  loginAccount,
  registerAccount,
  registerGoogleAccount,
  requestPasswordReset,
  useSacAuth,
} from "@/lib/auth";
import { useBookings } from "@/lib/bookings";
import { usePublicEventListings } from "@/lib/event-listings";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Log in — SAC COMMUNITY" },
      { name: "description", content: "Log in to see your tickets, bookings and saved events." },
      { property: "og:title", content: "Log in — SAC COMMUNITY" },
      { property: "og:description", content: "Your tickets, bookings and saved events." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

type Tab = "All" | "Purchased" | "Saved";

function Tickets() {
  const [tab, setTab] = useState<Tab>("All");
  const saved = useSaved();
  const bookings = useBookings();
  const submittedEvents = usePublicEventListings();
  const allEvents = submittedEvents;
  const bookingEntries = bookings.flatMap((booking) => {
    const event = allEvents.find((item) => item.slug === booking.eventSlug);
    return event
      ? [
          {
            key: booking.id,
            event,
            caption: `Booking ${booking.status} · ${booking.ticketType === "vip" ? "VIP" : "General"} · ${formatPrice(booking.totalPrice)} · ${booking.code}`,
          },
        ]
      : [];
  });
  const savedEntries = allEvents
    .filter((event) => saved.includes(event.slug))
    .map((event) => ({ key: event.slug, event, caption: "Saved event" }));
  const list =
    tab === "Purchased"
      ? bookingEntries
      : tab === "Saved"
        ? savedEntries
        : [
            ...bookingEntries,
            ...savedEntries.filter(
              (savedEvent) =>
                !bookingEntries.some((booking) => booking.event.slug === savedEvent.event.slug),
            ),
          ];
  return (
    <section id="tickets" className="mt-6 w-full max-w-md bg-background p-6 text-foreground">
      <h2 className="font-display text-3xl">Tickets</h2>
      <div role="tablist" className="mt-4 flex gap-1 border-b">
        {(["All", "Purchased", "Saved"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "relative px-3 py-2.5 text-[12px] font-bold uppercase tracking-[0.16em]",
              tab === t ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {t}
            <span
              className={cn(
                "absolute inset-x-2 -bottom-px h-0.5 bg-primary transition-transform",
                tab === t ? "scale-x-100" : "scale-x-0",
              )}
            />
          </button>
        ))}
      </div>
      <ul className="mt-4 space-y-3">
        {list.map(({ key, event, caption }) => (
          <li key={key}>
            <Link
              to="/event/$slug"
              params={{ slug: event.slug }}
              className="flex items-center gap-3"
            >
              <span className="relative aspect-[4/5] h-12 shrink-0 overflow-hidden">
                <EventArtwork
                  src={event.img}
                  sources={event.gallery}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{event.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {event.date} · {event.city}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">{caption}</span>
              </span>
            </Link>
          </li>
        ))}
        {list.length === 0 && (
          <li className="text-sm text-muted-foreground">
            {tab === "Purchased" ? "No bookings yet." : "Nothing saved yet."}
          </li>
        )}
      </ul>
    </section>
  );
}

function ProfilePage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [usernameAvailability, setUsernameAvailability] = useState<{
    username: string;
    status: "idle" | "checking" | "available" | "taken" | "error" | "invalid";
  }>({ username: "", status: "idle" });
  const [googleRegistrationToken, setGoogleRegistrationToken] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const normalizedUsername = username.trim().toLowerCase();
  const validUsername = /^[a-z0-9._-]{3,30}$/.test(normalizedUsername);
  const usernameAvailabilityStatus = mode !== "register" || !normalizedUsername
    ? "idle"
    : !validUsername
      ? "invalid"
      : usernameAvailability.username === normalizedUsername
        ? usernameAvailability.status
        : "checking";

  useEffect(() => {
    if (mode !== "register") {
      setUsernameAvailability({ username: "", status: "idle" });
      return;
    }
    if (!normalizedUsername) {
      setUsernameAvailability({ username: "", status: "idle" });
      return;
    }
    if (!validUsername) {
      setUsernameAvailability({ username: normalizedUsername, status: "invalid" });
      return;
    }

    let active = true;
    setUsernameAvailability({ username: normalizedUsername, status: "checking" });
    const timer = window.setTimeout(() => {
      void checkAccountUsernameAvailability(normalizedUsername)
        .then((available) => {
          if (active) setUsernameAvailability({ username: normalizedUsername, status: available ? "available" : "taken" });
        })
        .catch((cause: unknown) => {
          console.error("Could not check username availability.", cause);
          if (active) setUsernameAvailability({ username: normalizedUsername, status: "error" });
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [mode, normalizedUsername, validUsername]);

  const navigatedRef = useRef(false);
  const finishLogin = useCallback(() => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    const returnTo = localStorage.getItem(AUTH_RETURN_KEY);
    localStorage.removeItem(AUTH_RETURN_KEY);
    if (returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//"))
      window.location.assign(returnTo);
    else void router.navigate({ to: "/" });
  }, [router]);

  const auth = useSacAuth();
  useEffect(() => {
    if (auth.ready && auth.account && !googleRegistrationToken) finishLogin();
  }, [auth.ready, auth.account, finishLogin, googleRegistrationToken]);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.get("oauth_token");
    const oauthError = fragment.get("oauth_error");
    const registrationToken = fragment.get("google_register");
    if (!token && !oauthError && !registrationToken) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (registrationToken) {
      const prefill = decodeGoogleRegistrationPrefill(registrationToken);
      if (!prefill || !prefill.email.includes("@")) {
        setError("Google registration could not be verified. Please try again.");
        return;
      }
      setGoogleRegistrationToken(registrationToken);
      setName(prefill.name);
      setEmail(prefill.email);
      setMode("register");
      setNotice("Choose a username and password to finish creating your account.");
      return;
    }
    if (oauthError) {
      const messages: Record<string, string> = {
        google_not_configured:
          "Set SAC_GOOGLE_CLIENT_ID and SAC_GOOGLE_CLIENT_SECRET in the PHP server environment, then restart the PHP server.",
        google_cancelled: "Google sign-in was cancelled.",
        google_state: "Google sign-in could not be verified. Please try again.",
        google_callback: "Google sign-in could not be completed. Please try again.",
        google_account: "Use a Google account with a verified email address.",
      };
      setError(messages[oauthError] ?? "Google sign-in could not be completed. Please try again.");
      return;
    }
    if (!token) return;
    setBusy(true);
    void completeGoogleLogin(token)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Google sign-in failed."))
      .finally(() => setBusy(false));
  }, []);

  const forgot = async () => {
    setError("");
    setNotice("");
    if (!email.trim().includes("@")) {
      setError("Enter your email first, then choose Forgot password.");
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setNotice("Check your email for a link to choose a new password.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the reset email.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") {
        if (!validUsername) throw new Error("Choose a username with 3-30 letters, numbers, dots, underscores or hyphens.");
        if (usernameAvailabilityStatus === "checking") throw new Error("Wait for the username availability check to finish.");
        if (usernameAvailabilityStatus === "taken") throw new Error("That username is already taken. Choose another.");
        if (googleRegistrationToken) {
          await registerGoogleAccount({
            registrationToken: googleRegistrationToken,
            username: username.trim().toLowerCase(),
            password,
          });
        } else {
          if (!name.trim()) throw new Error("Please enter your name.");
          const signedIn = await registerAccount({
            name: name.trim(),
            email: email.trim(),
            username: username.trim().toLowerCase(),
            password,
          });
          if (!signedIn) {
            setNotice("Check your email to verify your address, then log in.");
            setMode("login");
            return;
          }
        }
      } else {
        await loginAccount(email, password);
      }
      finishLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100svh] flex-col items-center justify-center bg-ink px-5 pb-10 pt-24 text-ink-foreground">
      <form onSubmit={submit} className="w-full max-w-md bg-background p-8 text-foreground">
        <h1 className="font-display text-5xl">
          {mode === "login" ? "Welcome back" : "Create account"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {googleRegistrationToken
            ? "Finish setting up your Google account."
            : mode === "login"
              ? "Log in to continue."
              : "Register to list and manage events."}
        </p>
        {!googleRegistrationToken && (
          <>
            <a
              href={apiUrl("/auth/google")}
              className="mt-8 flex w-full items-center justify-center gap-3 border border-border bg-background px-4 py-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              <span aria-hidden="true" className="font-bold text-[#4285F4]">
                G
              </span>
              Continue with Google
            </a>
            <div className="my-5 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {mode === "login" ? "or use your email or username" : "or register with email"}
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}
        {mode === "register" && (
          <input
            required
            name="name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            readOnly={Boolean(googleRegistrationToken)}
            placeholder="Full name"
            className="mt-4 w-full border-b-2 border-foreground bg-transparent py-3 outline-none"
          />
        )}
        <input
          required
          name={mode === "register" ? "email" : "identifier"}
          type={mode === "register" ? "email" : "text"}
          autoComplete={mode === "register" ? "email" : "username"}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={Boolean(googleRegistrationToken)}
          placeholder={mode === "register" ? "Email" : "Email or username"}
          className={cn(
            "w-full border-b-2 border-foreground bg-transparent py-3 outline-none",
            "mt-4",
          )}
        />
        {mode === "register" && (
          <div className="mt-4">
            <label htmlFor="account-username" className="mb-1 block text-xs font-semibold text-muted-foreground">
              Username
            </label>
            <div className="flex items-center border-b-2 border-foreground">
              <span aria-hidden="true" className="py-3 text-muted-foreground">@</span>
              <input
                id="account-username"
                required
                name="username"
                autoComplete="username"
                minLength={3}
                maxLength={30}
                pattern="[A-Za-z0-9._\-]{3,30}"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase());
                  setError("");
                }}
                aria-invalid={usernameAvailabilityStatus === "invalid" || usernameAvailabilityStatus === "taken"}
                aria-describedby="account-username-status"
                placeholder="your_unique_name"
                className="w-full bg-transparent py-3 pl-1 outline-none"
              />
            </div>
            <p
              id="account-username-status"
              role="status"
              aria-live="polite"
              className={`mt-1 min-h-4 text-xs ${
                usernameAvailabilityStatus === "available"
                  ? "text-emerald-700"
                  : usernameAvailabilityStatus === "invalid" || usernameAvailabilityStatus === "taken" || usernameAvailabilityStatus === "error"
                    ? "text-destructive"
                    : "text-muted-foreground"
              }`}
            >
              {usernameAvailabilityStatus === "invalid"
                ? "Invalid username. Use 3-30 letters, numbers, dots, underscores or hyphens."
                : usernameAvailabilityStatus === "checking"
                  ? "Checking username availability…"
                  : usernameAvailabilityStatus === "available"
                    ? "Username is available."
                    : usernameAvailabilityStatus === "taken"
                      ? "This username is already taken. Try another."
                      : usernameAvailabilityStatus === "error"
                        ? "Could not check right now. You can still try; the server will confirm availability."
                        : ""}
            </p>
          </div>
        )}
        <PasswordInput
          wrapperClassName="mt-4"
          required
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "register" ? "Password (at least 10 characters)" : "Password"}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          minLength={mode === "register" ? 10 : undefined}
          className="w-full border-b-2 border-foreground bg-transparent py-3 outline-none"
        />
        {notice && (
          <p role="status" className="mt-4 text-sm text-foreground">
            {notice}
          </p>
        )}
        {mode === "login" && (
          <button
            type="button"
            onClick={() => void forgot()}
            disabled={busy}
            className="mt-3 text-xs font-semibold text-muted-foreground underline"
          >
            Forgot password?
          </button>
        )}
        {mode === "register" && (
          <p className="mt-3 text-xs text-muted-foreground">
            Your account is stored in this MySQL database. Existing account data must be imported
            separately.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-primary">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || (mode === "register" && ["checking", "taken", "invalid"].includes(usernameAvailabilityStatus))}
          className="mt-8 w-full bg-primary py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground disabled:opacity-60"
        >
          {busy
            ? "Please wait…"
            : mode === "login"
              ? "Log in"
              : googleRegistrationToken
                ? "Create account"
                : "Register"}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setName("");
            setEmail("");
            setUsername("");
            setUsernameAvailability({ username: "", status: "idle" });
            setGoogleRegistrationToken("");
            setPassword("");
            setNotice("");
            setError("");
          }}
          className="mt-4 w-full text-center text-xs font-semibold text-muted-foreground"
        >
          {mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
        </button>
      </form>
      <Tickets />
    </div>
  );
}
