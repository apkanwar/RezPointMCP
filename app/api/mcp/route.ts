import { bearer, handleMcp } from "@/lib/handler";

// Same server, authenticated with an `Authorization: Bearer amcp_...` header
// for clients that support custom headers.
export const maxDuration = 60;

async function handler(req: Request) {
  return handleMcp(req, bearer(req));
}

export { handler as GET, handler as POST, handler as DELETE };
