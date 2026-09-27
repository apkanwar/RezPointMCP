import { bearer, handleMcp } from "@/lib/handler";
import { preflight } from "@/lib/http";

// OAuth-protected endpoint: `Authorization: Bearer <access token>`.
// Unauthenticated requests get a 401 pointing at the OAuth metadata, which is
// how Claude discovers the sign-in flow.
export const maxDuration = 60;

async function handler(req: Request) {
  return handleMcp(req, bearer(req));
}

export { handler as GET, handler as POST, handler as DELETE };
export const OPTIONS = preflight;
