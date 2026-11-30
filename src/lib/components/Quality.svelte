<script lang="ts">
  import type { Row } from '$lib/contract';
  import { requiredPrefix, scoreReason } from '$lib/display';
  let { row }: { row: Row } = $props();
  const reasons = $derived(Object.values(row.factors).map(({ reason }) => reason));
  const reason = $derived(scoreReason(row));
</script>
{#if row.holdings_snapshot_stale || reasons.includes('stale')}<span class="flag stale">오래됨</span>{/if}
{#if reason.startsWith(requiredPrefix)}<span class="flag required">필수 요인 누락</span>{/if}
{#if ['below_minimum_readiness', 'no_comparable_factors'].includes(reason) || reasons.includes('insufficient_coverage')}
  <span class="flag thin">근거 부족</span>
{/if}
