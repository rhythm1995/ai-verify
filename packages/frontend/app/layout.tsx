import type { Metadata } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "AI-Verify",
  description: "Internal AI code verification platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // `dark` is locked: this is an internal tool, no light mode by decision.
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-background">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      </body>
    </html>
  );
}
