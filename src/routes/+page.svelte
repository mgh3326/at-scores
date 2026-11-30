<script lang="ts">
  import ScoreBoard from '$lib/components/ScoreBoard.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<svelte:head><title>후보 점수표 · AT Scores</title></svelte:head>
{#key [data.market, data.run?.run_id, data.selected, data.board].join(':')}
  <ScoreBoard {...data} />
{/key}
