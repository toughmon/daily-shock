//! 알림 스케줄 계산. DB·Tauri에 의존하지 않는 순수 함수만 둔다 (단위 테스트 대상).

use std::collections::HashSet;

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, NaiveTime, Timelike, Weekday};

/// 월=1, 화=2, 수=4, 목=8, 금=16, 토=32, 일=64
#[allow(dead_code)]
pub const WEEKDAYS_ALL: u8 = 127;
pub const WEEKDAYS_WORKDAYS: u8 = 31;

pub fn weekday_bit(day: Weekday) -> u8 {
    1 << day.num_days_from_monday()
}

pub fn runs_on(weekdays: u8, date: NaiveDate) -> bool {
    weekdays & weekday_bit(date.weekday()) != 0
}

/// 스케줄 계산에 필요한 할 일 정보.
#[derive(Debug, Clone)]
pub struct TaskSchedule {
    pub id: String,
    pub title: String,
    pub created: NaiveDate,
    pub weekdays: u8,
    /// 정렬·중복 제거된 알림 시각
    pub alarms: Vec<NaiveTime>,
    /// "오늘은 그만"이 걸린 날짜들
    pub snoozed: HashSet<NaiveDate>,
}

/// 방해금지 시간대. `start > end`이면 자정을 넘는 구간 (예: 23:00–07:00).
#[derive(Debug, Clone, Copy)]
pub struct Dnd {
    pub enabled: bool,
    pub start: NaiveTime,
    pub end: NaiveTime,
}

impl Dnd {
    pub fn contains(&self, t: NaiveTime) -> bool {
        if !self.enabled || self.start == self.end {
            return false;
        }
        if self.start < self.end {
            t >= self.start && t < self.end
        } else {
            t >= self.start || t < self.end
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slot {
    pub task_id: String,
    pub at: NaiveDateTime,
}

/// `from..=to` (분 단위, 양끝 포함) 사이에 발송해야 할 슬롯.
/// 발송 이력(notification_log) 필터링은 호출자가 한다.
pub fn slots_between(
    tasks: &[TaskSchedule],
    from: NaiveDateTime,
    to: NaiveDateTime,
    dnd: &Dnd,
) -> Vec<Slot> {
    let mut out = Vec::new();
    if from > to {
        return out;
    }
    let mut date = from.date();
    while date <= to.date() {
        for task in tasks {
            if !runs_on(task.weekdays, date) || task.snoozed.contains(&date) {
                continue;
            }
            for &time in &task.alarms {
                let at = date.and_time(time);
                if at >= from && at <= to && !dnd.contains(time) {
                    out.push(Slot { task_id: task.id.clone(), at });
                }
            }
        }
        date = date.succ_opt().expect("date overflow");
    }
    out.sort_by(|a, b| a.at.cmp(&b.at).then_with(|| a.task_id.cmp(&b.task_id)));
    out
}

/// 한 번의 틱에서 확인할 구간.
#[derive(Debug, PartialEq, Eq)]
pub struct TickPlan {
    /// 제시각 알림 구간 (양끝 포함)
    pub due: (NaiveDateTime, NaiveDateTime),
    /// 잠자기·재시작으로 놓친 오늘 구간 (양끝 포함). 요약 알림 1개로 보낸다.
    pub missed: Option<(NaiveDateTime, NaiveDateTime)>,
}

/// 틱 사이 간격이 이보다 길면 "놓친 알림"으로 처리한다.
pub const MISSED_GAP_MINUTES: i64 = 2;

pub fn truncate_to_minute(t: NaiveDateTime) -> NaiveDateTime {
    t.with_second(0).and_then(|t| t.with_nanosecond(0)).expect("valid time")
}

/// `last`: 직전 틱(분 단위), `now`: 현재(분 단위)
pub fn plan_tick(last: Option<NaiveDateTime>, now: NaiveDateTime) -> TickPlan {
    let one = Duration::minutes(1);
    let Some(last) = last else {
        return TickPlan { due: (now, now), missed: None };
    };
    if now <= last {
        // 시계가 뒤로 갔거나 같은 분에 다시 불림. 중복은 notification_log가 막는다.
        return TickPlan { due: (now, now), missed: None };
    }
    if now - last <= Duration::minutes(MISSED_GAP_MINUTES) {
        return TickPlan { due: (last + one, now), missed: None };
    }
    let today_start = now.date().and_time(NaiveTime::MIN);
    let missed_from = (last + one).max(today_start);
    let missed_to = now - one;
    let missed = (missed_from <= missed_to).then_some((missed_from, missed_to));
    TickPlan { due: (now, now), missed }
}

/// 생성 당일 = 1일째
pub fn elapsed_days(created: NaiveDate, today: NaiveDate) -> i64 {
    ((today - created).num_days() + 1).max(1)
}

/// 압박 단계 0~3 (PRD §5)
pub fn heat(elapsed: i64) -> u8 {
    match elapsed {
        ..=1 => 0,
        2..=3 => 1,
        4..=6 => 2,
        _ => 3,
    }
}

/// 다음 알림 시각. 오늘은 그만이 걸려 있으면 내일부터 찾는다.
pub fn next_alarm(task: &TaskSchedule, now: NaiveDateTime, dnd: &Dnd) -> Option<NaiveDateTime> {
    (0..=7).find_map(|offset| {
        let date = now.date() + Duration::days(offset);
        if !runs_on(task.weekdays, date) || task.snoozed.contains(&date) {
            return None;
        }
        task.alarms
            .iter()
            .filter(|t| !dnd.contains(**t))
            .map(|t| date.and_time(*t))
            .find(|at| *at > now)
    })
}

// ---------------------------------------------------------------------------
// 화면 전기쇼크
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy)]
pub struct ShockRule {
    pub enabled: bool,
    /// 켜면 경과일이 min_days 이상인 할 일만
    pub only_old: bool,
    pub min_days: i64,
}

/// 이번 틱에 새로 울린 할 일들 (제목, 경과일) 중 쇼크로 보여줄 하나 — 가장 오래된 것.
/// 틱당 최대 한 번만 터지도록 하나만 고른다.
pub fn pick_shock<'a>(fired: &[(&'a str, i64)], rule: &ShockRule) -> Option<(&'a str, i64)> {
    if !rule.enabled {
        return None;
    }
    fired
        .iter()
        .copied()
        .filter(|&(_, days)| !rule.only_old || days >= rule.min_days)
        .max_by_key(|&(_, days)| days)
}

