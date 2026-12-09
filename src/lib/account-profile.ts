import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { updateSavedAccountName, useSacAuth } from "./auth";
import { saveProfilePhoto } from "./profile-photo";

export type AccountProfile = {
  username: string;
  fullName: string;
  bio: string;
  location: string;
  photo: string | null;
};

const EMPTY: AccountProfile | null = null;
let profile: AccountProfile | null = null;
let loadedForUser: string | null = null;
const listeners = new Set<() => void>();
const KEY = "sac-profile-edit";

export async function loadPublicAccountUsername(userId: string): Promise<string | null> {
  const result = await apiRequest<{ profile: { username: string | null } }>(
    `/sac/users/${encodeURIComponent(userId)}/profile`,
  );
  return result.profile.username;
}

function publish(next: AccountProfile | null) {
  profile = next;
  listeners.forEach((listener) => listener());
}

async function loadProfile(userId: string) {
  if (loadedForUser === userId) return;
  loadedForUser = userId;
  publish(null);
  try {
    const result = await apiRequest<{ profile: AccountProfile }>("/sac/account-profile");
    if (loadedForUser === userId) {
      publish(result.profile);
      saveProfilePhoto(result.profile.photo);
      localStorage.setItem(KEY, JSON.stringify({
        username: result.profile.username,
        fullName: result.profile.fullName,
        bio: result.profile.bio,
        location: result.profile.location,
      }));
      window.dispatchEvent(new Event("sac-profile-edit-change"));
    }
  } catch (error) {
    loadedForUser = null;
    console.error("Could not load your account profile.", error);
  }
}

export function useAccountProfile(): AccountProfile | null {
  const { account, ready } = useSacAuth();
  const accountId = account?.id;
  useEffect(() => {
    if (!ready) return;
    if (!accountId) {
      loadedForUser = null;
      publish(null);
      saveProfilePhoto(null);
      return;
    }
    void loadProfile(accountId);
  }, [accountId, ready]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => profile,
    () => EMPTY,
  );
}

export async function saveAccountProfile(data: Omit<AccountProfile, "photo"> & { photo?: string | null }): Promise<void> {
  const result = await apiRequest<{ user: { name: string }; profile: AccountProfile }>("/sac/account-profile", {
    method: "PUT",
    body: {
      username: data.username,
      fullName: data.fullName,
      bio: data.bio,
      location: data.location,
      ...(Object.prototype.hasOwnProperty.call(data, "photo") ? { photo: data.photo } : {}),
    },
  });
  profile = result.profile;
  updateSavedAccountName(result.user.name, result.profile.username);
  saveProfilePhoto(result.profile.photo);
  localStorage.setItem(KEY, JSON.stringify({
    username: result.profile.username,
    fullName: result.profile.fullName,
    bio: result.profile.bio,
    location: result.profile.location,
  }));
  loadedForUser = null;
  listeners.forEach((listener) => listener());
  window.dispatchEvent(new Event("sac-profile-edit-change"));
}
