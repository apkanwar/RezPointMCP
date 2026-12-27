import { appError, srpc } from "@/lib/db";
import { clientCredentials, readParams } from "@/lib/client-auth";
import { json, preflight } from "@/lib/http";
import { matchRedirect, resolveClient } from "@/lib/oauth";

type Tokens = { access_token: string; refresh_token: string; expires_in: number; scope: string };

function oauthError(error: string, description?: string, status = 400) {
  return json({ error, ...(description ? { error_description: description } : {}) }, { status, cors: true });
}

export async function POST(req: Request) {
  const params = await readParams(req);
  const { clientId, clientSecret } = clientCredentials(req, params);
  if (!clientId) return oauthError("invalid_client", "client_id is required", 401);

  let rows: Tokens[];
  try {
    switch (params.get("grant_type")) {
      case "authorization_code": {
        // Make sure URL-based (CIMD) clients are known before the code lookup.
        const client = await resolveClient(clientId).catch(() => null);
        const redirectUri = params.get("redirect_uri") ?? "";
        rows = await srpc<Tokens[]>("oauth_exchange_code", {
          p_code: params.get("code") ?? "",
          p_client_id: clientId,
          p_client_secret: clientSecret,
          p_redirect_uri: (client && matchRedirect(client.redirect_uris, redirectUri)) ?? redirectUri,
          p_code_verifier: params.get("code_verifier"),
        });
        break;
      }
      case "refresh_token":
        rows = await srpc<Tokens[]>("oauth_refresh", {
          p_refresh_token: params.get("refresh_token") ?? "",
          p_client_id: clientId,
          p_client_secret: clientSecret,
        });
        break;
      default:
        return oauthError("unsupported_grant_type");
    }
  } catch (err) {
    const code = appError(err);
    if (code === "invalid_client") return oauthError("invalid_client", undefined, 401);
    if (code === "invalid_grant") return oauthError("invalid_grant", "The code or refresh token is invalid, expired or already used");
    throw err;
  }

  const t = rows[0];
  return json(
    {
      access_token: t.access_token,
      token_type: "Bearer",
      expires_in: t.expires_in,
      refresh_token: t.refresh_token,
      scope: t.scope,
    },
    { cors: true, headers: { pragma: "no-cache" } },
  );
}

export const OPTIONS = preflight;
