import { error } from '@sveltejs/kit';
import { market, runID } from '$lib/contract';
import { listRuns, readRun, ScoringError } from '$lib/server/scores';
import type { PageServerLoad } from './$types';

export const load = (async ({ url }) => {
  const parsed = market.safeParse(url.searchParams.get('market') ?? 'kr');
  const requested = url.searchParams.get('run') || undefined;
  if (!parsed.success || (requested && !runID.safeParse(requested).success)) error(404);
  const runs = await listRuns(parsed.data).catch((cause) => {
    if (cause instanceof ScoringError && cause.status === 504) error(504, cause.message);
    error(502, '점수 회차를 불러올 수 없습니다.');
  });
  const id = requested ?? runs[0]?.run_id;
  const run = id ? await readRun(id, parsed.data).catch((cause) => {
    if (cause instanceof ScoringError && cause.status === 404) error(404);
    if (cause instanceof ScoringError && cause.status === 504) error(504, cause.message);
    error(502, '점수 회차를 불러올 수 없습니다.');
  }) : undefined;
  const candidate = url.searchParams.get('board');
  const applicableBoards = run ? Object.keys(run.boards).filter((name) =>
    run.boards[name] !== null &&
    Object.entries(run.board_states ?? {}).find(([stateName]) => stateName === name)?.[1].state !== 'not_applicable') : [];
  const board = candidate && applicableBoards.includes(candidate) ? candidate
    : applicableBoards.includes('buy') ? 'buy' : applicableBoards[0] ?? 'buy';
  return {
    market: parsed.data, selected: requested,
    runs: run && !runs.some((item) => item.run_id === run.run_id) ? [...runs, run] : runs,
    run, board,
  };
}) satisfies PageServerLoad;
