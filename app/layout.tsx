import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import "./globals.css";

// Served from our own site and preloaded, so the service worker saves it for offline.
const inter = Inter_Tight({ subsets: ["latin"], variable: "--font-inter" });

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
  themeColor: "#060607",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
