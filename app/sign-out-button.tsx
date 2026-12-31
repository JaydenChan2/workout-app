"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    // Local scope signs out this phone only.
    await createClient().auth.signOut({ scope: "local" });
    window.location.replace("/login");
  }

  return (
    <button type="button" onClick={signOut} disabled={busy} className="btn border border-line">
      Log out
    </button>
  );
}
