<script lang="ts">
  // 알림 시각 칩 + 시각 피커 — 시안 ② 상세 컴포넌트 시트
  import Icon from './Icon.svelte'
  import TimePicker from './TimePicker.svelte'

  const MAX = 8

  let {
    value,
    onChange,
    compact = false,
  }: {
    value: string[]
    onChange: (alarms: string[]) => void
    /** 설정 화면 그룹 안: 칩 간격·패딩을 줄인다 */
    compact?: boolean
  } = $props()

  let open = $state(false)

  // 마지막 알림 1시간 뒤 정각부터 제안
  const suggestion = $derived.by(() => {
    const last = value.at(-1)
    const h = last ? Math.min(Number(last.slice(0, 2)) + 1, 23) : 9
    return `${String(h).padStart(2, '0')}:00`
  })

  function add(time: string) {
    onChange([...value, time].sort())
    open = false
  }

  function remove(t: string) {
    if (value.length > 1) onChange(value.filter((v) => v !== t))
  }
</script>

<div class="time-chips" class:compact>
  <div class="chips">
    {#each value as t (t)}
      <span class="chip" class:last={value.length <= 1}>
        {t}
        {#if value.length > 1}
          <button type="button" aria-label="{t} 삭제" onclick={() => remove(t)}>
            <Icon name="x" size={12} stroke={1.75} />
          </button>
        {/if}
      </span>
    {/each}
    {#if value.length < MAX}
      <button
        type="button"
        class="chip add"
        class:open
        aria-label="알림 시각 추가"
        aria-expanded={open}
        onclick={() => (open = !open)}
      >
        <Icon name="plus" size={14} />
      </button>
    {/if}
  </div>

  {#if open}
    <div class="pop">
      <TimePicker initial={suggestion} taken={value} onConfirm={add} onCancel={() => (open = false)} />
    </div>
  {/if}
</div>

<style>
  .time-chips {
    position: relative;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sm);
  }
  .compact .chips {
    gap: var(--xs);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
    height: 26px;
    padding: 0 var(--xs) 0 var(--md);
    border-radius: var(--r-pill);
    background: var(--surface);
    border: 1px solid var(--border);
    font: var(--t-body-strong);
    transition: background-color var(--fast) var(--ease);
  }
  .compact .chip {
    padding-left: var(--sm);
  }
  .chip:hover {
    background: var(--surface-2);
  }
  /* 마지막 하나는 지울 수 없다 */
  .chip.last {
    padding-right: var(--md);
    color: var(--text-2);
  }
  .chip.last:hover {
    background: var(--surface);
  }
  .chip button {
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--text);
  }
  .chip.add {
    width: 26px;
    padding: 0;
    justify-content: center;
    color: var(--text-2);
  }
  .chip.add:hover {
    color: var(--text);
  }
  .chip.add.open {
    background: var(--surface-2);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  .pop {
    position: absolute;
    right: 0;
    top: calc(100% + var(--sm));
    z-index: 20;
  }
</style>
