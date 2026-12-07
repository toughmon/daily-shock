<script lang="ts">
  import { onMount } from 'svelte'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { events } from './lib/api'
  import { refresh, store } from './lib/store.svelte'
  import DetailView from './views/DetailView.svelte'
  import ListView from './views/ListView.svelte'
  import OnboardingView from './views/OnboardingView.svelte'
  import SettingsView from './views/SettingsView.svelte'

  type View = { name: 'list' } | { name: 'detail'; id: string } | { name: 'settings' }

  let view = $state<View>({ name: 'list' })
  let focusId = $state<string | null>(null)

  const toList = () => (view = { name: 'list' })

  // 브라우저 미리보기 전용: /?done, /?detail, /?settings, /?toast, /?onboarding, /?empty
  function applyPreview() {
    const q = new URLSearchParams(location.search)
    if (q.has('done')) store.tab = 'done'
    if (q.has('detail')) view = { name: 'detail', id: q.get('detail') || '3' }
    if (q.has('settings')) view = { name: 'settings' }
    if (q.has('toast')) store.toast = { id: '6', title: '여권 사진 찍기' }
  }

  onMount(() => {
    refresh()
    if (import.meta.env.DEV) applyPreview()
    const subs = [
      events.onTasksChanged(refresh),
      events.onNavigate(() => (view = { name: 'settings' })),
      events.onFocusTask((id) => {
        view = { name: 'list' }
        focusId = id
      }),
      // 팝오버가 다시 열릴 때 경과일·다음 알림 시각 갱신
      getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (focused) refresh()
      }),
    ]
    return () => subs.forEach((p) => p.then((unlisten) => unlisten()))
  })
</script>

{#if store.error}
  <div class="error" role="alert">{store.error}</div>
{/if}

{#if store.settings && !store.settings.onboarded}
  <OnboardingView />
{:else if view.name === 'list'}
  <ListView
    bind:focusId
    onOpen={(id) => (view = { name: 'detail', id })}
    onSettings={() => (view = { name: 'settings' })}
  />
{:else if view.name === 'detail'}
  {#key view.id}
    <DetailView id={view.id} onBack={toList} />
  {/key}
{:else}
  <SettingsView onBack={toList} />
{/if}

<style>
  .error {
    position: absolute;
    top: calc(var(--header-h) + var(--xs));
    left: var(--sm);
    right: var(--sm);
    z-index: 20;
    padding: var(--sm) var(--md);
    border-radius: var(--r);
    background: var(--danger);
    color: #fff;
    font: var(--t-label);
  }
</style>
