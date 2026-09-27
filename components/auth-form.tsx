"use client";

import Link from "next/link";
import { useState } from "react";

type Mode = "signup" | "login";

export default function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Please try again.");
      window.location.assign(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const switchHref = `${signup ? "/login" : "/signup"}?next=${encodeURIComponent(next)}`;

  return (
    <form className="card auth-card" onSubmit={submit}>
      <h2>{signup ? "Create your account" : "Sign in"}</h2>
      <label htmlFor="email">Email</label>
      <input
        id="email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      <label htmlFor="password">Password</label>
      <input
        id="password"
        type="password"
        autoComplete={signup ? "new-password" : "current-password"}
        minLength={signup ? 8 : undefined}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      {signup && <p className="hint">At least 8 characters.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "One moment…" : signup ? "Create account" : "Sign in"}
      </button>
      <p className="hint center">
        {signup ? "Already have an account? " : "New here? "}
        <Link href={switchHref}>{signup ? "Sign in" : "Create an account"}</Link>
      </p>
    </form>
  );
}
