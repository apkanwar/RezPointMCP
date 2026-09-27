import { handleMcp } from "@/lib/handler";

export const maxDuration = 60;

type Ctx = { params: Promise<{ token: string }> };

async function handler(req: Request, { params }: Ctx) {
  const { token } = await params;
  return handleMcp(req, token);
}

export { handler as GET, handler as POST, handler as DELETE };
