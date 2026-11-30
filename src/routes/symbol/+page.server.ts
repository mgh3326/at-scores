import { error } from '@sveltejs/kit';
import { market, runID, symbolName } from '$lib/contract';
import { readSymbol, ScoringError } from '$lib/server/scores';
import type { PageServerLoad } from './$types';

export const load = (async ({ url }) => {
  const parsedMarket = market.safeParse(url.searchParams.get('market'));
  const id = runID.safeParse(url.searchParams.get('run'));
  const symbol = symbolName.safeParse(url.searchParams.get('symbol'));
  const board = url.searchParams.get('board');
  if (!parsedMarket.success || !id.success || !symbol.success || !board) error(404);
  const detail = await readSymbol(id.data, symbol.data, parsedMarket.data).catch((cause) => {
    if (cause instanceof ScoringError && cause.status === 404) error(404);
    error(502, '종목 상세를 불러올 수 없습니다.');
  });
  const row = Object.hasOwn(detail.boards, board)
    ? detail.boards[board]?.find((candidate) => candidate.symbol === detail.symbol) : undefined;
  if (!row) error(404);
  return { detail, board, row };
}) satisfies PageServerLoad;
