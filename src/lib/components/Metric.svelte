<script lang="ts">
  import { unknown } from '$lib/display';
  let { value }: { value?: string | number | null } = $props();
</script>
{#if value != null}{value}{:else}<span class="flag unknown">{unknown}</span>{/if}
