import type { Metadata, Viewport } from "next";
import { Work_Sans } from "next/font/google";
import "./globals.css";

// Served from our own site and preloaded, so the service worker saves it for offline.
const work = Work_Sans({ subsets: ["latin"], variable: "--font-work" });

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
  themeColor: "#17171c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${work.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
