// 화면 전체 "전기쇼크" 효과 — 번개 생성과 그리기.
// 시각 t(ms)만으로 한 프레임을 그릴 수 있게 순수하게 둔다 (미리보기에서 특정 시점 고정·비교용).
//
// 연출: 화면이 살짝 어두워지고 → 가장자리에서 번개가 계단식으로 내려와 가운데 카드에 꽂힌다
//       (귀환 섬광 → 잠깐 꺼짐 → 재점멸 → 잔광). 카드는 맞을 때마다 튕기고 테두리에 잔전류가 흐른다.
//
// 오버레이 창은 투명해서 바탕 위에 빛을 "더할" 수 없다 (OS가 알파로 합성). 그래서
//   - 번개 아래를 어둡게 눌러(스크림·어두운 후광) 흰 창 위에서도 빛으로 보이게 하고
//   - 글로우는 저해상도 캔버스에 그려 CSS blur로 번지게 한다 (shadowBlur보다 싸고 부드럽다)
//
// 광과민성 안전 (WCAG 2.3.1): 넓은 면적 번쩍임은 1.3초 동안 2번, 어두워짐·밝아짐은 천천히.
// 동작 줄이기: 번개·번쩍임·흔들림 없이 화면이 은은하게 어두워졌다 돌아온다.

export type Intensity = 1 | 2 | 3

export interface ShockOptions {
  intensity: Intensity
  reducedMotion: boolean
  seed: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const SHOCK_DURATION = 1300

/** 글로우 캔버스 해상도 (CSS px 대비). CSS blur가 어차피 뭉개므로 낮게 */
export const GLOW_SCALE = 0.5
/** 글로우 캔버스를 화면 밖으로 넓히는 여백 — blur가 가장자리를 투명하게 갉아먹지 않게 */
export const GLOW_MARGIN = 48

const CORE = '255, 255, 255'
const EDGE = '255, 228, 150'
const BLOOM = '255, 190, 60'
const HOT = '255, 244, 214'
const SHADE = '8, 6, 20'
const AFTER = '200, 185, 255'

interface Pt {
  x: number
  y: number
}

/** 번개 한 가닥. 뿌리 w0에서 끝 w1로 가늘어진다 */
interface Channel {
  pts: Pt[]
  /** 재점멸 때 모양이 살짝 바뀌도록 미리 만든 흔들림 두 벌 */
  jit: [Pt[], Pt[]]
  w0: number
  w1: number
  /** 리더(계단식 진행) 안에서 이 가닥이 자라기 시작하는 지점과 길이 (0..1) */
  from: number
  span: number
}

interface Strike {
  channels: Channel[]
  root: Pt
  hit: Pt
  /** 리더 시작 */
  start: number
  /** 리더가 카드에 닿기까지 */
  lead: number
  /** 귀환 섬광 뒤 빛이 남는 시간 */
  life: number
  /** 재점멸까지 하는 주 번개인지 */
  major: boolean
  /** 화면 전체 번쩍임을 동반하는지 (전체에서 최대 2번) */
  flash: number
}

interface Spark {
  pts: Pt[]
  start: number
  life: number
}

export interface Impact {
  t: number
  strength: number
}

export interface Scene {
  w: number
  h: number
  /** 화면 크기 배율 — 큰 모니터에서 번개·카드를 키운다 */
  u: number
  opts: ShockOptions
  card: Rect
  strikes: Strike[]
  sparks: Spark[]
  impacts: Impact[]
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

const smooth = (x: number) => x * x * (3 - 2 * x)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y)

/** 중점 변위로 들쭉날쭉한 경로. 2^depth+1개의 점 */
function jag(a: Pt, b: Pt, depth: number, rough: number, rand: () => number): Pt[] {
  if (depth === 0) return [a, b]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const off = (rand() - 0.5) * rough
  const mid = { x: (a.x + b.x) / 2 + (-dy / len) * off, y: (a.y + b.y) / 2 + (dx / len) * off }
  const left = jag(a, mid, depth - 1, rough * 0.52, rand)
  return [...left.slice(0, -1), ...jag(mid, b, depth - 1, rough * 0.52, rand)]
}

/** 양 끝은 고정하고 가운데를 조금씩 흔든 오프셋 */
function jitter(n: number, amp: number, rand: () => number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const edge = Math.min(i, n - 1 - i) / 3
    const k = amp * Math.min(1, edge)
    return { x: (rand() - 0.5) * k, y: (rand() - 0.5) * k }
  })
}

