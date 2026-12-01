<script lang="ts">
  import { resolve } from '$app/paths';
  import { goto } from '$app/navigation';
  import type { BoardState, Run, RunSummary } from '$lib/contract';
  import { markets, type Market } from '$lib/markets';
  import { ageLabel, compareCandidates, dateLabel, isExcluded, label, marketLabels, type Sort, unknown } from '$lib/display';
  import { boardURL } from '$lib/navigation';
  import Candidate from './Candidate.svelte';
  import NoData from './NoData.svelte';
  import Time from './Time.svelte';

  let { market, selected, runs, run, board }: {
    market: Market; selected?: string; runs: RunSummary[]; run?: Run; board: string;
  } = $props();

  let filter = $state('');
  let sort = $state<Sort>('rank');
  let pageSize = $state(20);
  const boardRows = $derived(run?.boards[board]);
  const notApplicable = $derived(boardRows === null);
  const rows = $derived(boardRows ?? []);
  const states: Partial<Record<string, BoardState>> = $derived(run?.board_states ?? {});
  const notApplicableReason = $derived(states[board]?.reason);
  const applicableBoards = $derived(run ? Object.keys(run.boards).filter((name) =>
    run.boards[name] !== null && states[name]?.state !== 'not_applicable') : []);
  const visible = $derived(rows
    .filter((row) => `${row.name ?? ''} ${row.symbol}`.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
    .sort((a, b) => compareCandidates(a, b, board, sort)));
  const ranked = $derived(visible.filter((row) => !isExcluded(row)));
  const excluded = $derived(visible.filter(isExcluded));
  const displayed = $derived([...ranked, ...excluded].slice(0, pageSize));
  const displayedRanked = $derived(displayed.filter((row) => !isExcluded(row)));
  const displayedExcluded = $derived(displayed.filter(isExcluded));

  function selectRun(event: SubmitEvent) {
    event.preventDefault();
    const selection = new FormData(event.currentTarget as HTMLFormElement).get('run');
    void goto(resolve(boardURL(market, typeof selection === 'string' ? selection : undefined, board)));
  }
</script>

{#if run}
  <p class="run-headline">{marketLabels[market]} · {label(run.session)} · 후보 컷오프 {dateLabel(run.cutoff_at)} · {run.price_basis_at ? `가격 기준 ${dateLabel(run.price_basis_at)}` : '가격 기준 미제공'} · {ageLabel(run.cutoff_at)}</p>
{/if}
<h1>후보 점수표</h1>
<p class="muted">어떤 종목부터 살펴볼지 정하는 화면</p>
<nav class="switch markets" aria-label="시장">
  {#each markets as name (name)}
    <a href={resolve(boardURL(name))} aria-current={name === market ? 'page' : undefined}>{marketLabels[name]}</a>
  {/each}
</nav>
<form class="run-picker" action={resolve("/")} method="get" onsubmit={selectRun}>
  <input type="hidden" name="market" value={market} />
  <input type="hidden" name="board" value={board} />
  <label class="sr-only" for="run">회차</label>
  <select id="run" name="run" value={selected ?? ''}>
    <option value="">{runs[0] ? `저장된 최신 회차 · ${label(runs[0].session)} · ${dateLabel(runs[0].cutoff_at)}` : '저장된 최신 회차 없음'}</option>
    {#each runs as item (item.run_id)}
      <option value={item.run_id}>{label(item.session)} · {dateLabel(item.cutoff_at)}</option>
    {/each}
  </select>
  <button>회차 선택</button>
</form>
{#if run}
  <dl class="run-context">
    <div><dt>컷오프</dt><dd><Time value={run.cutoff_at} /></dd></div>
    <div><dt>가격 기준</dt><dd>{run.price_basis_at ? dateLabel(run.price_basis_at) : '가격 기준 미제공'}</dd></div>
    <div><dt>거래소</dt><dd>{run.venue} · {label(run.session)}</dd></div>
    <div><dt>정책</dt><dd>{run.policy_version}</dd></div>
  </dl>
  <nav class="switch boards" aria-label="후보 보드">
    {#each applicableBoards as name (name)}
      <a class:sell-switch={name === 'sell'} href={resolve(boardURL(market, selected, name))}
        aria-current={name === board ? 'page' : undefined}>{label(name)}</a>
    {/each}
  </nav>
  {#if rows.length}
    <div class="board-tools">
      <label class="sr-only" for="filter">심볼 검색</label>
      <input type="search" id="filter" placeholder="종목명 또는 코드 검색" value={filter}
        oninput={(event) => { filter = event.currentTarget.value; pageSize = 20; }} />
      <label class="sr-only" for="sort">정렬</label>
      <select id="sort" bind:value={sort}>
        <option value="rank">순위순</option>
        <option value="score">점수순</option>
        <option value="readiness">준비율순</option>
      </select>
    </div>
  {/if}
  <section class="board-section" aria-label={label(board)}>
    {#if !applicableBoards.length}
      <NoData title="해당 없음" reason="이 회차에 적용되는 후보 보드가 없습니다." />
    {:else if notApplicable}
      <NoData title="해당 없음" reason={notApplicableReason ? label(notApplicableReason) : '사유가 저장되지 않았습니다.'} />
    {:else}
      {#if displayedRanked.length}
        <div class="panel candidate-panel">
          <div class="candidate-head" aria-hidden="true"><span>순위</span><span>종목</span><span>점수</span><span>준비율</span></div>
          <ul>{#each displayedRanked as row (row.symbol)}<Candidate {run} {board} {row} />{/each}</ul>
        </div>
      {/if}
      {#if displayedExcluded.length}
        <h2>순위 제외</h2>
        <div class="panel candidate-panel">
          <ul>{#each displayedExcluded as row (row.symbol)}<Candidate {run} {board} {row} />{/each}</ul>
        </div>
      {/if}
      {#if visible.length > pageSize}
        <button class="load-more" onclick={() => pageSize += 20}>더 보기</button>
      {/if}
      {#if !rows.length}
        <NoData reason={states[board]?.reason ? label(states[board]!.reason!) : '선택한 회차에 이 보드의 후보 데이터가 저장되지 않았습니다.'} />
      {:else if !visible.length}
        <div class="empty" role="status"><strong>검색 결과 없음</strong><p>검색어와 일치하는 종목명 또는 코드가 없습니다.</p></div>
      {/if}
    {/if}
  </section>
  <div class="legend" aria-label="상태 범례">
    <span class="flag buy">매수</span><span class="flag sell">매도</span>
    <span class="flag stale">오래됨</span><span class="flag thin">근거 부족</span>
    <span class="flag required">필수 요인 누락</span><span class="flag unknown">{unknown}</span>
  </div>
  <p class="muted">준비율은 점수에 쓸 수 있었던 입력의 비율입니다.</p>
{:else}
  <NoData reason="선택한 시장에 저장된 점수 회차가 없습니다." />
{/if}
