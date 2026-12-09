// 화면 전체 "전기쇼크" 효과 — 번개 생성과 그리기.
// 시각 t(ms)만으로 한 프레임을 그릴 수 있게 순수하게 둔다 (미리보기에서 특정 시점 고정·비교용).
//
// 연출: 화면이 살짝 어두워지고 → 번개가 가운데 카드에 꽂힌다 (리더 → 귀환 섬광 → 꺼짐 → 재점멸 → 잔상).
//       카드는 맞을 때마다 튕기고 테두리가 달아오르며 잔전류가 흐른다.
// 매번 다르게: 시드로 번개 패턴(PATTERNS)과 색 조합(THEMES)을 고른다.
//
// 오버레이 창은 투명해서 바탕 위에 빛을 "더할" 수 없다 (OS가 알파로 합성). 그래서
//   - 번개 아래를 어둡게 눌러(스크림·어두운 후광) 흰 창 위에서도 빛으로 보이게 하고
//   - 글로우는 저해상도 캔버스에 그려 CSS blur로 번지게 한다 (shadowBlur보다 싸고 부드럽다)
//
// 광과민성 안전 (WCAG 2.3.1): 넓은 면적 번쩍임은 패턴마다 최대 2번, 어두워짐·밝아짐은 천천히.
// 동작 줄이기: 번개·번쩍임·흔들림 없이 화면이 은은하게 어두워졌다 돌아온다.

export type Intensity = 1 | 2 | 3

export const PATTERNS = ['converge', 'fork', 'chain', 'arc', 'sky', 'barrage', 'corners'] as const
export type Pattern = (typeof PATTERNS)[number]

export const PATTERN_LABELS: Record<Pattern, string> = {
  converge: '사방에서',
  fork: '갈래 번개',
  chain: '튕기는 번개',
  arc: '테슬라 아크',
  sky: '하늘 가르기',
  barrage: '난사',
  corners: '네 모서리',
}

export interface ShockOptions {
  intensity: Intensity
  reducedMotion: boolean
  seed: number
  /** 지정하지 않으면 시드로 고른다 */
  pattern?: Pattern
  /** THEMES 인덱스. 지정하지 않으면 시드로 고른다 */
  theme?: number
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
const SHADE = '8, 6, 20'

/** 번개 색. 심은 늘 흰색이고 테두리·번짐·잔상 색이 바뀐다 */
interface Palette {
  edge: string
  bloom: string
  hot: string
  after: string
  /** 카드 테두리 빛 */
  card: string
}

const PAL = {
  gold: { edge: '255, 228, 150', bloom: '255, 190, 60', hot: '255, 244, 214', after: '200, 185, 255', card: '255, 204, 64' },
  ice: { edge: '175, 222, 255', bloom: '70, 150, 255', hot: '226, 241, 255', after: '255, 214, 170', card: '110, 180, 255' },
  plasma: { edge: '226, 188, 255', bloom: '160, 84, 255', hot: '242, 228, 255', after: '180, 255, 220', card: '186, 128, 255' },
  ember: { edge: '255, 196, 166', bloom: '255, 86, 52', hot: '255, 232, 218', after: '160, 220, 255', card: '255, 116, 84' },
  cyan: { edge: '176, 255, 246', bloom: '0, 206, 216', hot: '228, 255, 251', after: '255, 190, 230', card: '64, 226, 226' },
  magenta: { edge: '255, 184, 236', bloom: '255, 64, 180', hot: '255, 228, 246', after: '180, 255, 240', card: '255, 104, 204' },
} satisfies Record<string, Palette>

type PalName = keyof typeof PAL

/** 색 조합. 여러 색이면 번개마다 돌아가며 칠한다 (첫 색이 카드 빛) */
export const THEMES: { name: string; pals: PalName[] }[] = [
  { name: '골드', pals: ['gold'] },
  { name: '아이스', pals: ['ice'] },
  { name: '플라즈마', pals: ['plasma'] },
  { name: '골드 + 아이스', pals: ['gold', 'ice'] },
  { name: '아이스 + 플라즈마', pals: ['ice', 'plasma'] },
  { name: '네온', pals: ['cyan', 'magenta'] },
  { name: '불꽃', pals: ['ember', 'gold'] },
  { name: '오로라', pals: ['cyan', 'plasma', 'ice'] },
  { name: '삼색', pals: ['gold', 'ice', 'plasma'] },
]

interface Pt {
  x: number
  y: number
}

const JITS = 4

/** 번개 한 가닥. 뿌리 w0에서 끝 w1로 가늘어진다 */
interface Channel {
  pts: Pt[]
  /** 재점멸·아크 때 모양이 살짝 바뀌도록 미리 만든 흔들림 여러 벌 */
  jit: Pt[][]
  w0: number
  w1: number
  /** 리더(진행) 안에서 이 가닥이 자라기 시작하는 지점과 길이 (0..1) */
  from: number
  span: number
}

/** major: 재점멸까지, minor: 한 번 번쩍, arc: 지지직 이어지는 아크 */
type Kind = 'major' | 'minor' | 'arc'

interface Strike {
  kind: Kind
  channels: Channel[]
  root: Pt
  /** 카드에 꽂히는 지점들 (없으면 카드를 안 때린다) */
  hits: Pt[]
  /** 튕긴 자리 — 꽂힌 자리처럼 번쩍이지만 카드를 흔들지는 않는다 */
  nodes?: Pt[]
  start: number
  lead: number
  /** 귀환 섬광 뒤 빛이 남는 시간 */
  life: number
  /** 화면 전체 번쩍임 세기 (패턴 전체에서 최대 2번) */
  flash: number
  pal: Palette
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
  pattern: Pattern
  theme: number
  /** 카드 테두리 빛 'r, g, b' */
  accent: string
  card: Rect
  strikes: Strike[]
  sparks: Spark[]
  sparkPal: Palette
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
const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })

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

