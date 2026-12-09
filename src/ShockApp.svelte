<script lang="ts">
  // 오버레이 창의 루트. Rust가 보내는 shock:play마다 효과를 한 번 재생하고 shock_done으로 알린다.
  import { onMount } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { listen } from '@tauri-apps/api/event'
  import ShockOverlay from './components/ShockOverlay.svelte'
  import type { Heat } from './lib/api'

  interface Payload {
    title: string
    days: number
    heat: Heat
    seed: number
  }

  let current = $state<Payload | null>(null)
  let run = $state(0)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

  const trace = (msg: string) => invoke('shock_trace', { msg }).catch(() => {})

  onMount(() => {
    trace(`mounted ${innerWidth}x${innerHeight}`)
    window.addEventListener('error', (e) => trace(`error: ${e.message}`))
    const unlisten = listen<Payload>('shock:play', async (e) => {
      trace(`play received ${innerWidth}x${innerHeight} visibility=${document.visibilityState}`)
      // 창 크기가 화면에 맞춰진 뒤 캔버스를 잡도록 두 프레임 기다린다
      await nextFrame()
      await nextFrame()
      current = e.payload
      run++
      trace(`overlay mounted ${innerWidth}x${innerHeight}`)
    })
    return () => unlisten.then((f) => f())
  })

  function done({ frames, maxGap }: { frames: number; maxGap: number }) {
    trace(`done frames=${frames} maxGap=${maxGap}ms`)
    current = null
    invoke('shock_done')
  }
</script>

{#if current}
  {#key run}
    <ShockOverlay
      title={current.title}
      days={current.days}
      heat={current.heat}
      seed={current.seed}
      intensity={2}
      reducedMotion={reduced.matches}
      onDone={done}
    />
  {/key}
{/if}

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: var(--font);
  }
</style>
