<script lang="ts">
  import { tick } from 'svelte'
  import { slide } from 'svelte/transition'
  import { SvelteSet } from 'svelte/reactivity'
  import { api, type Task } from '../lib/api'
  import { alarmsHint } from '../lib/format'
  import { completeTask, report, store, undoComplete, type Tab } from '../lib/store.svelte'
  import DoneRow from '../components/DoneRow.svelte'
  import Icon from '../components/Icon.svelte'
  import Segmented from '../components/Segmented.svelte'
  import TaskRow from '../components/TaskRow.svelte'
  import Toast from '../components/Toast.svelte'

  let {
    focusId = $bindable(null),
    onOpen,
    onSettings,
  }: {
    focusId?: string | null
    onOpen: (id: string) => void
    onSettings: () => void
  } = $props()

  let draft = $state('')
  let input = $state<HTMLInputElement>()
  let listEl = $state<HTMLElement>()
  let selected = $state<string | null>(null)
  let flashId = $state<string | null>(null)
  let confirmClear = $state(false)
  const completing = new SvelteSet<string>()

  const tasks = $derived(store.tab === 'active' ? store.active : store.done)

  // 알림 클릭으로 열렸을 때 해당 할 일 강조
  $effect(() => {
    if (!focusId) return
    const id = focusId
    focusId = null
    store.tab = 'active'
    selected = id
    flashId = id
    scrollTo(id)
    setTimeout(() => flashId === id && (flashId = null), 1400)
  })

  async function scrollTo(id: string) {
    await tick()
    listEl?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  function setTab(t: Tab) {
    store.tab = t
    selected = null
    confirmClear = false
  }

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const title = draft.trim()
    if (!title) {
      if (selected) onOpen(selected)
      return
    }
    try {
      await api.createTask(title)
      draft = ''
    } catch (err) {
      report(err)
    }
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  async function complete(task: Task) {
    if (completing.has(task.id)) return
    // 다음 행으로 선택 이동
    if (selected === task.id) {
      const i = store.active.findIndex((t) => t.id === task.id)
      selected = store.active[i + 1]?.id ?? store.active[i - 1]?.id ?? null
    }
    // 시안 완료 모션: 0ms 체크 채움 → 120ms 스파크 → 200ms 취소선 → 400ms 행 접힘
    completing.add(task.id)
    await sleep(400)
    try {
      await completeTask(task)
    } catch (err) {
      report(err)
    } finally {
      completing.delete(task.id)
    }
  }

  async function snooze(task: Task) {
    try {
      await api.snoozeToday(task.id, !task.snoozedToday)
    } catch (err) {
      report(err)
    }
  }

  async function reopen(task: Task) {
    try {
      await api.reopenTask(task.id)
    } catch (err) {
      report(err)
    }
  }

  async function clearDone() {
    if (!confirmClear) {
      confirmClear = true
      return
    }
    confirmClear = false
    try {
      await api.clearCompleted()
    } catch (err) {
      report(err)
    }
  }

  function move(dir: 1 | -1) {
    if (tasks.length === 0) return
    const i = tasks.findIndex((t) => t.id === selected)
    const next = i === -1 ? (dir === 1 ? 0 : tasks.length - 1) : i + dir
    if (next < 0) {
      selected = null
      if (store.tab === 'active') input?.focus()
      return
    }
    selected = tasks[Math.min(next, tasks.length - 1)].id
    ;(document.activeElement as HTMLElement | null)?.blur()
    scrollTo(selected)
  }

  function onKey(e: KeyboardEvent) {
    const typing = document.activeElement === input && draft.length > 0
    const cmd = e.metaKey

    if (cmd && e.key === 'n') {
      e.preventDefault()
      setTab('active')
      tick().then(() => input?.focus())
    } else if (cmd && e.key === ',') {
      e.preventDefault()
      onSettings()
    } else if (cmd && e.key === 'z' && store.toast && !typing) {
      e.preventDefault()
      undoComplete()
    } else if (e.key === 'Escape') {
      if (confirmClear) confirmClear = false
      else if (selected) {
        selected = null
        input?.focus()
      } else api.hidePopover()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      move(e.key === 'ArrowDown' ? 1 : -1)
    } else if (!typing && document.activeElement !== input) {
      const task = tasks.find((t) => t.id === selected)
      if (!task) return
      if (e.key === ' ') {
        e.preventDefault()
        if (store.tab === 'active') complete(task)
        else reopen(task)
      } else if (e.key === 'Enter' && store.tab === 'active') {
        e.preventDefault()
        onOpen(task.id)
      } else if (cmd && e.key === '.' && store.tab === 'active') {
        e.preventDefault()
        snooze(task)
      }
    }
  }
</script>

<!-- 팝오버가 다시 열리면 바로 입력할 수 있게 -->
<svelte:window
  onkeydown={onKey}
  onfocus={() => {
    if (!selected && store.tab === 'active') input?.focus()
  }}
/>

<header class="view-header">
  <Segmented
    label="목록 필터"
    value={store.tab}
    onChange={setTab}
    options={[
      { value: 'active', label: `진행중 ${store.active.length}` },
      { value: 'done', label: '완료' },
    ]}
  />
  <button type="button" class="icon-btn" aria-label="설정" title="설정 (⌘,)" onclick={onSettings}>
    <Icon name="gear" />
  </button>
</header>

<div class="view-body list" bind:this={listEl}>
  {#if store.tab === 'active'}
    {#each store.active as task (task.id)}
      <div out:slide={{ duration: 200 }}>
        <TaskRow
          {task}
          selected={selected === task.id}
          completing={completing.has(task.id)}
          flash={flashId === task.id}
          onComplete={() => complete(task)}
          onSnooze={() => snooze(task)}
          onOpen={() => onOpen(task.id)}
        />
      </div>
    {:else}
      <div class="empty">
        <span class="bolt"><Icon name="bolt-line" size={40} /></span>
        <p class="empty-title">찔러줄 일이 없어요</p>
        <p class="empty-sub">할 일을 추가하면 끝낼 때까지 매일 알려드려요</p>
      </div>
    {/each}
  {:else}
    {#each store.done as task (task.id)}
      <div out:slide={{ duration: 200 }}>
        <DoneRow {task} selected={selected === task.id} onReopen={() => reopen(task)} />
      </div>
    {:else}
      <div class="empty">
        <p class="empty-title">아직 완료한 일이 없어요</p>
      </div>
    {/each}
  {/if}
</div>

<Toast />

<footer>
  {#if store.tab === 'active'}
    <form class="quick-add" onsubmit={add}>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        bind:this={input}
        bind:value={draft}
        placeholder="+ 할 일 추가"
        aria-label="할 일 추가"
        autofocus
        onfocus={() => (selected = null)}
      />
      {#if store.settings}
        <span class="hint" title="기본 알림 시각">{alarmsHint(store.settings.defaultAlarms)}</span>
      {/if}
      <kbd>⏎</kbd>
    </form>
  {:else}
    <button
      type="button"
      class="btn-text clear"
      class:danger={confirmClear}
      disabled={store.done.length === 0}
      onclick={clearDone}
      onblur={() => (confirmClear = false)}
    >
      {confirmClear ? `${store.done.length}개를 지울까요? 한 번 더 누르면 지워요` : '완료 목록 비우기'}
    </button>
  {/if}
</footer>

<style>
  .list {
    padding: var(--sm);
    display: flex;
    flex-direction: column;
    gap: var(--xs);
  }

  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--xs);
    padding-bottom: var(--xl);
    text-align: center;
  }
  .bolt {
    color: var(--text-2);
    margin-bottom: var(--sm);
  }
  .empty-title {
    font: var(--t-title-md);
    letter-spacing: var(--ls-title-md);
  }
  .empty-sub {
    font: var(--t-label);
    color: var(--text-2);
  }

  footer {
    height: var(--footer-h);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 var(--lg);
    border-top: 1px solid var(--border);
  }
  .quick-add {
    width: 100%;
    height: 36px;
    display: flex;
    align-items: center;
    gap: var(--sm);
    padding: 0 var(--md);
    border-radius: var(--r);
    background: var(--surface);
    border: 1px solid var(--border);
    transition: box-shadow var(--fast) var(--ease);
  }
  .quick-add:focus-within {
    box-shadow: 0 0 0 2px var(--accent);
  }
  .quick-add input {
    flex: 1;
    min-width: 0;
    border: 0;
    padding: 0;
    background: none;
    font: var(--t-body);
  }
  .quick-add input::placeholder {
    color: var(--text-2);
  }
  .hint {
    font: var(--t-label);
    color: var(--text-2);
  }
  kbd {
    font: var(--t-label);
    color: var(--text-2);
    padding: 0 4px;
    border-radius: var(--r-sm);
    background: var(--surface-2);
  }
  .clear:hover:not(:disabled) {
    color: var(--danger);
  }
</style>
