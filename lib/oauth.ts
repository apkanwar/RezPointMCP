import { srpc } from "./db";

export const SCOPE = "apple";
export const MCP_PATH = "/api/mcp";

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/docs`,
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "RezPointMCP (Apple Calendar, Reminders & Notes)",
    resource_documentation: `${origin}/docs`,
  };
}

export function resourceMetadataUrl(origin: string) {
  return `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
}

// ------------------------------------------------------------ redirect URIs

const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "about:", "blob:", "ftp:"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https, http on loopback, or a native-app private-use scheme; never fragments. */
export function isAllowedRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return LOOPBACK.has(u.hostname);
  return !BLOCKED_SCHEMES.has(u.protocol);
}

/** A loopback redirect URI without its port, or null for any other address. */
function withoutLoopbackPort(value: string) {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" || !LOOPBACK.has(u.hostname)) return null;
    u.port = "";
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * The registered redirect URI that `requested` matches, or null. Matches are
 * exact, except that loopback addresses may use any port (RFC 8252, 7.3):
 * desktop apps such as Claude Code pick a free port for each sign-in.
 */
export function matchRedirect(registered: string[], requested: string): string | null {
  if (registered.includes(requested)) return requested;
  const wanted = withoutLoopbackPort(requested);
  if (!wanted || !isAllowedRedirectUri(requested)) return null;
  return registered.find((r) => withoutLoopbackPort(r) === wanted) ?? null;
}

// ------------------------------------------------------------------ clients

export type Client = { client_id: string; client_name: string | null; redirect_uris: string[] };

type ClientRow = Client & { is_cimd: boolean; updated_at: string };

const CIMD_TTL_MS = 24 * 3600_000;

function isCimdClientId(id: string) {
  try {
    const u = new URL(id);
    return u.protocol === "https:" && u.pathname !== "/" && !u.hash;
  } catch {
    return false;
  }
}

async function fetchCimd(clientId: string): Promise<Client> {
  const res = await fetch(clientId, {
    headers: { accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Client metadata document returned ${res.status}`);
  const text = await res.text();
  if (text.length > 64 * 1024) throw new Error("Client metadata document too large");
  const doc = JSON.parse(text) as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
  if (doc.client_id !== clientId) throw new Error("client_id in metadata document does not match its URL");
  if (!Array.isArray(doc.redirect_uris) || !doc.redirect_uris.length || !doc.redirect_uris.every(isAllowedRedirectUri)) {
    throw new Error("Client metadata document has invalid redirect_uris");
  }
  return {
    client_id: clientId,
    client_name: typeof doc.client_name === "string" ? doc.client_name.slice(0, 200) : new URL(clientId).host,
    redirect_uris: doc.redirect_uris as string[],
  };
}

/** Look up a registered client, fetching (and caching) URL-based client ids. */
export async function resolveClient(clientId: string): Promise<Client | null> {
  if (!clientId || clientId.length > 2000) return null;
  const rows = await srpc<ClientRow[]>("oauth_get_client", { p_client_id: clientId });
  const row = rows[0];
  if (row && (!row.is_cimd || Date.now() - Date.parse(row.updated_at) < CIMD_TTL_MS)) return row;
  if (!isCimdClientId(clientId)) return row ?? null;

  const client = await fetchCimd(clientId);
  await srpc("oauth_upsert_cimd_client", {
    p_client_id: client.client_id,
    p_client_name: client.client_name,
    p_redirect_uris: client.redirect_uris,
  });
  return client;
}

// ---------------------------------------------------------------- authorize

export type AuthorizeRequest = {
  client: Client;
  redirect_uri: string;
  /** The registered address redirect_uri matched; differs only in a loopback port. */
  registered_redirect_uri: string;
  state: string | null;
  code_challenge: string;
  scope: string;
  resource: string | null;
};

export type AuthorizeResult =
  | { ok: true; request: AuthorizeRequest }
  // Errors we must show on our own page (we can't trust the redirect URI).
  | { ok: false; kind: "page"; message: string }
  // Errors reported back to the client via its redirect URI.
  | { ok: false; kind: "redirect"; redirect_uri: string; state: string | null; error: string; description: string };

const CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;

export async function validateAuthorize(params: URLSearchParams): Promise<AuthorizeResult> {
  const clientId = params.get("client_id") ?? "";
  let client: Client | null;
  try {
    client = await resolveClient(clientId);
  } catch (err) {
    return { ok: false, kind: "page", message: `Couldn't load this app's details: ${(err as Error).message}` };
  }
  if (!client) return { ok: false, kind: "page", message: "Unknown app (client_id). Try removing and re-adding the connector." };

  let redirectUri = params.get("redirect_uri");
  if (!redirectUri && client.redirect_uris.length === 1) redirectUri = client.redirect_uris[0];
  const registeredUri = redirectUri ? matchRedirect(client.redirect_uris, redirectUri) : null;
  if (!redirectUri || !registeredUri) {
    return { ok: false, kind: "page", message: "The app's redirect address isn't registered, so we stopped here for your safety." };
  }

  const state = params.get("state");
  const fail = (error: string, description: string): AuthorizeResult => ({
    ok: false,
    kind: "redirect",
    redirect_uri: redirectUri!,
    state,
    error,
    description,
  });

  if (params.get("response_type") !== "code") return fail("unsupported_response_type", "Only response_type=code is supported");
  const challenge = params.get("code_challenge") ?? "";
  if (!CHALLENGE_RE.test(challenge)) return fail("invalid_request", "A PKCE code_challenge is required");
  if ((params.get("code_challenge_method") ?? "plain") !== "S256") {
    return fail("invalid_request", "code_challenge_method must be S256");
  }
  const requested = (params.get("scope") ?? SCOPE).split(/\s+/).filter(Boolean);
  if (requested.some((s) => s !== SCOPE)) return fail("invalid_scope", `Supported scope: ${SCOPE}`);

  return {
    ok: true,
    request: {
      client,
      redirect_uri: redirectUri,
      registered_redirect_uri: registeredUri,
      state,
      code_challenge: challenge,
      scope: SCOPE,
      resource: params.get("resource"),
    },
  };
}

export function redirectWith(redirectUri: string, params: Record<string, string | null | undefined>) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  return url.toString();
}
