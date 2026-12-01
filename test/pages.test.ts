// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ScoreBoard from '../src/lib/components/ScoreBoard.svelte';
import SymbolScore from '../src/lib/components/SymbolScore.svelte';
import Metric from '../src/lib/components/Metric.svelte';
import { runDetail } from '../src/lib/contract';
import { ageLabel, dateLabel } from '../src/lib/display';
import { readRun } from '../src/lib/server/scores';
import { load as boardLoad } from '../src/routes/+page.server';
import { load as symbolLoad } from '../src/routes/symbol/+page.server';
import { testEnv } from './config';
import fixture from './run.json';
import runPage from './run_page.json';
import symbol from './symbol.json';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const root = '/trading/api/candidate-scoring/runs';
const id = fixture.run_id;
const href = 'https://scores.example.invalid';

function event<T>(path: string) {
  return { url: new URL(path, href) } as T;
}

beforeEach(() => {
  for (const [name, value] of Object.entries(testEnv)) vi.stubEnv(name, value);
});
afterEach(cleanup);

it('formats large decimals compactly and keeps their stored value in the title', () => {
  render(Metric, { value: '1234567.123456789' });
  const metric = screen.getByTitle('1234567.123456789');
  expect(metric.textContent).toBe('1,234,567.12345679');
});

it('loads the latest run on the server and caches immutable details by ID', async () => {
  const fetch = vi.fn(async (input: string, options: RequestInit) => {
    const url = new URL(input);
    expect(url.origin).toBe(testEnv.AUTO_TRADER_URL);
    expect(options.headers).toMatchObject({ 'X-Candidate-Scoring-Read-Token': testEnv.AUTO_TRADER_READ_TOKEN });
    expect(options).toMatchObject({ cache: 'no-store', redirect: 'error', method: 'GET' });
    if (url.pathname === root) {
      expect(url.searchParams.get('market')).toBe('kr');
      return Response.json(runPage);
    }
    expect(url.pathname).toBe(root + '/' + id);
    return Response.json(fixture);
  });
  vi.stubGlobal('fetch', fetch);
  const data = await boardLoad(event<Parameters<typeof boardLoad>[0]>('/'));
  const { container } = render(ScoreBoard, data);
  expect(screen.getByRole('heading', { name: '후보 점수표' })).toBeTruthy();
  expect(screen.getByText(/국내 · 정규장 · 후보 컷오프/)).toBeTruthy();
  expect(screen.getAllByText(/가격 기준 미제공/)).toHaveLength(2);
  expect(screen.getByRole('option', { name: /저장된 최신 회차 · 정규장/ })).toBeTruthy();
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '회차' }).value).toBe('');
  expect(screen.getByRole('link', { name: '바이낸스' }).getAttribute('href')).toBe('/?market=binance');
  const buy = within(screen.getByRole('region', { name: '매수 후보' }));
  expect(buy.getAllByText('80%')).toHaveLength(2);
  expect(buy.getByRole('link', { name: /123456/ }).getAttribute('href')).toContain('board=buy');
  expect(container.innerHTML).not.toContain(testEnv.AUTO_TRADER_READ_TOKEN);
  await expect(readRun(id, 'us')).rejects.toMatchObject({ status: 404 });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('shows a provided price basis time and computes run age from the cutoff', () => {
  const run = runDetail.parse({ ...fixture, price_basis_at: '2026-11-30T05:02:00Z' });
  const { container } = render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'buy' });
  expect(container.querySelector('.run-headline')?.textContent).toContain(`가격 기준 ${dateLabel(run.price_basis_at!)}`);
  expect(ageLabel('2026-12-01T00:00:00Z', Date.parse('2026-12-01T00:47:00Z'))).toBe('47분 전');
  expect(ageLabel('not-a-date', Date.now())).toBe('나이 미확인');
});

it('exposes a specific timeout error and uses the modestly raised fetch deadline', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const fetch = vi.fn(async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); });
  vi.stubGlobal('fetch', fetch);
  await expect(boardLoad(event<Parameters<typeof boardLoad>[0]>('/')))
    .rejects.toMatchObject({ status: 504, body: { message: '점수 회차 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.' } });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(timeout).toHaveBeenCalledWith(12_000);
  timeout.mockRestore();
});

