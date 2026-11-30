<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Row, Run } from '$lib/contract';
  import { label, readiness, requiredPrefix, score, scoreReason, unknown } from '$lib/display';
  import { symbolURL } from '$lib/navigation';
  import Metric from './Metric.svelte';
  import Quality from './Quality.svelte';

  let { row, run, board }: { row: Row; run: Run; board: string } = $props();
  const reason = $derived(row.exclusion_reason || scoreReason(row));
  const evidence = $derived(Object.entries(row.factors)
    .find(([, factor]) => factor.observation !== null && factor.percentile !== null)?.[0]);
</script>

<li class="candidate-item">
  <a class="candidate" href={resolve(symbolURL(run.market, run.run_id, row.symbol, board))}>
    <span class="candidate-rank"><span class="sr-only">순위 </span><Metric value={row.rank} /></span>
    <span class="candidate-symbol"><strong>{row.symbol}</strong><span aria-hidden="true">›</span></span>
    <span class="candidate-score"><span class="sr-only">점수 </span><Metric value={score(row, board)} /></span>
    <span class="candidate-readiness"><span class="sr-only">준비율 </span><Metric value={readiness(row)} /></span>
    {#if reason}<small class="candidate-reason">{label(reason.startsWith(requiredPrefix) ? reason.slice(requiredPrefix.length) : reason)}</small>
    {:else if evidence}<small class="candidate-reason">근거 · {label(evidence)}</small>{/if}
    <span class="candidate-flags"><Quality {row} /></span>
  </a>
  <details class="candidate-preview">
    <summary aria-label={`${row.symbol} 요인 미리 보기`}>요인 미리 보기</summary>
    {#if Object.keys(row.factors).length}
      <dl class="factor-meta">
        {#each Object.entries(row.factors) as [name, factor] (name)}
          <div><dt>{label(name)}</dt><dd>{factor.observation?.value ?? (factor.reason ? label(factor.reason) : unknown)}</dd></div>
        {/each}
      </dl>
    {:else}
      <p>저장된 요인 데이터가 없습니다.</p>
    {/if}
  </details>
</li>