/** 번개 줄기와 곁가지를 재귀로 만든다 */
function grow(
  out: Channel[],
  a: Pt,
  b: Pt,
  w0: number,
  w1: number,
  from: number,
  span: number,
  level: number,
  rand: () => number,
) {
  const len = dist(a, b)
  const pts = jag(a, b, level === 0 ? 8 : 6, len * (level === 0 ? 0.2 : 0.3), rand)
  const amp = 2 + w0
  out.push({ pts, jit: [jitter(pts.length, amp, rand), jitter(pts.length, amp, rand)], w0, w1, from, span })
  if (level >= 2) return

  const n = level === 0 ? 2 + Math.floor(rand() * 3) : Math.floor(rand() * 2.2)
  const dir = Math.atan2(b.y - a.y, b.x - a.x)
  for (let j = 0; j < n; j++) {
    const f = 0.12 + rand() * 0.6
    const i = Math.floor(f * (pts.length - 1))
    const start = pts[i]
    const ang = dir + (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.55)
    const bl = len * (1 - f) * (0.35 + rand() * 0.4)
    const end = { x: start.x + Math.cos(ang) * bl, y: start.y + Math.sin(ang) * bl }
    const wAt = w0 + (w1 - w0) * f
    grow(out, start, end, wAt * (0.45 + rand() * 0.15), 0.15, from + span * f, span * (1 - f) * 0.9, level + 1, rand)
  }
}

/** 화면 가장자리 side(0 위, 1 오른쪽, 2 아래, 3 왼쪽)의 임의 지점 (살짝 화면 밖) */
function edgePoint(w: number, h: number, side: number, rand: () => number): Pt {
  const u = 0.1 + rand() * 0.8
  if (side === 0) return { x: u * w, y: -12 }
  if (side === 1) return { x: w + 12, y: u * h }
  if (side === 2) return { x: u * w, y: h + 12 }
  return { x: -12, y: u * h }
}

/** 카드 테두리에서 root 쪽을 향한 지점. 번개 끝이 카드 밑으로 살짝 파고든다 */
function hitPoint(card: Rect, root: Pt, rand: () => number): Pt {
  const cx = card.x + card.w / 2
  const cy = card.y + card.h / 2
  const dx = root.x - cx
  const dy = root.y - cy
  // 광선이 사각형과 만나는 지점
  const s = 1 / Math.max(Math.abs(dx) / (card.w / 2), Math.abs(dy) / (card.h / 2))
  const along = (rand() - 0.5) * 0.5
  const inset = 8
  if (Math.abs(dx) / card.w > Math.abs(dy) / card.h) {
    // 좌우 변
    return { x: cx + Math.sign(dx) * (card.w / 2 - inset), y: cy + dy * s + along * card.h * 0.5 }
  }
  return { x: cx + dx * s + along * card.w * 0.6, y: cy + Math.sign(dy) * (card.h / 2 - inset) }
}

/** 카드 둘레를 따라가는 점 (u: 0..1, 시계 방향) */
function perimeter(card: Rect, u: number, out: number): Pt {
  const p = 2 * (card.w + card.h)
  let d = (((u % 1) + 1) % 1) * p
  if (d < card.w) return { x: card.x + d, y: card.y - out }
  d -= card.w
  if (d < card.h) return { x: card.x + card.w + out, y: card.y + d }
  d -= card.h
  if (d < card.w) return { x: card.x + card.w - d, y: card.y + card.h + out }
  d -= card.w
  return { x: card.x - out, y: card.y + card.h - d }
}

