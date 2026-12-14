import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHero } from "@/components/site/PageHero";
import { isBusinessAccount, useSacAuth } from "@/lib/auth";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — SAC COMMUNITY" },
      {
        name: "description",
        content: "Discover sports, arts, culture, gaming, festivals and live events across India on SAC COMMUNITY.",
      },
      { property: "og:title", content: "About — SAC COMMUNITY" },
      {
        property: "og:description",
        content: "One platform. Every event. Across India.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  const { account, ready } = useSacAuth();
  const canListEvents = ready && (!account || isBusinessAccount(account));

  return (
    <PageHero
      eyebrow="About SAC Community"
      title="One platform. Every event. Across India."
      text="Discover sports, arts, culture, gaming, festivals and live events — and find the people and experiences that bring your community together."
    >
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/events"
          className="inline-block bg-primary px-6 py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground"
        >
          Explore events
        </Link>
        {canListEvents && <Link
          to="/list-event"
          className="inline-block border border-ink-border px-6 py-4 text-[12px] font-bold uppercase tracking-[0.16em] hover:border-ink-foreground"
        >
          List an event
        </Link>}
      </div>
    </PageHero>
  );
}
