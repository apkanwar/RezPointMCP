import { redirect } from "next/navigation";
import { safeNext } from "@/lib/session";

type Props = { searchParams: Promise<{ next?: string }> };

export default async function SignupRedirect({ searchParams }: Props) {
  redirect(`/sign-in?redirect_url=${encodeURIComponent(safeNext((await searchParams).next))}`);
}