/** 카드 테두리를 기어가는 짧은 잔전류 */
function makeSpark(card: Rect, start: number, rand: () => number): Spark {
  const p = 2 * (card.w + card.h)
  const u0 = rand()
  const len = (24 + rand() * 60) / p
  const out = 1 + rand() * 4
  const n = 10
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const q = perimeter(card, u0 + (len * i) / n, out)
    const k = i === 0 || i === n ? 0 : (rand() - 0.5) * 9
    return { x: q.x + k * 0.7, y: q.y + k }
  })
  return { pts, start, life: 45 + rand() * 50 }
}

/** 화면 크기 배율: 짧은 변 1000px 기준, 1~1.4 */
export function uiScale(w: number, h: number): number {
  return Math.min(1.4, Math.max(1, Math.min(w, h) / 1000))
}

/** 카드를 모를 때(테스트 등) 쓰는 가운데 기본 카드 */
export function defaultCard(w: number, h: number): Rect {
  const cw = Math.min(560, w * 0.8)
  const ch = 112
  return { x: (w - cw) / 2, y: h * 0.44 - ch / 2, w: cw, h: ch }
}

export function createScene(w: number, h: number, opts: ShockOptions, card: Rect = defaultCard(w, h)): Scene {
  const rand = rng(opts.seed)
  const u = uiScale(w, h)
  const strikes: Strike[] = []
  const sparks: Spark[] = []
  const impacts: Impact[] = []

  if (!opts.reducedMotion) {
    // [리더 시작, 리더 길이, 주 번개?, 번쩍임 세기] — 번쩍임은 0번(100ms)과 2번(330ms)만
    const plan: [number, number, boolean, number][] = [
      [30, 70, true, 1],
      [150, 40, false, 0],
      [280, 50, true, 0.6],
      [390, 35, false, 0],
      [215, 40, false, 0],
      [470, 35, false, 0],
    ]
    const use = { 1: [0, 2], 2: [0, 1, 2, 3], 3: [0, 1, 4, 2, 3, 5] }[opts.intensity]
    // 주 번개는 위에서, 나머지는 돌아가며 다른 변에서
    const sides = [0, 3, 1, 2, 3, 1]
    use.forEach((pi, k) => {
      const [start, lead, major, flash] = plan[pi]
      const side = k === 0 ? 0 : sides[(k + Math.floor(rand() * 2)) % sides.length]
      const root = edgePoint(w, h, side, rand)
      const hit = hitPoint(card, root, rand)
      const base = ((major ? 2.6 : 1.7) + opts.intensity * 0.25) * u
      const channels: Channel[] = []
      grow(channels, root, hit, base, base * 0.4, 0, 1, major ? 0 : 1, rand)
      const life = major ? 520 : 340
      strikes.push({ channels, root, hit, start, lead, life, major, flash })
      impacts.push({ t: start + lead, strength: major ? (k === 0 ? 1 : 0.65) : 0.3 })
    })
    impacts.sort((a, b) => a.t - b.t)

    // 첫 충격부터 600ms 동안 카드 테두리에 잔전류
    const first = impacts[0].t
    const count = [0, 5, 9, 13][opts.intensity]
    for (let i = 0; i < count; i++) {
      const s = first + 20 + (i / count) * 560 + rand() * 40
      sparks.push(makeSpark(card, s, rand))
    }
  }
  return { w, h, u, opts, card, strikes, sparks, impacts }
}

/** 빠르게 올랐다 지수적으로 사그라드는 펄스 */
function pulse(t: number, attack: number, decay: number): number {
  if (t < 0) return 0
  if (t < attack) return t / attack
  return Math.exp(-(t - attack) / decay)
}

type Light = { a: number; reveal: number; variant: 0 | 1 | null; boost: number }

/**
 * 번개 하나의 밝기. 리더(계단식 진행) → 귀환 섬광 → 꺼짐 → 재점멸 → 사그라듦 → 잔상
 * reveal: 리더가 얼마나 내려왔는지 (0..1), variant: 흔들림 모양
 */
