"use client";

type ClerkGlobal = { session?: { getToken: () => Promise<string | null> } | null };

/**
 * fetch() for our own API with the Clerk session token attached, so requests
 * stay signed in even when the session cookie is being refreshed.
 */
export async function apiFetch(url: string, init: RequestInit = {}) {
  const clerk = (globalThis as { Clerk?: ClerkGlobal }).Clerk;
  const token = await clerk?.session?.getToken().catch(() => null);
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

/** True when Clerk has loaded and there's no signed-in session. */
export function clerkSignedOut() {
  const clerk = (globalThis as { Clerk?: ClerkGlobal & { loaded?: boolean } }).Clerk;
  return !!clerk?.loaded && !clerk.session;
}
