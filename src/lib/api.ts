// Rust 커맨드 타입 래퍼 — src-tauri/src/commands.rs 와 1:1

import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'

export type Heat = 0 | 1 | 2 | 3

export interface Task {
  id: string
  title: string
  memo: string
  /** 비트마스크: 월=1 … 일=64 */
  weekdays: number
  /** 'HH:MM' 오름차순 */
  alarms: string[]
  createdAt: string
  completedAt: string | null
  /** 생성 당일 = 1 */
  elapsedDays: number
  heat: Heat
  snoozedToday: boolean
  /** 'YYYY-MM-DDTHH:MM:SS' */
  nextAlarmAt: string | null
  /** 최근 30일 알림 횟수 */
  sentCount: number
}

export interface TaskPatch {
  title?: string
  memo?: string
  weekdays?: number
  alarms?: string[]
}

export interface Settings {
  defaultAlarms: string[]
  defaultWeekdays: number
  dndEnabled: boolean
  dndStart: string
  dndEnd: string
  soundEnabled: boolean
  onboarded: boolean
  /** 알림 시각에 화면 전체 전기쇼크 */
  shockEnabled: boolean
  /** 켜면 경과일이 shockMinDays 이상인 할 일만 */
  shockOnlyOld: boolean
  shockMinDays: number
}

export const api = {
  listTasks: (completed: boolean) => invoke<Task[]>('list_tasks', { completed }),
  getTask: (id: string) => invoke<Task>('get_task', { id }),
  createTask: (title: string, alarms?: string[], weekdays?: number) =>
    invoke<string>('create_task', { title, alarms, weekdays }),
  updateTask: (id: string, patch: TaskPatch) => invoke<void>('update_task', { id, patch }),
  completeTask: (id: string) => invoke<void>('complete_task', { id }),
  reopenTask: (id: string) => invoke<void>('reopen_task', { id }),
  snoozeToday: (id: string, on: boolean) => invoke<void>('snooze_today', { id, on }),
  deleteTask: (id: string) => invoke<void>('delete_task', { id }),
  clearCompleted: () => invoke<number>('clear_completed'),
  getSettings: () => invoke<Settings>('get_settings'),
  updateSettings: (settings: Settings) => invoke<Settings>('update_settings', { settings }),
  hidePopover: () => invoke<void>('hide_popover'),
  sendTestNotification: () => invoke<void>('send_test_notification'),
  quitApp: () => invoke<void>('quit_app'),
  previewShock: () => invoke<void>('preview_shock'),
}

export const events = {
  onTasksChanged: (cb: () => void): Promise<UnlistenFn> => listen('tasks:changed', cb),
  onFocusTask: (cb: (id: string) => void): Promise<UnlistenFn> =>
    listen<string>('ui:focus-task', (e) => cb(e.payload)),
  onNavigate: (cb: (to: 'settings') => void): Promise<UnlistenFn> =>
    listen<'settings'>('ui:navigate', (e) => cb(e.payload)),
}
