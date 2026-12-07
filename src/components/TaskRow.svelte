<script lang="ts">
  import type { Task } from '../lib/api'
  import { taskSubtitle } from '../lib/format'
  import HeatBadge from './HeatBadge.svelte'
  import Icon from './Icon.svelte'

  let {
    task,
    selected = false,
    completing = false,
    flash = false,
    onComplete,
    onSnooze,
    onOpen,
  }: {
    task: Task
    selected?: boolean
    completing?: boolean
    flash?: boolean
    onComplete: () => void
    onSnooze: () => void
    onOpen: () => void
  } = $props()

  const stop = (fn: () => void) => (e: MouseEvent) => {
    e.stopPropagation()
    fn()
  }
</script>

<!-- 키보드 조작은 ListView가 전역으로 처리 (↑↓ / Space / Enter / ⌘.) -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="row"
  class:selected
  class:snoozed={task.snoozedToday}
  class:completing
  class:flash
  data-id={task.id}
  onclick={onOpen}
>
  {#if task.heat === 3}<span class="heat-bar" aria-hidden="true"></span>{/if}

  <button
    type="button"
    class="check"
    aria-label="{task.title} 완료"
    onclick={stop(onComplete)}
  >
    <Icon name="check" size={12} stroke={2.5} />
    <span class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
  </button>

  <div class="text">
    <p class="title"><span>{task.title}</span></p>
    <p class="sub">{taskSubtitle(task)}</p>
  </div>

  <div class="trail">
    {#if task.snoozedToday}
      <button
        type="button"
        class="moon on"
        aria-label="오늘은 그만 해제"
        title="오늘은 그만 해제 (⌘.)"
        onclick={stop(onSnooze)}
      >
        <Icon name="moon-fill" size={13} />
      </button>
    {:else}
      <button
        type="button"
        class="moon reveal"
        aria-label="오늘은 그만"
        title="오늘은 그만 (⌘.)"
        onclick={stop(onSnooze)}
      >
        <Icon name="moon" size={14} />
      </button>
    {/if}
    <HeatBadge days={task.elapsedDays} heat={task.heat} />
    <span class="chevron reveal"><Icon name="chevron-right" size={14} /></span>
  </div>
</div>

<style>
  .row {
    position: relative;
    min-height: var(--row-h);
    display: flex;
    align-items: center;
    gap: var(--md);
    padding: 0 var(--sm);
    border-radius: var(--r);
    transition: background-color var(--fast) var(--ease);
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row.selected {
    background: var(--surface);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .row.flash {
    animation: flash 1.4s var(--ease);
  }
  @keyframes flash {
    0%,
    40% {
      box-shadow: 0 0 0 2px var(--accent);
      background: var(--surface);
    }
  }

  .heat-bar {
    position: absolute;
    left: 0;
    top: var(--sm);
    bottom: var(--sm);
    width: 4px;
    border-radius: var(--r-pill);
    background: var(--heat-3);
  }

  .check {
    position: relative;
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    border-radius: var(--r-pill);
    border: 1px solid var(--text-2);
    display: grid;
    place-items: center;
    color: transparent;
    transition:
      background-color var(--fast) var(--ease),
      border-color var(--fast) var(--ease),
      transform var(--standard) var(--ease);
  }
  .check:hover {
    border-color: var(--text);
  }
  .completing .check {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    transform: scale(1.12);
  }

  /* 120ms: 체크 주변 대각선 4방향으로 작은 스파크 */
  .sparks i {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 3px;
    height: 3px;
    margin: -1.5px;
    border-radius: 50%;
    background: var(--accent);
    opacity: 0;
  }
  .sparks i:nth-child(1) { --dx: -13px; --dy: -13px; }
  .sparks i:nth-child(2) { --dx: 13px; --dy: -13px; }
  .sparks i:nth-child(3) { --dx: -13px; --dy: 13px; }
  .sparks i:nth-child(4) { --dx: 13px; --dy: 13px; }
  .completing .sparks i {
    animation: spark 280ms var(--ease) 120ms both;
  }
  @keyframes spark {
    0% {
      opacity: 1;
      transform: translate(calc(var(--dx) * 0.6), calc(var(--dy) * 0.6));
    }
    100% {
      opacity: 0;
      transform: translate(var(--dx), var(--dy));
    }
  }

  .text {
    flex: 1;
    min-width: 0;
  }
  .title {
    font: var(--t-title-md);
    letter-spacing: var(--ls-title-md);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* 완료 시 취소선이 왼→오로 그어진다 */
  .title span {
    background: linear-gradient(currentColor, currentColor) no-repeat 0 55% / 0 1.5px;
    transition: background-size var(--standard) var(--ease) 200ms;
  }
  .completing .title span {
    background-size: 100% 1.5px;
  }
  .sub {
    font: var(--t-label);
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .snoozed .check,
  .snoozed .text {
    opacity: 0.5;
  }
  .snoozed .check {
    border-color: var(--border);
  }

  .trail {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: var(--xs);
  }
  .moon {
    width: 24px;
    height: 24px;
    display: inline-grid;
    place-items: center;
    border-radius: var(--r);
    color: var(--text-2);
  }
  .moon:hover {
    color: var(--text);
  }
  .chevron {
    color: var(--text-2);
    display: inline-flex;
  }
  /* 호버하거나 키보드로 선택했을 때만 보인다 */
  .reveal {
    display: none;
  }
  .row:hover .reveal,
  .row.selected .reveal {
    display: inline-grid;
  }
</style>
