// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScoreBoard from '../src/lib/components/ScoreBoard.svelte';
import { runDetail, runPage } from '../src/lib/contract';
import { markets, type Market } from '../src/lib/markets';
import { load as boardLoad } from '../src/routes/+page.server';
import { load as symbolLoad } from '../src/routes/symbol/+page.server';
import { testEnv } from './config';
import fixture from './run.json';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

// Synthetic shapes: null means the board does not apply to the market; [] is a ranked-but-empty board.
type NullableBoard = 'cash_raising' | 'futures_close' | 'futures_short';
const root = '/trading/api/candidate-scoring/runs';
const href = 'https://scores.example.invalid';
const row = fixture.boards.buy[0];
const shapes: Record<Market, Record<NullableBoard, unknown[] | null>> = {
  kr: { cash_raising: null, futures_close: null, futures_short: null },
  us: { cash_raising: null, futures_close: null, futures_short: null },
  upbit: { cash_raising: [], futures_close: null, futures_short: null },
  binance: { cash_raising: null, futures_close: [row], futures_short: null },
};

function stateOf(rows: unknown[] | null) {
  if (rows === null) return { state: 'not_applicable', reason: 'synthetic_board_not_applicable' };
  return rows.length ? { state: 'ranked', reason: null } : { state: 'empty', reason: null };
}

function detailFor(market: Market) {
  const shape = shapes[market];
  return {
    ...fixture,
    market,
    venue: 'synthetic',
    boards: { buy: [row, { ...row, symbol: '654321' }], sell: [fixture.boards.sell[0]], ...shape },
    board_states: {
      buy: { state: 'ranked', reason: null },
      sell: { state: 'held', reason: null },
      cash_raising: stateOf(shape.cash_raising),
      futures_close: stateOf(shape.futures_close),
      futures_short: stateOf(shape.futures_short),
    },
  };
}

function summaryOf(detail: ReturnType<typeof detailFor>) {
  return {
    run_id: detail.run_id, market: detail.market, venue: detail.venue, session: detail.session,
    cutoff_at: detail.cutoff_at, stored_at: detail.stored_at, policy_version: detail.policy_version,
    board_counts: Object.fromEntries(Object.entries(detail.boards).map(([name, rows]) => [
      name, rows === null ? null : rows.length,
    ])),
  };
}

function pageWith(counts: Record<string, unknown>) {
  return {
    runs: [{ ...summaryOf(detailFor('kr')), board_counts: {
      buy: 2, sell: 1, cash_raising: null, futures_close: null, futures_short: null, ...counts,
    } }],
    next_offset: null,
  };
}

function event<T>(path: string) {
  return { url: new URL(path, href) } as T;
}

beforeEach(() => {
  for (const [name, value] of Object.entries(testEnv)) vi.stubEnv(name, value);
});
afterEach(cleanup);

describe('contract: non-applicable boards', () => {
  it('parses the kr run page shape from the AT contract example', () => {
    const page = runPage.parse({ runs: [{
      run_id: '44444444-4444-4444-8444-444444444444', market: 'kr', venue: 'KRX', session: 'regular',
      cutoff_at: '2026-11-30T05:00:00Z', stored_at: '2026-11-30T05:01:00Z', policy_version: 'synthetic-v4',
      board_counts: { buy: 200, sell: 33, cash_raising: null, futures_close: null, futures_short: null },
    }], next_offset: null });
    expect(page.runs[0].board_counts).toEqual({
      buy: 200, sell: 33, cash_raising: null, futures_close: null, futures_short: null,
    });
  });

  it.each(markets)('parses %s run pages with null and integer board counts', (market) => {
    const detail = detailFor(market);
    const page = runPage.parse({ runs: [summaryOf(detail)], next_offset: null });
    expect(page.runs[0].board_counts).toEqual(summaryOf(detail).board_counts);
    expect(page.runs[0].board_counts.buy).toBe(2);
    expect(page.runs[0].board_counts.futures_short).toBeNull();
  });

  it.each(markets)('parses %s run details with null boards and board states', (market) => {
    const detail = runDetail.parse(detailFor(market));
    expect(detail.boards.buy).toHaveLength(2);
    expect(detail.boards.sell).toHaveLength(1);
    expect(detail.boards.futures_short).toBeNull();
    expect(detail.boards.cash_raising).toEqual(shapes[market].cash_raising);
    expect(detail.board_states?.futures_short).toEqual({
      state: 'not_applicable', reason: 'synthetic_board_not_applicable',
    });
  });

  it('accepts runs stored before policy v4, with board_states null or absent', () => {
    const withoutStates: Partial<ReturnType<typeof detailFor>> = detailFor('kr');
    delete withoutStates.board_states;
    expect(runDetail.parse(withoutStates).board_states).toBeUndefined();
    expect(runDetail.parse({ ...detailFor('kr'), board_states: null }).board_states).toBeNull();
  });

  it('still rejects non-null values of the wrong type', () => {
    const detail = detailFor('kr');
    expect(runDetail.safeParse({ ...detail, boards: { ...detail.boards, cash_raising: {} } }).success).toBe(false);
    expect(runDetail.safeParse({ ...detail, boards: { ...detail.boards, cash_raising: 'none' } }).success).toBe(false);
    expect(runDetail.safeParse({ ...detail, boards: { ...detail.boards, buy: null } }).success).toBe(false);
    expect(runDetail.safeParse({ ...detail, boards: { ...detail.boards, sell: undefined } }).success).toBe(false);
    expect(runDetail.safeParse({
      ...detail, board_states: { ...detail.board_states, buy: { state: 'bogus', reason: null } },
    }).success).toBe(false);
    expect(runPage.safeParse(pageWith({ buy: '2' })).success).toBe(false);
    expect(runPage.safeParse(pageWith({ cash_raising: '0' })).success).toBe(false);
    expect(runPage.safeParse(pageWith({ cash_raising: 0.5 })).success).toBe(false);
    expect(runPage.safeParse(pageWith({ cash_raising: 0 })).success).toBe(true);
  });
});

