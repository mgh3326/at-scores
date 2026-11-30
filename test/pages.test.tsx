// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BoardPage from "../app/page";
import SymbolPage from "../app/symbol/page";
import { ScoreBoard } from "../components/scores";
import { runDetail } from "../lib/contract";
import { readRun } from "../lib/scores";
import { testEnv } from "./config";
import fixture from "./run.json";
import runPage from "./run_page.json";
import symbol from "./symbol.json";

vi.mock("server-only", () => ({}));

const root = "/trading/api/candidate-scoring/runs";
const id = fixture.run_id;

beforeEach(() => {
  for (const [name, value] of Object.entries(testEnv)) vi.stubEnv(name, value);
});
afterEach(cleanup);

it("loads the latest run, caches immutable details by ID, and renders unknown values", async () => {
  const fetch = vi.fn(async (input: string, options: RequestInit) => {
    const url = new URL(input);
    expect(url.origin).toBe(testEnv.AUTO_TRADER_URL);
    expect(options.headers).toMatchObject({ "X-Candidate-Scoring-Read-Token": testEnv.AUTO_TRADER_READ_TOKEN });
    expect(options).toMatchObject({ cache: "no-store", redirect: "error", method: "GET" });
    if (url.pathname === root) {
      expect(url.searchParams.get("market")).toBe("kr");
      return Response.json(runPage);
    }
    expect(url.pathname).toBe(root + "/" + id);
    return Response.json(fixture);
  });
  vi.stubGlobal("fetch", fetch);
  const { container } = render(await BoardPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("heading", { name: "후보 점수표" })).toBeTruthy();
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "회차" }).value).toBe("");
  expect(screen.getByRole("link", { name: "바이낸스" }).getAttribute("href")).toBe("/?market=binance");
  const buy = within(screen.getByRole("region", { name: "매수 후보" }));
  expect(buy.getAllByText("80%")).toHaveLength(2);
  expect(buy.getByRole("link", { name: /123456/ }).getAttribute("href")).toContain("board=buy");
  expect(screen.getByRole("link", { name: "매도 검토" }).getAttribute("href")).toBe("/?market=kr&board=sell");
  expect(container.innerHTML).not.toContain(testEnv.AUTO_TRADER_READ_TOKEN);
  cleanup();
  render(await BoardPage({ searchParams: Promise.resolve({ board: "sell" }) }));
  const sell = within(screen.getByRole("region", { name: "매도 검토" }));
  expect(sell.getAllByText("미확인")).toHaveLength(3);
  expect(sell.getByRole("link").getAttribute("href")).toContain("board=sell");
  await expect(readRun(id, "us")).rejects.toMatchObject({ status: 404 });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("keeps additional boards and distinguishes stale data, exclusions and empty boards", () => {
  const run = runDetail.parse({ ...fixture, boards: {
    buy: [],
    sell: [{ ...fixture.boards.sell[0], holdings_snapshot_stale: true, exclusion_reason: "market_risk",
      score_unavailable_reason: "required_factor_missing:flow" }],
    cash: [],
  } });
  const { rerender } = render(<ScoreBoard market="kr" selected={id} runs={[run]} run={run} board="sell" />);
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "회차" }).value).toBe(id);
  expect(screen.getByRole("link", { name: "cash" }).getAttribute("href")).toContain(`run=${id}&board=cash`);
  const sell = within(screen.getByRole("region", { name: "매도 검토" }));
  expect(sell.getByRole("heading", { name: "순위 제외" })).toBeTruthy();
  expect(sell.getByText("오래됨")).toBeTruthy();
  expect(sell.getByText("필수 요인 누락")).toBeTruthy();
  expect(sell.getByText("시장 위험")).toBeTruthy();
  expect(sell.getByText("필수 요인 누락").classList.contains("required")).toBe(true);
  rerender(<ScoreBoard market="kr" selected={id} runs={[run]} run={run} board="cash" />);
  expect(screen.getByText("데이터 없음")).toBeTruthy();
  expect(screen.getByText("선택한 회차에 이 보드의 후보 데이터가 저장되지 않았습니다.")).toBeTruthy();
  expect(screen.queryByText("조건 충족 후보 없음")).toBeNull();
});

it("renders contract factor data, missing reasons and the cutoff level plan", async () => {
  const fetch = vi.fn(async (url: string) => {
    expect(url).toBe(testEnv.AUTO_TRADER_URL + root + "/" + id + "/symbols/123456");
    return Response.json(symbol);
  });
  vi.stubGlobal("fetch", fetch);
  render(await SymbolPage({
    searchParams: Promise.resolve({ market: "kr", run: id, symbol: "123456", board: "buy" }),
  }));
  expect(screen.getByRole("heading", { name: "123456" })).toBeTruthy();
  expect(screen.getByText("0.010000000000000001")).toBeTruthy();
  expect(screen.getByText("1/3")).toBeTruthy();
  expect(screen.getByText("synthetic")).toBeTruthy();
  expect(screen.getByText("최초 수신")).toBeTruthy();
  expect(screen.getByText("가격 요인")).toBeTruthy();
  expect(screen.getByText("비가격 요인")).toBeTruthy();
  expect(screen.getByRole("link", { name: /점수표/ }).getAttribute("href")).toContain(`market=kr&run=${id}`);
  expect(screen.getByText("데이터 누락")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "가격 계획" })).toBeTruthy();
  expect(screen.getByText(/가격 봉 누락/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("shows stale sell holdings, unknown evidence, and an absent plan without manufacturing a score", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    ...symbol, level_plan: null, level_plan_reason: "no_plan_proven_at_cutoff",
    boards: { ...symbol.boards, sell: [{
      ...fixture.boards.sell[0],
      holdings_oldest_observed_at: "2026-11-25T01:00:00Z",
      holdings_snapshot_stale: true,
    }] },
  })));
  render(await SymbolPage({
    searchParams: Promise.resolve({ market: "kr", run: id, symbol: "123456", board: "sell" }),
  }));
  const summary = within(screen.getByRole("region", { name: "후보 요약" }));
  expect(summary.getByText("감축 근거")).toBeTruthy();
  expect(summary.getByText("보유 스냅샷")).toBeTruthy();
  expect(summary.getByText("오래됨")).toBeTruthy();
  expect(summary.getAllByText("미확인")).toHaveLength(3);
  expect(screen.getByText("저장된 가격 계획 없음")).toBeTruthy();
  expect(screen.getByRole("link", { name: /점수표/ }).getAttribute("href")).toContain("board=sell");
});
