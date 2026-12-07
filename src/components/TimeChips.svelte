<script lang="ts">
  import { tick } from 'svelte'
  import { pad2 } from '../lib/format'
  import Icon from './Icon.svelte'

  const MAX = 8

  let { value, onChange }: { value: string[]; onChange: (alarms: string[]) => void } = $props()

  let open = $state(false)
  let hourInput = $state<HTMLInputElement>()
  let hour = $state(9)
  let minute = $state(0)
  const time = $derived(`${pad2(hour)}:${pad2(minute)}`)
  const exists = $derived(value.includes(time))

  async function togglePicker() {
    if (open) {
      open = false
      return
    }
    // 마지막 알림 1시간 뒤 정각부터 제안
    const last = value.at(-1)
    hour = last ? Math.min(Number(last.slice(0, 2)) + 1, 23) : 9
    minute = 0
    open = true
    await tick()
    hourInput?.focus()
  }

  function add() {
    if (exists) return
    onChange([...value, time].sort())
    open = false
  }

  function remove(t: string) {
    if (value.length > 1) onChange(value.filter((v) => v !== t))
  }

  const wrap = (n: number, m: number) => ((n % m) + m) % m

  function setFromInput(kind: 'h' | 'm', raw: string) {
    const n = Number(raw.replace(/\D/g, ''))
    if (Number.isNaN(n)) return
    if (kind === 'h') hour = Math.min(Math.max(n, 0), 23)
    else minute = Math.min(Math.max(n, 0), 59)
  }

  function onPickerKey(e: KeyboardEvent) {
    // 피커 안의 키는 목록/뷰 단축키로 새지 않게
    e.stopPropagation()
    if (e.key === 'Escape') open = false
    if (e.key === 'Enter') {
      // 입력 중인 값은 change 이벤트보다 먼저 반영
      const t = e.target
      if (t instanceof HTMLInputElement && t.dataset.kind) {
        setFromInput(t.dataset.kind as 'h' | 'm', t.value)
      }
      add()
    }
  }
</script>

<div class="chips">
  {#each value as t (t)}
    <span class="chip">
      {t}
      <button
        type="button"
        aria-label="{t} 삭제"
        title={value.length <= 1 ? '알림 시각은 최소 1개 필요해요' : `${t} 삭제`}
        disabled={value.length <= 1}
        onclick={() => remove(t)}
      >
        <Icon name="x" size={10} stroke={2} />
      </button>
    </span>
  {/each}
  {#if value.length < MAX}
    <button type="button" class="chip add" aria-label="알림 시각 추가" aria-expanded={open} onclick={togglePicker}>
      <Icon name="plus" size={12} stroke={2} />
    </button>
  {/if}
</div>

{#if open}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="picker" onkeydown={onPickerKey}>
    <div class="clock">
      <div class="unit">
        <button type="button" aria-label="1시간 뒤" onclick={() => (hour = wrap(hour + 1, 24))}>
          <Icon name="chevron-up" size={14} />
        </button>
        <input
          bind:this={hourInput}
          aria-label="시"
          data-kind="h"
          inputmode="numeric"
          maxlength="2"
          value={pad2(hour)}
          onfocus={(e) => e.currentTarget.select()}
          onchange={(e) => setFromInput('h', e.currentTarget.value)}
        />
        <button type="button" aria-label="1시간 전" onclick={() => (hour = wrap(hour - 1, 24))}>
          <Icon name="chevron-down" size={14} />
        </button>
      </div>
      <span class="colon">:</span>
      <div class="unit">
        <button type="button" aria-label="5분 뒤" onclick={() => (minute = wrap(minute + 5, 60))}>
          <Icon name="chevron-up" size={14} />
        </button>
        <input
          aria-label="분"
          data-kind="m"
          inputmode="numeric"
          maxlength="2"
          value={pad2(minute)}
          onfocus={(e) => e.currentTarget.select()}
          onchange={(e) => setFromInput('m', e.currentTarget.value)}
        />
        <button type="button" aria-label="5분 전" onclick={() => (minute = wrap(minute - 5, 60))}>
          <Icon name="chevron-down" size={14} />
        </button>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="btn-text" onclick={() => (open = false)}>취소</button>
      {#if exists}<span class="hint">이미 있어요</span>{/if}
      <button type="button" class="btn-primary" disabled={exists} onclick={add}>추가</button>
    </div>
  </div>
{/if}

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--xs);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 26px;
    padding: 0 var(--xs) 0 var(--sm);
    border-radius: var(--r-pill);
    background: var(--surface);
    border: 1px solid var(--border);
    font: var(--t-body-strong);
  }
  .chip button {
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--text-2);
  }
  .chip button:hover:not(:disabled) {
    background: var(--surface-2);
    color: var(--text);
  }
  .chip button:disabled {
    opacity: 0.3;
  }
  .chip.add {
    width: 26px;
    padding: 0;
    justify-content: center;
    color: var(--text-2);
  }
  .chip.add:hover {
    color: var(--text);
    background: var(--surface-2);
  }

  .picker {
    width: 200px;
    margin-top: var(--sm);
    padding: var(--md);
    border-radius: var(--r-group);
    background: var(--surface);
    border: 1px solid var(--border);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  }
  .clock {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--xs);
  }
  .unit {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .unit button {
    width: 32px;
    height: 18px;
    display: grid;
    place-items: center;
    border-radius: var(--r-sm);
    color: var(--text-2);
  }
  .unit button:hover {
    background: var(--surface-2);
    color: var(--text);
  }
  .unit input {
    width: 48px;
    text-align: center;
    font: var(--t-mono-lg);
    letter-spacing: -0.5px;
    border: 0;
    border-radius: var(--r-sm);
    background: none;
  }
  .unit input:focus {
    background: var(--surface-2);
  }
  .colon {
    font: var(--t-mono-lg);
    color: var(--text-2);
  }
  .actions {
    margin-top: var(--md);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sm);
  }
  .hint {
    font: var(--t-label);
    color: var(--danger);
  }
</style>
