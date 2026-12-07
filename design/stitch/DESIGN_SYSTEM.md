---
name: "DailyShock — Electric Calm"
description: "macOS native menu bar popover design system with achromatic vibrancy surfaces, Shock Yellow (#FFD60A) precision accents, and 4-stage elapsed-day pressure badges."
---

## Overview

DailyShock (데일리쇼크) is a macOS menu bar utility for relentless, deadline-free task reminders. Its visual language is **"Electric shock, yet calm"** — a quiet, achromatic macOS-native vibrancy surface punctuated by a single high-voltage Shock Yellow (`#FFD60A`) accent. Nothing is cute or ornamental; hierarchy comes strictly from tight 8pt spacing, crisp 1.5px SF Symbols-style line icons, and tabular numbers.

Target users expect native macOS precision: fixed `360 × 520pt` popover geometry (`12pt` corner radius, `1px` hairline border, soft ambient shadow, no top pointer arrow), keyboard-first navigation, and effortless Light and Dark mode parity.

## Colors

The palette is strictly achromatic at its base so that elapsed-day pressure badges and the single Shock Yellow accent carry immediate signal without visual noise.

- **Shock Yellow (`shock-yellow`):** `#FFD60A` — used exclusively for primary action buttons, active checkbox fills, keyboard focus rings, and the lightning bolt mark. Never applied to large background areas.
- **Elapsed-Day Heat Stages (`heat-0` to `heat-3`):** Badge-only semantic progression. Stage 0 (오늘) is neutral gray; Stage 1 (2–3일) is `#FFD60A` with `#1D1D1F` text; Stage 2 (4–6일) is `#FF9F0A`; Stage 3 (7일+) is `#FF3B30` (light) / `#FF453A` (dark) paired with a bolt icon and a 2pt left edge bar.
- **Surfaces (`bg`, `surface`, `surface-secondary`):** Translucent vibrancy-inspired neutral grays in both Light (`#F6F6F6`) and Dark (`#1E1E20`) modes.

```yaml
colors:
  shock-yellow: "#FFD60A"
  on-shock-yellow: "#1D1D1F"
  heat-0: "#8E8E93"
  heat-1: "#FFD60A"
  heat-2: "#FF9F0A"
  light:
    bg: "#F6F6F6"
    surface: "#FFFFFF"
    on-surface: "#1D1D1F"
    surface-secondary: "#EFEFF0"
    on-surface-secondary: "#65656A"
    border: "#E5E5E7"
    accent-ink: "#B38F00"
    heat-3: "#D43128"
    danger: "#D43128"
    success: "#24883D"
    canvas-bg: "#ECECEE"
  dark:
    bg: "#1E1E20"
    surface: "#2A2A2D"
    on-surface: "#F5F5F7"
    surface-secondary: "#353539"
    on-surface-secondary: "#9D9DA1"
    border: "#38383C"
    accent-ink: "#FFD60A"
    heat-3: "#FF453A"
    danger: "#FF6961"
    success: "#30D158"
    canvas-bg: "#141416"
```

## Typography

DailyShock pairs **Noto Sans KR** (substituting for Pretendard on Google Fonts) with **JetBrains Mono** for time-picker numerals, enforcing `tabular-nums` on all times, day counts, and counters.

**Icons:** Do not load or use Material Symbols. Render all icons as crisp inline `<svg>` elements in SF Symbols style (`stroke="currentColor"`, `stroke-width="1.5"`, `stroke-linecap="round"`, `stroke-linejoin="round"`): bolt, moon, gear, check, plus, trash, and chevron.

```yaml
typography:
  title-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Noto Sans KR"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.15px
  body-md:
    fontFamily: "Noto Sans KR"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  body-strong:
    fontFamily: "Noto Sans KR"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
  badge-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.5px
```

## Layout & Spacing

The popover is a fixed `360 × 520px` single-column container built on a strict **8px grid** (`4px` half-step for micro-alignments). Horizontal window padding is `16px`; header height is `44px`; list row height is `52px`; bottom quick-add input bar height is `48px`.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
```

## Elevation & Depth

macOS vibrancy material is simulated with translucent neutral fills (`rgba(246,246,246,0.92)` in Light, `rgba(30,30,32,0.92)` in Dark) paired with `backdrop-filter: blur(20px)`, a crisp `1px` hairline border (`rgba(0,0,0,0.10)` / `rgba(255,255,255,0.10)`), and a soft ambient popover shadow (`0 12px 32px rgba(0,0,0,0.14)` in Light, `0 16px 40px rgba(0,0,0,0.45)` in Dark). Internal list rows and grouped settings boxes use subtle surface contrast and `1px` hairlines rather than drop shadows.

## Shapes

Corners follow macOS Sequoia/Sonoma geometry: `12px` for the popover window, `10px` for grouped settings containers and notification banners, `8px` for buttons and row hover highlights, and `9999px` (pill) for elapsed-day badges, time chips, and circular checkboxes.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  group: 10px
  window: 12px
  pill: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and understated—never bouncy or decorative. Interactive state transitions land in `120ms`; row collapse and view transitions complete in `200ms` using `cubic-bezier(0.2, 0.8, 0.2, 1)`. The task completion micro-interaction spans `400ms`: checkbox yellow fill + check draw (`0ms`), 4 small spark ticks (`120ms`), left-to-right strikethrough (`200ms`), and row collapse (`400ms`).

```yaml
motion:
  fast:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
  standard:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
  complete-collapse:
    duration: 400ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, calm, and persistent—like a friend who taps you on the shoulder without nagging or cheering. Short Korean sentences; no exclamation marks or fluff.
- **Terminology:** "진행중", "완료", "오늘은 그만", "되살리기", "알림 시각", "반복 요일". Never use "저장", "나중에", or "전체 일시정지".
- **Empty & Permission States:** Empty state says `"찔러줄 일이 없어요"` with subcopy `"할 일을 추가하면 끝낼 때까지 매일 알려드려요"`. Denied notification state shows a slim red banner `"알림이 꺼져 있어요 · 설정 열기"`.
- **Numbers & Time:** 24-hour `HH:MM` format (`09:00`, `13:00`, `18:00`) and elapsed days (`오늘`, `3일째`, `5일째`, `12일째`) always rendered with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
