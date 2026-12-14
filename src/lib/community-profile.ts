import { useEffect, useState, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { useSacAuth } from "./auth";

/** The current user's public-facing Community Profile. */
export type CommunityType = "Athlete" | "Artist / Performer" | "Gamer" | "Club / Team" | "College" | "Organizer" | "Other";
export const COMMUNITY_TYPES: CommunityType[] = ["Athlete", "Artist / Performer", "Gamer", "Club / Team", "College", "Organizer", "Other"];
export const DOMAINS = ["Sports", "Arts", "Culture", "Gaming", "Other"] as const;

export type Achievement = { title: string; event: string; year: string; detail: string };
export type CommunityProfileData = {
  username?: string;
  followersCount?: number;
  followingCount?: number;
  photo?: string | undefined;
  name: string;
  type: CommunityType;
  domain: string;
  city: string;
  about: string;
  /** Type-specific fields keyed by field label. */
  extra: Record<string, string>;
  achievements: Achievement[];
  /** Slugs of existing SAC events associated with this profile. */
  eventSlugs?: string[];
};
export type PublicCommunityProfile = CommunityProfileData & { username: string };

export const TYPE_FIELDS: Record<CommunityType, string[]> = {
  Athlete: ["Sport", "Discipline / Event", "Team / Club", "Position / Specialization"],
  "Artist / Performer": ["Art / Performance Discipline", "Talent Type", "Representation / Contact"],
  Gamer: ["Game / Title", "Gaming Role / Discipline", "Team"],
  "Club / Team": ["Club / Team information"],
  College: ["College information", "Activities"],
  Organizer: ["Organization type", "Organization information"],
  Other: [],
};
export const HAS_ACHIEVEMENTS: CommunityType[] = [...COMMUNITY_TYPES];

/** The specific discipline shown next to the type on the public profile. */
export function disciplineOf(p: CommunityProfileData): string {
  const key = { Athlete: "Sport", "Artist / Performer": "Talent Type", Gamer: "Game / Title", Organizer: "Organization type" }[p.type as string];
  return (key && p.extra[key]?.trim()) || p.domain;
}

const KEY = "sac-community-profile";
const EVT = "sac-community-profile-change";
let cache: CommunityProfileData | null = null;

function publish(profile: CommunityProfileData | null) {
  cache = profile;
  try {
    if (profile) localStorage.setItem(KEY, JSON.stringify(profile));
    else localStorage.removeItem(KEY);
  } catch (error) {
    console.error("Could not cache the community profile.", error);
  }
  window.dispatchEvent(new Event(EVT));
}
function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
}

export function useCommunityProfile() {
  const { account, ready } = useSacAuth();
  const accountId = account?.id;
  useEffect(() => {
    if (!ready) return;
    if (!accountId) {
      publish(null);
      return;
    }
    let active = true;
    void apiRequest<{ profile: CommunityProfileData | null }>("/sac/profile")
      .then(({ profile }) => { if (active) publish(profile); })
      .catch((error) => console.error("Could not load your community profile.", error));
    return () => { active = false; };
  }, [accountId, ready]);
  return useSyncExternalStore(subscribe, () => cache, () => null);
}
export function useHasCommunityProfile() {
  return !!useCommunityProfile();
}
export function usePublicCommunityProfiles() {
  const [state, setState] = useState<{ items: PublicCommunityProfile[]; loading: boolean; error: string | null }>({
    items: [],
    loading: true,
    error: null,
  });
  useEffect(() => {
    let active = true;
    void apiRequest<{ items: PublicCommunityProfile[] }>("/sac/profiles")
      .then(({ items }) => { if (active) setState({ items, loading: false, error: null }); })
      .catch((error) => {
        console.error("Could not load public community profiles.", error);
        if (active) setState({ items: [], loading: false, error: error instanceof Error ? error.message : "Could not load community profiles." });
      });
    return () => { active = false; };
  }, []);
  return state;
}
export function usePublicCommunityProfile(username: string | null) {
  const [state, setState] = useState<{ profile: CommunityProfileData | null; loading: boolean; error: string | null }>({
    profile: null,
    loading: !!username,
    error: null,
  });
  useEffect(() => {
    let active = true;
    if (!username) {
      setState({ profile: null, loading: false, error: null });
      return () => { active = false; };
    }
    setState({ profile: null, loading: true, error: null });
    void apiRequest<{ profile: CommunityProfileData | null }>(`/sac/profile/${encodeURIComponent(username)}`)
      .then(({ profile }) => { if (active) setState({ profile, loading: false, error: null }); })
      .catch((error) => {
        console.error("Could not load this community profile.", error);
        if (active) setState({ profile: null, loading: false, error: error instanceof Error ? error.message : "Could not load this profile." });
      });
    return () => { active = false; };
  }, [username]);
  return state;
}
export async function saveCommunityProfile(p: CommunityProfileData): Promise<void> {
  const result = await apiRequest<{ profile: CommunityProfileData }>("/sac/profile", {
    method: "PUT",
    body: p,
  });
  publish(result.profile);
}
