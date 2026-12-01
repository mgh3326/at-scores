<script lang="ts">
  import { unknown } from '$lib/display';
  import { numeric } from '$lib/display';
  let { value, mode = 'compact' }: {
    value?: string | number | null;
    mode?: 'compact' | 'score' | 'percent' | 'raw';
  } = $props();

  const numberFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 });
  const scoreFormat = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const percentFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

  function formatted(value: string | number) {
    const raw = String(value);
    if (mode === 'raw') return raw;
    if (mode === 'compact' && raw.includes('/')) return raw;
    const amount = numeric(value);
    if (amount === null) return raw;
    if (mode === 'score') return `${scoreFormat.format(amount * 100)}점`;
    if (mode === 'percent') return `${percentFormat.format(amount * 100)}%`;
    return numberFormat.format(amount);
  }
</script>
{#if value != null}<span title={mode === 'score' ? undefined : String(value)}>{formatted(value)}</span>{:else}<span class="flag unknown">{unknown}</span>{/if}
