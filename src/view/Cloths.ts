import { mulberry32 } from '../sim/Noise.ts'
import type { ClothId } from '../sim/Cloths.ts'
import { END, GOAL, HALF } from '../sim/Table.ts'
import { weave } from './Fabric.ts'
import type { Kind } from './Fabric.ts'

type Ctx = CanvasRenderingContext2D
export interface Look {
  weave: Kind
  /** How many times the weave repeats across the table. */
  tile: number
  /** The wood of the rails. */
  wood: string
  /** Thread for the markings. None on Sunday League, which is chalk. */
  thread?: string
  double?: boolean
  bits: string[]; trail: string
}
export const LOOKS: Record<ClothId, Look> = {
  sunday: { weave: 'felt', tile: 4, wood: '#a8623a', bits: ['#3f9c4d', '#6fbf6a', '#8a6a42'], trail: '#f4ffe9' },
  baize: { weave: 'felt', tile: 4, wood: '#8f4a2c', thread: '#fff0cf', bits: ['#2f9d66', '#57b886', '#fff0cf'], trail: '#e8ffe9' },
  picnic: { weave: 'hessian', tile: 5, wood: '#d29a5c', thread: '#a3201d', bits: ['#ffffff', '#e8574f', '#f7c9c4'], trail: '#8d5a5a' },
  denim: { weave: 'cord', tile: 9, wood: '#9a6a44', thread: '#f0a24a', double: true, bits: ['#7f9ccc', '#f0a24a', '#4d6ea6'], trail: '#c9dcff' },
  carpet: { weave: 'felt', tile: 6, wood: '#7a3f2a', thread: '#f3d795', bits: ['#d3a24a', '#8c2f3f', '#3d6d66'], trail: '#ffe7bd' },
  leopard: { weave: 'felt', tile: 4, wood: '#5b382a', thread: '#fff1b8', bits: ['#e0ad63', '#5b3a22', '#ffd766'], trail: '#fff0cc' },
}

/** Paints a table's surface. The pen is measured in table widths from the middle, with y going up. `half` and `end` are how far it has to reach. */
export function paint(id: ClothId, ctx: Ctx, half: number, end: number) {
  PAINT[id](ctx, half, end, mulberry32(id.length * 77 + 5))
  const { weave: kind, tile } = LOOKS[id]
  // The fabric itself, darkening what was painted on it.
  const pattern = ctx.createPattern(weave(kind), 'repeat')!, size = (weave(kind) as HTMLImageElement).width || 512
  pattern.setTransform(new DOMMatrix().scale(1 / tile / size))
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.6; ctx.fillStyle = pattern; ctx.fillRect(-half, -end, half * 2, end * 2); ctx.restore()
}

const all = (ctx: Ctx, fill: string | CanvasGradient, half: number, end: number) => { ctx.fillStyle = fill; ctx.fillRect(-half, -end, half * 2, end * 2) }
const disc = (ctx: Ctx, x: number, y: number, r: number, fill?: string) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill() } }
/** Lighter in the middle, and darker towards the edges, like something well used. */
function worn(ctx: Ctx, half: number, end: number, light: string, dark: string) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, end * 1.05)
  g.addColorStop(0, light); g.addColorStop(1, dark); all(ctx, g, half, end)
}

