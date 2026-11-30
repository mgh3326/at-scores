<script lang="ts">
  import SymbolScore from '$lib/components/SymbolScore.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.detail.symbol} · AT Scores</title></svelte:head>
<SymbolScore {...data} />
