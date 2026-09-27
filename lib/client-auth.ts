/** Read token-endpoint parameters from a form or JSON body. */
export async function readParams(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return new URLSearchParams(
      Object.entries(body).filter(([, v]) => typeof v === "string") as [string, string][],
    );
  }
  return new URLSearchParams(await req.text());
}

/** client_secret_basic or client_secret_post credentials, or a public client_id. */
export function clientCredentials(req: Request, params: URLSearchParams) {
  const header = req.headers.get("authorization");
  if (header?.toLowerCase().startsWith("basic ")) {
    try {
      const decoded = atob(header.slice(6).trim());
      const i = decoded.indexOf(":");
      if (i > 0) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, i)),
          clientSecret: decodeURIComponent(decoded.slice(i + 1)),
        };
      }
    } catch {
      // fall through to body credentials
    }
  }
  return { clientId: params.get("client_id") ?? "", clientSecret: params.get("client_secret") };
}