function strikeLight(s: Strike, t: number): Light | null {
  const l = t - s.start
  if (l < 0) return null
  if (l < s.lead) {
    // 계단식: 6번에 걸쳐 툭툭 내려온다
    const steps = 6
    const p = l / s.lead
    const reveal = (Math.floor(p * steps) + smooth((p * steps) % 1) * 0.35) / steps
    return { a: 0.35, reveal, variant: null, boost: 0 }
  }
  const r = l - s.lead
  if (s.major) {
    if (r < 40) return { a: 1, reveal: 1, variant: null, boost: 1 - r / 40 }
    if (r < 70) return { a: 0.2, reveal: 1, variant: 0, boost: 0 }
    if (r < 115) return { a: 0.95, reveal: 1, variant: 0, boost: 0.4 * (1 - (r - 70) / 45) }
    if (r < 140) return { a: 0.16, reveal: 1, variant: 1, boost: 0 }
    if (r < s.life) return { a: 0.85 * Math.exp(-(r - 140) / 120), reveal: 1, variant: 1, boost: 0 }
  } else {
    if (r < 35) return { a: 1, reveal: 1, variant: null, boost: 1 - r / 35 }
    if (r < 60) return { a: 0.18, reveal: 1, variant: 0, boost: 0 }
    if (r < s.life) return { a: 0.8 * Math.exp(-(r - 60) / 90), reveal: 1, variant: 0, boost: 0 }
  }
  // 망막 잔상: 보랏빛으로 남았다 사라진다
  const after = r - s.life
  if (after < 260) return { a: -0.16 * (1 - after / 260), reveal: 1, variant: 1, boost: 0 }
  return null
}

/** 번개 밑 어두운 후광. 깜빡이지 않고 천천히 오르내린다 (어둠이 번쩍이지 않게) */
function shadeEnvelope(s: Strike, t: number): number {
  const l = t - s.start
  if (l < 0) return 0
  const rise = smooth(clamp01(l / (s.lead + 40)))
  const fall = smooth(clamp01(1 - (l - s.lead - 40) / 220))
  return rise * fall
}

/** 화면 전체를 살짝 누르는 스크림 */
function scrimLevel(t: number, reduced: boolean): number {
  if (reduced) {
    if (t < 300) return smooth(t / 300)
    if (t < 950) return 1
    return smooth(clamp01(1 - (t - 950) / 350))
  }
  if (t < 140) return smooth(t / 140)
  if (t < 800) return 1
  return smooth(clamp01(1 - (t - 800) / 450))
}

/** 보이는 만큼의 점 (흔들림 적용) */
function visiblePts(c: Channel, reveal: number, variant: 0 | 1 | null): Pt[] {
  const k = clamp01((reveal - c.from) / Math.max(c.span, 0.001))
  if (k <= 0) return []
  const n = Math.max(2, Math.ceil(k * (c.pts.length - 1)) + 1)
  const j = variant === null ? null : c.jit[variant]
  const out: Pt[] = new Array(Math.min(n, c.pts.length))
  for (let i = 0; i < out.length; i++) {
    const p = c.pts[i]
    out[i] = j ? { x: p.x + j[i].x, y: p.y + j[i].y } : p
  }
  return out
}

/** 굵기가 줄어드는 선. 점 몇 개씩 묶어 한 번에 그린다 */
function taper(ctx: CanvasRenderingContext2D, pts: Pt[], total: number, w0: number, w1: number, scale: number) {
  const CH = 6
  for (let i = 0; i < pts.length - 1; i += CH) {
    const j = Math.min(pts.length - 1, i + CH)
    const f = (i + j) / 2 / (total - 1)
    ctx.lineWidth = Math.max(0.4, (w0 + (w1 - w0) * f) * scale)
    ctx.beginPath()
    ctx.moveTo(pts[i].x, pts[i].y)
    for (let k = i + 1; k <= j; k++) ctx.lineTo(pts[k].x, pts[k].y)
    ctx.stroke()
  }
}

export interface Layers {
  /** 저해상도·CSS blur 캔버스: 스크림, 번쩍임, 어두운 후광, 블룸 */
  glow: CanvasRenderingContext2D
  /** 원래 해상도 캔버스: 번개 심 */
  core: CanvasRenderingContext2D
}

/** 글로우 캔버스 변환: CSS px 좌표로 그리면 여백·축소가 적용된다 */
export function glowTransform(ctx: CanvasRenderingContext2D) {
  ctx.setTransform(GLOW_SCALE, 0, 0, GLOW_SCALE, GLOW_MARGIN * GLOW_SCALE, GLOW_MARGIN * GLOW_SCALE)
}

