import { SignIn } from "@clerk/nextjs";

export const metadata = { title: "Sign in" };

// One page for both: new people are signed up, returning people signed in.
export default function SignInPage() {
  return (
    <main className="page auth-page">
      <SignIn withSignUp fallbackRedirectUrl="/dashboard" signUpFallbackRedirectUrl="/dashboard" />
    </main>
  );
}
