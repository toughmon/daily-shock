import type { Task } from './api'

export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const
export const WEEKDAYS = { all: 127, workdays: 31, weekend: 96 } as const

export function weekdaysLabel(mask: number): string {
  if (mask === WEEKDAYS.all) return '매일'
  if (mask === WEEKDAYS.workdays) return '평일'
  if (mask === WEEKDAYS.weekend) return '주말'
  return WEEKDAY_LABELS.filter((_, i) => mask & (1 << i)).join('·')
}

/** "오늘" / "3일째" */
export function elapsedLabel(days: number): string {
  return days <= 1 ? '오늘' : `${days}일째`
}

/** "다음 13:00" / "내일 09:00에 다시" / "수 09:00" */
export function nextAlarmLabel(task: Task, now = new Date()): string {
  if (!task.nextAlarmAt) return '알림 없음'
  const at = new Date(task.nextAlarmAt)
  const hm = task.nextAlarmAt.slice(11, 16)
  const dayDiff = Math.round(
    (startOfDay(at).getTime() - startOfDay(now).getTime()) / 86_400_000,
  )
  if (task.snoozedToday) return dayDiff === 1 ? `내일 ${hm}에 다시` : `${dayName(at)} ${hm}에 다시`
  if (dayDiff === 0) return `다음 ${hm}`
  if (dayDiff === 1) return `내일 ${hm}`
  return `${dayName(at)} ${hm}`
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function dayName(d: Date): string {
  return WEEKDAY_LABELS[(d.getDay() + 6) % 7]
}
