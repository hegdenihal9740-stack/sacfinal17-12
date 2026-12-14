import { useEffect, useSyncExternalStore } from "react";
import { apiRequest, PHP_AUTH_TOKEN_KEY, publishAuthChange } from "./api";

export type SacAccount = {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  roles: string[];
};

export type AccountType = "personal" | "business";

export function isBusinessAccount(account: SacAccount | null): boolean {
  return account?.roles.some((role) => role === "organizer" || role === "verified_organizer") ?? false;
}

type AuthState = { account: SacAccount | null; ready: boolean };
export const AUTH_RETURN_KEY = "sac-auth-return-to";

let state: AuthState = { account: null, ready: false };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const EMPTY: AuthState = { account: null, ready: false };

function notify() {
  listeners.forEach((listener) => listener());
  publishAuthChange();
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function setAccount(account: SacAccount | null, ready = true) {
  state = { account, ready };
  notify();
}

export function updateSavedAccountName(name: string, username?: string): void {
  if (!state.account) return;
  setAccount({ ...state.account, name, ...(username ? { username } : {}) });
}

async function loadAccount(): Promise<void> {
  try {
    if (!window.localStorage.getItem(PHP_AUTH_TOKEN_KEY)) {
      setAccount(null);
      return;
    }
    const result = await apiRequest<{ user: SacAccount | null }>("/auth/me");
    if (!result.user) {
      window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    }
    setAccount(result.user);
  } catch (error) {
    console.error("Could not restore the SAC session.", error);
    setAccount(null);
  }
}

function refreshSession(force = false): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!force && (state.ready || loading)) return loading ?? Promise.resolve();
  loading = loadAccount().finally(() => {
    loading = null;
  });
  return loading;
}

export function useSacAuth(): AuthState {
  const auth = useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
  useEffect(() => {
    void refreshSession();
  }, []);
  return auth;
}

export function useSacAccount(): SacAccount | null {
  return useSacAuth().account;
}

export function getSavedAccount(): SacAccount | null {
  return state.account;
}

export function isSignedIn(): boolean {
  return state.account !== null;
}

export async function checkAccountUsernameAvailability(username: string): Promise<boolean> {
  const result = await apiRequest<{ available: boolean }>(
    `/auth/username-availability?username=${encodeURIComponent(username)}`,
  );
  return result.available;
}

/** Creates a Personal or Business account. */
export async function registerAccount(account: {
  name: string;
  email: string;
  username: string;
  password: string;
  accountType: AccountType;
}): Promise<void> {
  if (account.password.length < 10)
    throw new Error("Password must be at least 10 characters long.");
  const result = await apiRequest<{ token?: string; user?: SacAccount }>("/auth/register", {
    method: "POST",
    body: account,
  });
  if (!result.token || !result.user) throw new Error("The registration response was incomplete.");
  const { token, user } = result;
  window.localStorage.setItem(PHP_AUTH_TOKEN_KEY, token);
  setAccount(user);
  await refreshSession(true);
}

export function decodeGoogleRegistrationPrefill(
  token: string,
): { name: string; email: string } | null {
  try {
    const encoded = token.split(".", 1)[0];
    if (!encoded) return null;
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload || typeof payload !== "object") return null;
    const details = payload as { name?: unknown; email?: unknown };
    if (typeof details.name !== "string" || typeof details.email !== "string") return null;
    return { name: details.name, email: details.email };
  } catch {
    return null;
  }
}

export async function registerGoogleAccount(account: {
  registrationToken: string;
  username: string;
  password: string;
  accountType: AccountType;
}): Promise<void> {
  if (account.password.length < 10)
    throw new Error("Password must be at least 10 characters long.");
  const result = await apiRequest<{ token: string; user: SacAccount }>("/auth/google/register", {
    method: "POST",
    body: account,
  });
  window.localStorage.setItem(PHP_AUTH_TOKEN_KEY, result.token);
  setAccount(result.user);
  await refreshSession(true);
  if (!state.account) {
    window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    throw new Error("Account created, but your session could not be verified by the backend.");
  }
}

export async function loginAccount(identifier: string, password: string): Promise<void> {
  const result = await apiRequest<{ token: string; user: SacAccount }>("/auth/login", {
    method: "POST",
    body: { identifier, password },
  });
  window.localStorage.setItem(PHP_AUTH_TOKEN_KEY, result.token);
  setAccount(result.user);
  await refreshSession(true);
  if (!state.account) {
    window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    throw new Error("Signed in, but your session could not be verified by the backend.");
  }
}

export async function loginAdminWithKey(key: string): Promise<void> {
  if (key.length < 15) throw new Error("Admin key must be at least 15 characters.");
  const result = await apiRequest<{ token: string; user: SacAccount }>("/auth/admin-key", {
    method: "POST",
    body: { key },
  });
  window.localStorage.setItem(PHP_AUTH_TOKEN_KEY, result.token);
  setAccount(result.user);
  await refreshSession(true);
  if (!state.account) {
    window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    throw new Error("Signed in, but your session could not be verified by the backend.");
  }
}

export async function completeGoogleLogin(token: string): Promise<void> {
  window.localStorage.setItem(PHP_AUTH_TOKEN_KEY, token);
  try {
    await refreshSession(true);
    if (!state.account) throw new Error("Google sign-in could not be completed.");
  } catch (error) {
    window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    throw error;
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  await apiRequest("/auth/password-reset/request", { method: "POST", body: { email } });
}

export async function setNewPassword(password: string, token?: string): Promise<void> {
  if (password.length < 10) throw new Error("Password must be at least 10 characters long.");
  if (token) {
    await apiRequest("/auth/password-reset/confirm", { method: "POST", body: { password, token } });
  } else {
    await apiRequest("/auth/password-reset", { method: "POST", body: { password } });
  }
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const email = state.account?.email;
  if (!email) throw new Error("Please sign in to continue.");
  if (newPassword.length < 10)
    throw new Error("Enter your current password and a new password of at least 10 characters.");
  if (currentPassword === newPassword)
    throw new Error("Choose a password you have not used before.");
  await apiRequest("/auth/password/change", {
    method: "POST",
    body: { currentPassword, newPassword },
  });
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiRequest("/auth/logout", { method: "POST" });
  } finally {
    window.localStorage.removeItem(PHP_AUTH_TOKEN_KEY);
    setAccount(null);
  }
}
