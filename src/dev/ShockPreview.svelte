<script lang="ts">
  // dev 전용: 전기쇼크 효과 미리보기. 가짜 바탕화면 위에서 재생한다.
  //   /src/dev/shock-preview.html
  //   ?t=300          그 시점 한 프레임에서 멈춤 (스크린샷 비교용)
  //   ?seed=42        번개 모양 고정
  //   ?intensity=1|2|3  ?reduced  ?days=12  ?panel=0(조절판 숨김)
  //   ?pattern=fork     번개 패턴 고정 (converge|fork|chain|arc|sky|barrage|corners)
  //   ?theme=3          색 조합 고정 (THEMES 인덱스)
  import { onMount } from 'svelte'
  import ShockOverlay from '../components/ShockOverlay.svelte'
  import type { Heat } from '../lib/api'
  import {
    PATTERN_LABELS,
    PATTERNS,
    randomSeed,
    SHOCK_DURATION,
    THEMES,
    type Intensity,
    type Pattern,
  } from '../lib/shock'

  const q = new URLSearchParams(location.search)
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : null)

  let title = $state(q.get('title') ?? '치과 예약')
  let days = $state(num('days') ?? 12)
  let intensity = $state<Intensity>((num('intensity') as Intensity) ?? 2)
  let reducedMotion = $state(q.has('reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches)
  let sound = $state(false)
  const freezeAt = num('t')
  /** 빈 값이면 매번 시드로 고른다 */
  let pattern = $state<Pattern | ''>((q.get('pattern') as Pattern) ?? '')
  let theme = $state<number | ''>(num('theme') ?? '')
  let picked = $state('')
  const showPanel = q.get('panel') !== '0'

  let seed = $state(num('seed') ?? randomSeed())
  let run = $state(0)
  let playing = $state(false)

  const heat = $derived((days <= 1 ? 0 : days <= 3 ? 1 : days <= 6 ? 2 : 3) as Heat)

  function play() {
    if (num('seed') === null) seed = randomSeed()
    run++
    playing = true
  }

  onMount(() => {
    // 처음 열면 한 번 재생 (효과음은 브라우저 정책상 클릭 후부터)
    play()
    const onKey = (e: KeyboardEvent) => {
      // 글자 입력칸에서만 Space를 양보한다 (체크박스·버튼에 포커스가 있어도 재생)
      const typing = e.target instanceof HTMLInputElement && (e.target.type === 'text' || e.target.type === 'number')
      if (e.code === 'Space' && !typing) {
        e.preventDefault()
        play() // 키 입력(사용자 제스처) 안에서 재생해야 효과음이 난다
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
</script>

<div class="desktop">
  <div class="menubar">
    <span class="apple"></span><b>Finder</b><span>파일</span><span>편집</span><span>보기</span>
    <span class="spacer"></span>
    <span class="tray">⚡︎ 3</span><span>12월 7일 (월) 오후 5:30</span>
  </div>

  <div class="window">
    <div class="titlebar"><i></i><i></i><i></i><span>분기 보고서.pages</span></div>
    <div class="doc">
      <h2>3분기 실적 정리</h2>
      {#each Array(9) as _, i (i)}<p class="line" style:width="{60 + ((i * 37) % 35)}%"></p>{/each}
    </div>
  </div>

  {#if showPanel}
    <div class="panel">
      <p class="head">⚡ 전기쇼크 미리보기</p>
      <label>할 일 <input bind:value={title} /></label>
      <label>경과일 <input type="number" min="1" max="99" bind:value={days} /></label>
      <div class="row">
        강도
        {#each [1, 2, 3] as const as n (n)}
          <button type="button" class:on={intensity === n} onclick={() => (intensity = n)}>{['', '약', '중', '강'][n]}</button>
        {/each}
      </div>
      <label
        >패턴
        <select bind:value={pattern}>
          <option value="">무작위</option>
          {#each PATTERNS as p (p)}<option value={p}>{PATTERN_LABELS[p]}</option>{/each}
        </select>
      </label>
      <label
        >색
        <select bind:value={theme}>
          <option value="">무작위</option>
          {#each THEMES as th, i (i)}<option value={i}>{th.name}</option>{/each}
        </select>
      </label>
      <label class="check"><input type="checkbox" bind:checked={reducedMotion} /> 동작 줄이기</label>
      <label class="check"><input type="checkbox" bind:checked={sound} /> 효과음</label>
      <button type="button" class="play" onclick={play}>쇼크 재생 <kbd>Space</kbd></button>
      <p class="meta">{SHOCK_DURATION}ms · seed {seed}<br />{picked}</p>
    </div>
  {/if}
</div>

{#if playing || freezeAt !== null}
  {#key run}
    <ShockOverlay
      {title}
      {days}
      {heat}
      {intensity}
      {reducedMotion}
      {sound}
      {seed}
      pattern={pattern || undefined}
      theme={theme === '' ? undefined : theme}
      {freezeAt}
      onScene={(info) => (picked = `${PATTERN_LABELS[info.pattern]} · ${THEMES[info.theme].name}`)}
      onDone={() => (playing = false)}
    />
  {/key}
{/if}

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
    font-family: var(--font);
  }
  .desktop {
    position: fixed;
    inset: 0;
    background:
      radial-gradient(ellipse at 20% 80%, #c2185b 0%, transparent 55%),
      radial-gradient(ellipse at 85% 20%, #3949ab 0%, transparent 55%),
      linear-gradient(135deg, #1a1446, #3b1d6e 50%, #12123a);
  }
  .menubar {
    height: 28px;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 16px;
    background: rgba(20, 20, 40, 0.45);
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
    color: #fff;
    font-size: 13px;
  }
  .spacer {
    flex: 1;
  }
  .tray {
    font-weight: 600;
  }
  .window {
    position: absolute;
    left: 12%;
    top: 14%;
    width: 56%;
    height: 66%;
    border-radius: 12px;
    background: #f4f4f6;
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .titlebar {
    height: 36px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 14px;
    background: #e6e6ea;
    font-size: 12px;
    color: #555;
  }
  .titlebar i {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #ff5f57;
  }
  .titlebar i:nth-child(2) {
    background: #febc2e;
  }
  .titlebar i:nth-child(3) {
    background: #28c840;
  }
  .titlebar span {
    margin-left: 12px;
  }
  .doc {
    padding: 36px 56px;
  }
  .doc h2 {
    margin: 0 0 24px;
    color: #1d1d1f;
  }
  .line {
    height: 10px;
    margin: 0 0 14px;
    border-radius: 5px;
    background: #d9d9de;
  }
  .panel {
    position: absolute;
    right: 24px;
    bottom: 24px;
    width: 220px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    border-radius: 12px;
    background: rgba(30, 30, 32, 0.9);
    border: 1px solid #38383c;
    color: #f5f5f7;
    font-size: 13px;
  }
  .head {
    margin: 0;
    font-weight: 700;
  }
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  label select,
  label input:not([type='checkbox']) {
    width: 110px;
    padding: 4px 6px;
    border-radius: 6px;
    border: 1px solid #38383c;
    background: #2a2a2d;
    color: inherit;
  }
  .check {
    justify-content: flex-start;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .row button {
    flex: 1;
    padding: 4px 0;
    border-radius: 6px;
    border: 1px solid #38383c;
    background: #2a2a2d;
    color: #9d9da1;
  }
  .row button.on {
    background: #f5f5f7;
    color: #1d1d1f;
    font-weight: 600;
  }
  .play {
    margin-top: 4px;
    height: 34px;
    border: 0;
    border-radius: 8px;
    background: #ffd60a;
    color: #1d1d1f;
    font-weight: 700;
  }
  .play kbd {
    font-size: 11px;
    opacity: 0.6;
  }
  .meta {
    margin: 0;
    font-size: 11px;
    color: #9d9da1;
  }
</style>
