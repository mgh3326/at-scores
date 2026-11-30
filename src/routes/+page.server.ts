import { error } from '@sveltejs/kit';
import { market, runID } from '$lib/contract';
import { listRuns, readRun, ScoringError } from '$lib/server/scores';
import type { PageServerLoad } from './$types';

export const load = (async ({ url }) => {
  const parsed = market.safeParse(url.searchParams.get('market') ?? 'kr');
  const requested = url.searchParams.get('run') || undefined;
  if (!parsed.success || (requested && !runID.safeParse(requested).success)) error(404);
  const runs = await listRuns(parsed.data).catch(() => error(502, '점수 회차를 불러올 수 없습니다.'));
  const id = requested ?? runs[0]?.run_id;
  const run = id ? await readRun(id, parsed.data).catch((cause) => {
    if (cause instanceof ScoringError && cause.status === 404) error(404);
    error(502, '점수 회차를 불러올 수 없습니다.');
  }) : undefined;
  const candidate = url.searchParams.get('board');
  const board = candidate && run && Object.hasOwn(run.boards, candidate) ? candidate : 'buy';
  return {
    market: parsed.data, selected: requested,
    runs: run && !runs.some((item) => item.run_id === run.run_id) ? [...runs, run] : runs,
    run, board,
  };
}) satisfies PageServerLoad;
