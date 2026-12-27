import { CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, SRGBColorSpace, Shape } from 'three'
import type { Object3D } from 'three'
import type { Cloth } from '../sim/Cloths.ts'
import { clamp } from '../sim/Noise.ts'
import type { Rod } from '../sim/Rods.ts'
import { CORNER, END, GOAL, HALF } from '../sim/Table.ts'
import { LOOKS, paint, pitch } from './Cloths.ts'
import type { Look } from './Cloths.ts'
import { bumps, fabric, sew } from './Fabric.ts'
import { K, RAIL } from './Stage.ts'

/** Pixels in a table width, for the painted pitch: as many as this screen can show, whichever way up it is. */
const DETAIL = clamp(Math.min(Math.min(screen.width, screen.height) / 2 / (HALF + RAIL), Math.max(screen.width, screen.height) / 2 / (END + RAIL)) * Math.min(devicePixelRatio, 2), 600, 1100)
const TALL = 1.1
/** How deep the goals are. */
const DEEP = 0.062

/** The table you see: the pitch, the wood round it and the goals. */
export class TableView {
  readonly root = new Group()
  look: Look = LOOKS.sunday
  private now?: { root: Group; things: { dispose(): void }[] }
  private bearings = new InstancedMesh(new CylinderGeometry(0.2, 0.2, 0.62, 18).rotateZ(Math.PI / 2), new MeshStandardMaterial({ color: '#17181d', roughness: 0.5 }), 16)

