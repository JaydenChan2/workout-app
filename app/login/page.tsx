"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Showcase } from "./showcase";

const INPUT = "min-h-14 w-full rounded-xl border border-line bg-surface px-4 text-lg";
const MIN_PASSWORD = 8;
const NO_SIGNAL = "Couldn't connect. Check your signal and try again.";

type Problem = { code?: string; status?: number };

const loginProblem = ({ code, status }: Problem) =>
  code === "invalid_credentials"
    ? "Wrong email or password."
    : code === "email_not_confirmed"
      ? "Confirm your email first, using the link we sent you."
      : status
        ? "Login isn't working right now. The app's setup may need fixing."
        : NO_SIGNAL;

const signUpProblem = ({ code, status }: Problem) => {
  switch (code) {
    case "user_already_exists":
    case "email_exists":
      return "That email already has an account. Log in instead.";
    case "signup_disabled":
    case "email_provider_disabled":
      return "Sign-ups are off right now.";
    case "weak_password":
      return "That password is too easy to guess. Try a longer one.";
    case "email_address_invalid":
    case "validation_failed":
      return "That email doesn't look right.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many sign-ups right now. Try again in an hour.";
    default:
      return status ? "Sign-up isn't working right now. Try again later." : NO_SIGNAL;
  }
};

export default function LoginPage() {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function show(signUp: boolean) {
    setSigningUp(signUp);
    setError(null);
    setNotice(null);
  }

  async function submit(form: FormData) {
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setError(null);
    setNotice(null);
    if (signingUp && password.length < MIN_PASSWORD) {
      return setError(`Use at least ${MIN_PASSWORD} characters for your password.`);
    }
    setBusy(true);
    try {
      const { auth } = createClient();
      const { data, error } = signingUp
        ? await auth.signUp({ email, password })
        : await auth.signInWithPassword({ email, password });
      if (error) setError(signingUp ? signUpProblem(error) : loginProblem(error));
      else if (data.session) {
        // Keeps an invite link's code through logging in.
        window.location.replace(`/${window.location.hash}`);
        return;
      } else {
        // Only happens if Supabase is set to confirm emails.
        show(false);
        setNotice("Check your email for a link to confirm your account, then log in.");
      }
    } catch {
      setError(NO_SIGNAL);
    }
    setBusy(false);
  }

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(26rem,5fr)_7fr]">
      <main className="screen lg:max-w-md lg:justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small local icon that needs no resizing */}
        <img src="/icons/icon-192.png" alt="" width={72} height={72} className="mt-8 mb-6 rounded-2xl lg:mt-0 lg:border lg:border-white/10" />
        <h1 className="title">{signingUp ? "Sign up" : "Log in"}</h1>
        <form
          method="post"
          className="mt-8 flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(new FormData(event.currentTarget));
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
              autoComplete={signingUp ? "new-password" : "current-password"}
              required
            />
            {signingUp && (
              <span className="font-normal text-muted">
                At least {MIN_PASSWORD} characters. Save it somewhere, because the app can&apos;t email
                you a reset.
              </span>
            )}
          </label>
          <div className="min-h-6">
            <p role="alert" className="text-danger">
              {error}
            </p>
            <p role="status">{notice}</p>
          </div>
          <button type="submit" disabled={busy} className="btn primary">
            {signingUp
              ? busy
                ? "Signing up…"
                : "Sign up"
              : busy
                ? "Logging in…"
                : "Log in"}
          </button>
        </form>
        <button type="button" disabled={busy} onClick={() => show(!signingUp)} className="btn mt-3 quiet">
          {signingUp ? "I have an account" : "Create an account"}
        </button>
        {/* A full load, so the guest page's own manifest applies. */}
        <a href="/guest" className="btn mt-1 text-muted">
          Use without an account
        </a>
      </main>
      <Showcase />
    </div>
  );
}
