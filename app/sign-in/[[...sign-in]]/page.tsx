import { SignIn } from "@clerk/nextjs";

export const metadata = { title: "Sign in", robots: { index: false, follow: true } };

// One page for both: new people are signed up, returning people signed in.
export default function SignInPage() {
  return (
    <main id="content" className="page auth-page">
      <SignIn withSignUp fallbackRedirectUrl="/dashboard" signUpFallbackRedirectUrl="/dashboard" />
    </main>
  );
}
