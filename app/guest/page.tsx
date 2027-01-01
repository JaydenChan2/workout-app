import type { Metadata } from "next";
import catalog from "@/lib/guest/catalog.json";
import { App } from "../_app/app";

// Its own manifest, so adding it to a home screen opens this page and not the login.
export const metadata: Metadata = { manifest: "/guest.webmanifest" };

export default function GuestPage() {
  return <App guestCatalog={catalog} />;
}
