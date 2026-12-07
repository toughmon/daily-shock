<script lang="ts">
  import { fly } from 'svelte/transition'
  import { store, undoComplete } from '../lib/store.svelte'
</script>

{#if store.toast}
  <div class="toast" role="status" transition:fly={{ y: 8, duration: 200 }}>
    <span class="msg">완료했어요</span>
    <button type="button" onclick={undoComplete}>실행 취소 <kbd>⌘Z</kbd></button>
  </div>
{/if}

<style>
  .toast {
    position: absolute;
    left: var(--sm);
    right: var(--sm);
    bottom: calc(var(--footer-h) + var(--sm));
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sm);
    padding: var(--sm) var(--md);
    border-radius: var(--r);
    background: var(--toast-bg);
    color: var(--toast-fg);
    border: 1px solid var(--toast-border);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.16);
    z-index: 10;
  }
  .msg {
    font: var(--t-body);
  }
  button {
    font: var(--t-body-strong);
    color: var(--accent);
  }
  kbd {
    font: var(--t-label);
    opacity: 0.7;
  }
</style>
