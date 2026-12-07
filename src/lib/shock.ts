// 화면 전체 "전기쇼크" 효과 — 번개 생성과 그리기.
// 시각 t(ms)만으로 한 프레임을 그릴 수 있게 순수하게 둔다 (미리보기에서 특정 시점 고정·비교용).
//
// 광과민성 안전 (WCAG 2.3.1): 넓은 면적 번쩍임(가장자리 글로우)은 1.3초 동안 2번 — 초당 3회 미만.
// 동작 줄이기: 번개·번쩍임 없이 가장자리만 천천히 빛났다 사라진다.

export type Intensity = 1 | 2 | 3

export interface ShockOptions {
  intensity: Intensity
  reducedMotion: boolean
  seed: number
}

export const SHOCK_DURATION = 1300

const YELLOW = '255, 214, 10'
const CORE = '255, 250, 225'

interface Pt {
  x: number
  y: number
}

interface Bolt {
  main: Pt[]
  branches: Pt[][]
  start: number
  life: number
  width: number
}

export interface Scene {
  w: number
  h: number
  opts: ShockOptions
  bolts: Bolt[]
}

/** 시드 고정 난수 (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const randomSeed = () => Math.floor(Math.random() * 2 ** 32)

/** 중점 변위로 들쭉날쭉한 번개 경로 */
function jag(a: Pt, b: Pt, depth: number, rough: number, rand: () => number): Pt[] {
  if (depth === 0) return [a, b]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const off = (rand() - 0.5) * rough
  const mid = { x: (a.x + b.x) / 2 + (-dy / len) * off, y: (a.y + b.y) / 2 + (dx / len) * off }
  const left = jag(a, mid, depth - 1, rough * 0.55, rand)
  return [...left.slice(0, -1), ...jag(mid, b, depth - 1, rough * 0.55, rand)]
}

/** 화면 가장자리의 임의 지점 */
function edgePoint(w: number, h: number, rand: () => number): Pt {
  const side = Math.floor(rand() * 4)
  const u = 0.08 + rand() * 0.84
  if (side === 0) return { x: u * w, y: -8 }
  if (side === 1) return { x: w + 8, y: u * h }
  if (side === 2) return { x: u * w, y: h + 8 }
  return { x: -8, y: u * h }
}

export function createScene(w: number, h: number, opts: ShockOptions): Scene {
  const rand = rng(opts.seed)
  const bolts: Bolt[] = []
  const count = opts.reducedMotion ? 0 : [0, 3, 5, 7][opts.intensity]
  const cx = w / 2
  const cy = h / 2

  for (let i = 0; i < count; i++) {
    const a = edgePoint(w, h, rand)
    // 가운데 쪽으로 35~60% 파고든다 (카드를 가리지 않도록 끝까지는 안 감)
    const k = 0.35 + rand() * 0.25
    const tx = cx + (rand() - 0.5) * w * 0.5
    const ty = cy + (rand() - 0.5) * h * 0.5
    const b = { x: a.x + (tx - a.x) * k, y: a.y + (ty - a.y) * k }
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const main = jag(a, b, 7, len * 0.28, rand)

    const branches: Pt[][] = []
    const nb = 1 + Math.floor(rand() * 3)
    for (let j = 0; j < nb; j++) {
      const from = main[2 + Math.floor(rand() * (main.length - 4))]
      const dir = Math.atan2(b.y - a.y, b.x - a.x) + (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.6)
      const bl = len * (0.18 + rand() * 0.25)
      const to = { x: from.x + Math.cos(dir) * bl, y: from.y + Math.sin(dir) * bl }
      branches.push(jag(from, to, 5, bl * 0.3, rand))
    }

    bolts.push({
      main,
      branches,
      start: i * (260 / count) + rand() * 60,
      life: 360 + rand() * 180,
      width: 1.4 + rand() * 1.2 + opts.intensity * 0.3,
    })
  }
  return { w, h, opts, bolts }
}

/** 빠르게 올랐다 지수적으로 사그라드는 펄스 */
function pulse(t: number, start: number, attack: number, decay: number): number {
  if (t < start) return 0
  const d = t - start
  if (d < attack) return d / attack
  return Math.exp(-(d - attack) / decay)
}

