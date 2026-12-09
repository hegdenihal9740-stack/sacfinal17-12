import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { SupportRequestDialog } from "./SupportRequestDialog";

const cols: { title: string; links: { l: string; to?: string }[] }[] = [
  { title: "Discover", links: [{ l: "Events", to: "/events" }, { l: "Sports", to: "/sports" }, { l: "Arts", to: "/arts" }, { l: "Culture", to: "/culture" }, { l: "Gaming", to: "/gaming" }, { l: "Festivals", to: "/festivals" }] },
  { title: "Community", links: [{ l: "Athletes", to: "/athletes" }, { l: "Artists", to: "/athletes" }, { l: "Clubs", to: "/athletes" }, { l: "Colleges", to: "/athletes" }] },
  { title: "Organizers", links: [{ l: "List an Event", to: "/list-event" }, { l: "Organizer Dashboard", to: "/organizers" }, { l: "Ticketing", to: "/organizers" }, { l: "Analytics", to: "/organizers" }] },
  { title: "Support", links: [{ l: "Help" }, { l: "Contact" }, { l: "Terms" }, { l: "Privacy" }] },
];

export function Footer() {
  const [supportOpen, setSupportOpen] = useState(false);

  return (
    <footer className="bg-ink pb-12 text-ink-foreground md:pb-0">
      <div className="mx-auto max-w-[1480px] px-5 pt-12 md:px-8 md:pt-20">
        <div className="col-span-2 md:col-span-1">
          <p className="font-display text-3xl md:text-4xl">SAC <span className="text-primary">COMMUNITY</span></p>
          <p className="mt-2 max-w-xs text-xs text-ink-muted md:mt-4 md:text-sm">One platform. Every event. Across India.</p>
        </div>
      </div>
      <div className="mx-auto max-w-[1480px] px-5 pt-12 md:px-8 md:pt-20">
        <div className="grid grid-cols-4 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-12">
          {cols.map((c) => (
            <div key={c.title}>
              <p className="mb-2 text-[9px] font-bold uppercase tracking-[0.1em] text-gold md:mb-4 md:text-[11px] md:tracking-[0.2em]">{c.title}</p>
              <ul className="space-y-1.5 text-xs text-ink-muted md:space-y-2.5 md:text-sm">
                {c.links.map((x) => (
                  <li key={x.l}>
                    {x.to ? (
                      <Link to={x.to} className="hover:text-ink-foreground">{x.l}</Link>
                    ) : x.l === "Help" || x.l === "Contact" ? (
                      <button type="button" aria-haspopup="dialog" onClick={() => setSupportOpen(true)} className="cursor-pointer hover:text-ink-foreground">{x.l}</button>
                    ) : (
                      <span className="cursor-default hover:text-ink-foreground">{x.l}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-10 select-none font-display text-[22vw] leading-[0.8] text-ink-soft md:mt-16 md:text-[15vw]">SAC</p>
        <div className="flex flex-col justify-between gap-2 border-t border-ink-border py-6 text-xs text-ink-muted md:flex-row">
          <span>© SAC COMMUNITY</span>
          <span>Sports · Arts · Culture — made across India</span>
        </div>
      </div>
      <SupportRequestDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </footer>
  );
}
