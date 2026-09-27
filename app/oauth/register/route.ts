import { appError, srpc } from "@/lib/db";
import { clientIp, json, preflight } from "@/lib/http";
import { SCOPE, isAllowedRedirectUri } from "@/lib/oauth";

// RFC 7591 Dynamic Client Registration.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const bad = (description: string, error = "invalid_client_metadata") =>
    json({ error, error_description: description }, { status: 400, cors: true });
  if (!body) return bad("Body must be JSON");

  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || !redirectUris.length || redirectUris.length > 10) {
    return bad("redirect_uris must be a non-empty array", "invalid_redirect_uri");
  }
  if (!redirectUris.every(isAllowedRedirectUri)) return bad("Unsupported redirect URI", "invalid_redirect_uri");

  const authMethod = typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : "none";
  if (!["none", "client_secret_post", "client_secret_basic"].includes(authMethod)) {
    return bad("Unsupported token_endpoint_auth_method");
  }
  const grantTypes = Array.isArray(body.grant_types) ? body.grant_types : ["authorization_code", "refresh_token"];
  if (!grantTypes.every((g) => g === "authorization_code" || g === "refresh_token")) return bad("Unsupported grant_types");
  const clientName = typeof body.client_name === "string" ? body.client_name.slice(0, 200) : null;

  let rows: { client_id: string; client_secret: string | null }[];
  try {
    rows = await srpc("oauth_register_client", {
      p_client_name: clientName,
      p_redirect_uris: redirectUris,
      p_auth_method: authMethod,
      p_ip: clientIp(req.headers),
    });
  } catch (err) {
    if (appError(err) === "rate_limited") return json({ error: "slow_down" }, { status: 429, cors: true });
    throw err;
  }
  const { client_id, client_secret } = rows[0];

  return json(
    {
      client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(client_secret ? { client_secret, client_secret_expires_at: 0 } : {}),
      client_name: clientName ?? undefined,
      redirect_uris: redirectUris,
      grant_types: grantTypes,
      response_types: ["code"],
      token_endpoint_auth_method: authMethod,
      scope: SCOPE,
    },
    { status: 201, cors: true },
  );
}

export const OPTIONS = preflight;
