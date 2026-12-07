<script lang="ts" generics="T extends string">
  let {
    value,
    options,
    onChange,
    label,
  }: {
    value: T
    options: { value: T; label: string }[]
    onChange: (v: T) => void
    label: string
  } = $props()
</script>

<div class="segmented" role="tablist" aria-label={label}>
  {#each options as o (o.value)}
    <button
      type="button"
      role="tab"
      aria-selected={value === o.value}
      onclick={() => onChange(o.value)}>{o.label}</button
    >
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    align-items: center;
    padding: var(--xs);
    border-radius: var(--r);
    background: var(--segment-bg);
    border: 1px solid var(--border);
  }
  button {
    padding: 2px var(--md);
    border-radius: var(--r-sm);
    font: var(--t-body);
    color: var(--text-2);
    transition: color var(--fast) var(--ease);
  }
  button:hover {
    color: var(--text);
  }
  button[aria-selected='true'] {
    background: var(--segment-selected);
    color: var(--text);
    font: var(--t-body-strong);
    box-shadow: var(--segment-shadow);
  }
</style>
