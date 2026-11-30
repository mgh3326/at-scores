<script lang="ts">
  let { reason, title = '데이터 없음' }: { reason: string; title?: string } = $props();
</script>
<div class="empty"><strong>{title}</strong><p>{reason}</p></div>
