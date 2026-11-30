<script lang="ts">
  import { dateLabel } from '$lib/display';
  import Metric from './Metric.svelte';
  let { value }: { value?: string | null } = $props();
</script>
{#if value}<time datetime={value}>{dateLabel(value)}</time>{:else}<Metric />{/if}
