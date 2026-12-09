import catSports from "@/assets/cat-sports.jpg";
import catMusic from "@/assets/cat-music.jpg";
import catCulture from "@/assets/cat-culture.jpg";
import catGaming from "@/assets/cat-gaming.jpg";
import catArts from "@/assets/cat-arts.jpg";
import catFestivals from "@/assets/cat-festivals.jpg";

export type Category = "Sports" | "Music" | "Culture" | "Gaming" | "Arts" | "Festivals" | "Tech";
export type TicketType = "general" | "vip";
export type EventTicketTier = {
  type: TicketType;
  label: "General" | "VIP";
  price: number;
};

export const categories: { name: Category; img: string; w: number; h: number; blurb: string }[] = [
  { name: "Sports", img: catSports, w: 1024, h: 1280, blurb: "Leagues, championships, trials" },
  { name: "Music", img: catMusic, w: 1024, h: 768, blurb: "Gigs, festivals, open mics" },
  { name: "Culture", img: catCulture, w: 768, h: 1024, blurb: "Classical, heritage, traditions" },
  { name: "Gaming", img: catGaming, w: 1024, h: 768, blurb: "LAN cups, esports, arenas" },
  { name: "Arts", img: catArts, w: 768, h: 1024, blurb: "Exhibitions, murals, workshops" },
  { name: "Festivals", img: catFestivals, w: 1024, h: 768, blurb: "Holi to Hornbill, and more" },
  { name: "Tech", img: catGaming, w: 1024, h: 768, blurb: "Technology, innovation, developer meetups" },
];

export type SacEvent = {
  slug: string;
  name: string;
  category: Category;
  city: string;
  state: string;
  venue: string;
  date: string;
  time: string;
  endTime?: string;
  price: number;
  ticketTiers?: EventTicketTier[];
  img?: string;
  gallery?: string[];
  w: number;
  h: number;
  mode: "Offline" | "Online" | "Hybrid";
  organizer: string;
  organizerUsername?: string;
  organizerUserId?: string;
  description: string;
  registrationLink?: string;
  eventDateISO?: string;
  eventEndDateISO?: string;
  createdAt?: string;
  popularity?: number;
  verifiedOrganizer?: boolean;
  audiences?: string[];
  sports?: string[];
  artsMedia?: string[];
  gamingPlatforms?: string[];
  accessibility?: string[];
  availability?: string[];
};

export const formatPrice = (price: number) => (price === 0 ? "Free" : `₹${price.toLocaleString("en-IN")}`);
