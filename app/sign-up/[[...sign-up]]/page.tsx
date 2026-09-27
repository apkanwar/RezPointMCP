import { redirect } from "next/navigation";

type Props = { searchParams: Promise<{ redirect_url?: string }> };

// Sign-up and sign-in share one page.
export default async function SignUpPage({ searchParams }: Props) {
  const next = (await searchParams).redirect_url;
  redirect(next ? `/sign-in?redirect_url=${encodeURIComponent(next)}` : "/sign-in");
}
