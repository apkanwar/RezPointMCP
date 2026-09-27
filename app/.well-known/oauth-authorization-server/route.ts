import { json, originOf, preflight } from "@/lib/http";
import { authServerMetadata } from "@/lib/oauth";

export function GET(req: Request) {
  return json(authServerMetadata(originOf(req)), { cors: true, headers: { "cache-control": "public, max-age=3600" } });
}

export const OPTIONS = preflight;
