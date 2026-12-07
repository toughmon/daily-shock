<script lang="ts">
  import { onMount } from 'svelte'
  import { getVersion } from '@tauri-apps/api/app'
  import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
  import { api } from '../lib/api'
  import { report, store, updateSettings } from '../lib/store.svelte'
  import Icon from '../components/Icon.svelte'
  import TimeChips from '../components/TimeChips.svelte'
  import TimePicker from '../components/TimePicker.svelte'
  import Toggle from '../components/Toggle.svelte'
  import WeekdayPicker from '../components/WeekdayPicker.svelte'

  let { onBack }: { onBack: () => void } = $props()

  let autostart = $state(false)
  let version = $state('')
  let testSent = $state(false)
  /** 방해금지 시각 피커: 시작/끝 중 어느 쪽을 고치는지 */
  let editing = $state<'dndStart' | 'dndEnd' | null>(null)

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

<header class="view-header start">
  <button type="button" class="icon-btn" aria-label="뒤로" onclick={onBack}>
    <Icon name="chevron-left" />
  </button>
  <h1>설정</h1>
</header>

{#if store.settings}
  {@const s = store.settings}
  <div class="view-body settings">
    <div class="group-wrap">
      <h3>새 할 일 기본값</h3>
      <div class="group">
        <div class="row stack">
          <span>기본 알림 시각</span>
          <TimeChips
            compact
            value={s.defaultAlarms}
            onChange={(defaultAlarms) => updateSettings({ defaultAlarms })}
          />
        </div>
        <div class="row stack">
          <WeekdayPicker
            variant="row"
            label="기본 반복 요일"
            value={s.defaultWeekdays}
            onChange={(defaultWeekdays) => updateSettings({ defaultWeekdays })}
          />
        </div>
      </div>
    </div>

    <div class="group-wrap">
      <h3>알림</h3>
      <div class="group">
        <div class="row">
          <span>방해금지</span>
          <Toggle
            label="방해금지"
            checked={s.dndEnabled}
            onChange={(dndEnabled) => updateSettings({ dndEnabled })}
          />
        </div>
        {#if s.dndEnabled}
          <div class="row dnd">
            <span class="sub">시간대</span>
            <span class="range">
              <button
                type="button"
                class="time"
                class:active={editing === 'dndStart'}
                aria-label="방해금지 시작 {s.dndStart}"
                onclick={() => (editing = editing === 'dndStart' ? null : 'dndStart')}>{s.dndStart}</button
              >
              <span class="sub">–</span>
              <button
                type="button"
                class="time"
                class:active={editing === 'dndEnd'}
                aria-label="방해금지 끝 {s.dndEnd}"
                onclick={() => (editing = editing === 'dndEnd' ? null : 'dndEnd')}>{s.dndEnd}</button
              >
            </span>
            {#if editing}
              {@const key = editing}
              <div class="pop">
                {#key key}
                  <TimePicker
                    initial={s[key]}
                    confirmLabel="확인"
                    onConfirm={(t) => {
                      updateSettings({ [key]: t })
                      editing = null
                    }}
                    onCancel={() => (editing = null)}
                  />
                {/key}
              </div>
            {/if}
          </div>
        {/if}
        <div class="row">
          <span>알림 소리</span>
          <Toggle
            label="알림 소리"
            checked={s.soundEnabled}
            onChange={(soundEnabled) => updateSettings({ soundEnabled })}
          />
        </div>
        <div class="row">
          <span>알림 테스트</span>
          <button type="button" class="test" class:sent={testSent} onclick={sendTest}>
            {testSent ? '보냈어요' : '보내보기'}
          </button>
        </div>
      </div>
    </div>

    <div class="group-wrap">
      <h3>전기쇼크</h3>
      <div class="group">
        <div class="row">
          <span>화면 전기쇼크</span>
          <Toggle
            label="화면 전기쇼크"
            checked={s.shockEnabled}
            onChange={(shockEnabled) => updateSettings({ shockEnabled })}
          />
        </div>
        {#if s.shockEnabled}
          <div class="row">
            <span>오래된 할 일만</span>
            <Toggle
              label="오래된 할 일만"
              checked={s.shockOnlyOld}
              onChange={(shockOnlyOld) => updateSettings({ shockOnlyOld })}
            />
          </div>
          {#if s.shockOnlyOld}
            <div class="row">
              <span class="sub">기준</span>
              <span class="stepper">
                <button
                  type="button"
                  aria-label="하루 줄이기"
                  disabled={s.shockMinDays <= 1}
                  onclick={() => updateSettings({ shockMinDays: s.shockMinDays - 1 })}>−</button
                >
                <span class="days">{s.shockMinDays}일째부터</span>
                <button
                  type="button"
                  aria-label="하루 늘리기"
                  disabled={s.shockMinDays >= 99}
                  onclick={() => updateSettings({ shockMinDays: s.shockMinDays + 1 })}>+</button
                >
              </span>
            </div>
          {/if}
          <div class="row">
            <span>미리보기</span>
            <button type="button" class="test" onclick={() => api.previewShock()}>쇼크 보내기</button>
          </div>
        {/if}
      </div>
      <p class="note">
        알림 시각에 화면 전체에 번개가 쳐요 (1.3초, 클릭은 그대로 통과). 시스템의 "동작 줄이기"를 켜면 은은한 빛으로 바뀌어요.
      </p>
    </div>

    <div class="group-wrap">
      <h3>앱</h3>
      <div class="group">
        <div class="row">
          <span>로그인 시 실행</span>
          <Toggle label="로그인 시 실행" checked={autostart} onChange={setAutostart} />
        </div>
      </div>
    </div>

    <p class="note">알림이 오지 않으면 시스템 설정 › 알림에서 DailyShock을 허용해 주세요.</p>

    <div class="about">
      <span>DailyShock {version}</span>
      <button type="button" class="quit" onclick={() => api.quitApp()}>DailyShock 종료</button>
    </div>
  </div>
{/if}

<style>
  .view-header.start {
    justify-content: flex-start;
  }
  h1 {
    margin: 0;
    font: var(--t-title-md);
    letter-spacing: var(--ls-title-md);
  }

  .settings {
    padding: var(--md) var(--lg);
    display: flex;
    flex-direction: column;
    gap: var(--md);
  }
  .group-wrap {
    display: flex;
    flex-direction: column;
    gap: var(--xs);
  }
  h3 {
    margin: 0;
    padding: 0 var(--xs);
    font: var(--t-label);
    color: var(--text-2);
  }
  .group {
    border-radius: var(--r-group);
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .row {
    position: relative;
    min-height: 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sm);
    padding: 0 var(--md);
    font: var(--t-body);
  }
  .row + .row {
    border-top: 1px solid var(--border);
  }
  .row.stack {
    flex-direction: column;
    align-items: stretch;
    gap: var(--sm);
    padding: var(--sm) var(--md);
  }
  .sub {
    color: var(--text-2);
  }
  .range {
    display: inline-flex;
    align-items: center;
    gap: var(--xs);
  }
  .time {
    padding: 0 var(--sm);
    border-radius: var(--r-sm);
    background: var(--surface-2);
    font: var(--t-body);
    color: var(--text);
    box-shadow: 0 0 0 1px transparent;
    transition: box-shadow var(--fast) var(--ease);
  }
  .time.active {
    box-shadow: 0 0 0 2px var(--accent);
  }
  .pop {
    position: absolute;
    right: var(--md);
    top: calc(100% - var(--xs));
    z-index: 20;
  }
  .test {
    height: 28px;
    padding: 0 var(--sm);
    border-radius: var(--r);
    background: var(--surface-2);
    border: 1px solid var(--border);
    font: var(--t-label);
    color: var(--text);
  }
  .test.sent {
    background: var(--surface);
    color: var(--success);
  }
  .group-wrap .note {
    margin-top: var(--xs);
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: var(--sm);
  }
  .stepper button {
    width: 24px;
    height: 24px;
    border-radius: var(--r-sm);
    background: var(--surface-2);
    border: 1px solid var(--border);
    font: var(--t-body-strong);
    color: var(--text);
  }
  .stepper .days {
    min-width: 64px;
    text-align: center;
    font: var(--t-body-strong);
  }
  .note {
    padding: 0 var(--xs);
    font: var(--t-label);
    color: var(--text-2);
  }
  /* 내용이 짧으면 바닥에 붙는다 (시안 C) */
  .about {
    margin-top: auto;
    padding-bottom: var(--sm);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--xs);
  }
  .about span {
    font: var(--t-label);
    color: var(--text-2);
  }
  .quit {
    font: var(--t-body);
    color: var(--danger);
  }
</style>
