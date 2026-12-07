<script lang="ts">
  import { onMount } from 'svelte'
  import { getVersion } from '@tauri-apps/api/app'
  import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
  import { api } from '../lib/api'
  import { report, store, updateSettings } from '../lib/store.svelte'
  import Icon from '../components/Icon.svelte'
  import TimeChips from '../components/TimeChips.svelte'
  import Toggle from '../components/Toggle.svelte'
  import WeekdayPicker from '../components/WeekdayPicker.svelte'

  let { onBack }: { onBack: () => void } = $props()

  let autostart = $state(false)
  let version = $state('')
  let testSent = $state(false)

  onMount(async () => {
    try {
      ;[autostart, version] = await Promise.all([isEnabled(), getVersion()])
    } catch (err) {
      report(err)
    }
  })

  async function setAutostart(on: boolean) {
    try {
      await (on ? enable() : disable())
      autostart = await isEnabled()
    } catch (err) {
      report(err)
    }
  }

  async function sendTest() {
    try {
      await api.sendTestNotification()
      testSent = true
      setTimeout(() => (testSent = false), 2000)
    } catch (err) {
      report(err)
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onBack()
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<header class="view-header">
  <div class="left">
    <button type="button" class="icon-btn" aria-label="뒤로" onclick={onBack}>
      <Icon name="chevron-left" />
    </button>
    <h1>설정</h1>
  </div>
</header>

{#if store.settings}
  {@const s = store.settings}
  <div class="view-body settings">
    <p class="group-label">새 할 일 기본값</p>
    <div class="group">
      <div class="row stack">
        <span>기본 알림 시각</span>
        <TimeChips value={s.defaultAlarms} onChange={(defaultAlarms) => updateSettings({ defaultAlarms })} />
      </div>
      <div class="row stack">
        <span>기본 반복 요일</span>
        <WeekdayPicker
          value={s.defaultWeekdays}
          onChange={(defaultWeekdays) => updateSettings({ defaultWeekdays })}
        />
      </div>
    </div>

    <p class="group-label">알림</p>
    <div class="group">
      <div class="row">
        <span>방해금지</span>
        <Toggle label="방해금지" checked={s.dndEnabled} onChange={(dndEnabled) => updateSettings({ dndEnabled })} />
      </div>
      {#if s.dndEnabled}
        <div class="row">
          <span class="sub">시간대</span>
          <span class="range">
            <input
              type="time"
              aria-label="방해금지 시작"
              value={s.dndStart}
              onchange={(e) => e.currentTarget.value && updateSettings({ dndStart: e.currentTarget.value })}
            />
            –
            <input
              type="time"
              aria-label="방해금지 끝"
              value={s.dndEnd}
              onchange={(e) => e.currentTarget.value && updateSettings({ dndEnd: e.currentTarget.value })}
            />
          </span>
        </div>
      {/if}
      <div class="row">
        <span>알림 소리</span>
        <Toggle label="알림 소리" checked={s.soundEnabled} onChange={(soundEnabled) => updateSettings({ soundEnabled })} />
      </div>
      <div class="row">
        <span>알림 테스트</span>
        <button type="button" class="btn-secondary" onclick={sendTest}>
          {testSent ? '보냈어요' : '보내보기'}
        </button>
      </div>
    </div>

    <p class="group-label">앱</p>
    <div class="group">
      <div class="row">
        <span>로그인 시 실행</span>
        <Toggle label="로그인 시 실행" checked={autostart} onChange={setAutostart} />
      </div>
    </div>

    <p class="note">
      알림이 오지 않으면 시스템 설정 › 알림에서 DailyShock을 허용해 주세요.
    </p>

    <div class="about">
      <span>DailyShock {version}</span>
      <button type="button" class="btn-text danger" onclick={() => api.quitApp()}>DailyShock 종료</button>
    </div>
  </div>
{/if}

<style>
  .left {
    display: flex;
    align-items: center;
    gap: var(--xs);
    margin-left: calc(-1 * var(--sm));
  }
  h1 {
    margin: 0;
    font: var(--t-title-md);
    letter-spacing: var(--ls-title-md);
  }

  .settings {
    padding: var(--md) var(--lg) var(--lg);
  }
  .group-label {
    font: var(--t-label);
    color: var(--text-2);
    margin: var(--md) 0 var(--xs) var(--xs);
  }
  .group-label:first-child {
    margin-top: 0;
  }
  .group {
    border-radius: var(--r-group);
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .row {
    min-height: 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sm);
    padding: var(--xs) var(--md);
  }
  .row + .row {
    border-top: 1px solid var(--border);
  }
  .row.stack {
    flex-direction: column;
    align-items: stretch;
    gap: var(--sm);
    padding: var(--md);
  }
  .sub {
    color: var(--text-2);
  }
  .range {
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
    color: var(--text-2);
  }
  .range input {
    font: var(--t-body);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: var(--r-sm);
    background: var(--surface-2);
    padding: 2px var(--xs);
  }
  .note {
    margin: var(--md) var(--xs) 0;
    font: var(--t-label);
    color: var(--text-2);
  }
  .about {
    margin-top: var(--xl);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sm);
    font: var(--t-label);
    color: var(--text-2);
  }
</style>
