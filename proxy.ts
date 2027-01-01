import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** The guest version has no account, so it never talks to Supabase. */
const OPEN = new Set(["/guest", "/guest.webmanifest"]);

/** Refreshes the Supabase session and sends signed-out visitors to /login. */
export async function proxy(request: NextRequest) {
  if (OPEN.has(request.nextUrl.pathname)) return NextResponse.next();

  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  // Keep this directly after createServerClient: it is what refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  // API routes check the user themselves and answer 401 instead of redirecting.
  if (pathname.startsWith("/api/")) return response;

  if (!signedIn && pathname !== "/login") return redirectTo("/login");
  if (signedIn && pathname === "/login") return redirectTo("/");
  return response;

  function redirectTo(path: string) {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    // Carry over refreshed cookies, or the user gets signed out.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    for (const name of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(name);
      if (value) redirect.headers.set(name, value);
    }
    return redirect;
  }
}

export const config = {
  // The manifest, icons and service worker must load without a login redirect.
  matcher: ["/((?!_next/static|_next/image|manifest.webmanifest|sw.js|icons/|apple-icon|icon|favicon.ico).*)"],
};
