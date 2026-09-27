import { json, originOf, preflight } from "@/lib/http";
import { protectedResourceMetadata } from "@/lib/oauth";

// Served at /.well-known/oauth-protected-resource and .../api/mcp (RFC 9728 path form).
export function GET(req: Request) {
  return json(protectedResourceMetadata(originOf(req)), { cors: true, headers: { "cache-control": "public, max-age=3600" } });
}

export const OPTIONS = preflight;
