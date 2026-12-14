import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — SAC COMMUNITY" },
      {
        name: "description",
        content: "A privacy overview for information provided while using SAC COMMUNITY.",
      },
      { property: "og:title", content: "Privacy — SAC COMMUNITY" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <article className="mx-auto min-h-[70svh] max-w-3xl px-5 pb-16 pt-24 text-foreground md:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">SAC Community</p>
      <h1 className="mt-2 font-display text-4xl sm:text-5xl">Privacy</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        This overview describes how information you provide may be used when
        you use SAC COMMUNITY.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-6">
        <section>
          <h2 className="font-semibold">Information you provide</h2>
          <p className="mt-2 text-muted-foreground">
            Depending on the features you use, you may provide account and
            profile details, community profile content, event information,
            booking details, or information in a support request.
          </p>
        </section>
        <section>
          <h2 className="font-semibold">How information is used</h2>
          <p className="mt-2 text-muted-foreground">
            Information is used to operate the features you request, display
            public profiles and event listings, manage account and booking
            workflows, and respond to support requests. Information shown on a
            public profile or published event page may be visible to other
            visitors.
          </p>
        </section>
        <section>
          <h2 className="font-semibold">Your choices and questions</h2>
          <p className="mt-2 text-muted-foreground">
            Avoid including sensitive personal information in public profile,
            event, or support content. For questions about information
            associated with your account, use the Help or Contact option in the
            footer.
          </p>
        </section>
      </div>
    </article>
  );
}