/** 번개 하나의 깜빡임: 켜짐 → 거의 꺼짐 → 다시 켜짐 → 사그라듦 */
function flicker(local: number, life: number): number {
  if (local < 0 || local > life) return 0
  if (local < 55) return 1
  if (local < 90) return 0.12
  if (local < 150) return 0.9
  if (local < 185) return 0.08
  return 0.85 * (1 - (local - 185) / (life - 185))
}

const smooth = (x: number) => x * x * (3 - 2 * x)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** 동작 줄이기: 천천히 오르고, 머물고, 천천히 사라진다 */
function gentle(t: number): number {
  if (t < 300) return smooth(t / 300)
  if (t < 950) return 1
  return smooth(clamp01(1 - (t - 950) / 350))
}

function edgeGlow(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number) {
  if (alpha <= 0.001) return
  const size = Math.min(w, h) * 0.22
  const sides: [number, number, number, number, number, number, number, number][] = [
    [0, 0, 0, size, 0, 0, w, size],
    [0, h, 0, h - size, 0, h - size, w, size],
    [0, 0, size, 0, 0, 0, size, h],
    [w, 0, w - size, 0, w - size, 0, size, h],
  ]
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, `rgba(${YELLOW}, ${alpha})`)
    g.addColorStop(0.35, `rgba(${YELLOW}, ${alpha * 0.35})`)
    g.addColorStop(1, `rgba(${YELLOW}, 0)`)
    ctx.fillStyle = g
    ctx.fillRect(rx, ry, rw, rh)
  }
}

function path(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
}

function strokeBolt(ctx: CanvasRenderingContext2D, pts: Pt[], width: number, alpha: number) {
  path(ctx, pts)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // 바깥 글로우 → 노란 몸통 → 흰 심
  ctx.shadowColor = `rgba(${YELLOW}, ${alpha})`
  ctx.shadowBlur = 28
  ctx.strokeStyle = `rgba(${YELLOW}, ${alpha * 0.55})`
  ctx.lineWidth = width * 4
  ctx.stroke()
  ctx.shadowBlur = 10
  ctx.strokeStyle = `rgba(${YELLOW}, ${alpha * 0.9})`
  ctx.lineWidth = width * 2
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.strokeStyle = `rgba(${CORE}, ${alpha})`
  ctx.lineWidth = width
  ctx.stroke()
}

/** t(ms) 시점의 한 프레임. ctx는 CSS 픽셀 단위로 맞춰져 있어야 한다 */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const { w, h, opts } = scene
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  if (opts.reducedMotion) {
    edgeGlow(ctx, w, h, 0.35 * gentle(t))
    ctx.restore()
    return
  }

  const k = [0, 0.32, 0.45, 0.6][opts.intensity]
  // 넓은 번쩍임은 두 번뿐 (0ms, 330ms)
  edgeGlow(ctx, w, h, k * pulse(t, 0, 30, 150) + k * 0.55 * pulse(t, 330, 40, 170))

  for (const bolt of scene.bolts) {
    const a = flicker(t - bolt.start, bolt.life)
    if (a <= 0.01) continue
    strokeBolt(ctx, bolt.main, bolt.width, a)
    for (const br of bolt.branches) strokeBolt(ctx, br, bolt.width * 0.55, a * 0.7)
  }
  ctx.restore()
}

/** 가운데 카드: 120ms에 떨리며 나타나 1000ms부터 사라진다 */
export function cardState(t: number, opts: ShockOptions) {
  const opacity = t < 120 ? 0 : t < 200 ? (t - 120) / 80 : t < 1000 ? 1 : clamp01(1 - (t - 1000) / 300)
  if (opts.reducedMotion) return { opacity, dx: 0, dy: 0, scale: 1 }
  const amp = opts.intensity * 4 * clamp01(1 - (t - 120) / 480)
  return {
    opacity,
    dx: Math.sin(t * 0.11) * amp,
    dy: Math.cos(t * 0.17) * amp * 0.6,
    scale: t < 200 ? 0.92 + 0.08 * clamp01((t - 120) / 80) : 1,
  }
}