it.each([401, 403, 404])('keeps run-list HTTP %s as an application 502', async (status) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
  await expect(boardLoad(event<Parameters<typeof boardLoad>[0]>('/'))).rejects.toMatchObject({ status: 502 });
});

it('sorts and filters candidates and previews factors in the browser', async () => {
  const run = runDetail.parse({ ...fixture, boards: { ...fixture.boards, buy: [
    { ...fixture.boards.buy[0], rank: 1, buy_strength: '1/3' },
    { ...fixture.boards.buy[1], rank: 2, buy_strength: '2/3' },
  ] } });
  render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'buy' });
  const buy = within(screen.getByRole('region', { name: '매수 후보' }));
  expect(buy.getAllByRole('link')[0].textContent).toContain('123456');
  await fireEvent.change(screen.getByRole('combobox', { name: '정렬' }), { target: { value: 'score' } });
  expect(buy.getAllByRole('link')[0].textContent).toContain('654321');
  expect(buy.getByLabelText('123456 요인 미리 보기').closest('details')).toBeTruthy();
  await fireEvent.input(screen.getByRole('searchbox'), { target: { value: '1234' } });
  expect(buy.getAllByRole('link')).toHaveLength(1);
  await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'no match' } });
  expect(buy.getByRole('status').textContent).toContain('검색 결과 없음');
});

it('shows named candidates with percentage scores and searches names across the loaded board', async () => {
  const candidates = Array.from({ length: 25 }, (_, index) => ({
    ...fixture.boards.buy[0],
    symbol: String(100000 + index),
    name: index === 0 ? 'KB금융' : `종목${index}`,
    rank: index + 1,
    buy_strength: '754/1000',
    data_readiness: '0.7',
    factors: { momentum: { ...fixture.boards.buy[0].factors.momentum, usage: 'used', usage_reason: null } },
  }));
  const run = runDetail.parse({ ...fixture, boards: { ...fixture.boards, buy: candidates } });
  render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'buy' });
  const board = within(screen.getByRole('region', { name: '매수 후보' }));
  expect(board.getByText('KB금융')).toBeTruthy();
  expect(board.getAllByText('75.4점')).toHaveLength(20);
  expect(board.getAllByTitle('754/1000')).toHaveLength(20);
  expect(board.getAllByText('70%')).toHaveLength(20);
  expect(board.getAllByRole('link')).toHaveLength(20);
  await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'KB금융' } });
  expect(board.getAllByRole('link')).toHaveLength(1);
  expect(board.getAllByRole('link')[0].textContent).toContain('100000');
  await fireEvent.input(screen.getByRole('searchbox'), { target: { value: '' } });
  await fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
  expect(board.getAllByRole('link')).toHaveLength(25);
});

it('uses funding_priority and short_strength for board values, sorting, and detail', async () => {
  const fundingRows = [
    { ...fixture.boards.buy[0], symbol: 'FUND1', rank: 1, buy_strength: null, funding_priority: '1234567.123456789' },
    { ...fixture.boards.buy[0], symbol: 'FUND2', rank: 2, buy_strength: null, funding_priority: '2345678.123456789' },
  ];
  const shortRows = [
    { ...fixture.boards.buy[0], symbol: 'SHORT1', rank: 1, buy_strength: null, short_strength: '1/2' },
    { ...fixture.boards.buy[0], symbol: 'SHORT2', rank: 2, buy_strength: null, short_strength: '3/4' },
  ];
  const run = runDetail.parse({ ...fixture, boards: {
    ...fixture.boards, cash_raising: fundingRows, futures_short: shortRows,
  } });

  render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'cash_raising' });
  const fundingBoard = within(screen.getByRole('region', { name: 'cash raising' }));
  await fireEvent.change(screen.getByRole('combobox', { name: '정렬' }), { target: { value: 'score' } });
  expect(fundingBoard.getAllByRole('link')[0].textContent).toContain('FUND2');
  expect(fundingBoard.getByTitle('2345678.123456789').textContent).toBe('2,345,678.12345679');
  cleanup();

  render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'futures_short' });
  const shortBoard = within(screen.getByRole('region', { name: 'futures short' }));
  await fireEvent.change(screen.getByRole('combobox', { name: '정렬' }), { target: { value: 'score' } });
  expect(shortBoard.getAllByRole('link')[0].textContent).toContain('SHORT2');
  expect(shortBoard.getByText('75.0점')).toBeTruthy();

  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...symbol, symbol: 'FUND1', boards: { ...symbol.boards, cash_raising: [fundingRows[0]] },
  })));
  const detail = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(`/symbol?market=kr&run=${id}&symbol=FUND1&board=cash_raising`));
  cleanup();
  render(SymbolScore, detail);
  expect(screen.getByText('1234567.123456789')).toBeTruthy();
});

