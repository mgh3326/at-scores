<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head><title>오류 · AT Scores</title></svelte:head>
{#if page.status === 404}
  <h1>페이지를 찾을 수 없습니다</h1>
{:else}
  <h1>점수 데이터를 불러올 수 없습니다</h1>
  <p>페이지를 새로고침해 주세요.</p>
{/if}
