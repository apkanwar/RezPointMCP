import { isAuthError, srpc } from "@/lib/db";
import { isSameOrigin, originOf } from "@/lib/http";
import { redirectWith, validateAuthorize } from "@/lib/oauth";
import { sessionToken } from "@/lib/session";

// Consent form target. Re-validates everything; never trusts the page.
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new Response("Cross-site request blocked", { status: 403 });
  const form = await req.formData();
  const params = new URLSearchParams();
  for (const [k, v] of form) if (typeof v === "string") params.set(k, v);

  const result = await validateAuthorize(params);
  if (!result.ok) {
    if (result.kind === "page") return new Response(result.message, { status: 400 });
    return Response.redirect(
      redirectWith(result.redirect_uri, { error: result.error, error_description: result.description, state: result.state }),
      303,
    );
  }
  const r = result.request;
  const iss = originOf(req);

  if (params.get("decision") !== "allow") {
    return Response.redirect(redirectWith(r.redirect_uri, { error: "access_denied", state: r.state, iss }), 303);
  }

  const back = new URL("/oauth/authorize", req.url);
  params.delete("decision");
  back.search = params.toString();

  const session = await sessionToken();
  if (!session) return Response.redirect(back, 303);

  let code: string;
  try {
    code = await srpc<string>("oauth_create_code", {
      p_session: session,
      p_client_id: r.client.client_id,
      // The code is stored under the registered address; the token route maps to it the same way.
      p_redirect_uri: r.registered_redirect_uri,
      p_code_challenge: r.code_challenge,
      p_scope: r.scope,
      p_resource: r.resource,
    });
  } catch (err) {
    // Session expired between rendering and submitting: sign in again.
    if (isAuthError(err)) return Response.redirect(back, 303);
    throw err;
  }
  return Response.redirect(redirectWith(r.redirect_uri, { code, state: r.state, iss }), 303);
}