it('keeps the exclusion heading with its rows on the current page', async () => {
  const ranked = Array.from({ length: 20 }, (_, index) => ({ ...fixture.boards.buy[0], symbol: `R${index}`, rank: index + 1 }));
  const excluded = { ...fixture.boards.buy[0], symbol: 'EXCLUDED', rank: null, exclusion_reason: 'market_risk' };
  const run = runDetail.parse({ ...fixture, boards: { ...fixture.boards, buy: [...ranked, excluded] } });
  render(ScoreBoard, { market: 'kr', runs: [run], run, board: 'buy' });
  expect(screen.queryByRole('heading', { name: '순위 제외' })).toBeNull();
  await fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
  expect(screen.getByRole('heading', { name: '순위 제외' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /EXCLUDED/ })).toBeTruthy();
});

it('distinguishes unknown, stale, missing-required, excluded and empty states', () => {
  const run = runDetail.parse({ ...fixture, boards: {
    buy: [],
    sell: [{ ...fixture.boards.sell[0], holdings_snapshot_stale: true, exclusion_reason: 'market_risk',
      score_unavailable_reason: 'required_factor_missing:flow' }],
    cash: [],
  } });
  render(ScoreBoard, { market: 'kr', selected: id, runs: [run], run, board: 'sell' });
  expect(screen.getByRole('link', { name: 'cash' }).getAttribute('href')).toContain(`run=${id}&board=cash`);
  const sell = within(screen.getByRole('region', { name: '매도 검토' }));
  expect(sell.getAllByText('미확인')).toHaveLength(3);
  expect(sell.getByText('오래됨')).toBeTruthy();
  expect(sell.getByText('필수 요인 누락').classList.contains('required')).toBe(true);
  expect(sell.getByText('시장 위험')).toBeTruthy();
  cleanup();
  render(ScoreBoard, { market: 'kr', selected: id, runs: [run], run, board: 'cash' });
  expect(screen.getByText('데이터 없음')).toBeTruthy();
  expect(screen.queryByText('조건 충족 후보 없음')).toBeNull();
});

