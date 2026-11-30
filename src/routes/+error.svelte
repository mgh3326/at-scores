<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head><title>오류 · AT Scores</title></svelte:head>
{#if page.status === 404}
  <h1>페이지를 찾을 수 없습니다</h1>
{:else if page.status === 504}
  <h1>점수 회차 응답 시간이 초과되었습니다</h1>
  <p>잠시 후 다시 시도해 주세요.</p>
{:else}
  <h1>점수 데이터를 불러올 수 없습니다</h1>
  <p>페이지를 새로고침해 주세요.</p>
{/if}
