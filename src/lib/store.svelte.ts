// 앱 전역 상태. 진실의 원천은 Rust — 여기는 마지막으로 받아온 사본과 UI 상태만 둔다.

import { api, type Settings, type Task } from './api'

export type Tab = 'active' | 'done'

export const store = $state({
  active: [] as Task[],
  done: [] as Task[],
  settings: null as Settings | null,
  tab: 'active' as Tab,
  /** 실행 취소 토스트 */
  toast: null as { id: string; title: string } | null,
  error: '',
})

export async function refresh() {
  try {
    const [active, done, settings] = await Promise.all([
      api.listTasks(false),
      api.listTasks(true),
      api.getSettings(),
    ])
    store.active = active
    store.done = done
    store.settings = settings
  } catch (e) {
    report(e)
  }
}

let errorTimer: ReturnType<typeof setTimeout> | undefined
export function report(e: unknown) {
  store.error = String(e)
  clearTimeout(errorTimer)
  errorTimer = setTimeout(() => (store.error = ''), 4000)
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
export async function completeTask(task: Task) {
  await api.completeTask(task.id)
  store.toast = { id: task.id, title: task.title }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (store.toast = null), 5000)
}

export async function undoComplete() {
  const t = store.toast
  if (!t) return
  store.toast = null
  clearTimeout(toastTimer)
  try {
    await api.reopenTask(t.id)
  } catch (e) {
    report(e)
  }
}

export async function updateSettings(patch: Partial<Settings>) {
  if (!store.settings) return
  try {
    store.settings = await api.updateSettings({ ...store.settings, ...patch })
  } catch (e) {
    report(e)
    await refresh()
  }
}
