import { PageHero } from "./PageHero";
import { EventGrid } from "./EventGrid";
import { categories, type Category } from "@/lib/data";
import { usePublicEventListings } from "@/lib/event-listings";

export function CategoryPage({ cat, title, text }: { cat: Category[]; title: string; text: string }) {
  const img = categories.find((c) => c.name === cat[0])?.img;
  const list = usePublicEventListings().filter((event) => cat.includes(event.category));
  return (
    <>
      <PageHero eyebrow={cat.join(" · ")} title={title} text={text} img={img} />
      <div className="mx-auto max-w-[1480px] px-5 py-10 md:px-8 md:py-16">
        <EventGrid items={list} />
      </div>
    </>
  );
}
