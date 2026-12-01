import { env } from "$env/dynamic/private";
import { dev } from "$app/environment";
import type { ZodType } from "zod";
import { readConfig } from "./config";
import { type Market, type Run, runDetail, runPage, symbolDetail } from "../contract";

const scoringPath = "/trading/api/candidate-scoring/runs";
const maxRuns = 16;
const fetchTimeoutMs = 12_000;
const cachedRuns = new Map<string, Promise<Run>>();

export class ScoringError extends Error {
  constructor(readonly status: number, message = "점수 데이터 서비스를 사용할 수 없습니다.") {
    super(message);
  }
}

async function get<T>(schema: ZodType<T>, path: string): Promise<T> {
  const { upstream, token } = readConfig(env, dev);
  try {
    const response = await fetch(upstream + scoringPath + path, {
      method: "GET",
      headers: { Accept: "application/json", "X-Candidate-Scoring-Read-Token": token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(fetchTimeoutMs),
    });
    if (!response.ok) throw new ScoringError(response.status);
    return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof ScoringError) throw error;
    if (typeof error === "object" && error !== null && "name" in error && error.name === "TimeoutError") {
      throw new ScoringError(504, "점수 회차 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.");
    }
    throw new ScoringError(502);
  }
}

export async function listRuns(market: Market) {
  const page = await get(runPage, "?" + new URLSearchParams({ market, limit: "100" }));
  if (page.runs.some((run) => run.market !== market)) throw new ScoringError(502);
  return page.runs;
}

export async function readRun(id: string, market: Market) {
  let pending = cachedRuns.get(id);
  if (pending) cachedRuns.delete(id);
  else {
    pending = get(runDetail, `/${id}`).then((run) => {
      if (run.run_id !== id) throw new ScoringError(502);
      return run;
    }).catch((error) => {
      if (cachedRuns.get(id) === pending) cachedRuns.delete(id);
      throw error;
    });
  }
  cachedRuns.set(id, pending);
  if (cachedRuns.size > maxRuns) {
    const oldest = cachedRuns.keys().next().value;
    if (oldest !== undefined) cachedRuns.delete(oldest);
  }
  const run = await pending;
  if (run.market !== market) throw new ScoringError(404);
  return run;
}

export async function readSymbol(id: string, name: string, market: Market) {
  const detail = await get(symbolDetail, `/${id}/symbols/${encodeURIComponent(name)}`);
  if (detail.run_id !== id || detail.symbol !== name) throw new ScoringError(502);
  if (detail.market !== market) throw new ScoringError(404);
  return detail;
}