/** t(ms) 시점의 한 프레임. core는 CSS 픽셀 단위, glow는 glowTransform이 걸려 있어야 한다 */
export function drawScene(layers: Layers, scene: Scene, t: number) {
  const { glow, core } = layers
  const { w, h, u, opts, card } = scene
  const M = GLOW_MARGIN
  glow.clearRect(-M, -M, w + 2 * M, h + 2 * M)
  core.clearRect(0, 0, w, h)
  if (t >= SHOCK_DURATION) return

  const k = [0, 0.8, 1, 1.15][opts.intensity]
  const cx = card.x + card.w / 2
  const cy = card.y + card.h / 2

  // 1) 스크림: 가장자리 쪽이 더 어둡다
  const sc = scrimLevel(t, opts.reducedMotion) * (opts.reducedMotion ? 0.7 : k)
  if (sc > 0.002) {
    const r = Math.hypot(w, h) * 0.6
    const g = glow.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `rgba(${SHADE}, ${0.2 * sc})`)
    g.addColorStop(0.55, `rgba(${SHADE}, ${0.34 * sc})`)
    g.addColorStop(1, `rgba(${SHADE}, ${0.52 * sc})`)
    glow.fillStyle = g
    glow.fillRect(-M, -M, w + 2 * M, h + 2 * M)
  }
  if (opts.reducedMotion) return

  glow.lineJoin = core.lineJoin = 'round'
  glow.lineCap = core.lineCap = 'round'

  // 2) 화면 번쩍임 (최대 2번): 번개 뿌리와 카드 사이에서 퍼지는 따뜻한 빛
  for (const s of scene.strikes) {
    if (!s.flash) continue
    const f = pulse(t - s.start - s.lead, 18, 140) * s.flash * k
    if (f < 0.005) continue
    const fx = (s.root.x + cx) / 2
    const fy = (s.root.y + cy) / 2
    const g = glow.createRadialGradient(fx, fy, 0, fx, fy, Math.hypot(w, h) * 0.7)
    g.addColorStop(0, `rgba(${HOT}, ${0.3 * f})`)
    g.addColorStop(0.5, `rgba(${HOT}, ${0.1 * f})`)
    g.addColorStop(1, `rgba(${HOT}, 0)`)
    glow.fillStyle = g
    glow.fillRect(-M, -M, w + 2 * M, h + 2 * M)
  }

  // 3) 번개 밑 어두운 후광 → 흰 창 위에서도 번개가 떠 보인다
  glow.strokeStyle = `rgb(${SHADE})`
  for (const s of scene.strikes) {
    const e = shadeEnvelope(s, t)
    if (e < 0.01) continue
    const light = strikeLight(s, t)
    const reveal = light ? light.reveal : 1
    // 꺼진 순간엔 후광도 옅게 — 빛 없이 회색 자국만 남지 않게
    const lit = light ? clamp01(Math.abs(light.a)) : 0
    glow.globalAlpha = 0.26 * e * (0.3 + 0.7 * lit)
    for (const c of s.channels) {
      const pts = visiblePts(c, reveal, null)
      if (pts.length > 1) taper(glow, pts, c.pts.length, c.w0 * 12 + 14 * u, c.w1 * 10 + 8 * u, 1)
    }
  }
  glow.globalAlpha = 1

  // 4) 블룸 + 심
  glow.globalCompositeOperation = 'lighter'
  for (const s of scene.strikes) {
    const L = strikeLight(s, t)
    if (!L) continue
    const after = L.a < 0
    const a = Math.abs(L.a)
    if (a < 0.02) continue
    const wb = 1 + L.boost * 0.35
    for (const c of s.channels) {
      const pts = visiblePts(c, L.reveal, L.variant)
      if (pts.length < 2) continue
      if (after) {
        core.strokeStyle = `rgba(${AFTER}, ${a})`
        taper(core, pts, c.pts.length, c.w0, c.w1, 0.8)
        continue
      }
      glow.strokeStyle = `rgba(${BLOOM}, ${0.55 * a})`
      taper(glow, pts, c.pts.length, c.w0 * 7, c.w1 * 5, wb)
      glow.strokeStyle = `rgba(${HOT}, ${0.7 * a})`
      taper(glow, pts, c.pts.length, c.w0 * 2.6, c.w1 * 2, wb)
      core.strokeStyle = `rgba(${EDGE}, ${0.85 * a})`
      taper(core, pts, c.pts.length, c.w0 * 1.9, c.w1 * 1.6, wb)
      core.strokeStyle = `rgba(${CORE}, ${a})`
      taper(core, pts, c.pts.length, c.w0 * 0.85, c.w1 * 0.7, wb)
    }
    // 꽂힌 자리의 섬광
    if (L.reveal >= 1 && L.boost > 0) {
      const r = (s.major ? 44 : 26) * u * (0.7 + 0.5 * L.boost)
      const g = glow.createRadialGradient(s.hit.x, s.hit.y, 0, s.hit.x, s.hit.y, r)
      g.addColorStop(0, `rgba(${CORE}, ${0.85 * L.boost})`)
      g.addColorStop(0.4, `rgba(${HOT}, ${0.35 * L.boost})`)
      g.addColorStop(1, `rgba(${HOT}, 0)`)
      glow.fillStyle = g
      glow.fillRect(s.hit.x - r, s.hit.y - r, r * 2, r * 2)
    }
  }

  // 5) 카드 테두리 잔전류
  for (const sp of scene.sparks) {
    const l = t - sp.start
    if (l < 0 || l > sp.life) continue
    const a = l < 12 ? 1 : l < 22 ? 0.25 : 0.9 * (1 - (l - 22) / (sp.life - 22))
    glow.strokeStyle = `rgba(${BLOOM}, ${0.6 * a})`
    taper(glow, sp.pts, sp.pts.length, 6, 4, u)
    core.strokeStyle = `rgba(${EDGE}, ${0.9 * a})`
    taper(core, sp.pts, sp.pts.length, 1.8, 1.2, u)
    core.strokeStyle = `rgba(${CORE}, ${a})`
    taper(core, sp.pts, sp.pts.length, 0.8, 0.6, u)
  }
  glow.globalCompositeOperation = 'source-over'
}

