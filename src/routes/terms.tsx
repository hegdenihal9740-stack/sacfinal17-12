import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use — SAC COMMUNITY" },
      {
        name: "description",
        content: "Terms for using SAC COMMUNITY to discover events and connect with communities.",
      },
      { property: "og:title", content: "Terms of Use — SAC COMMUNITY" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <article className="mx-auto min-h-[70svh] max-w-3xl px-5 pb-16 pt-24 text-foreground md:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">SAC Community</p>
      <h1 className="mt-2 font-display text-4xl sm:text-5xl">Terms of Use</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        These terms explain the basic rules for using SAC COMMUNITY. By using the
        site, you agree to follow them.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-6">
        <section>
          <h2 className="font-semibold">Using the platform</h2>
          <p className="mt-2 text-muted-foreground">
            SAC COMMUNITY helps people discover events, create listings, and
            connect through community profiles. Use the platform lawfully and
            provide information that is accurate to the best of your knowledge.
            Keep your account credentials secure.
          </p>
        </section>
        <section>
          <h2 className="font-semibold">Content and events</h2>
          <p className="mt-2 text-muted-foreground">
            Do not post content that is unlawful, misleading, abusive, or that
            violates another person’s rights. Organizers are responsible for
            keeping their event information current, including schedules,
            venues, ticket conditions, changes, and cancellations. Review the
            event listing and its organizer-provided terms before booking or
            attending.
          </p>
        </section>
        <section>
          <h2 className="font-semibold">Platform availability</h2>
          <p className="mt-2 text-muted-foreground">
            Features may change as the service develops. If you have a question
            about these terms or need help using the site, contact us through
            the Help or Contact option in the footer.
          </p>
        </section>
      </div>
    </article>
  );
}