interface BoltOpts {
  /** 경로의 거칠기 (길이 대비) */
  rough?: number
  /** 곁가지 많고 적음 */
  branchy?: number
  /** 흔들림 크기 (아크는 크게) */
  shake?: number
}

/**
 * 경유점을 잇는 번개 줄기와 곁가지를 재귀로 만든다.
 * level 0: 줄기(곁가지 2~4개), 1: 곁가지(0~2개), 2: 잔가지
 */
function bolt(
  out: Channel[],
  way: Pt[],
  w0: number,
  w1: number,
  from: number,
  span: number,
  level: number,
  rand: () => number,
  o: BoltOpts = {},
) {
  const rough = o.rough ?? (level === 0 ? 0.2 : 0.3)
  const pts: Pt[] = []
  let total = 0
  for (let i = 0; i < way.length - 1; i++) {
    const len = dist(way[i], way[i + 1])
    total += len
    const depth = level === 0 ? (len > 500 ? 8 : 7) : len > 200 ? 6 : 5
    const leg = jag(way[i], way[i + 1], depth, len * rough, rand)
    pts.push(...(i === 0 ? leg : leg.slice(1)))
  }
  const amp = (2 + w0) * (o.shake ?? 1)
  out.push({ pts, jit: Array.from({ length: JITS }, () => jitter(pts.length, amp, rand)), w0, w1, from, span })
  if (level >= 2) return

  const many = o.branchy ?? 1
  const n = Math.round((level === 0 ? 2 + rand() * 2.5 : rand() * 2.2) * many)
  for (let j = 0; j < n; j++) {
    const f = 0.1 + rand() * 0.65
    const i = Math.floor(f * (pts.length - 1))
    const start = pts[i]
    const next = pts[Math.min(pts.length - 1, i + 4)]
    const dir = Math.atan2(next.y - start.y, next.x - start.x)
    const ang = dir + (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.6)
    const bl = Math.min(total * (1 - f), 700) * (0.3 + rand() * 0.4)
    const end = { x: start.x + Math.cos(ang) * bl, y: start.y + Math.sin(ang) * bl }
    const wAt = w0 + (w1 - w0) * f
    bolt(out, [start, end], wAt * (0.45 + rand() * 0.15), 0.15, from + span * f, span * (1 - f) * 0.9, level + 1, rand, {
      shake: o.shake,
    })
  }
}

/** 화면 가장자리 side(0 위, 1 오른쪽, 2 아래, 3 왼쪽)의 지점 u(0..1) (살짝 화면 밖) */
function edgeAt(w: number, h: number, side: number, u: number): Pt {
  if (side === 0) return { x: u * w, y: -12 }
  if (side === 1) return { x: w + 12, y: u * h }
  if (side === 2) return { x: u * w, y: h + 12 }
  return { x: -12, y: u * h }
}

