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

/** 목록 보조 줄: "다음 13:00 · 평일 · 메모" / "내일 09:00에 다시" */
export function taskSubtitle(task: Task, now = new Date()): string {
  const next = nextAlarmLabel(task, now)
  if (task.snoozedToday) return next
  return [next, weekdaysLabel(task.weekdays), task.memo.trim() ? '메모' : null]
    .filter(Boolean)
    .join(' · ')
}

export function nextAlarmLabel(task: Task, now = new Date()): string {
  if (!task.nextAlarmAt) return '알림 없음'
  const at = parseLocal(task.nextAlarmAt)
  const hm = task.nextAlarmAt.slice(11, 16)
  const diff = dayDiff(at, now)
  const day = diff === 0 ? '' : diff === 1 ? '내일 ' : `${dayName(at)} `
  if (task.snoozedToday) return `${day}${hm}에 다시`
  return diff === 0 ? `다음 ${hm}` : `${day}${hm}`
}

/** 빠른 추가 입력창 힌트: ["09:00","13:30"] → "09·13:30" */
export function alarmsHint(alarms: string[]): string {
  return alarms.map((a) => (a.endsWith(':00') ? a.slice(0, 2) : a)).join('·')
}

/** "12월 1일" */
export function dateLabel(iso: string): string {
  const d = parseLocal(iso)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/** 'YYYY-MM-DDTHH:MM:SS' (타임존 없음)을 로컬 시각으로 */
export function parseLocal(iso: string): Date {
  const [date, time = '00:00:00'] = iso.split('T')
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi, s] = time.split(':').map(Number)
  return new Date(y, mo - 1, d, h, mi, s || 0)
}

export const pad2 = (n: number) => String(n).padStart(2, '0')

function dayDiff(a: Date, b: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((start(a) - start(b)) / 86_400_000)
}

function dayName(d: Date): string {
  return WEEKDAY_LABELS[(d.getDay() + 6) % 7]
}
