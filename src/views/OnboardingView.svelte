<script lang="ts">
  // 첫 실행 1장 온보딩 — 시안 ③ 설정 · 첫 실행 온보딩
  import { enable } from '@tauri-apps/plugin-autostart'
  import { api } from '../lib/api'
  import { report, updateSettings } from '../lib/store.svelte'
  import Icon from '../components/Icon.svelte'

  let busy = $state(false)

  async function start() {
    busy = true
    try {
      // macOS는 앱이 처음 알림을 보낼 때 허용 여부를 묻는다
      await api.sendTestNotification()
      // 개발 빌드에서 켜면 dev 바이너리가 로그인 항목에 등록되므로 배포 빌드에서만
      if (import.meta.env.PROD) await enable()
      await updateSettings({ onboarded: true })
    } catch (err) {
      report(err)
    } finally {
      busy = false
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') api.hidePopover()
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="onboarding">
  <div class="mark"><Icon name="bolt" size={28} /></div>
  <div class="copy">
    <h1>끝낼 때까지 매일 찔러드릴게요</h1>
    <ul>
      <li>기한 없음 · 캘린더 없음</li>
      <li>정한 시각마다 조용히 알림</li>
      <li>완료해야만 멈춥니다</li>
    </ul>
  </div>
  <div class="cta">
    <button type="button" onclick={start} disabled={busy}>알림 허용하기</button>
    <p>로그인 시 자동으로 실행돼요 · 설정에서 끌 수 있어요</p>
  </div>
</div>

<style>
  .onboarding {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--xl);
    padding: var(--xxl);
    text-align: center;
  }
  .mark {
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    border-radius: var(--r-group);
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--accent);
  }
  .copy {
    display: flex;
    flex-direction: column;
    gap: var(--md);
  }
  h1 {
    margin: 0;
    font: var(--t-title-lg);
    letter-spacing: var(--ls-title-lg);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--xs);
    font: var(--t-body);
    color: var(--text-2);
  }
  .cta {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--md);
  }
  button {
    width: 100%;
    height: 36px;
    border-radius: var(--r);
    background: var(--accent);
    color: var(--on-accent);
    font: var(--t-body-strong);
  }
  button:hover {
    filter: brightness(0.96);
  }
  p {
    font: var(--t-label);
    color: var(--text-2);
  }
</style>
