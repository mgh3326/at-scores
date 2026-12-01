// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ScoreBoard from '../src/lib/components/ScoreBoard.svelte';
import SymbolScore from '../src/lib/components/SymbolScore.svelte';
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
  expect(screen.getByText('0.010000000000000001')).toBeTruthy();
  expect(screen.getByText('1/3')).toBeTruthy();
  expect(screen.getByText('최초 수신')).toBeTruthy();
  expect(screen.getByText('데이터 누락')).toBeTruthy();
  expect(screen.getByRole('heading', { name: '가격 계획' })).toBeTruthy();
  expect(screen.getByText(/가격 봉 누락/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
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
