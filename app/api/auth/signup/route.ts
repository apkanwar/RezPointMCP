import { credentialsRoute } from "@/lib/auth-route";

export function POST(req: Request) {
  return credentialsRoute(req, "auth_signup");
}
