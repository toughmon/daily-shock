// 브라우저에서 `npm run dev`로 열었을 때만 쓰는 가짜 백엔드 (Tauri 밖이라 IPC가 없을 때).
// 디자인 확인용 샘플 데이터 — docs/DESIGN_PROMPT.md [샘플 데이터]와 같다.

import { emit } from '@tauri-apps/api/event'
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import type { Settings, Task } from '../lib/api'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000))
const todayAt = (hm: string, plusDays = 0) => {
  const d = new Date(Date.now() + plusDays * 86_400_000)
  return `${iso(d).slice(0, 10)}T${hm}:00`
}
const heatOf = (days: number) => (days <= 1 ? 0 : days <= 3 ? 1 : days <= 6 ? 2 : 3) as Task['heat']

function task(id: string, title: string, days: number, alarms: string[], weekdays: number, extra: Partial<Task> = {}): Task {
  return {
    id,
    title,
    memo: '',
    weekdays,
    alarms,
    createdAt: daysAgo(days - 1),
    completedAt: null,
    elapsedDays: days,
    heat: heatOf(days),
    snoozedToday: false,
    nextAlarmAt: todayAt(alarms.at(-1)!),
    sentCount: days * alarms.length,
    ...extra,
  }
}

let tasks: Task[] = [
  task('1', '치과 예약', 12, ['09:00', '13:00'], 127),
  task('2', '자동차 보험 갱신 서류 보내기', 5, ['18:00'], 31),
  task('3', '보고서 쓰기', 3, ['09:00', '13:00', '18:00'], 31, { memo: '분기 실적 정리' }),
  task('4', '엄마한테 전화', 1, ['09:00', '18:00'], 127, { snoozedToday: true, nextAlarmAt: todayAt('09:00', 1) }),
  task('5', '책상 정리', 1, ['09:00'], 96),
  task('6', '여권 사진 찍기', 4, ['12:00'], 127, { completedAt: daysAgo(1) }),
  task('7', '넷플릭스 해지', 1, ['20:00'], 127, { completedAt: daysAgo(2) }),
]

// ?empty → 빈 목록 미리보기
if (new URLSearchParams(location.search).has('empty')) tasks = []

let settings: Settings = {
  defaultAlarms: ['09:00', '13:00', '18:00'],
  defaultWeekdays: 31,
  dndEnabled: true,
  dndStart: '23:00',
  dndEnd: '07:00',
  soundEnabled: true,
  onboarded: !new URLSearchParams(location.search).has('onboarding'),
  shockEnabled: true,
  shockOnlyOld: false,
  shockMinDays: 7,
}
let autostart = true
let seq = 100

const changed = () => setTimeout(() => emit('tasks:changed'), 0)
const find = (id: unknown) => tasks.find((t) => t.id === id)!

mockWindows('main')
mockIPC(
  (cmd, raw) => {
    const a = (raw ?? {}) as Record<string, any>
    switch (cmd) {
      case 'list_tasks':
        return tasks.filter((t) => !!t.completedAt === a.completed)
      case 'get_task':
        return find(a.id)
      case 'create_task': {
        const id = String(++seq)
        tasks.push(task(id, a.title.trim(), 1, a.alarms ?? settings.defaultAlarms, a.weekdays ?? settings.defaultWeekdays))
        changed()
        return id
      }
      case 'update_task':
        Object.assign(find(a.id), a.patch)
        changed()
        return
      case 'complete_task':
        find(a.id).completedAt = iso(new Date())
        changed()
        return
      case 'reopen_task':
        find(a.id).completedAt = null
        changed()
        return
      case 'snooze_today': {
        const t = find(a.id)
        t.snoozedToday = a.on
        t.nextAlarmAt = a.on ? todayAt(t.alarms[0], 1) : todayAt(t.alarms.at(-1)!)
        changed()
        return
      }
      case 'delete_task':
        tasks = tasks.filter((t) => t.id !== a.id)
        changed()
        return
      case 'clear_completed': {
        const n = tasks.filter((t) => t.completedAt).length
        tasks = tasks.filter((t) => !t.completedAt)
        changed()
        return n
      }
      case 'get_settings':
        return settings
      case 'update_settings':
        settings = a.settings
        changed()
        return settings
      case 'preview_shock':
        console.info('[mock] 전기쇼크 미리보기 — 브라우저에선 /src/dev/shock-preview.html')
        return
      case 'plugin:autostart|is_enabled':
        return autostart
      case 'plugin:autostart|enable':
        autostart = true
        return
      case 'plugin:autostart|disable':
        autostart = false
        return
      case 'plugin:app|version':
        return '0.1.0'
      default:
        console.debug('[mock] unhandled', cmd, a)
        return null
    }
  },
  { shouldMockEvents: true },
)

console.info('[DailyShock] Tauri 밖에서 실행 중 — 샘플 데이터로 동작합니다')
