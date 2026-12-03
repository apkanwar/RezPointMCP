// Settings install.sh merges into the Mac helper's config.json. The helper talks
// only to this site (/api/agent/claim and /api/agent/complete), never to Supabase.
export function GET() {
  return Response.json({ poll_seconds: 2 });
}
