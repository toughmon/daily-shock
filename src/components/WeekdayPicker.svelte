<script lang="ts">
  // 반복 요일 — 시안: 윗줄에 라벨 + 프리셋, 아랫줄에 요일 7개를 폭 전체에 분포
  import { WEEKDAY_LABELS, WEEKDAYS } from '../lib/format'

  let {
    value,
    onChange,
    label,
    variant = 'section',
  }: {
    value: number
    onChange: (mask: number) => void
    label: string
    /** section: 상세 화면 섹션 라벨 / row: 설정 그룹 행 라벨 */
    variant?: 'section' | 'row'
  } = $props()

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
  <div class="head">
    <span class="label {variant}">{label}</span>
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
  <div class="days" role="group" aria-label={label}>
    {#each WEEKDAY_LABELS as day, i (day)}
      {@const bit = 1 << i}
      <button
        type="button"
        aria-pressed={(value & bit) !== 0}
        onclick={() => toggle(bit)}>{day}</button
      >
    {/each}
  </div>
</div>

<style>
  .weekdays {
    display: flex;
    flex-direction: column;
    gap: var(--sm);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .label.section {
    font: var(--t-label);
    color: var(--text-2);
  }
  .label.row {
    font: var(--t-body);
  }
  .presets {
    display: flex;
    gap: var(--xs);
    white-space: nowrap;
    font: var(--t-label);
    color: var(--text-2);
  }
  .presets button {
    font: var(--t-label);
    color: var(--text-2);
  }
  .presets button:hover {
    color: var(--text);
  }
  .presets button.active {
    font: var(--t-badge);
    color: var(--text);
  }
  .days {
    display: flex;
    justify-content: space-between;
  }
  .days button {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    font: var(--t-badge);
    color: var(--text-2);
    background: var(--surface);
    border: 1px solid var(--border);
    transition:
      background-color var(--fast) var(--ease),
      color var(--fast) var(--ease);
  }
  .days button:hover {
    background: var(--surface-2);
    color: var(--text);
  }
  .days button[aria-pressed='true'] {
    background: var(--text);
    border-color: var(--text);
    color: var(--surface);
  }
  .days button:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px var(--accent);
  }
</style>
