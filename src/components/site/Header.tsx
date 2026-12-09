import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Menu, X, ArrowLeft, ChevronRight, Users, User, Info, Bookmark, LayoutDashboard } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useSacAccount } from "@/lib/auth";
import { SearchBar } from "./SearchBar";

const nav = [
  { label: "Events", to: "/events" },
  { label: "Sports", to: "/sports" },
  { label: "Arts", to: "/arts" },
  { label: "Gaming", to: "/gaming" },
  { label: "Community", to: "/athletes" },
] as const;

// Hamburger menu: Account opens My Profile (the personal account page).
const desktopNav = [...nav, { label: "Account", to: "/my-sac" }] as const;

// Mobile-only menu rows (icon tile + title + subtitle). Order matches desktopNav + About.
const mobileNav = [
  { label: "Community", to: "/athletes", sub: "Clubs and organizers", Icon: Users },
  { label: "Organizer Dashboard", to: "/organizer-dashboard", sub: "Manage your event analytics", Icon: LayoutDashboard },
  { label: "Saved Events", to: "/account/tickets", sub: "Your bookmarked events", Icon: Bookmark },
  { label: "Account", to: "/my-sac", sub: "Profile and settings", Icon: User },
  { label: "About", to: "/about", sub: "Who we are", Icon: Info },
] as const;

