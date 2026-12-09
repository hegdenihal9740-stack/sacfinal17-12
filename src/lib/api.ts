type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export const PHP_AUTH_TOKEN_KEY = "sac_php_auth_token";
const apiBaseUrl = (import.meta.env["VITE_PHP_API_URL"] || "/php-api").replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: ApiMethod; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  const token = window.localStorage.getItem(PHP_AUTH_TOKEN_KEY);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const init: RequestInit = { method, cache: "no-store", headers };
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  const response = await fetch(apiUrl(path), init);
  const payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(payload?.error || `The request failed (${response.status}).`);
  }
  return payload as T;
}

export function publishAuthChange(): void {
  window.dispatchEvent(new Event("sac-auth-change"));
}
