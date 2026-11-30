import type { Market } from "./contract";

export type Search = Record<string, string | string[] | undefined>;

export function boardURL(market: Market, run?: string, board?: string) {
  const query = new URLSearchParams({ market });
  if (run) query.set("run", run);
  if (board && board !== "buy") query.set("board", board);
  return "/?" + query;
}

export function symbolURL(market: Market, run: string, symbol: string, board: string) {
  return "/symbol?" + new URLSearchParams({ market, run, symbol, board });
}
