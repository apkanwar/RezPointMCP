import { srpc } from "@/lib/db";
import { readParams } from "@/lib/client-auth";
import { json, preflight } from "@/lib/http";

// RFC 7009: always 200, whether or not the token existed.
export async function POST(req: Request) {
  const params = await readParams(req);
  const token = params.get("token");
  if (token) await srpc("oauth_revoke", { p_token: token });
  return json({}, { cors: true });
}

export const OPTIONS = preflight;