export function Header() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onHero = pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const account = useSacAccount();
  const signedIn = !!account;

  useEffect(() => {
    const syncScrollState = () => setScrolled(window.scrollY > 40);
    syncScrollState();
    const frame = window.requestAnimationFrame(syncScrollState);
    const restoreCheck = window.setTimeout(syncScrollState, 150);
    window.addEventListener("scroll", syncScrollState, { passive: true });
    window.addEventListener("pageshow", syncScrollState);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(restoreCheck);
      window.removeEventListener("scroll", syncScrollState);
      window.removeEventListener("pageshow", syncScrollState);
    };
  }, [pathname]);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const solid = scrolled || !onHero;

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 transition-[background-color,height,box-shadow,color] duration-300 ease-out",
          solid
            ? "h-14 [--site-header-height:3.5rem] bg-background/95 text-foreground shadow-[0_1px_0_var(--color-border)] backdrop-blur-md"
            : "h-20 [--site-header-height:5rem] bg-transparent text-ink-foreground",
        )}
      >
        <div className="mx-auto flex h-full max-w-[1480px] items-center gap-2 px-4 max-[359px]:gap-1 max-[359px]:px-3 sm:gap-6 md:px-8">
          {!onHero && (
            <button
              aria-label="Go back"
              onClick={() => {
                // Opened a community profile directly (no history): go to Community instead of doing nothing.
                if (pathname.startsWith("/community/") && window.history.length <= 1) void router.navigate({ to: "/athletes" });
                else router.history.back();
              }}
              className="-ml-2 grid h-10 w-10 shrink-0 place-items-center opacity-85 transition-opacity hover:opacity-100 max-[359px]:h-9 max-[359px]:w-9"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="inline-flex shrink-0 flex-row items-center gap-1">
            <Link to="/" className="whitespace-nowrap font-display text-base leading-[0.9] tracking-wide min-[360px]:text-lg sm:text-[1.375rem] md:text-[1.75rem]">
              SAC <span className="text-primary">COMMUNITY</span>
            </Link>
          </div>
          <div className="ml-auto flex items-center gap-1 md:gap-3">
            <div className="contents">
              <SearchBar />
            </div>
            <Link
              to="/list-event"
              aria-label="List an event"
              className="inline-flex h-10 shrink-0 items-center justify-center bg-primary px-1.5 text-center text-[9px] font-bold uppercase leading-[1.05] tracking-[0.04em] text-primary-foreground transition-transform hover:-translate-y-0.5 sm:px-2 sm:text-[10px] md:h-auto md:px-4 md:py-2.5 md:text-[12px] md:tracking-[0.14em]"
            >
              <span className="md:hidden">List an<br />event</span>
              <span className="hidden md:inline">List an event</span>
            </Link>
            {!signedIn && (
              <Link
                to="/login"
                className="grid h-10 min-w-10 place-items-center whitespace-nowrap border border-foreground/30 px-2 text-[10px] font-bold uppercase tracking-[0.08em] transition-colors hover:border-primary hover:text-primary max-[359px]:px-1.5 sm:px-4"
              >
                Log in
              </Link>
            )}
            <button ref={menuButtonRef} aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid h-11 w-11 place-items-center opacity-85 transition-opacity hover:opacity-100 md:h-10 md:w-10">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {open && <button aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 cursor-default bg-ink/40" />}
      <div
        className={cn(
          "fixed right-3 top-[3.75rem] z-[70] w-[min(280px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-ink-foreground/10 bg-ink text-ink-foreground shadow-[0_24px_70px_-20px_rgba(0,0,0,0.65)] ring-1 ring-black/10 backdrop-blur-xl transition-[opacity,visibility] duration-150 motion-reduce:transition-none md:w-[min(290px,calc(100vw-24px))] md:right-[max(2rem,calc((100vw-1480px)/2+2rem))]",
          open ? "visible opacity-100" : "invisible opacity-0",
          !solid && "top-[5.25rem]",
        )}
      >
        <nav
          aria-label="Main menu"
          className={cn(
            "flex flex-col gap-1 overflow-y-auto overscroll-contain p-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:p-2",
            solid ? "max-h-[calc(100dvh-3.75rem-8px)]" : "max-h-[calc(100dvh-5.25rem-8px)]",
          )}
        >
          <div className="mb-1 border-b border-ink-foreground/10 px-3 pb-3 pt-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">SAC Community</p>
            <p className="mt-1 text-sm font-semibold tracking-tight">Your space, all in one place</p>
            <p className="mt-0.5 text-xs text-ink-muted">Connect, save, and manage</p>
          </div>
          {mobileNav.map(({ label, to, sub, Icon }) => {
            const active = pathname === to || pathname.startsWith(to + "/");
            const touchActive = "max-lg:active:bg-primary/28 pointer-coarse:active:bg-primary/28 max-lg:active:duration-100 pointer-coarse:active:duration-100 max-lg:duration-150 pointer-coarse:duration-150 [-webkit-tap-highlight-color:transparent]";
            const touchCurrent = active ? "max-lg:bg-primary/14 pointer-coarse:bg-primary/14 max-lg:shadow-[inset_3px_0_0_0_var(--color-primary)] pointer-coarse:shadow-[inset_3px_0_0_0_var(--color-primary)] max-lg:rounded-l-none pointer-coarse:rounded-l-none max-lg:rounded-r-lg pointer-coarse:rounded-r-lg" : "";
            const row = cn("group flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl px-3 py-2 outline-none transition-[background-color,box-shadow,transform] duration-150 motion-reduce:transition-none [@media(min-width:1024px)_and_(pointer:fine)]:active:scale-[0.99] [@media(max-height:559px)]:min-h-10 md:min-h-0 md:px-2 md:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-ink-foreground/5 md:focus-visible:bg-ink-foreground/5 md:[@media(max-height:559px)]:py-1", touchCurrent, touchActive);
            const body = (
              <>
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset transition-colors max-[359px]:h-8 max-[359px]:w-8", active ? "bg-primary text-primary-foreground ring-primary/40" : "bg-primary/10 text-primary ring-primary/15 group-hover:bg-primary/15")}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold leading-tight">{label}</span>
                  <span className="mt-0.5 block truncate text-[11px] leading-tight text-ink-muted [@media(max-height:559px)]:hidden">{sub}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </>
            );
            if (to === "/about") {
              return <a key={label} href={to} aria-current={active ? "page" : undefined} className={row}>{body}</a>;
            }
            if (to === "/account/tickets") {
              return <Link key={label} to="/account/tickets" search={{ tab: "Saved Events" }} aria-current={active ? "page" : undefined} className={row}>{body}</Link>;
            }
            return <Link key={label} to={to} aria-current={active ? "page" : undefined} className={row}>{body}</Link>;
          })}
          <Link to="/list-event" className="mx-1 mt-2 flex h-11 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground shadow-[0_8px_24px_-10px_var(--color-primary)] transition-transform hover:-translate-y-0.5 md:hidden">
            List an event
          </Link>
        </nav>
      </div>

    </>
  );
}
