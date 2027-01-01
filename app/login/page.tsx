"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const INPUT = "min-h-14 w-full rounded-xl border border-line bg-surface px-4 text-lg";

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function logIn(form: FormData) {
    setBusy(true);
    setError(null);
    try {
      const { error } = await createClient().auth.signInWithPassword({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      if (!error) {
        // Keeps an invite link's code through logging in.
        window.location.replace(`/${window.location.hash}`);
        return;
      }
      setError(
        error.code === "invalid_credentials"
          ? "Wrong email or password."
          : error.status
            ? "Login isn't working right now. The app's setup may need fixing."
            : "Couldn't log in. Check your signal and try again.",
      );
    } catch {
      setError("Couldn't log in. Check your signal and try again.");
    }
    setBusy(false);
  }

  return (
    <main className="screen lg:max-w-md lg:justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local icon that needs no resizing */}
      <img src="/icons/icon-192.png" alt="" width={72} height={72} className="mt-8 mb-6 rounded-2xl" />
      <h1 className="title">Log in</h1>
      <form
        method="post"
        className="mt-8 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void logIn(new FormData(event.currentTarget));
        }}
      >
        <label className="flex flex-col gap-2 font-semibold">
          Email
          <input
            className={INPUT}
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </label>
        <label className="flex flex-col gap-2 font-semibold">
          Password
          <input
            className={INPUT}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <p role="alert" className="min-h-6 text-danger">
          {error}
        </p>
        <button type="submit" disabled={busy} className="btn primary">
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      {/* A full load, so the guest page's own manifest applies. */}
      <a href="/guest" className="btn mt-3 quiet">
        Use without an account
      </a>
    </main>
  );
}