describe('score board: non-applicable boards', () => {
  it('hides a null board from the tab bar while preserving its direct empty-state details', () => {
    const run = runDetail.parse(detailFor('kr'));
    render(ScoreBoard, { market: 'kr', runs: [], run, board: 'cash_raising' });
    expect(screen.getByText('해당 없음')).toBeTruthy();
    expect(screen.getByText('synthetic board not applicable')).toBeTruthy();
    expect(screen.queryByText('데이터 없음')).toBeNull();
    expect(screen.queryByRole('link', { name: 'cash raising' })).toBeNull();
  });

  it('keeps the existing empty state for a ranked board with zero rows', () => {
    const run = runDetail.parse(detailFor('upbit'));
    render(ScoreBoard, { market: 'upbit', runs: [], run, board: 'cash_raising' });
    expect(screen.getByText('데이터 없음')).toBeTruthy();
    expect(screen.queryByText('해당 없음')).toBeNull();
  });
});

describe('routes: non-applicable boards', () => {
  it('falls back to the applicable buy board when a null board is requested', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const detail = { ...detailFor('kr'), run_id: id };
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input);
      if (url.pathname === root) return Response.json({ runs: [summaryOf(detail)], next_offset: null });
      expect(url.pathname).toBe(root + '/' + id);
      return Response.json(detail);
    }));
    const data = await boardLoad(event<Parameters<typeof boardLoad>[0]>(`/?market=kr&run=${id}&board=cash_raising`));
    expect(data.board).toBe('buy');
    expect(data.run?.boards.cash_raising).toBeNull();
    render(ScoreBoard, data);
    expect(screen.getByRole('link', { name: '매수 후보' }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('link', { name: 'cash raising' })).toBeNull();
  });

  it('chooses the first applicable board when buy is marked not applicable', async () => {
    const id = '55555555-5555-4555-8555-555555555555';
    const base = detailFor('kr');
    const detail = {
      ...base,
      run_id: id,
      board_states: {
        ...base.board_states,
        buy: { state: 'not_applicable', reason: null },
      },
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input);
      return url.pathname === root
        ? Response.json({ runs: [summaryOf(detail)], next_offset: null })
        : Response.json(detail);
    }));
    const data = await boardLoad(event<Parameters<typeof boardLoad>[0]>(`/?market=kr&run=${id}&board=buy`));
    expect(data.board).toBe('sell');
    render(ScoreBoard, data);
    expect(screen.getByRole('link', { name: '매도 검토' }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('link', { name: '매수 후보' })).toBeNull();
  });

  it('renders an explicit empty state when every board is not applicable', async () => {
    const id = '66666666-6666-4666-8666-666666666666';
    const base = detailFor('kr');
    const unavailable = { state: 'not_applicable', reason: null };
    const detail = {
      ...base,
      run_id: id,
      board_states: {
        buy: unavailable, sell: unavailable, cash_raising: unavailable,
        futures_close: unavailable, futures_short: unavailable,
      },
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input);
      return url.pathname === root
        ? Response.json({ runs: [summaryOf(detail)], next_offset: null })
        : Response.json(detail);
    }));
    const data = await boardLoad(event<Parameters<typeof boardLoad>[0]>(`/?market=kr&run=${id}&board=buy`));
    expect(data.board).toBe('buy');
    render(ScoreBoard, data);
    expect(screen.getByText('이 회차에 적용되는 후보 보드가 없습니다.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '매수 후보' })).toBeNull();
    expect(screen.queryByRole('link', { name: '매도 검토' })).toBeNull();
  });

  it('answers a symbol request for a null board with 404 and still serves a populated board', async () => {
    const id = '33333333-3333-4333-8333-333333333333';
    const detail = {
      ...detailFor('binance'), run_id: id, symbol: '123456',
      level_plan: null, level_plan_reason: 'no_plan_proven_at_cutoff',
    };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(detail)));
    await expect(symbolLoad(event<Parameters<typeof symbolLoad>[0]>(
      `/symbol?market=binance&run=${id}&symbol=123456&board=cash_raising`,
    ))).rejects.toMatchObject({ status: 404 });
    const data = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(
      `/symbol?market=binance&run=${id}&symbol=123456&board=futures_close`,
    ));
    expect(data.row.symbol).toBe('123456');
  });
});
