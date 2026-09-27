import { handleMcp } from "@/lib/handler";

// Personal connector URL (token in the path) for MCP clients without OAuth.
export const maxDuration = 60;

type Ctx = { params: Promise<{ token: string }> };

async function handler(req: Request, { params }: Ctx) {
  const { token } = await params;
  return handleMcp(req, token.startsWith("amcp_") ? token : undefined);
}

export { handler as GET, handler as POST, handler as DELETE };