  constructor() { this.bearings.frustumCulled = false; this.bearings.castShadow = true; this.root.add(this.bearings) }
  /** A hole in each side for every rod. */
  set(rods: readonly Rod[]) { const m = new Matrix4(); this.bearings.count = rods.length * 2; rods.forEach((r, i) => { for (const s of [0, 1]) this.bearings.setMatrixAt(i * 2 + s, m.makeTranslation((s ? 1 : -1) * (HALF + 0.03) * K, r.y * K, 1.5)) }); this.bearings.instanceMatrix.needsUpdate = true }
  show(cloth: Cloth) {
    const old = this.now
    this.look = LOOKS[cloth.id]; this.now = this.build(cloth); this.root.add(this.now.root)
    if (old) { old.root.removeFromParent(); for (const t of old.things) t.dispose() }
  }
  private build(cloth: Cloth) {
    const { look } = this, root = new Group(), things: { dispose(): void }[] = []
    const add = (o: Object3D, cast = false) => { o.castShadow = cast; o.receiveShadow = true; root.add(o); if (o instanceof Mesh) things.push(o.geometry) }
    const half = HALF + 0.02, end = END + 0.02, canvas = document.createElement('canvas'); canvas.width = Math.round(half * 2 * DETAIL); canvas.height = Math.round(end * 2 * DETAIL)
    const ctx = canvas.getContext('2d')!; ctx.setTransform(DETAIL, 0, 0, -DETAIL, canvas.width / 2, canvas.height / 2)
    paint(cloth.id, ctx, half, end)
    if (!look.thread) { ctx.strokeStyle = 'rgb(255 255 250 / 0.82)'; ctx.lineWidth = 0.0095; ctx.lineCap = ctx.lineJoin = 'round'; for (const line of pitch()) { ctx.beginPath(); for (const p of line) ctx.lineTo(p.x, p.y); ctx.stroke() } }
    // The corners are raised, so they catch the light from one side and not the other.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const g = ctx.createLinearGradient(sx * 0.4, sy * (END - 0.1), sx * HALF, sy * END), light = sx < 0 ? '255 255 255' : '0 0 0'; g.addColorStop(0, `rgb(${light} / 0)`); g.addColorStop(1, `rgb(${light} / 0.2)`); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx * half, sy * (END - 0.24)); ctx.lineTo(sx * half, sy * end); ctx.lineTo(sx * (HALF - 0.2), sy * end); ctx.fill() }
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
    const top = new MeshStandardMaterial({ map, roughness: 1, envMapIntensity: 0.35, normalMap: bumps(look.weave, look.tile * half * 2, look.tile * end * 2) }); top.normalScale.setScalar(0.7); things.push(map, top.normalMap!)
    add(new Mesh(new PlaneGeometry(half * 2 * K, end * 2 * K), top))
    if (look.thread) add(sew(pitch(look.double).map(l => l.map(p => ({ x: p.x * K, y: p.y * K }))), new MeshStandardMaterial({ color: look.thread, roughness: 0.7, envMapIntensity: 0.4 }), { z: 0.02, length: 0.3, gap: 0.13, thick: 0.65 }))

    // A box, with the pitch cut out of it and a notch at each end for the goals.
    const box = (w: number, h: number, r: number, to: Shape | Path) => { to.moveTo(-w + r, -h); to.lineTo(w - r, -h); to.absarc(w - r, -h + r, r, -Math.PI / 2, 0); to.lineTo(w, h - r); to.absarc(w - r, h - r, r, 0, Math.PI / 2); to.lineTo(-w + r, h); to.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); to.lineTo(-w, -h + r); to.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5); return to }
    const inner = (grow: number) => { const w = HALF * K + grow, h = END * K + grow, r = CORNER * K, g = GOAL * K + grow, d = DEEP * K, p = new Path(); p.moveTo(-w + r, -h); p.lineTo(-g, -h); p.lineTo(-g, -h - d); p.lineTo(g, -h - d); p.lineTo(g, -h); p.lineTo(w - r, -h); p.absarc(w - r, -h + r, r, -Math.PI / 2, 0); p.lineTo(w, h - r); p.absarc(w - r, h - r, r, 0, Math.PI / 2); p.lineTo(g, h); p.lineTo(g, h + d); p.lineTo(-g, h + d); p.lineTo(-g, h); p.lineTo(-w + r, h); p.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); p.lineTo(-w, -h + r); p.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5); return p }
    const outer = box((HALF + RAIL) * K, (END + RAIL) * K, 0.5, new Shape()) as Shape; outer.holes.push(inner(0.1))
    add(new Mesh(new ExtrudeGeometry(outer, { depth: TALL - 0.08, bevelThickness: 0.08, bevelSize: 0.08, bevelOffset: -0.08, bevelSegments: 3, curveSegments: 14 }), fabric('wood', look.wood, { tile: 0.1 })), true)
    // A dark lip round the pitch, so that the edge is clear on any cloth.
    const lip = inner(0.12) as unknown as Shape, ring = new Shape(lip.getPoints(14)); ring.holes.push(inner(0)); add(new Mesh(new ExtrudeGeometry(ring, { depth: 0.75, bevelEnabled: false, curveSegments: 14 }), new MeshStandardMaterial({ color: '#24120b', roughness: 0.6 })))
    const pit = new MeshBasicMaterial({ color: '#07080c' }), net = new MeshBasicMaterial({ color: '#c9ccd6', transparent: true, opacity: 0.5 })
    for (const s of [-1, 1]) {
      const hole = new Mesh(new PlaneGeometry(GOAL * 2 * K + 0.1, DEEP * K + 0.3), pit); hole.position.set(0, s * (END + DEEP / 2 + 0.012) * K, 0.012); add(hole)
      const cords: { x: number; y: number }[][] = []; for (let i = -8; i <= 8; i++) for (const k of [-1, 1]) cords.push([{ x: (i / 8 * GOAL - k * 0.02) * K, y: s * (END + 0.008) * K }, { x: (i / 8 * GOAL + k * 0.02) * K, y: s * (END + DEEP) * K }])
      const mesh = new InstancedMesh(new PlaneGeometry(1, 0.028), net, cords.length), m = new Matrix4(); cords.forEach(([a, b], i) => mesh.setMatrixAt(i, m.makeRotationZ(Math.atan2(b!.y - a!.y, b!.x - a!.x)).multiply(new Matrix4().makeScale(Math.hypot(b!.x - a!.x, b!.y - a!.y), 1, 1)).setPosition((a!.x + b!.x) / 2, (a!.y + b!.y) / 2, 0.9))); mesh.frustumCulled = false; add(mesh); mesh.receiveShadow = false
    }
    const post = new InstancedMesh(new CylinderGeometry(0.1, 0.1, TALL + 0.1, 14).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }), 4), m = new Matrix4(); [-1, 1].flatMap(x => [-1, 1].map(y => [x, y] as const)).forEach(([x, y], i) => post.setMatrixAt(i, m.makeTranslation(x * (GOAL * K + 0.06), y * (END * K + 0.06), TALL / 2))); post.frustumCulled = false; add(post, true)
    return { root, things }
  }
}
