// "지직" 효과음 — 파일 없이 Web Audio로 합성한다.
// 지글거리는 노이즈(대역 통과) + 낮은 웅 하는 버즈 + 끊기는 크래클.

import type { Intensity } from './shock'

export function playZap(intensity: Intensity) {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return
  const ctx = new Ctx()
  const now = ctx.currentTime
  const dur = 0.5

  const master = ctx.createGain()
  master.gain.value = [0, 0.18, 0.26, 0.34][intensity]
  master.connect(ctx.destination)

  // 1) 크래클 섞인 노이즈: 짧은 덩어리 단위로 켜졌다 꺼진다 (뒤로 갈수록 드물게)
  const len = Math.floor(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  const block = Math.floor(ctx.sampleRate * 0.006)
  for (let i = 0; i < len; i += block) {
    const p = i / len
    const on = Math.random() < 0.9 - p * 0.7
    const amp = on ? 0.4 + Math.random() * 0.6 : 0.03
    for (let j = i; j < Math.min(i + block, len); j++) data[j] = (Math.random() * 2 - 1) * amp
  }
  const noise = ctx.createBufferSource()
  noise.buffer = buf
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 3200
  band.Q.value = 0.7
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.9, now)
  ng.gain.exponentialRampToValueAtTime(0.001, now + dur)
  noise.connect(band).connect(ng).connect(master)

  // 2) 버즈: 낮은 톱니파 두 개를 찌그러뜨린다
  const shaper = ctx.createWaveShaper()
  const curve = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * 2 - 1
    curve[i] = Math.tanh(x * 6)
  }
  shaper.curve = curve
  const bg = ctx.createGain()
  bg.gain.setValueAtTime(0.35, now)
  bg.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
  shaper.connect(bg).connect(master)
  for (const f of [92, 184]) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(f, now)
    osc.frequency.exponentialRampToValueAtTime(f * 0.6, now + 0.3)
    osc.connect(shaper)
    osc.start(now)
    osc.stop(now + 0.34)
  }

  noise.start(now)
  noise.stop(now + dur)
  setTimeout(() => ctx.close(), (dur + 0.2) * 1000)
}
