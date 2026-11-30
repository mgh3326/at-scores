/* eslint-disable @next/next/no-html-link-for-pages -- Hard navigation keeps snapshot data out of the client router cache. */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: { default: "AT Scores", template: "%s · AT Scores" },
};
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en">
    <body>
      <header><a href="/">AT Scores</a></header>
      <main>{children}</main>
      <nav className="tabs" aria-label="Main">
        <a href="/">Scores</a>
        <a href="/watch">Watch</a>
        <a href="/retro">Retro</a>
      </nav>
    </body>
  </html>;
}
