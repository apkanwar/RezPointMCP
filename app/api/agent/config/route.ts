import { publicSupabaseConfig } from "@/lib/db";

// Public config the Mac agent needs to poll the queue directly in Supabase
// (the key is the publishable key; every RPC still requires the agent token).
export function GET() {
  const { url, key } = publicSupabaseConfig();
  return Response.json({ supabase_url: url, supabase_key: key, poll_seconds: 2 });
}
