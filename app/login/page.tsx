import { redirect } from "next/navigation";
import AuthForm from "@/components/auth-form";
import { currentOverview, safeNext } from "@/lib/session";

export const metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next);
  if (await currentOverview()) redirect(next);
  return (
    <main className="page narrow">
      <AuthForm mode="login" next={next} />
    </main>
  );
}
