import { srpc } from "@/lib/db";
import { isSameOrigin } from "@/lib/http";
import { clearSessionCookie, sessionToken } from "@/lib/session";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new Response("Cross-site request blocked", { status: 403 });
  const token = await sessionToken();
  if (token) await srpc("auth_logout", { p_session: token });
  await clearSessionCookie();
  return Response.redirect(new URL("/", req.url), 303);
}
