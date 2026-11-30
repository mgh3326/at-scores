import { notFound } from "next/navigation";
import { ScoreBoard } from "../components/scores";
import { market, runID } from "../lib/contract";
import type { Search } from "../lib/navigation";
import { listRuns, readRun, ScoringError } from "../lib/scores";

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const query = await searchParams;
  const parsed = market.safeParse(query.market ?? "kr");
  if (!parsed.success) notFound();
  const selected = query.run === "" ? undefined : query.run;
  if (selected !== undefined && !runID.safeParse(selected).success) notFound();
  const requested = selected as string | undefined;
  const runs = await listRuns(parsed.data);
  const id = requested ?? runs[0]?.run_id;
  const run = id ? await readRun(id, parsed.data).catch((error) => {
    if (error instanceof ScoringError && error.status === 404) notFound();
    throw error;
  }) : undefined;
  const board = typeof query.board === "string" && run && Object.hasOwn(run.boards, query.board)
    ? query.board : "buy";
  const options = run && !runs.some((item) => item.run_id === run.run_id) ? [...runs, run] : runs;
  return <ScoreBoard market={parsed.data} selected={requested} runs={options} run={run} board={board} />;
}
