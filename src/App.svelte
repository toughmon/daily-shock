<script lang="ts">
  // M0 임시 화면: 백엔드 연결 확인용 최소 목록.
  // 디자인 시안 확정 후 M1에서 views/ (List, Detail, Settings)로 교체한다.
  import { onMount } from 'svelte'
  import { api, events, type Task } from './lib/api'
  import { elapsedLabel, nextAlarmLabel, weekdaysLabel } from './lib/format'

  let tab = $state<'active' | 'done'>('active')
  let tasks = $state<Task[]>([])
  let activeCount = $state(0)
  let draft = $state('')
  let error = $state('')

  async function refresh() {
    try {
      const [active, list] = await Promise.all([
        api.listTasks(false),
        tab === 'done' ? api.listTasks(true) : null,
      ])
      activeCount = active.length
      tasks = list ?? active
      error = ''
    } catch (e) {
      error = String(e)
    }
  }

  async function add(e: SubmitEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    try {
      await api.createTask(draft)
      draft = ''
    } catch (e) {
      error = String(e)
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') api.hidePopover()
  }

  $effect(() => {
    tab
    refresh()
  })

  onMount(() => {
    const unlisten = [events.onTasksChanged(refresh)]
    return () => unlisten.forEach((p) => p.then((f) => f()))
  })
</script>

<svelte:window onkeydown={onKey} />

<header>
  <div class="segment" role="tablist">
    <button role="tab" aria-selected={tab === 'active'} onclick={() => (tab = 'active')}>
      진행중 {activeCount || ''}
    </button>
    <button role="tab" aria-selected={tab === 'done'} onclick={() => (tab = 'done')}>완료</button>
  </div>
</header>

{#if error}<p class="error">{error}</p>{/if}

<main>
  {#if tasks.length === 0}
    <div class="empty">
      <span class="bolt" aria-hidden="true">⚡︎</span>
      <p>{tab === 'active' ? '찔러줄 일이 없어요' : '완료한 일이 없어요'}</p>
    </div>
  {:else}
    <ul>
      {#each tasks as task (task.id)}
        <li class:snoozed={task.snoozedToday}>
          <input
            type="checkbox"
            checked={!!task.completedAt}
            aria-label="완료"
            onchange={() => (task.completedAt ? api.reopenTask(task.id) : api.completeTask(task.id))}
          />
          <div class="text">
            <span class="title">{task.title}</span>
            <span class="sub">
              {#if task.completedAt}
                {task.elapsedDays}일 만에 완료
              {:else}
                {nextAlarmLabel(task)} · {weekdaysLabel(task.weekdays)}
              {/if}
            </span>
          </div>
          {#if !task.completedAt}
            <button
              class="icon"
              title="오늘은 그만"
              onclick={() => api.snoozeToday(task.id, !task.snoozedToday)}
            >{task.snoozedToday ? '●' : '☾'}</button>
            <span class="badge" data-heat={task.heat}>{elapsedLabel(task.elapsedDays)}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</main>

{#if tab === 'active'}
  <form onsubmit={add}>
    <!-- svelte-ignore a11y_autofocus -->
    <input bind:value={draft} placeholder="+ 할 일 추가" autofocus />
  </form>
{/if}

<style>
  header {
    height: var(--header-h);
    display: flex;
    align-items: center;
    padding: 0 var(--space-4);
    border-bottom: 1px solid var(--border);
  }
  .segment {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--surface-hover);
  }
  .segment button {
    border: 0;
    background: none;
    padding: 4px 10px;
    border-radius: 6px;
    font: var(--fs-caption);
  }
  .segment button[aria-selected='true'] {
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
  }
  main {
    flex: 1;
    overflow-y: auto;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    height: var(--row-h);
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 0 var(--space-4);
  }
  li:hover {
    background: var(--surface-hover);
  }
  li.snoozed .title {
    opacity: 0.5;
  }
  li input[type='checkbox'] {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    font: var(--fs-title);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    font: var(--fs-caption);
    color: var(--text-secondary);
  }
  .icon {
    border: 0;
    background: none;
    color: var(--text-secondary);
  }
  .badge {
    font: var(--fs-badge);
    padding: 4px 8px;
    border-radius: var(--radius-pill);
    color: #fff;
    background: var(--heat-0);
  }
  .badge[data-heat='1'] {
    background: var(--heat-1);
    color: var(--accent-text);
  }
  .badge[data-heat='2'] {
    background: var(--heat-2);
    color: var(--accent-text);
  }
  .badge[data-heat='3'] {
    background: var(--heat-3);
  }
  .empty {
    height: 100%;
    display: grid;
    place-content: center;
    text-align: center;
    color: var(--text-secondary);
  }
  .bolt {
    font-size: 40px;
  }
  form {
    height: var(--input-h);
    border-top: 1px solid var(--border);
    display: flex;
    align-items: center;
    padding: 0 var(--space-4);
  }
  form input {
    flex: 1;
    border: 0;
    background: none;
    outline: none;
  }
  .error {
    margin: 0;
    padding: var(--space-2) var(--space-4);
    font: var(--fs-caption);
    color: var(--danger);
  }
</style>
