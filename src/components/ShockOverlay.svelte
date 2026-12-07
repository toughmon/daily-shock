<script lang="ts">
  // 화면 전체 전기쇼크 오버레이. 마운트되면 한 번 재생하고 onDone을 부른다.
  // 나중에 Tauri의 전체 화면 투명 창(클릭 통과)에 이 컴포넌트를 그대로 띄운다.
  import { onMount } from 'svelte'
  import type { Heat } from '../lib/api'
  import { cardState, createScene, drawScene, SHOCK_DURATION, type Intensity } from '../lib/shock'
  import { playZap } from '../lib/zap'
  import HeatBadge from './HeatBadge.svelte'
  import Icon from './Icon.svelte'

  let {
    title,
    days,
    heat,
    intensity = 2,
    reducedMotion = false,
    sound = false,
    seed,
    freezeAt = null,
    onDone,
  }: {
    title: string
    days: number
    heat: Heat
    intensity?: Intensity
    reducedMotion?: boolean
    sound?: boolean
    seed: number
    /** 미리보기용: 이 시점(ms)의 한 프레임만 그리고 멈춘다 */
    freezeAt?: number | null
    onDone?: () => void
  } = $props()

  let canvas = $state<HTMLCanvasElement>()
  let t = $state(0)
  const opts = $derived({ intensity, reducedMotion, seed })
  const card = $derived(cardState(t, opts))

  onMount(() => {
    const el = canvas!
    const ctx = el.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const w = window.innerWidth
    const h = window.innerHeight
    el.width = Math.round(w * dpr)
    el.height = Math.round(h * dpr)
    ctx.scale(dpr, dpr)
    const scene = createScene(w, h, opts)

    if (freezeAt !== null) {
      t = freezeAt
      drawScene(ctx, scene, freezeAt)
      return
    }

    if (sound) playZap(intensity)
    const start = performance.now()
    let raf = 0
    const frame = (now: number) => {
      t = now - start
      drawScene(ctx, scene, t)
      if (t < SHOCK_DURATION) raf = requestAnimationFrame(frame)
      else {
        ctx.clearRect(0, 0, w, h)
        onDone?.()
      }
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  })
</script>

<div class="overlay" aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <div
    class="card"
    style:opacity={card.opacity}
    style:transform="translate(-50%, -50%) translate({card.dx}px, {card.dy}px) scale({card.scale})"
  >
    <span class="mark"><Icon name="bolt" size={28} /></span>
    <div class="text">
      <p class="title">{title}</p>
      <p class="sub">
        <HeatBadge {days} {heat} />
        <span>아직 안 끝났어요</span>
      </p>
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 1000;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .card {
    position: absolute;
    left: 50%;
    top: 42%;
    max-width: min(640px, 80vw);
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 20px 32px 20px 20px;
    border-radius: 20px;
    background: rgba(30, 30, 32, 0.92);
    border: 1px solid #38383c;
    box-shadow:
      0 0 0 1px rgba(255, 214, 10, 0.25),
      0 0 40px rgba(255, 214, 10, 0.25),
      0 20px 50px rgba(0, 0, 0, 0.5);
    color: #f5f5f7;
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
    will-change: transform, opacity;
  }
  .mark {
    flex-shrink: 0;
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    border-radius: 14px;
    background: #2a2a2d;
    border: 1px solid #38383c;
    color: #ffd60a;
  }
  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .title {
    font: 700 28px/34px var(--font);
    letter-spacing: -0.3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    display: flex;
    align-items: center;
    gap: var(--sm);
    font: 400 15px/20px var(--font);
    color: #9d9da1;
  }
</style>