const PAINT: Record<ClothId, (ctx: Ctx, half: number, end: number, random: () => number) => void> = {
  sunday(ctx, half, end, random) {
    all(ctx, '#3f9a4c', half, end)
    ctx.fillStyle = 'rgb(255 255 220 / 0.1)'
    for (let i = -5; i < 5; i += 2) ctx.fillRect(-half, i * END / 5, half * 2, END / 5)
    // Mud: two goalmouths, and the middle, where everybody stands about.
    const mud = (x: number, y: number, w: number, h: number, n: number) => { for (let i = 0; i < n; i++) { const a = random() * 7, d = Math.sqrt(random()), r = 0.012 + random() * 0.04; ctx.fillStyle = `rgb(${random() < 0.5 ? '122 88 52' : '142 108 66'} / ${0.1 + (1 - d) * 0.26})`; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d * w, y + Math.sin(a) * d * h, r * 1.5, r, random() * 3, 0, 7); ctx.fill() } }
    for (const s of [-1, 1]) mud(0, s * END * 0.93, 0.24, 0.13, 110)
    mud(0, 0, 0.12, 0.07, 26)
  },
  baize(ctx, half, end) { worn(ctx, half, end, '#2b9560', '#1d7449') },
  picnic(ctx, half, end, random) {
    all(ctx, '#fffaf3', half, end)
    const size = 0.1
    ctx.fillStyle = 'rgb(226 84 74 / 0.33)'
    for (let x = -11; x < 11; x += 2) ctx.fillRect((x + 0.5) * size, -end, size, end * 2)
    for (let y = -19; y < 19; y += 2) ctx.fillRect(-half, (y + 0.5) * size, half * 2, size)
    // Jam.
    ctx.fillStyle = 'rgb(150 20 45 / 0.3)'
    for (const [x, y, r] of [[-0.27, 0.42, 0.045], [-0.235, 0.455, 0.022], [-0.3, 0.375, 0.012]] as const) { ctx.beginPath(); for (let a = 0; a <= 40; a++) { const t = a / 40 * Math.PI * 2, d = r * (1 + Math.sin(t * 3 + x * 9) * 0.12 + Math.sin(t * 5) * 0.07); ctx.lineTo(x + Math.cos(t) * d, y + Math.sin(t) * d) } ctx.fill() }
    ctx.fillStyle = 'rgb(176 120 60 / 0.55)'
    for (let i = 0; i < 26; i++) disc(ctx, 0.2 + (random() - 0.5) * 0.3, -0.45 + (random() - 0.5) * 0.4, 0.002 + random() * 0.004, 'rgb(176 120 60 / 0.6)')
  },
  denim(ctx, half, end, random) {
    worn(ctx, half, end, '#6284b8', '#38568c')
    ctx.lineWidth = 0.0022
    for (let i = -340; i < 340; i++) { ctx.strokeStyle = `rgb(${i % 2 ? '225 235 255' : '18 34 72'} / ${0.1 + random() * 0.14})`; ctx.beginPath(); ctx.moveTo(-half, i * 0.0075 - half); ctx.lineTo(half, i * 0.0075 + half); ctx.stroke() }
    // A back pocket for each goal.
    for (const s of [-1, 1]) { pocket(s).forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : (ctx.beginPath(), ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fillStyle = 'rgb(24 44 88 / 0.38)'; ctx.fill() }
  },
  carpet(ctx, half, end) {
    worn(ctx, half, end, '#7d2b3a', '#5c1b29')
    const scroll = (x: number, y: number, r: number, turn: number, color: string, wide: number) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = wide; ctx.lineCap = 'round'; ctx.beginPath()
      for (let t = 0; t <= 1; t += 0.03) { const a = t * Math.PI * 3.2, d = r * (1 - t * 0.86); ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d) }
      ctx.stroke()
      for (let i = 0; i < 5; i++) { const a = -0.3 - i * 0.42; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, r * 0.34, r * 0.12, a + 0.5, 0, Math.PI * 2); ctx.fill() }
      ctx.restore()
    }
    const step = 0.25
    for (let j = -5; j <= 5; j++) for (let i = -3; i <= 3; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * step, y = j * step * 0.86, k = Math.abs(i + j) % 2 ? 1 : -1
      ctx.save(); ctx.translate(x, y); ctx.scale(k, 1)
      scroll(0, 0, 0.072, 0.4, 'rgb(205 152 66 / 0.72)', 0.014); scroll(0.115, 0.055, 0.042, 2.6, 'rgb(84 138 126 / 0.7)', 0.011); scroll(-0.07, -0.105, 0.03, 4.2, 'rgb(222 170 150 / 0.5)', 0.009)
      ctx.restore()
      disc(ctx, x + 0.125, y + 0.02, 0.009, 'rgb(233 194 116 / 0.75)')
    }
  },
  leopard(ctx, half, end, random) {
    worn(ctx, half, end, '#dca862', '#bd7f3a')
    const spots: [number, number][] = [], apart = 0.076
    for (let i = 0; i < 5200; i++) { const x = (random() - 0.5) * (half * 2 + 0.1), y = (random() - 0.5) * (end * 2 + 0.1); if (spots.every(([a, b]) => Math.hypot(a - x, b - y) > apart)) spots.push([x, y]) }
    for (const [x, y] of spots) {
      const r = 0.02 + random() * 0.008, turn = random() * 6, pieces = random() < 0.25 ? 2 : 3
      disc(ctx, x, y, r, 'rgb(176 108 46 / 0.5)')
      ctx.strokeStyle = 'rgb(84 50 28 / 0.72)'; ctx.lineCap = 'round'
      for (let i = 0; i < pieces; i++) { const a = turn + i / pieces * Math.PI * 2, wide = (Math.PI * 2 / pieces) * (0.45 + random() * 0.25); ctx.lineWidth = 0.009 + random() * 0.005; ctx.beginPath(); ctx.ellipse(x, y, r * 1.1, r * (0.85 + random() * 0.2), 0, a, a + wide); ctx.stroke() }
    }
  },
}

/** The outline of the back pocket at one end of the denim table. */
export const pocket = (side: number) => [[-GOAL - 0.05, 0.86], [-GOAL - 0.04, 0.64], [0, 0.54], [GOAL + 0.04, 0.64], [GOAL + 0.05, 0.86]].map(([x, y]) => ({ x: x!, y: y! * side }))

interface Point { x: number; y: number }
const arc = (x: number, y: number, r: number, from: number, to: number, steps = 24): Point[] => Array.from({ length: steps + 1 }, (_, i) => { const a = from + (to - from) * i / steps; return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r } })
/** A football pitch, as lines. */
export function pitch(double = false): Point[][] {
  const lines = [[{ x: -HALF, y: 0 }, { x: HALF, y: 0 }], arc(0, 0, 0.14, 0, Math.PI * 2, 48)]
  if (double) lines.push([{ x: -HALF, y: 0.022 }, { x: HALF, y: 0.022 }], arc(0, 0, 0.162, 0, Math.PI * 2, 48))
  for (const s of [-1, 1]) {
    const box = (w: number, d: number) => [{ x: -w, y: s * END }, { x: -w, y: s * (END - d) }, { x: w, y: s * (END - d) }, { x: w, y: s * END }]
    if (double) { const p = pocket(s); lines.push(p, p.map(q => ({ x: q.x * 0.9, y: s * (0.86 - (0.86 - Math.abs(q.y)) * 0.92) }))) }
    else { const from = Math.asin(0.045 / 0.13); lines.push(box(0.33, 0.27), box(0.2, 0.11), s > 0 ? arc(0, END - 0.225, 0.13, -Math.PI + from, -from) : arc(0, -END + 0.225, 0.13, from, Math.PI - from)) }
  }
  return lines
}
