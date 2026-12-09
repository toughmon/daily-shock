<script lang="ts">
  // 화면 전체 전기쇼크 오버레이. 마운트되면 한 번 재생하고 onDone을 부른다.
  // Tauri의 전체 화면 투명 창(클릭 통과, src/ShockApp.svelte)과 dev 미리보기가 함께 쓴다.
  import { onMount } from 'svelte'
  import type { Heat } from '../lib/api'
  import {
    cardState,
    createScene,
    drawScene,
    GLOW_MARGIN,
    GLOW_SCALE,
    glowTransform,
    SHOCK_DURATION,
    type CardState,
    type Intensity,
    type Pattern,
    uiScale,
  } from '../lib/shock'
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
    pattern,
    theme,
    freezeAt = null,
    onScene,
    onDone,
  }: {
    title: string
    days: number
    heat: Heat
    intensity?: Intensity
    reducedMotion?: boolean
    sound?: boolean
    seed: number
    /** 미리보기용: 번개 패턴·색 조합 고정 (없으면 시드로 고른다) */
    pattern?: Pattern
    theme?: number
    /** 미리보기용: 고른 패턴·색 조합을 알려 준다 */
    onScene?: (info: { pattern: Pattern; theme: number }) => void
    /** 미리보기용: 이 시점(ms)의 한 프레임만 그리고 멈춘다 */
    freezeAt?: number | null
    /** 재생이 끝나면. 프레임 수와 가장 긴 프레임 간격(ms)을 함께 준다 */
    onDone?: (stats: { frames: number; maxGap: number }) => void
  } = $props()

  let glowEl = $state<HTMLCanvasElement>()
  let coreEl = $state<HTMLCanvasElement>()
  let cardEl = $state<HTMLDivElement>()
  /** 큰 모니터에서 카드를 키우는 배율 (번개 굵기와 같은 기준) */
  const u = uiScale(window.innerWidth, window.innerHeight)
  let card = $state<CardState>({ opacity: 0, dx: 0, dy: 0, scale: 1, charge: 0, blur: 0 })
  /** 카드 테두리 빛 색 — 번개 색 조합의 첫 색 */
  let accent = $state('255, 204, 64')

  onMount(() => {
    const w = window.innerWidth
    const h = window.innerHeight
    const dpr = window.devicePixelRatio || 1

    const core = coreEl!.getContext('2d')!
    coreEl!.width = Math.round(w * dpr)
    coreEl!.height = Math.round(h * dpr)
    core.scale(dpr, dpr)

    const glow = glowEl!.getContext('2d')!
    glowEl!.width = Math.round((w + 2 * GLOW_MARGIN) * GLOW_SCALE)
    glowEl!.height = Math.round((h + 2 * GLOW_MARGIN) * GLOW_SCALE)
    glowTransform(glow)

    // 번개가 꽂힐 카드 자리 (transform 영향 없는 레이아웃 크기)
    const el = cardEl!
    const rect = {
      x: el.offsetLeft - el.offsetWidth / 2,
      y: el.offsetTop - el.offsetHeight / 2,
      w: el.offsetWidth,
      h: el.offsetHeight,
    }
    const scene = createScene(w, h, { intensity, reducedMotion, seed, pattern, theme }, rect)
    accent = scene.accent
    onScene?.({ pattern: scene.pattern, theme: scene.theme })
    const layers = { glow, core }

    const render = (t: number) => {
      drawScene(layers, scene, t)
      card = cardState(t, scene)
    }

    if (freezeAt !== null) {
      render(freezeAt)
      return
    }

    if (sound) playZap(intensity)
    const start = performance.now()
    let raf = 0
    let frames = 0
    let last = start
    let maxGap = 0
    const frame = (now: number) => {
      const t = now - start
      frames++
      maxGap = Math.max(maxGap, now - last)
      last = now
      render(t)
      if (t < SHOCK_DURATION) raf = requestAnimationFrame(frame)
      else onDone?.({ frames, maxGap: Math.round(maxGap) })
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  })
</script>

<div class="overlay" aria-hidden="true" style:--u={u}>
  <canvas class="glow" bind:this={glowEl} style:--m="{GLOW_MARGIN}px"></canvas>
  <canvas class="core" bind:this={coreEl}></canvas>
  <div
    class="card"
    bind:this={cardEl}
    style:opacity={card.opacity}
    style:transform="translate(-50%, -50%) translate({card.dx}px, {card.dy}px) scale({card.scale})"
    style:filter={card.blur > 0.05 ? `blur(${card.blur}px)` : null}
    style:--charge={card.charge}
    style:--accent={accent}
  >
    <span class="mark"><Icon name="bolt" size={Math.round(26 * u)} /></span>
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
    overflow: hidden;
  }
  canvas {
    position: absolute;
  }
  .core {
    inset: 0;
    width: 100%;
    height: 100%;
  }
  /* 저해상도로 그려 CSS로 번지게 한다. 화면 밖까지 넓혀 가장자리가 갉히지 않게 */
  .glow {
    left: calc(-1 * var(--m));
    top: calc(-1 * var(--m));
    width: calc(100% + 2 * var(--m));
    height: calc(100% + 2 * var(--m));
    filter: blur(7px);
  }

  /* 크기는 모두 --u(화면 배율)를 곱한다 — transform scale은 글자를 흐리게 만든다 */
  .card {
    position: absolute;
    left: 50%;
    top: 44%;
    min-width: calc(320px * var(--u));
    max-width: min(calc(600px * var(--u)), 80vw);
    display: flex;
    align-items: center;
    gap: calc(18px * var(--u));
    padding: calc(22px * var(--u)) calc(30px * var(--u)) calc(22px * var(--u)) calc(22px * var(--u));
    border-radius: calc(22px * var(--u));
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0) 40%),
      rgba(24, 24, 27, 0.9);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.08),
      0 0 0 1px rgba(var(--accent), calc(0.14 + 0.6 * var(--charge))),
      0 0 calc((18px + 46px * var(--charge)) * var(--u)) rgba(var(--accent), calc(0.45 * var(--charge))),
      0 calc(28px * var(--u)) calc(70px * var(--u)) rgba(0, 0, 0, 0.55),
      0 4px 14px rgba(0, 0, 0, 0.35);
    color: #f5f5f7;
    -webkit-backdrop-filter: blur(24px) saturate(1.4);
    backdrop-filter: blur(24px) saturate(1.4);
    will-change: transform, opacity;
  }
  .card p {
    margin: 0;
  }
  .mark {
    flex-shrink: 0;
    width: calc(54px * var(--u));
    height: calc(54px * var(--u));
    display: grid;
    place-items: center;
    border-radius: calc(15px * var(--u));
    background:
      radial-gradient(circle at 50% 40%, rgba(var(--accent), calc(0.1 + 0.25 * var(--charge))), transparent 70%),
      linear-gradient(180deg, #2e2e32, #1f1f22);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.07),
      inset 0 1px 0 rgba(255, 255, 255, 0.08);
    color: #ffd60a;
    filter: drop-shadow(0 0 calc(10px * var(--charge)) rgba(var(--accent), 0.8));
  }
  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: calc(7px * var(--u));
  }
  .title {
    font-weight: 650;
    font-size: calc(26px * var(--u));
    line-height: 1.23;
    font-family: var(--font);
    letter-spacing: -0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    display: flex;
    align-items: center;
    gap: calc(8px * var(--u));
    font-weight: 500;
    font-size: calc(14px * var(--u));
    line-height: 1.4;
    font-family: var(--font);
    color: rgba(235, 235, 245, 0.6);
  }
</style>