it('renders factor details and the stored cutoff level plan', async () => {
  const fetch = vi.fn(async (url: string) => {
    expect(url).toBe(testEnv.AUTO_TRADER_URL + root + '/' + id + '/symbols/123456');
    return Response.json(symbol);
  });
  vi.stubGlobal('fetch', fetch);
  const data = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(`/symbol?market=kr&run=${id}&symbol=123456&board=buy`));
  render(SymbolScore, data);
  expect(screen.getByRole('heading', { name: '123456' })).toBeTruthy();
  expect(screen.getByTitle('0.010000000000000001')).toBeTruthy();
  expect(screen.getByTitle('1/3').textContent).toBe('0.33333333');
  expect(screen.getByText('최초 수신')).toBeTruthy();
  expect(screen.getByText(/요인 사유 · 데이터 누락/)).toBeTruthy();
  expect(screen.getByRole('heading', { name: '가격 계획' })).toBeTruthy();
  expect(screen.getByText(/가격 봉 누락/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('shows factor usage and its reason, plus a known display name, on the symbol detail', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...symbol,
    name: 'KB금융',
    boards: { ...symbol.boards, buy: [{
      ...fixture.boards.buy[0],
      name: 'KB금융',
      buy_strength: '754/1000',
      data_readiness: '0.7',
      factors: {
        momentum: { ...fixture.boards.buy[0].factors.momentum, usage: 'used', usage_reason: null },
        flow: { ...fixture.boards.buy[0].factors.flow, usage: 'present_but_stale', usage_reason: 'not_recorded' },
        news: { observation: null, percentile: null, reason: 'missing_data', usage: 'missing', usage_reason: null },
        legacy: { observation: null, percentile: null, reason: 'missing_data', usage: null, usage_reason: 'not_recorded' },
      },
    }] },
  })));
  const data = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(`/symbol?market=kr&run=${id}&symbol=123456&board=buy`));
  render(SymbolScore, data);
  expect(screen.getByRole('heading', { name: 'KB금융' })).toBeTruthy();
  expect(screen.getByText('123456')).toBeTruthy();
  expect(screen.getByText('754/1000')).toBeTruthy();
  expect(screen.getByText(/요인 상태 · 사용됨/)).toBeTruthy();
  expect(screen.getByText(/요인 상태 · 오래된 값 있음/)).toBeTruthy();
  expect(screen.getByText(/요인 상태 · 데이터 누락/)).toBeTruthy();
  expect(screen.getAllByText('상태 사유 · 기록 없음')).toHaveLength(2);
  expect(screen.getAllByText('요인 사유 · 데이터 누락')).toHaveLength(3);
  expect(screen.getByText(/요인 상태 · 미확인/)).toBeTruthy();
});

it('formats each buy range bound separately', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...symbol,
    level_plan: { ...symbol.level_plan, buy_limit_price: '1234567.123456789', buy_max_price: '2345678.123456789' },
  })));
  const data = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(`/symbol?market=kr&run=${id}&symbol=123456&board=buy`));
  render(SymbolScore, data);
  expect(screen.getByTitle('1234567.123456789').textContent).toBe('1,234,567.12345679');
  expect(screen.getByTitle('2345678.123456789').textContent).toBe('2,345,678.12345679');
});

it.each([
  ['no_positions', '보유 없음'],
  ['position_snapshot_unavailable', '포지션 스냅숏 미수신'],
])('explains an empty futures_close board when its state is %s', (reason, expected) => {
  const run = runDetail.parse({
    ...fixture,
    market: 'binance',
    boards: { ...fixture.boards, futures_close: [], futures_short: null, cash_raising: null },
    board_states: {
      buy: { state: 'ranked', reason: null, ranked_buy_candidates: 2 },
      sell: { state: 'empty', reason: null, ranked_buy_candidates: null },
      cash_raising: { state: 'not_applicable', reason: null, ranked_buy_candidates: null },
      futures_close: { state: 'empty', reason, ranked_buy_candidates: null },
      futures_short: { state: 'not_applicable', reason: null, ranked_buy_candidates: null },
    },
  });
  render(ScoreBoard, { market: 'binance', runs: [run], run, board: 'futures_close' });
  expect(screen.getByText(expected)).toBeTruthy();
});

it('shows stale sell holdings and an absent plan', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...symbol, level_plan: null, level_plan_reason: 'no_plan_proven_at_cutoff',
    boards: { ...symbol.boards, sell: [{
      ...fixture.boards.sell[0],
      holdings_oldest_observed_at: '2026-11-25T01:00:00Z',
      holdings_snapshot_stale: true,
    }] },
  })));
  const data = await symbolLoad(event<Parameters<typeof symbolLoad>[0]>(`/symbol?market=kr&run=${id}&symbol=123456&board=sell`));
  render(SymbolScore, data);
  const summary = within(screen.getByRole('region', { name: '후보 요약' }));
  expect(summary.getByText('감축 근거')).toBeTruthy();
  expect(summary.getByText('보유 스냅샷')).toBeTruthy();
  expect(summary.getByText('오래됨')).toBeTruthy();
  expect(screen.getByText('저장된 가격 계획 없음')).toBeTruthy();
  expect(screen.getByRole('link', { name: /점수표/ }).getAttribute('href')).toContain('board=sell');
});
