<script lang="ts">
  // 시각 선택 카드 (200px). 부모가 위치를 잡는다 — 시안 ② 상세 C/D
  import { onMount, untrack } from 'svelte'
  import { pad2 } from '../lib/format'

  let {
    initial,
    taken = [],
    confirmLabel = '추가',
    onConfirm,
    onCancel,
  }: {
    initial: string
    /** 이미 있는 시각 — 고르면 "이미 있어요" */
    taken?: string[]
    confirmLabel?: string
    onConfirm: (time: string) => void
    onCancel: () => void
  } = $props()

  // 열릴 때 한 번만 초기값을 받는다
  let hour = $state(untrack(() => Number(initial.slice(0, 2)) || 0))
  let minute = $state(untrack(() => Number(initial.slice(3, 5)) || 0))
  let hourInput = $state<HTMLInputElement>()

  const time = $derived(`${pad2(hour)}:${pad2(minute)}`)
  const exists = $derived(time !== initial && taken.includes(time))

  onMount(() => hourInput?.focus())

  const wrap = (n: number, m: number) => ((n % m) + m) % m

  function setFrom(kind: 'h' | 'm', raw: string) {
    const n = Number(raw.replace(/\D/g, ''))
    if (Number.isNaN(n)) return
    if (kind === 'h') hour = Math.min(Math.max(n, 0), 23)
    else minute = Math.min(Math.max(n, 0), 59)
  }

  function confirm() {
    if (!exists) onConfirm(time)
  }

  function onKey(e: KeyboardEvent) {
    // 피커 안의 키는 목록/뷰 단축키로 새지 않게
    e.stopPropagation()
    if (e.key === 'Escape') onCancel()
    else if (e.key === 'Enter') {
      // 입력 중인 값은 change 이벤트보다 먼저 반영
      const t = e.target
      if (t instanceof HTMLInputElement && t.dataset.kind) setFrom(t.dataset.kind as 'h' | 'm', t.value)
      confirm()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const t = e.target
      if (!(t instanceof HTMLInputElement)) return
      e.preventDefault()
      const d = e.key === 'ArrowUp' ? 1 : -1
      if (t.dataset.kind === 'h') hour = wrap(hour + d, 24)
      else minute = wrap(minute + d * 5, 60)
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="picker" onkeydown={onKey}>
  <div class="clock">
    <div class="unit">
      <button type="button" aria-label="시 증가" tabindex="-1" onclick={() => (hour = wrap(hour + 1, 24))}>▲</button>
      <input
        bind:this={hourInput}
        aria-label="시"
        data-kind="h"
        inputmode="numeric"
        maxlength="2"
        value={pad2(hour)}
        onfocus={(e) => e.currentTarget.select()}
        onchange={(e) => setFrom('h', e.currentTarget.value)}
      />
      <button type="button" aria-label="시 감소" tabindex="-1" onclick={() => (hour = wrap(hour - 1, 24))}>▼</button>
    </div>
    <span class="colon">:</span>
    <div class="unit">
      <button type="button" aria-label="분 증가" tabindex="-1" onclick={() => (minute = wrap(minute + 5, 60))}>▲</button>
      <input
        aria-label="분"
        data-kind="m"
        inputmode="numeric"
        maxlength="2"
        value={pad2(minute)}
        onfocus={(e) => e.currentTarget.select()}
        onchange={(e) => setFrom('m', e.currentTarget.value)}
      />
      <button type="button" aria-label="분 감소" tabindex="-1" onclick={() => (minute = wrap(minute - 5, 60))}>▼</button>
    </div>
  </div>
  <div class="actions">
    {#if exists}
      <span class="dup" role="status">이미 있어요</span>
    {:else}
      <button type="button" class="cancel" onclick={onCancel}>취소</button>
    {/if}
    <button type="button" class="confirm" disabled={exists} onclick={confirm}>{confirmLabel}</button>
  </div>
</div>

<style>
  .picker {
    width: 200px;
    padding: var(--md);
    display: flex;
    flex-direction: column;
    gap: var(--md);
    border-radius: var(--r-group);
    background: var(--surface);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-popover);
  }
  .clock {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--sm);
  }
  .unit {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--xs);
  }
  .unit button {
    font: var(--t-label);
    color: var(--text-2);
    padding: 0 var(--sm);
  }
  .unit button:hover {
    color: var(--text);
  }
  input {
    width: 44px;
    padding: 0 var(--xs);
    text-align: center;
    font: var(--t-mono-lg);
    letter-spacing: -0.5px;
    color: var(--text);
    border: 0;
    border-radius: var(--r-sm);
    background: none;
  }
  input:focus {
    background: var(--surface-2);
  }
  /* 포커스 시 전체 선택(바로 덮어쓰기)되지만, 시안처럼 회색 배경만 보이게 */
  input::selection {
    background: transparent;
  }
  .colon {
    font: var(--t-mono-lg);
    color: var(--text-2);
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: var(--xs);
    border-top: 1px solid var(--border);
  }
  .cancel {
    font: var(--t-body);
    color: var(--text-2);
  }
  .cancel:hover {
    color: var(--text);
  }
  .dup {
    font: var(--t-label);
    color: var(--danger);
  }
  .confirm {
    height: 28px;
    padding: 0 var(--md);
    border-radius: var(--r);
    background: var(--accent);
    color: var(--on-accent);
    font: var(--t-body-strong);
  }
  .confirm:disabled {
    opacity: 1;
    background: var(--surface-2);
    color: var(--text-2);
  }
</style>
