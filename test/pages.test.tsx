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
  expect(screen.getByRole("heading", { name: "Score board" })).toBeTruthy();
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Run" }).value).toBe("");
  expect(screen.getByRole("link", { name: "binance" }).getAttribute("href")).toBe("/?market=binance");
  const buy = within(screen.getByRole("region", { name: "buy candidates" }));
  expect(buy.getAllByText("80.0%")).toHaveLength(2);
  const sell = within(screen.getByRole("region", { name: "sell candidates" }));
  expect(sell.getAllByText("Unknown").length).toBe(3);
  expect(sell.getByText("Thin evidence")).toBeTruthy();
  expect(sell.getByRole("link").getAttribute("href")).toContain("board=sell");
  expect(container.innerHTML).not.toContain(testEnv.AUTO_TRADER_READ_TOKEN);
  await expect(readRun(id, "us")).rejects.toMatchObject({ status: 404 });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("keeps additional boards and distinguishes stale data, exclusions and empty boards", () => {
  const run = runDetail.parse({ ...fixture, boards: {
    buy: [],
    sell: [{ ...fixture.boards.sell[0], holdings_snapshot_stale: true, exclusion_reason: "market_risk" }],
    cash: [],
  } });
  render(<ScoreBoard market="kr" selected={id} runs={[run]} run={run} />);
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Run" }).value).toBe(id);
  expect(screen.getByRole("heading", { name: "cash" })).toBeTruthy();
  expect(screen.getAllByText("No data")).toHaveLength(2);
  expect(screen.getByText("Stale data")).toBeTruthy();
  expect(screen.getByText("market risk")).toBeTruthy();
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
  expect(screen.getByText("missing data")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Level plan" })).toBeTruthy();
  expect(screen.getByText("missing bars")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});
