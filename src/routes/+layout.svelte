<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import '../app.css';

  let { children } = $props();
  const tabs = [
    { url: '/', label: '점수표', pending: false },
    { url: '/watch', label: '감시', pending: true },
    { url: '/retro', label: '회고', pending: true },
  ] as const;
</script>

<header><a href={resolve("/")}>AT SCORES</a><span>읽기 전용</span></header>
<main>{@render children()}</main>
<nav class="tabs" aria-label="주 메뉴">
  {#each tabs as tab (tab.url)}
    <a href={resolve(tab.url)} aria-current={page.url.pathname === tab.url || (tab.url === '/' && page.url.pathname === '/symbol') ? 'page' : undefined}>
      {tab.label}{#if tab.pending}<small>준비 중</small>{/if}
    </a>
  {/each}
</nav>
