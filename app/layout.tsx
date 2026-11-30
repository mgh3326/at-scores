/* eslint-disable @next/next/no-html-link-for-pages -- Hard navigation keeps snapshot data out of the client router cache. */
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: { default: "AT Scores", template: "%s · AT Scores" },
};
export const dynamic = "force-dynamic";
export const viewport: Viewport = { viewportFit: "cover" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko">
    <body>
      <header><a href="/">AT SCORES</a><span>읽기 전용</span></header>
      <main>{children}</main>
      <nav className="tabs" aria-label="주 메뉴">
        <a href="/">점수표</a>
        <a href="/watch">감시<small>준비 중</small></a>
        <a href="/retro">회고<small>준비 중</small></a>
      </nav>
    </body>
  </html>;
}
