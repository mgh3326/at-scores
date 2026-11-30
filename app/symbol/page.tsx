import { notFound } from "next/navigation";
import { SymbolScore } from "../../components/scores";
import { market, runID, symbolName } from "../../lib/contract";
import type { Search } from "../../lib/navigation";
import { readSymbol, ScoringError } from "../../lib/scores";

export const metadata = { title: "Symbol detail" };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const query = await searchParams;
  const parsedMarket = market.safeParse(query.market);
  const id = runID.safeParse(query.run);
  const symbol = symbolName.safeParse(query.symbol);
  const board = query.board;
  if (!parsedMarket.success || !id.success || !symbol.success || typeof board !== "string") notFound();

  const detail = await readSymbol(id.data, symbol.data, parsedMarket.data).catch((error) => {
    if (error instanceof ScoringError && error.status === 404) notFound();
    throw error;
  });
  const row = Object.hasOwn(detail.boards, board)
    ? detail.boards[board].find((candidate) => candidate.symbol === detail.symbol)
    : undefined;
  if (!row) notFound();
  return <SymbolScore detail={detail} board={board} row={row} />;
}
