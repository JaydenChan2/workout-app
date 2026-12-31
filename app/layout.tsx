import type { Metadata, Viewport } from "next";
import { Barlow_Condensed } from "next/font/google";
import "./globals.css";

// Served from our own site and preloaded, so the service worker saves it for offline.
const barlow = Barlow_Condensed({ subsets: ["latin"], weight: "700", variable: "--font-barlow" });

export const metadata: Metadata = {
  title: "Workout",
  description: "Log sets and know what to lift next.",
  appleWebApp: { capable: true, title: "Workout", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0c0e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${barlow.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