export interface CardState {
  opacity: number
  dx: number
  dy: number
  scale: number
  /** 테두리 전하 (0..1) — 맞은 직후 밝다 */
  charge: number
  blur: number
}

const EXIT = 1000

/** 가운데 카드: 첫 번개가 꽂히는 순간 튀어나오고, 맞을 때마다 튕기고, 1000ms부터 사라진다 */
export function cardState(t: number, scene: Scene): CardState {
  const exit = smooth(clamp01((t - EXIT) / (SHOCK_DURATION - EXIT)))
  if (scene.opts.reducedMotion || scene.impacts.length === 0) {
    const opacity = smooth(clamp01(t / 250)) * (1 - exit)
    return { opacity, dx: 0, dy: 0, scale: 1, charge: 0.35 * opacity, blur: 0 }
  }
  const t0 = scene.impacts[0].t
  if (t < t0) return { opacity: 0, dx: 0, dy: 0, scale: 1.06, charge: 0, blur: 0 }

  const p = clamp01((t - t0) / 140)
  // 크게 튀어나왔다가 제자리로 (살짝 지나쳤다 돌아옴)
  const back = 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2
  const scale = 1.06 - 0.06 * back - 0.025 * exit

  const amp = 10 * scene.u * (scene.opts.intensity / 2)
  let dx = 0
  let dy = 0
  let charge = 0
  for (const im of scene.impacts) {
    const d = t - im.t
    if (d < 0) continue
    const e = Math.exp(-d / 90) * im.strength * amp
    dx += Math.sin(d * 0.09 + im.t) * e
    dy += Math.cos(d * 0.11 + im.t) * e * 0.5
    charge += im.strength * Math.exp(-d / 200)
  }
  return {
    opacity: smooth(clamp01((t - t0) / 60)) * (1 - exit),
    dx,
    dy: dy + 8 * scene.u * exit,
    scale,
    charge: Math.min(1, charge) * (1 - exit),
    blur: 6 * exit,
  }
}
