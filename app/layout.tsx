import type { Metadata } from "next";
import "./globals.css";
import { Geist } from "next/font/google";
import { headers } from "next/headers";
import { cn, NONCE_HEADER } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  metadataBase: new URL("https://ihateeclass.com"),
  title: { default: "I Hate eClass | Assignment Calendar for York Students", template: "%s | I Hate eClass" },
  description: "See every York University assignment, deadline, note and reading in one calendar.",
  // No title or description here: each page's own are used for its link previews.
  openGraph: { siteName: "I Hate eClass", type: "website", locale: "en_CA" },
  twitter: { card: "summary" },
};

// "/" is sent as the landing page, since only the browser knows whether someone is signed in. Runs before the first paint:
// a saved Supabase session hides that page (see Welcome), so signed-in users don't see it flash. Tracker removes the mark.
const MARK_SESSION = `try{if(Object.keys(localStorage).some(k=>/^sb-.+-auth-token$/.test(k)))document.documentElement.dataset.session=""}catch{}`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the script adds an attribute to <html> before React starts
    <html lang="en" className={cn("font-sans", geist.variable)} suppressHydrationWarning>
      <head>
        <script nonce={(await headers()).get(NONCE_HEADER) ?? undefined} dangerouslySetInnerHTML={{ __html: MARK_SESSION }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
