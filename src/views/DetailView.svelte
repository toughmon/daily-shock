<script lang="ts">
  import { onDestroy } from 'svelte'
  import { api, type TaskPatch } from '../lib/api'
  import { dateLabel } from '../lib/format'
  import { completeTask, report, store } from '../lib/store.svelte'
  import HeatBadge from '../components/HeatBadge.svelte'
  import Icon from '../components/Icon.svelte'
  import TimeChips from '../components/TimeChips.svelte'
  import WeekdayPicker from '../components/WeekdayPicker.svelte'

  let { id, onBack }: { id: string; onBack: () => void } = $props()

  const task = $derived(store.active.find((t) => t.id === id))

  // 제목·메모는 로컬에서 편집하고 300ms 뒤 자동 저장 (저장 버튼 없음)
  let title = $state('')
  let memo = $state('')
  let loaded = false
  let pending: TaskPatch = {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let confirmDelete = $state(false)

  $effect(() => {
    if (task && !loaded) {
      title = task.title
      memo = task.memo
      loaded = true
    }
  })

  // 다른 곳(알림 액션 등)에서 완료·삭제되면 목록으로
  $effect(() => {
    if (loaded && !task) onBack()
  })

  /** 내용 높이에 맞춰 늘어나는 textarea */
  function autoGrow(el: HTMLTextAreaElement) {
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight}px`
    }
    $effect(() => {
      title
      fit()
    })
    el.addEventListener('input', fit)
    return () => el.removeEventListener('input', fit)
  }

  function queue(patch: TaskPatch) {
    pending = { ...pending, ...patch }
    clearTimeout(timer)
    timer = setTimeout(flush, 300)
  }

  async function flush() {
    clearTimeout(timer)
    const patch = pending
    pending = {}
    if (patch.title !== undefined && !patch.title.trim()) delete patch.title
    if (Object.keys(patch).length === 0) return
    await save(patch)
  }

  async function save(patch: TaskPatch) {
    try {
      await api.updateTask(id, patch)
    } catch (err) {
      report(err)
    }
  }

  onDestroy(() => {
    flush()
  })

  async function back() {
    await flush()
    onBack()
  }

  async function complete() {
    if (!task) return
    await flush()
    const t = task
    onBack()
    try {
      await completeTask(t)
    } catch (err) {
      report(err)
    }
  }

  async function toggleSnooze() {
    if (!task) return
    try {
      await api.snoozeToday(id, !task.snoozedToday)
    } catch (err) {
      report(err)
    }
  }

  async function remove() {
    if (!confirmDelete) {
      confirmDelete = true
      return
    }
    clearTimeout(timer)
    pending = {}
    loaded = false // 사라져도 onBack 이중 호출 방지
    onBack()
    try {
      await api.deleteTask(id)
    } catch (err) {
      report(err)
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (confirmDelete) confirmDelete = false
      else back()
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<header class="view-header">
  <button type="button" class="back" onclick={back}>
    <Icon name="chevron-left" size={14} /> 목록
  </button>
  <button type="button" class="btn-primary" onclick={complete} disabled={!task}>완료</button>
</header>

{#if task}
  <div class="view-body detail">
    <div class="fields">
      <!-- 긴 제목은 줄바꿈되도록 textarea + 자동 높이 (Enter는 줄바꿈 대신 편집 종료) -->
      <textarea
        class="title"
        rows="1"
        bind:value={title}
        {@attach autoGrow}
        aria-label="제목"
        placeholder="제목"
        oninput={() => queue({ title })}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        onblur={() => {
          if (!title.trim()) title = task.title
        }}
      ></textarea>
      <textarea
        class="memo"
        bind:value={memo}
        aria-label="메모"
        placeholder="메모 (선택)"
        rows="3"
        oninput={() => queue({ memo })}
      ></textarea>
    </div>

    <section>
      <h2 class="section-label">알림 시각</h2>
      <TimeChips value={task.alarms} onChange={(alarms) => save({ alarms })} />
    </section>

    <WeekdayPicker label="반복 요일" value={task.weekdays} onChange={(weekdays) => save({ weekdays })} />

    <div class="info">
      <HeatBadge days={task.elapsedDays} heat={task.heat} />
      <span>{dateLabel(task.createdAt)}에 추가 · 최근 30일 알림 {task.sentCount}번</span>
    </div>
  </div>

  <footer>
    <button type="button" class="btn-secondary snooze" onclick={toggleSnooze}>
      <Icon name={task.snoozedToday ? 'moon-fill' : 'moon'} size={13} />
      {task.snoozedToday ? '오늘은 그만 해제' : '오늘은 그만'}
    </button>
    <button
      type="button"
      class="btn-text danger"
      class:confirming={confirmDelete}
      onclick={remove}
      onblur={() => (confirmDelete = false)}
    >
      {confirmDelete ? '한 번 더 누르면 삭제돼요' : '삭제'}
    </button>
  </footer>
{/if}

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
    margin-left: calc(-1 * var(--sm));
    padding: var(--xs) var(--sm);
    border-radius: var(--r);
    font: var(--t-body-strong);
    color: var(--text-2);
  }
  .back:hover {
    color: var(--text);
    background: var(--surface-2);
  }

  .detail {
    padding: var(--lg);
    display: flex;
    flex-direction: column;
    gap: var(--lg);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: var(--sm);
  }
  h2.section-label {
    margin: 0;
  }

  .fields {
    display: flex;
    flex-direction: column;
    gap: var(--xs);
  }
  .title,
  .memo {
    display: block;
    width: 100%;
    padding: var(--xs) var(--sm);
    border: 1px solid transparent;
    border-radius: var(--r);
    background: transparent;
    color: var(--text);
    resize: none;
    transition:
      background-color var(--fast) var(--ease),
      border-color var(--fast) var(--ease);
  }
  .title {
    font: var(--t-title-lg);
    letter-spacing: var(--ls-title-lg);
    overflow: hidden;
  }
  .memo {
    font: var(--t-body);
    min-height: 54px;
  }
  .title:hover,
  .memo:hover {
    background: var(--surface-2);
  }
  /* 시안 E: 제목 편집 중 = 노란 링 */
  .title:focus {
    background: var(--bg);
    border-color: var(--border);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .memo:focus {
    background: var(--surface);
    border-color: var(--border);
  }
  .title::placeholder,
  .memo::placeholder {
    color: var(--text-2);
  }

  .info {
    display: flex;
    align-items: center;
    gap: var(--sm);
    padding-top: var(--xs);
    font: var(--t-label);
    color: var(--text-2);
  }

  footer {
    height: var(--footer-h);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--lg);
    border-top: 1px solid var(--border);
  }
  .snooze {
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
  }
  .confirming {
    font: var(--t-body-strong);
  }
</style>
