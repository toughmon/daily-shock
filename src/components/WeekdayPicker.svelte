<script lang="ts">
  import { WEEKDAY_LABELS, WEEKDAYS } from '../lib/format'

  let { value, onChange }: { value: number; onChange: (mask: number) => void } = $props()

  const presets = [
    { label: '매일', mask: WEEKDAYS.all },
    { label: '평일', mask: WEEKDAYS.workdays },
    { label: '주말', mask: WEEKDAYS.weekend },
  ]

  function toggle(bit: number) {
    const next = value ^ bit
    if (next !== 0) onChange(next) // 최소 1개 요일
  }
</script>

<div class="weekdays">
  <div class="days" role="group" aria-label="반복 요일">
    {#each WEEKDAY_LABELS as label, i (label)}
      {@const bit = 1 << i}
      <button
        type="button"
        aria-pressed={(value & bit) !== 0}
        onclick={() => toggle(bit)}>{label}</button
      >
    {/each}
  </div>
  <div class="presets">
    {#each presets as p, i (p.label)}
      {#if i > 0}<span aria-hidden="true">·</span>{/if}
      <button
        type="button"
        class:active={value === p.mask}
        onclick={() => onChange(p.mask)}>{p.label}</button
      >
    {/each}
  </div>
</div>

<style>
  .weekdays {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--sm);
  }
  .days {
    display: flex;
    gap: var(--xs);
  }
  .days button {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    font: var(--t-label);
    color: var(--text-2);
    background: var(--surface);
    border: 1px solid var(--border);
    transition:
      background-color var(--fast) var(--ease),
      color var(--fast) var(--ease);
  }
  .days button[aria-pressed='true'] {
    background: var(--text);
    border-color: var(--text);
    color: var(--surface);
    font: var(--t-badge);
  }
  .presets {
    display: flex;
    white-space: nowrap;
    gap: var(--xs);
    font: var(--t-label);
    color: var(--text-2);
  }
  .presets button {
    font: var(--t-label);
    color: var(--text-2);
  }
  .presets button:hover,
  .presets button.active {
    color: var(--text);
  }
  .presets button.active {
    font: var(--t-badge);
  }
</style>