const edgePoint = (w: number, h: number, side: number, rand: () => number) => edgeAt(w, h, side, 0.1 + rand() * 0.8)

/** 카드 테두리에서 from 쪽을 향한 지점. 번개 끝이 카드 밑으로 살짝 파고든다 */
function hitPoint(card: Rect, from: Pt, rand: () => number): Pt {
  const cx = card.x + card.w / 2
  const cy = card.y + card.h / 2
  const dx = from.x - cx
  const dy = from.y - cy
  const s = 1 / Math.max(Math.abs(dx) / (card.w / 2), Math.abs(dy) / (card.h / 2))
  const along = (rand() - 0.5) * 0.5
  const inset = 8
  if (Math.abs(dx) / card.w > Math.abs(dy) / card.h) {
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

// ── 패턴 ────────────────────────────────────────────────────────────

interface Ctx {
  w: number
  h: number
  u: number
  card: Rect
  /** 1..3 */
  n: Intensity
  rand: () => number
  /** k번째 번개의 색 */
  pal: (k: number) => Palette
  add: (s: Omit<Strike, 'life'> & { life?: number }) => void
}

const LIFE: Record<Kind, number> = { major: 520, minor: 340, arc: 560 }

/** 굵기: 주 번개 / 보조 */
const W_MAJOR = 2.6
const W_MINOR = 1.7

/** 가장자리 한 곳에서 카드로 꽂히는 번개 하나 */
function single(c: Ctx, k: number, side: number, start: number, lead: number, kind: Kind, flash = 0, o: BoltOpts = {}) {
  const root = edgePoint(c.w, c.h, side, c.rand)
  const hit = hitPoint(c.card, root, c.rand)
  const w0 = ((kind === 'minor' ? W_MINOR : W_MAJOR) + c.n * 0.25) * c.u
  const channels: Channel[] = []
  bolt(channels, [root, hit], w0, w0 * 0.4, 0, 1, kind === 'minor' ? 1 : 0, c.rand, o)
  c.add({ kind, channels, root, hits: [hit], start, lead, flash, pal: c.pal(k) })
}

/** 시각에 ±j ms 흔들림 */
const jt = (c: Ctx, t: number, j = 15) => Math.max(0, t + (c.rand() - 0.5) * 2 * j)

/** 사방에서: 위에서 하나, 다른 변들에서 차례로 */
function converge(c: Ctx) {
  const sides = [3, 1, 2, 0, 3, 1].sort(() => c.rand() - 0.5)
  single(c, 0, c.rand() < 0.7 ? 0 : 2, 30, 70, 'major', 1)
  const extra: [number, number, Kind, number][] = [
    [150, 40, 'minor', 0],
    [280, 50, 'major', 0.6],
    [390, 35, 'minor', 0],
    [215, 40, 'minor', 0],
    [470, 35, 'minor', 0],
  ]
  const use = { 1: [1], 2: [0, 1, 2], 3: [0, 3, 1, 2, 4] }[c.n]
  use.forEach((i, k) => {
    const [s, l, kind, flash] = extra[i]
    single(c, k + 1, sides[k], jt(c, s), l, kind, flash)
  })
}

/** 갈래 번개: 굵은 줄기 하나가 내려오다 여러 갈래로 갈라져 카드 윗변을 때린다 */
function fork(c: Ctx) {
  const { card, rand } = c
  const top = rand() < 0.75
  const root = edgeAt(c.w, c.h, top ? 0 : 2, 0.3 + rand() * 0.4)
  const cx = card.x + card.w / 2
  const edgeY = top ? card.y + 8 : card.y + card.h - 8
  const split = lerp(root, { x: cx + (rand() - 0.5) * card.w * 0.3, y: edgeY }, 0.5 + rand() * 0.15)
  const nf = c.n + 1
  const w0 = (W_MAJOR + 0.8 + c.n * 0.3) * c.u
  const channels: Channel[] = []
  bolt(channels, [root, split], w0, w0 * 0.8, 0, 0.5, 0, rand, { branchy: 0.6 })
  const hits: Pt[] = []
  for (let i = 0; i < nf; i++) {
    const hx = card.x + card.w * (0.12 + (0.76 * (i + 0.2 + rand() * 0.6)) / nf)
    const hit = { x: hx, y: edgeY }
    hits.push(hit)
    bolt(channels, [split, hit], w0 * (0.5 + rand() * 0.15), w0 * 0.25, 0.5, 0.5, 1, rand)
  }
  c.add({ kind: 'major', channels, root, hits, start: 30, lead: 90, flash: 1, pal: c.pal(0) })
  // 반대쪽에서 한 번 더
  single(c, 1, top ? 2 : 0, jt(c, 330), 45, 'major', 0.6)
  if (c.n >= 2) single(c, 2, rand() < 0.5 ? 1 : 3, jt(c, 210), 35, 'minor')
  if (c.n >= 3) single(c, 3, rand() < 0.5 ? 1 : 3, jt(c, 440), 35, 'minor')
}

/** 튕기는 번개: 화면 위를 지그재그로 튕기며 건너와 카드에 꽂힌다 */
function chain(c: Ctx) {
  const { w, h, card, rand } = c
  const go = (k: number, fromLeft: boolean, start: number, flash: number) => {
    const root = edgeAt(w, h, fromLeft ? 3 : 1, 0.15 + rand() * 0.7)
    const hops = 1 + Math.floor(rand() * 2)
    const way = [root]
    // 위·아래로 번갈아 튕기되, 높이·간격은 들쭉날쭉하게
    const up = rand() < 0.5
    for (let i = 0; i < hops; i++) {
      const fx = (i + 0.6 + rand() * 0.6) / (hops + 1)
      const x = fromLeft ? fx * (card.x + card.w * 0.3) : w - fx * (w - card.x - card.w * 0.7)
      const top = (i % 2 === 0) === up
      const y = top ? h * (0.18 + rand() * 0.2) : h * (0.58 + rand() * 0.2)
      way.push({ x, y })
    }
    const hit = hitPoint(card, way[way.length - 1], rand)
    way.push(hit)
    const w0 = (W_MAJOR + c.n * 0.25) * c.u
    const channels: Channel[] = []
    bolt(channels, way, w0, w0 * 0.55, 0, 1, 0, rand, { rough: 0.24, branchy: 1.4 })
    c.add({ kind: 'major', channels, root, hits: [hit], nodes: way.slice(1, -1), start, lead: 150, flash, pal: c.pal(k) })
  }
  const left = rand() < 0.5
  go(0, left, 20, 1)
  go(1, !left, jt(c, 300), 0.6)
  if (c.n >= 2) single(c, 2, rand() < 0.5 ? 0 : 2, jt(c, 230), 35, 'minor')
  if (c.n >= 3) single(c, 3, rand() < 0.5 ? 0 : 2, jt(c, 470), 35, 'minor')
}

/** 테슬라 아크: 양옆에서 카드로 이어진 아크가 지지직 계속 튄다 */
function arc(c: Ctx) {
  const { w, h, card, rand } = c
  const cy = card.y + card.h / 2
  const one = (k: number, side: number, start: number, flash: number) => {
    const root = side === 1 || side === 3 ? edgeAt(w, h, side, clamp01(cy / h + (rand() - 0.5) * 0.25)) : edgeAt(w, h, side, 0.35 + rand() * 0.3)
    const hit = hitPoint(card, root, rand)
    const w0 = (W_MAJOR - 0.3 + c.n * 0.2) * c.u
    const channels: Channel[] = []
    bolt(channels, [root, hit], w0, w0 * 0.6, 0, 1, 0, rand, { rough: 0.13, branchy: 0.7, shake: 2.6 })
    c.add({ kind: 'arc', channels, root, hits: [hit], start, lead: 30, flash, pal: c.pal(k) })
  }
  one(0, 3, 30, 1)
  one(1, 1, jt(c, 55, 10), 0)
  if (c.n >= 2) {
    one(2, 0, jt(c, 230), 0)
    one(3, 2, jt(c, 260), 0)
  }
  single(c, 4, rand() < 0.5 ? 0 : 2, jt(c, 330), 40, 'major', 0.6)
  if (c.n >= 3) single(c, 5, rand() < 0.5 ? 1 : 3, jt(c, 470), 35, 'minor')
}

/** 하늘 가르기: 위쪽을 가로지르는 번개에서 줄기가 떨어져 카드에 꽂힌다 */
function sky(c: Ctx) {
  const { w, h, card, rand } = c
  const ltr = rand() < 0.5
  const y0 = h * (0.06 + rand() * 0.1)
  const a = { x: ltr ? -12 : w + 12, y: y0 }
  const b = { x: ltr ? w + 12 : -12, y: h * (0.05 + rand() * 0.14) }
  const mid = { x: w * (0.4 + rand() * 0.2), y: h * (0.12 + rand() * 0.12) }
  const w0 = (W_MAJOR + c.n * 0.25) * c.u
  const sheet: Channel[] = []
  bolt(sheet, [a, mid, b], w0 * 0.9, w0 * 0.5, 0, 1, 0, rand, { rough: 0.14, branchy: 2.2 })
  c.add({ kind: 'major', channels: sheet, root: mid, hits: [], start: 20, lead: 130, flash: 1, pal: c.pal(0) })

  const main = sheet[0].pts
  const drop = (k: number, f: number, start: number, kind: Kind, flash: number) => {
    const root = main[Math.floor(f * (main.length - 1))]
    const hit = hitPoint(card, root, rand)
    const channels: Channel[] = []
    const dw = (kind === 'minor' ? W_MINOR : W_MAJOR) * c.u
    bolt(channels, [root, hit], dw, dw * 0.4, 0, 1, kind === 'minor' ? 1 : 0, rand)
    c.add({ kind, channels, root, hits: [hit], start, lead: 45, flash, pal: c.pal(k) })
  }
  drop(1, 0.35 + rand() * 0.3, jt(c, 170, 10), 'major', 0.7)
  if (c.n >= 2) drop(2, ltr ? 0.75 : 0.25, jt(c, 300), 'minor', 0)
  if (c.n >= 2) single(c, 3, 2, jt(c, 380), 40, 'minor')
  if (c.n >= 3) drop(4, ltr ? 0.15 : 0.85, jt(c, 450), 'minor', 0)
}

/** 난사: 짧고 가는 번개가 여기저기서 빠르게 쏟아진다 */
function barrage(c: Ctx) {
  const count = [0, 5, 8, 11][c.n]
  const mid = Math.floor(count / 2)
  for (let k = 0; k < count; k++) {
    const start = 30 + (k / count) * 480 + c.rand() * 30
    const kind: Kind = k === 0 || k === mid ? 'major' : 'minor'
    single(c, k, Math.floor(c.rand() * 4), start, 22 + c.rand() * 20, kind, k === 0 ? 1 : k === mid ? 0.6 : 0, {
      branchy: 0.6,
    })
  }
}

/** 네 모서리: 화면 네 귀퉁이에서 카드 네 귀퉁이로 거의 동시에 */
function corners(c: Ctx) {
  const { w, h, card } = c
  const roots = [
    { x: -12, y: -12 },
    { x: w + 12, y: -12 },
    { x: w + 12, y: h + 12 },
    { x: -12, y: h + 12 },
  ]
  const hits = [
    { x: card.x + 10, y: card.y + 10 },
    { x: card.x + card.w - 10, y: card.y + 10 },
    { x: card.x + card.w - 10, y: card.y + card.h - 10 },
    { x: card.x + 10, y: card.y + card.h - 10 },
  ]
  const order = [0, 1, 2, 3].sort(() => c.rand() - 0.5)
  order.forEach((i, k) => {
    const w0 = (W_MAJOR - 0.2 + c.n * 0.25) * c.u
    const channels: Channel[] = []
    bolt(channels, [roots[i], hits[i]], w0, w0 * 0.4, 0, 1, 0, c.rand)
    c.add({ kind: 'major', channels, root: roots[i], hits: [hits[i]], start: 30 + k * 28, lead: 60, flash: k === 0 ? 1 : 0, pal: c.pal(k) })
  })
  single(c, 4, c.rand() < 0.5 ? 0 : 2, jt(c, 360), 40, 'major', 0.6)
  if (c.n >= 3) {
    single(c, 5, 1, jt(c, 440), 35, 'minor')
    single(c, 6, 3, jt(c, 490), 35, 'minor')
  }
}

const BUILDERS: Record<Pattern, (c: Ctx) => void> = { converge, fork, chain, arc, sky, barrage, corners }

export function createScene(w: number, h: number, opts: ShockOptions, card: Rect = defaultCard(w, h)): Scene {
  const rand = rng(opts.seed)
  const u = uiScale(w, h)
  const pattern = opts.pattern ?? PATTERNS[Math.floor(rand() * PATTERNS.length)]
  const theme = opts.theme ?? Math.floor(rand() * THEMES.length)
  const pals = THEMES[theme % THEMES.length].pals.map((p) => PAL[p])
  const strikes: Strike[] = []
  const sparks: Spark[] = []
  const impacts: Impact[] = []

  if (!opts.reducedMotion) {
    const ctx: Ctx = {
      w,
      h,
      u,
      card,
      n: opts.intensity,
      rand,
      pal: (k) => pals[k % pals.length],
      add: (s) => strikes.push({ ...s, life: s.life ?? LIFE[s.kind] }),
    }
    BUILDERS[pattern](ctx)

    let first = true
    for (const s of strikes) {
      if (!s.hits.length) continue
      const t = s.start + s.lead
      const strength = s.kind === 'minor' ? 0.3 : first ? 1 : 0.65
      first = false
      impacts.push({ t, strength })
      // 아크는 붙어 있는 동안 카드가 계속 떨린다
      if (s.kind === 'arc') for (let d = 90; d < 420; d += 90) impacts.push({ t: t + d, strength: 0.22 })
    }
    impacts.sort((a, b) => a.t - b.t)

    // 첫 충격부터 600ms 동안 카드 테두리에 잔전류
    const t0 = impacts[0]?.t ?? 100
    const count = [0, 5, 9, 13][opts.intensity]
    for (let i = 0; i < count; i++) {
      sparks.push(makeSpark(card, t0 + 20 + (i / count) * 560 + rand() * 40, rand))
    }
  }
  return {
    w,
    h,
    u,
    opts,
    pattern,
    theme,
    accent: pals[0].card,
    card,
    strikes,
    sparks,
    sparkPal: pals[pals.length - 1],
    impacts,
  }
}

// ── 그리기 ──────────────────────────────────────────────────────────

/** 빠르게 올랐다 지수적으로 사그라드는 펄스 */
function pulse(t: number, attack: number, decay: number): number {
  if (t < 0) return 0
  if (t < attack) return t / attack
  return Math.exp(-(t - attack) / decay)
}

/** 0..1 결정적 잡음 */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

type Light = { a: number; reveal: number; variant: number | null; boost: number }

/**
 * 번개 하나의 밝기. 리더(계단식 진행) → 귀환 섬광 → 꺼짐 → 재점멸 → 사그라듦 → 잔상(a < 0)
 * reveal: 리더가 얼마나 진행했는지 (0..1), variant: 흔들림 모양
 */
function strikeLight(s: Strike, t: number): Light | null {
  const l = t - s.start
  if (l < 0) return null
  if (l < s.lead) {
    const steps = 6
    const p = l / s.lead
    const reveal = (Math.floor(p * steps) + smooth((p * steps) % 1) * 0.35) / steps
    return { a: 0.35, reveal, variant: null, boost: 0 }
  }
  const r = l - s.lead
  if (s.kind === 'arc') {
    if (r < 40) return { a: 1, reveal: 1, variant: null, boost: 1 - r / 40 }
    const hold = s.life - 160
    if (r < hold) {
      // 30ms마다 모양이 바뀌며 지직거린다. 가끔 확 약해진다
      const step = Math.floor(r / 30)
      const n = hash(step + s.start)
      return { a: n < 0.15 ? 0.25 : 0.62 + 0.38 * n, reveal: 1, variant: step % JITS, boost: n > 0.85 ? 0.3 : 0 }
    }
    if (r < s.life) return { a: 0.7 * (1 - (r - hold) / 160), reveal: 1, variant: Math.floor(r / 30) % JITS, boost: 0 }
  } else if (s.kind === 'major') {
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
  // 망막 잔상: 보색 기운으로 남았다 사라진다
  const after = r - s.life
  if (after < 260) return { a: -0.16 * (1 - after / 260), reveal: 1, variant: 1, boost: 0 }
  return null
}

/** 번개 밑 어두운 후광. 깜빡이지 않고 천천히 오르내린다 (어둠이 번쩍이지 않게) */
function shadeEnvelope(s: Strike, t: number): number {
  const l = t - s.start
  if (l < 0) return 0
  const rise = smooth(clamp01(l / (s.lead + 40)))
  const tail = s.kind === 'arc' ? s.life - 200 : 40
  const fall = smooth(clamp01(1 - (l - s.lead - tail) / 220))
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
function visiblePts(c: Channel, reveal: number, variant: number | null): Pt[] {
  const k = clamp01((reveal - c.from) / Math.max(c.span, 0.001))
  if (k <= 0) return []
  const n = Math.max(2, Math.ceil(k * (c.pts.length - 1)) + 1)
  const j = variant === null ? null : c.jit[variant % c.jit.length]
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

  // 2) 화면 번쩍임 (최대 2번): 번개 뿌리와 카드 사이에서 퍼지는 빛
  for (const s of scene.strikes) {
    if (!s.flash) continue
    const f = pulse(t - s.start - s.lead, 18, 140) * s.flash * k
    if (f < 0.005) continue
    const fx = (s.root.x + cx) / 2
    const fy = (s.root.y + cy) / 2
    const g = glow.createRadialGradient(fx, fy, 0, fx, fy, Math.hypot(w, h) * 0.7)
    g.addColorStop(0, `rgba(${s.pal.hot}, ${0.3 * f})`)
    g.addColorStop(0.5, `rgba(${s.pal.hot}, ${0.1 * f})`)
    g.addColorStop(1, `rgba(${s.pal.hot}, 0)`)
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
    const { pal } = s
    const wb = 1 + L.boost * 0.35
    for (const c of s.channels) {
      const pts = visiblePts(c, L.reveal, L.variant)
      if (pts.length < 2) continue
      if (after) {
        core.strokeStyle = `rgba(${pal.after}, ${a})`
        taper(core, pts, c.pts.length, c.w0, c.w1, 0.8)
        continue
      }
      glow.strokeStyle = `rgba(${pal.bloom}, ${0.55 * a})`
      taper(glow, pts, c.pts.length, c.w0 * 7, c.w1 * 5, wb)
      glow.strokeStyle = `rgba(${pal.hot}, ${0.7 * a})`
      taper(glow, pts, c.pts.length, c.w0 * 2.6, c.w1 * 2, wb)
      core.strokeStyle = `rgba(${pal.edge}, ${0.85 * a})`
      taper(core, pts, c.pts.length, c.w0 * 1.9, c.w1 * 1.6, wb)
      core.strokeStyle = `rgba(${CORE}, ${a})`
      taper(core, pts, c.pts.length, c.w0 * 0.85, c.w1 * 0.7, wb)
    }
    // 꽂힌 자리의 섬광
    if (L.reveal >= 1 && L.boost > 0) {
      for (const [i, hit] of [...s.hits, ...(s.nodes ?? [])].entries()) {
        const r = (s.kind === 'minor' || i >= s.hits.length ? 26 : 44) * u * (0.7 + 0.5 * L.boost)
        const g = glow.createRadialGradient(hit.x, hit.y, 0, hit.x, hit.y, r)
        g.addColorStop(0, `rgba(${CORE}, ${0.85 * L.boost})`)
        g.addColorStop(0.4, `rgba(${pal.hot}, ${0.35 * L.boost})`)
        g.addColorStop(1, `rgba(${pal.hot}, 0)`)
        glow.fillStyle = g
        glow.fillRect(hit.x - r, hit.y - r, r * 2, r * 2)
      }
    }
  }

  // 5) 카드 테두리 잔전류
  const sp = scene.sparkPal
  for (const s of scene.sparks) {
    const l = t - s.start
    if (l < 0 || l > s.life) continue
    const a = l < 12 ? 1 : l < 22 ? 0.25 : 0.9 * (1 - (l - 22) / (s.life - 22))
    glow.strokeStyle = `rgba(${sp.bloom}, ${0.6 * a})`
    taper(glow, s.pts, s.pts.length, 6, 4, u)
    core.strokeStyle = `rgba(${sp.edge}, ${0.9 * a})`
    taper(core, s.pts, s.pts.length, 1.8, 1.2, u)
    core.strokeStyle = `rgba(${CORE}, ${a})`
    taper(core, s.pts, s.pts.length, 0.8, 0.6, u)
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
