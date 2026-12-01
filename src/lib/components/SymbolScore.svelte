<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Row, SymbolDetail } from '$lib/contract';
  import { label, marketLabels, nonPriceFactors, priceFactors, requiredPrefix, score, scoreReason, unknown } from '$lib/display';
  import { boardURL } from '$lib/navigation';
  import Metric from './Metric.svelte';
  import NoData from './NoData.svelte';
  import Quality from './Quality.svelte';
  import Time from './Time.svelte';

  let { detail, board, row }: { detail: SymbolDetail; board: string; row: Row } = $props();
  const plan = $derived(detail.level_plan);
  const required = $derived(scoreReason(row).startsWith(requiredPrefix) ? scoreReason(row).slice(requiredPrefix.length) : null);
</script>

<a class="back" href={resolve(boardURL(detail.market, detail.run_id, board))}>‹ 점수표</a>
<h1>{detail.name ?? detail.symbol}</h1>
{#if detail.name}<p class="symbol-code">{detail.symbol}</p>{/if}
<p class="muted">{marketLabels[detail.market]} · {detail.venue} · {label(board)} · <Time value={detail.cutoff_at} /></p>
<section class="panel summary" aria-label="후보 요약">
  <div>
    <span class={`flag ${board === 'sell' ? 'sell' : 'buy'}`}>{label(board)} · 순위 <Metric value={row.rank} /></span>
    <p class="muted">준비율 <Metric value={row.data_readiness} mode="percent" /></p>
    <Quality {row} />
  </div>
  <div class="summary-score"><small>{board === 'sell' ? '감축 근거' : '저장 점수'}</small><Metric value={score(row, board)} mode="raw" /></div>
  {#if row.exclusion_reason || scoreReason(row)}<p class="summary-reason">{label(row.exclusion_reason || scoreReason(row))}</p>{/if}
  {#if board === 'sell'}
    <dl class="holdings">
      <div><dt>보유 스냅샷</dt><dd><Time value={row.holdings_oldest_observed_at} /></dd></div>
      {#if row.holdings_snapshot_state}<div><dt>스냅샷 상태</dt><dd>{label(row.holdings_snapshot_state)}</dd></div>{/if}
    </dl>
  {/if}
</section>
<section>
  <h2>왜 이 점수인가</h2>
  {#if Object.keys(row.factors).length}
    <ul class="panel factors">
      {#each Object.entries(row.factors) as [name, factor] (name)}
        <li>
          <div class="factor-top">
            <div><h3>{label(name)}</h3>
              {#if priceFactors.has(name)}<small>가격 요인</small>{:else if nonPriceFactors.has(name)}<small>비가격 요인</small>{/if}
            </div>
            <strong><Metric value={factor.observation?.value} /></strong>
          </div>
          <p class="factor-usage">요인 상태 · {factor.usage ? label(factor.usage) : unknown}</p>
          <dl class="factor-meta">
            <div><dt>백분위</dt><dd><Metric value={factor.percentile} /></dd></div>
            {#if factor.observation}
              <div><dt>자료 시각</dt><dd><Time value={factor.observation.event_at} /></dd></div>
              <div><dt>최초 수신</dt><dd><Time value={factor.observation.first_observed_at} /></dd></div>
              <div><dt>출처</dt><dd>{factor.observation.source}</dd></div>
            {/if}
          </dl>
          {#if factor.reason}<p class="muted">요인 사유 · {label(factor.reason)}</p>{/if}
          {#if factor.usage_reason}<p class="muted">상태 사유 · {label(factor.usage_reason)}</p>{/if}
          {#if name === required}<span class="flag required">필수 요인 누락</span>{/if}
          {#if factor.reason === 'stale'}<span class="flag stale">오래된 데이터</span>{/if}
          {#if factor.reason === 'insufficient_coverage'}<span class="flag thin">근거 부족</span>{/if}
        </li>
      {/each}
    </ul>
  {:else}
    <NoData reason="선택한 후보에 저장된 요인이 없습니다." />
  {/if}
  <p class="muted readiness-note">준비율은 사용 가능한 요인 수를 적용 대상 요인과 확인 대기 뉴스의 합으로 나눈 값입니다. 확인 대기 뉴스 <Metric value={row.pending_news} />{row.pending_news != null ? '건' : ''}</p>
</section>
<section>
  <h2>가격 계획</h2>
  {#if plan}
    <div class="panel plan">
      <dl>
        <div><dt>매수 구간</dt><dd>
          {#if plan.buy_limit_price || plan.buy_max_price}
            {#if plan.buy_limit_price}<Metric value={plan.buy_limit_price} />{/if}
            {#if plan.buy_limit_price && plan.buy_max_price}<span>–</span>{/if}
            {#if plan.buy_max_price}<Metric value={plan.buy_max_price} />{/if}
          {:else}<Metric value={null} />{/if}
        </dd></div>
        <div><dt>매도 목표</dt><dd><Metric value={plan.sell_target_price} /></dd></div>
        <div><dt>손절 기준</dt><dd><Metric value={plan.stop_price} /></dd></div>
        <div><dt>만기</dt><dd><Time value={plan.valid_until} /></dd></div>
        {#if plan.invalidation_price}<div><dt>무효화 가격</dt><dd>{plan.invalidation_price}</dd></div>{/if}
      </dl>
      <p class="muted">{label(plan.state)} · {plan.quote_currency}{plan.mock_only ? ' · 모의 전용' : ''}{plan.reason_code ? ` · ${label(plan.reason_code)}` : ''}</p>
      {#if plan.reason_detail}<p class="muted">{plan.reason_detail}</p>{/if}
    </div>
  {:else}
    <div class="empty"><strong>저장된 가격 계획 없음</strong>
      {#if detail.level_plan_reason === 'source_unavailable'}<p>가격 계획 출처를 확인할 수 없습니다.</p>{/if}
      {#if detail.level_plan_reason === 'plan_product_unsupported'}<p>이 시장의 가격 계획은 지원되지 않습니다.</p>{/if}
    </div>
  {/if}
</section>