// ---------------------------------------------------------------------------
// 알림 문구 (PRD §5)
// ---------------------------------------------------------------------------

const COPY: [&[&str]; 4] = [
    &["오늘 시작했어요", "오늘 안에 끝내볼까요?"],
    &["아직 안 끝났어요 · {n}일째", "{n}일째 기다리는 중이에요"],
    &["벌써 {n}일째예요", "{n}일째 미루는 중 · 오늘 끝내요"],
    &["{n}일째 그대로예요. 오늘은 끝내요", "⚡ {n}일째. 이제 진짜 할 때예요"],
];

/// 단일 알림 본문. `seed`로 변형을 고른다 (같은 문구 반복 피로 방지).
pub fn single_body(elapsed: i64, seed: u32) -> String {
    let variants = COPY[heat(elapsed) as usize];
    variants[seed as usize % variants.len()].replace("{n}", &elapsed.to_string())
}

pub fn group_title(count: usize) -> String {
    format!("미완료 {count}개")
}

pub fn group_body(oldest_title: &str, count: usize) -> String {
    format!("{oldest_title} 외 {}개", count.saturating_sub(1))
}

pub fn missed_title(count: usize) -> String {
    format!("자는 동안 놓친 알림 {count}개")
}

pub const MISSED_BODY: &str = "확인하려면 클릭";

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }
    fn dt(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M").unwrap()
    }
    fn t(s: &str) -> NaiveTime {
        NaiveTime::parse_from_str(s, "%H:%M").unwrap()
    }
    fn task(id: &str, weekdays: u8, alarms: &[&str]) -> TaskSchedule {
        TaskSchedule {
            id: id.into(),
            title: id.into(),
            created: d("2026-12-01"),
            weekdays,
            alarms: alarms.iter().map(|a| t(a)).collect(),
            snoozed: HashSet::new(),
        }
    }
    const NO_DND: Dnd = Dnd { enabled: false, start: NaiveTime::MIN, end: NaiveTime::MIN };

    // 2026-12-07 = 월요일
    #[test]
    fn weekday_filter() {
        let tasks = [task("a", WEEKDAYS_WORKDAYS, &["09:00"])];
        assert_eq!(slots_between(&tasks, dt("2026-12-07 09:00"), dt("2026-12-07 09:00"), &NO_DND).len(), 1);
        // 토요일
        assert!(slots_between(&tasks, dt("2026-12-12 09:00"), dt("2026-12-12 09:00"), &NO_DND).is_empty());
    }

    #[test]
    fn snooze_only_that_day() {
        let mut a = task("a", WEEKDAYS_ALL, &["09:00"]);
        a.snoozed.insert(d("2026-12-07"));
        let tasks = [a];
        assert!(slots_between(&tasks, dt("2026-12-07 09:00"), dt("2026-12-07 09:00"), &NO_DND).is_empty());
        assert_eq!(slots_between(&tasks, dt("2026-12-08 09:00"), dt("2026-12-08 09:00"), &NO_DND).len(), 1);
    }

    #[test]
    fn dnd_wraps_midnight() {
        let dnd = Dnd { enabled: true, start: t("23:00"), end: t("07:00") };
        assert!(dnd.contains(t("23:30")));
        assert!(dnd.contains(t("06:59")));
        assert!(!dnd.contains(t("07:00")));
        assert!(!dnd.contains(t("22:59")));
        let tasks = [task("a", WEEKDAYS_ALL, &["06:30", "09:00", "23:30"])];
        let slots = slots_between(&tasks, dt("2026-12-07 00:00"), dt("2026-12-07 23:59"), &dnd);
        assert_eq!(slots.iter().map(|s| s.at).collect::<Vec<_>>(), vec![dt("2026-12-07 09:00")]);
    }

    #[test]
    fn range_is_inclusive_and_sorted() {
        let tasks = [task("b", WEEKDAYS_ALL, &["13:00", "09:00"]), task("a", WEEKDAYS_ALL, &["09:00"])];
        let slots = slots_between(&tasks, dt("2026-12-07 09:00"), dt("2026-12-07 13:00"), &NO_DND);
        let got: Vec<_> = slots.iter().map(|s| (s.task_id.as_str(), s.at)).collect();
        assert_eq!(
            got,
            vec![("a", dt("2026-12-07 09:00")), ("b", dt("2026-12-07 09:00")), ("b", dt("2026-12-07 13:00"))]
        );
    }

    #[test]
    fn plan_normal_tick() {
        let p = plan_tick(Some(dt("2026-12-07 09:00")), dt("2026-12-07 09:01"));
        assert_eq!(p, TickPlan { due: (dt("2026-12-07 09:01"), dt("2026-12-07 09:01")), missed: None });
    }

    #[test]
    fn plan_late_tick_within_gap_is_not_missed() {
        let p = plan_tick(Some(dt("2026-12-07 09:00")), dt("2026-12-07 09:02"));
        assert_eq!(p.due, (dt("2026-12-07 09:01"), dt("2026-12-07 09:02")));
        assert_eq!(p.missed, None);
    }

    #[test]
    fn plan_wake_from_sleep_only_today() {
        let p = plan_tick(Some(dt("2026-12-06 22:00")), dt("2026-12-07 10:30"));
        assert_eq!(p.due, (dt("2026-12-07 10:30"), dt("2026-12-07 10:30")));
        assert_eq!(p.missed, Some((dt("2026-12-07 00:00"), dt("2026-12-07 10:29"))));
    }

    #[test]
    fn plan_first_run_and_clock_backwards() {
        assert_eq!(plan_tick(None, dt("2026-12-07 10:00")).missed, None);
        let p = plan_tick(Some(dt("2026-12-07 10:00")), dt("2026-12-07 09:00"));
        assert_eq!(p.due, (dt("2026-12-07 09:00"), dt("2026-12-07 09:00")));
    }

    #[test]
    fn elapsed_and_heat() {
        assert_eq!(elapsed_days(d("2026-12-07"), d("2026-12-07")), 1);
        assert_eq!(elapsed_days(d("2026-12-01"), d("2026-12-07")), 7);
        assert_eq!([1, 2, 3, 4, 6, 7, 30].map(heat), [0, 1, 1, 2, 2, 3, 3]);
    }

    #[test]
    fn next_alarm_skips_snoozed_day_and_dnd() {
        let mut a = task("a", WEEKDAYS_ALL, &["06:00", "09:00", "18:00"]);
        let dnd = Dnd { enabled: true, start: t("23:00"), end: t("07:00") };
        assert_eq!(next_alarm(&a, dt("2026-12-07 10:00"), &dnd), Some(dt("2026-12-07 18:00")));
        a.snoozed.insert(d("2026-12-07"));
        assert_eq!(next_alarm(&a, dt("2026-12-07 10:00"), &dnd), Some(dt("2026-12-08 09:00")));
    }

    #[test]
    fn shock_picks_oldest_and_respects_rule() {
        let fired = [("새것", 1), ("12일", 12), ("5일", 5)];
        let on = ShockRule { enabled: true, only_old: false, min_days: 7 };
        assert_eq!(pick_shock(&fired, &on), Some(("12일", 12)));
        assert_eq!(pick_shock(&fired, &ShockRule { enabled: false, ..on }), None);
        let old = ShockRule { only_old: true, ..on };
        assert_eq!(pick_shock(&[("5일", 5), ("새것", 1)], &old), None);
        assert_eq!(pick_shock(&[("7일", 7)], &old), Some(("7일", 7))); // N일째부터
        assert_eq!(pick_shock(&[], &on), None);
    }

    #[test]
    fn copy_fills_days() {
        assert_eq!(single_body(3, 0), "아직 안 끝났어요 · 3일째");
        assert_eq!(single_body(12, 0), "12일째 그대로예요. 오늘은 끝내요");
        assert_eq!(group_body("치과 예약", 3), "치과 예약 외 2개");
    }
}
