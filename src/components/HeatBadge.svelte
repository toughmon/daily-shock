<script lang="ts">
  import type { Heat } from '../lib/api'
  import { elapsedLabel } from '../lib/format'
  import Icon from './Icon.svelte'

  let { days, heat }: { days: number; heat: Heat } = $props()
</script>

<span class="badge" data-heat={heat} role="status">
  {elapsedLabel(days)}
  {#if heat === 3}<Icon name="bolt" size={10} />{/if}
</span>

<style>
  .badge {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
    height: 20px;
    padding: 0 var(--sm);
    border-radius: var(--r-pill);
    font: var(--t-badge);
    white-space: nowrap;
    background: var(--heat-0-bg);
    color: var(--heat-0-fg);
  }
  .badge[data-heat='1'] {
    background: var(--heat-1);
    color: var(--on-accent);
  }
  .badge[data-heat='2'] {
    background: var(--heat-2);
    color: var(--on-accent);
  }
  .badge[data-heat='3'] {
    background: var(--heat-3);
    color: var(--on-heat-3);
  }
</style>
