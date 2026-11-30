import type { Market } from "./contract";

export type Search = Record<string, string | string[] | undefined>;

export function boardURL(market: Market, run?: string) {
  return "/?" + new URLSearchParams(run ? { market, run } : { market });
}

export function symbolURL(market: Market, run: string, symbol: string, board: string) {
  return "/symbol?" + new URLSearchParams({ market, run, symbol, board });
}
