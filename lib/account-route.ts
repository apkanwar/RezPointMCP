import { isAuthError } from "./db";
import { isSameOrigin, json } from "./http";
import { sessionToken } from "./session";

/** Run an account action for the signed-in user; 401 when signed out. */
export async function withSession(req: Request, fn: (session: string) => Promise<Response>, mutating = true) {
  if (mutating && !isSameOrigin(req)) return json({ error: "Cross-site request blocked" }, { status: 403 });
  const session = await sessionToken();
  if (!session) return json({ error: "Not signed in" }, { status: 401 });
  try {
    return await fn(session);
  } catch (err) {
    if (isAuthError(err)) return json({ error: "Not signed in" }, { status: 401 });
    throw err;
  }
}
