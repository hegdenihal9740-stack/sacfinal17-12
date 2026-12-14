import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { openAccountInformation } from "@/components/site/AccountInformation";
import { sections } from "@/components/site/MySacMenu";
import { useHasCommunityProfile } from "@/lib/community-profile";
import { isBusinessAccount, useSacAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — SAC COMMUNITY" },
      { name: "description", content: "Manage your SAC Community profile and account settings." },
      { property: "og:title", content: "Settings — SAC COMMUNITY" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SettingsPage,
});

const rowCls = "flex min-h-12 w-full items-center justify-between px-4 text-left text-[15px] font-medium transition-colors active:bg-foreground/5 hover:text-primary";

function SettingsPage() {
  const { account, ready } = useSacAuth();
  const hasCommunity = useHasCommunityProfile();
  const business = isBusinessAccount(account);
  const settingsSections = sections
    .filter((section) => section.title !== "My Events")
    .map((section) => ({
      ...section,
      rows: section.rows.filter((row) => row.label !== "Settings & Preferences"),
    }));

  return (
    <div className="min-h-[100svh] bg-background px-4 pb-16 pt-20 text-foreground">
      <div className="mx-auto max-w-md">
        <h1 className="font-display text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your community profile and account.</p>

        {!ready ? (
          <p role="status" className="mt-6 text-sm text-muted-foreground">Checking your sign-in…</p>
        ) : !account ? (
          <div className="mt-6 rounded-xl border border-border p-4">
            <p className="text-sm">Sign in to manage your account settings.</p>
            <Link to="/login" className="mt-4 inline-flex min-h-11 items-center bg-primary px-4 text-xs font-bold uppercase tracking-[0.12em] text-primary-foreground">
              Sign in
            </Link>
          </div>
        ) : (
          <>
            {business && (
              <section className="mt-6">
                <h2 className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Organizer</h2>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  <Link to="/organizer-dashboard" className={rowCls}>
                    Organizer Dashboard
                    <ChevronRight className="h-4 w-4 opacity-40" />
                  </Link>
                </div>
              </section>
            )}
            {settingsSections.map((section) => (
              <section key={section.title} className="mt-4">
                <h2 className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{section.title}</h2>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {section.rows.map((row) =>
                    row.community ? (
                      <Link key={row.label} to="/community-profile" className={rowCls}>
                        {hasCommunity ? "Manage Community Profile" : "Create Community Profile"}
                        <ChevronRight className="h-4 w-4 opacity-40" />
                      </Link>
                    ) : row.to ? (
                      <Link key={row.label} to={row.to} search={({ tab: row.tab }) as never} className={rowCls}>
                        {row.label}
                        <ChevronRight className="h-4 w-4 opacity-40" />
                      </Link>
                    ) : (
                      <button key={row.label} type="button" onClick={row.accountInfo ? openAccountInformation : undefined} className={cn(rowCls, "text-left")}>
                        {row.label}
                        <ChevronRight className="h-4 w-4 opacity-40" />
                      </button>
                    ),
                  )}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
