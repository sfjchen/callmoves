// Root layout: the page shell with the masthead, nav and footer shared by every route, and the keyboard shortcuts
// dialog the footer opens.
import type { Metadata } from "next";
import { Source_Sans_3 } from "next/font/google";
import Link from "next/link";
import Shortcuts from "@/components/shortcuts";
import "./globals.css";

const source = Source_Sans_3({ subsets: ["latin"], variable: "--font-source" });
const NAV = "tap text-sm text-white/90 hover:text-white hover:underline underline-offset-2";

export const metadata: Metadata = {
  // preview image URLs are relative, so crawlers on any deploy resolve them against the production domain
  metadataBase: new URL("https://callmoves.sfjc.dev"),
  title: "CallMoves",
  description: "Which statements on an earnings call came right before the stock moved, replayed with chart, " +
    "transcript and audio",
};

/**
 * Renders the page shell: masthead with the library, demo, about, guess and submit links, the page content and the sfjc.dev footer.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${source.variable}`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="bg-brand text-white px-4 sm:px-6 py-1 lg:py-2.5 flex items-baseline gap-3 sm:gap-4">
          <Link href="/" className="tap text-xl font-semibold tracking-tight">CallMoves</Link>
          <span className="hidden sm:inline text-sm text-white/80">when the stock moved during the earnings call, and what was being said</span>
          {/* phones get 1-word labels so the nav stays on 1 line */}
          <Link href="/demo" className={`ml-auto ${NAV}`}>Demo</Link>
          <Link href="/about" className={NAV}>
            <span className="sm:hidden">About</span><span className="hidden sm:inline">How it works</span></Link>
          <a href="/guess" className={NAV}>
            <span className="sm:hidden">Guess</span><span className="hidden sm:inline">Guess the move</span></a>
          <Link href="/submit" className={NAV}>
            <span className="sm:hidden">Submit</span><span className="hidden sm:inline">Submit a call</span></Link>
        </header>
        <main className="flex-1 px-4 sm:px-6 py-5">{children}</main>
        <footer className="border-t border-rule bg-surface py-5 text-center text-sm text-muted">
          Made by Jonathan Chen ·{" "}
          <a href="https://sfjc.dev/about" className="tap text-accent underline underline-offset-2">About the author</a>
          <Shortcuts />
        </footer>
      </body>
    </html>
  );
}
