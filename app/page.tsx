import Link from "next/link";
import { SignOutButton } from "./sign-out-button";

export default function HomePage() {
  return (
    <main className="screen">
      <h1 className="text-4xl font-bold">Workout</h1>
      <p className="mt-3 text-lg text-muted">
        You&apos;re logged in. Try the mic at the gym before we build the rest.
      </p>
      <div className="mt-auto flex flex-col gap-3 pt-8">
        <SignOutButton />
        <Link href="/mic-test" className="btn bg-accent text-on-accent">
          Open mic test
        </Link>
      </div>
    </main>
  );
}
