-- Only the server may call the database's RPCs.
--
-- Every public function is SECURITY DEFINER and checks its own credential (an
-- agent, MCP or OAuth token, or SERVER_SECRET), but until now the anon role
-- could execute them all, because the Vercel app and the Mac helper called
-- PostgREST with the publishable key. The app now uses the secret key
-- (service_role) and the Mac helper goes through /api/agent/*, so anon and
-- authenticated lose EXECUTE (Supabase advisor lints 0028 and 0029).
--
-- Future migrations: grant execute on new functions to service_role only.

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Functions created later by the migration role start with the same grants.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public grant execute on functions to service_role;
