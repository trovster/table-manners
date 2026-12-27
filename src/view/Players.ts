import { BufferAttribute, CapsuleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, GreaterDepth, CanvasTexture, SRGBColorSpace, Vector3 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../sim/Noise.ts'
import type { Rod } from '../sim/Rods.ts'
import { BALL, HALF } from '../sim/Table.ts'
import { K, RAIL } from './Stage.ts'

export const RED = '#d9302a', BLUE = '#1f63cc'
/** How high the rods are, and how long everybody's legs are. */
const HIGH = 1.5, LEG = 1.25
const REACH = (HALF + RAIL) * K
const SKIN = ['#f0c199', '#d99b6c', '#8d5a3a', '#f5cfae', '#b97a4e'], HAIR = '#3a2116'

/** Paints a shape, so that several can be one mesh. */
const painted = (g: BufferGeometry, color: string) => { const c = new Color(color), n = g.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); const out = g.index ? g.toNonIndexed() : g; const m = out.attributes.position!.count, b = new Float32Array(m * 3); for (let i = 0; i < m; i++) c.toArray(b, i * 3); out.setAttribute('color', new BufferAttribute(b, 3)); out.deleteAttribute('uv'); return out }
const m = new Matrix4(), tip = new Matrix4(), part = new Matrix4(), tint = new Color(), at = new Vector3()

interface Man { side: 0 | 1; rod: number; n: number; shut: number; blink: number; px: number; py: number; vx: number; vy: number }

/** All the rods, and everybody on them. Each part is one mesh, however many players there are. */
export class Players {
  readonly root = new Group()
  private men: Man[] = []
  private meshes: Record<'kit' | 'head' | 'eye' | 'pupil' | 'lid' | 'rod' | 'handle' | 'ring', InstancedMesh>
  /** How far each rod's feet are lifted, whatever the match says about them, and how lit up its ends are. */
  private lift: number[] = []
  private glow: number[] = []
  private was: number[] = []
  /** Seconds of spinning left for each side, and of not being able to look. */
  private spin = [0, 0]
  private hide = [0, 0]
  private time = 0
  private colours: [string, string] = [BLUE, RED]

  constructor() {
    const plastic = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }), chrome = new MeshStandardMaterial({ color: '#e4e9f2', metalness: 1, roughness: 0.2, envMapIntensity: 2.4 })
    const make = (g: BufferGeometry, material: Material, count: number, cast = false) => { const o = new InstancedMesh(g, material, count); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = !cast; for (let i = 0; i < count; i++) o.setColorAt(i, tint.set('#fff')); this.root.add(o); return o }
    // Shoulders, shorts, legs and boots. The boots stay black whatever the colour of the shirt.
    const kit = mergeGeometries([painted(new CapsuleGeometry(0.33, 0.62, 3, 10).rotateZ(Math.PI / 2).translate(0, 0, 0.02), '#ffffff'), painted(new RoundedBoxGeometry(0.66, 0.44, 0.5, 1, 0.1).translate(0, 0, -0.4), '#fff4e0'), painted(new RoundedBoxGeometry(0.5, 0.28, 0.6, 1, 0.08).translate(0, 0, -0.78), '#e9b991'), painted(new RoundedBoxGeometry(0.72, 0.4, 0.3, 1, 0.1).translate(0, 0.02, -LEG), '#15161c')])!
    const head = mergeGeometries([painted(new SphereGeometry(0.33, 13, 8).scale(0.95, 1.05, 0.9), '#ffffff')])!
    const eye = new SphereGeometry(0.18, 12, 7).scale(1, 1, 0.7), dot = new SphereGeometry(0.09, 9, 5).scale(1, 1, 0.4)
    this.meshes = {
      kit: make(kit, plastic, MEN, true), head: make(head, new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), MEN * 2),
      eye: make(eye, new MeshStandardMaterial({ roughness: 0.12 }), MEN * 2), pupil: make(dot, new MeshStandardMaterial({ roughness: 0.25 }), MEN * 2), lid: make(new SphereGeometry(0.196, 10, 5, 0, Math.PI), new MeshStandardMaterial({ roughness: 0.5 }), MEN * 2),
      rod: make(new CylinderGeometry(0.085, 0.085, 1, 8).rotateZ(Math.PI / 2), chrome, RODS, true),
      handle: make(handle(), new MeshStandardMaterial({ color: '#23252e', roughness: 0.6 }), RODS, true), ring: make(new CylinderGeometry(0.225, 0.225, 0.34, 16).rotateZ(Math.PI / 2), new MeshBasicMaterial(), RODS * 2),
    }
  }
  /** Sets the table for this many sticks. `joined`: you're the red one, at the bottom. */
  set(rods: readonly Rod[], joined: boolean) {
    this.colours = joined ? [RED, BLUE] : [BLUE, RED]
    this.men = rods.flatMap((r, rod) => r.men.map((_, n): Man => ({ side: r.side, rod, n, shut: 0, blink: 1 + Math.random() * 4, px: 0, py: 0, vx: 0, vy: 0 })))
    this.lift = rods.map(() => 0); this.glow = rods.map(() => 0); this.was = rods.map(r => r.x); this.spin = [0, 0]; this.hide = [0, 0]
    const { kit, head, eye, pupil, lid, rod, handle: grip, ring } = this.meshes
    for (const o of [kit]) o.count = this.men.length; for (const o of [head, eye, pupil, lid]) o.count = this.men.length * 2; for (const o of [rod, grip]) o.count = rods.length; ring.count = rods.length * 2
    this.men.forEach((man, i) => { const skin = SKIN[(i * 3 + man.n) % SKIN.length]!; head.setColorAt(i * 2, tint.set(skin)); head.setColorAt(i * 2 + 1, tint.set(HAIR)); for (const k of [0, 1]) { pupil.setColorAt(i * 2 + k, tint.set('#101218')); lid.setColorAt(i * 2 + k, tint.set(skin).multiplyScalar(0.86)) } })
    for (const o of [head, pupil, lid]) o.instanceColor!.needsUpdate = true
  }
  celebrate(side: 0 | 1) { this.spin[side] = 1.5; this.hide[side ? 0 : 1] = 1.6 }
  /** Something hit this one in the face. */
  wince(rod: number, n: number) { const man = this.men.find(o => o.rod === rod && o.n === n); if (man) man.blink = -0.22 }
  /** The table moved. */
  shake() { for (const o of this.men) { o.vx += (Math.random() - 0.5) * 9; o.vy += (Math.random() - 0.5) * 9 } }

  /** `places` is how far each rod has slid, and how far its feet have swung. */
  update(rods: readonly Rod[], places: readonly [number, number][], playing: readonly [number, number], together: boolean, ball: { x: number; y: number }, turned: boolean, dt: number, calm: boolean) {
    const { meshes, men } = this; this.time += dt
    for (const s of [0, 1]) { this.spin[s] = Math.max(0, this.spin[s]! - dt); this.hide[s] = Math.max(0, this.hide[s]! - dt) }
    const turns = rods.map((r, i) => {
      const to = r.side ? -1 : 1, live = together || playing[r.side] === i, up = r.up && r.state === 'rest' ? 1 : 0, spin = this.spin[r.side]!
      this.lift[i]! += (up - this.lift[i]!) * Math.min(1, dt * 16); this.glow[i]! += (Number(live && !r.side) - this.glow[i]!) * Math.min(1, dt * 14)
      const tilt = Math.asin(clamp(places[i]![1] * K / LEG, -0.9, 0.9)) - this.lift[i]! * 1.25, round = spin && !calm ? (1.5 - spin) ** 0.8 * Math.PI * 6 / 1.5 ** 0.8 : 0
      return { to, live, tilt, round, y: r.y * K, x: places[i]![0] * K, vx: dt ? (places[i]![0] - this.was[i]!) / dt : 0 }
    })
    rods.forEach((r, i) => {
      const t = turns[i]!, side = r.side ? -1 : 1, g = this.glow[i]!; this.was[i] = places[i]![0]
      meshes.rod.setMatrixAt(i, m.makeScale(REACH * 2 + 4.4, 1, 1).setPosition(t.x + side * 0.5, t.y, HIGH))
      m.makeRotationX(t.tilt + t.round).setPosition(side * (REACH + 1.35) + t.x, t.y, HIGH); meshes.handle.setMatrixAt(i, m)
      for (const k of [0, 1]) { meshes.ring.setMatrixAt(i * 2 + k, m.makeTranslation((k ? 1 : -1) * (HALF + 0.045) * K, t.y, HIGH)); meshes.ring.setColorAt(i * 2 + k, tint.set('#2b2d36').lerp(GOLD, g)) }
    })
    men.forEach((man, i) => {
      const r = rods[man.rod]!, t = turns[man.rod]!, x = t.x + r.men[man.n]! * K, mine = !man.side
      // The body turns with the rod. The head only nods, so that you can always see the eyes, unless they're going round.
      tip.makeRotationZ(t.to < 0 ? Math.PI : 0).premultiply(part.makeTranslation(x, t.y, HIGH))
      m.multiplyMatrices(tip, part.makeRotationX(t.tilt + t.round)); meshes.kit.setMatrixAt(i, m)
      meshes.kit.setColorAt(i, tint.set(this.colours[man.side]).multiplyScalar(t.live || !mine ? 1 : 0.72))
      const nod = new Matrix4().multiplyMatrices(tip, part.makeRotationX(t.tilt * 0.3 + t.round))
      meshes.head.setMatrixAt(i * 2, m.multiplyMatrices(nod, part.makeTranslation(0, 0.03, 0.42))); meshes.head.setMatrixAt(i * 2 + 1, m.multiplyMatrices(nod, part.makeScale(1.06, 1, 0.94).setPosition(0, -0.13, 0.44)))

      // The eyes are upright on the screen, whichever way he's facing.
      if (dt) {
        const dx = ball.x * K - x, dy = ball.y * K - t.y, d = Math.hypot(dx, dy) || 1, far = 0.1 * Math.min(1, d / 1.1), push = clamp(t.vx * K, -20, 20)
        let tx = dx / d * far, ty = dy / d * far
        if (this.spin[man.side] && !calm) { const a = this.time * 14 + i; tx = Math.cos(a) * 0.1; ty = Math.sin(a) * 0.1 }
        man.vx += ((tx - man.px) * 190 - man.vx * 13 - push * 0.4) * dt; man.vy += ((ty - man.py) * 190 - man.vy * 13) * dt; man.px += man.vx * dt; man.py += man.vy * dt
        const out = Math.hypot(man.px, man.py); if (out > 0.1) { man.px *= 0.1 / out; man.py *= 0.1 / out; man.vx *= 0.3; man.vy *= 0.3 }
        man.blink += man.blink < 0 ? dt : -dt; if (Math.abs(man.blink) < dt * 1.1) man.blink = man.blink > 0 ? -0.12 : 1.5 + Math.random() * 5
      }
      const sleepy = mine && !t.live ? 0.42 : 0, to = man.blink < 0 || this.hide[man.side] ? 1 : sleepy; man.shut += (to - man.shut) * Math.min(1, dt * 24)
      const face = new Matrix4().makeRotationZ((turned ? Math.PI / 2 : 0) + (t.to < 0 ? Math.PI : 0)); nod.multiply(face)
      for (const k of [0, 1]) {
        const ex = k ? 0.17 : -0.17, n = i * 2 + k, px = turned ? man.py : man.px, py = turned ? -man.px : man.py
        meshes.eye.setMatrixAt(n, m.multiplyMatrices(nod, part.makeTranslation(ex, 0.03, 0.68)))
        meshes.pupil.setMatrixAt(n, m.multiplyMatrices(nod, part.makeTranslation(ex + px, 0.03 + py, 0.68 + 0.126 * Math.sqrt(Math.max(0.3, 1 - (px * px + py * py) / 0.034)))))
        const open = man.shut < 0.05 ? 0 : 1; part.makeScale(open, open, open * 0.86).setPosition(ex, 0.03, 0.68); m.multiplyMatrices(nod, part).multiply(part.makeRotationX((man.shut - 1) * Math.PI)); meshes.lid.setMatrixAt(n, m)
      }
    })
    for (const o of Object.values(meshes)) o.instanceMatrix.needsUpdate = true
    meshes.kit.instanceColor!.needsUpdate = meshes.ring.instanceColor!.needsUpdate = true
  }
}
const MEN = 22, RODS = 8, GOLD = new Color('#ffc935')
/** Rubber, with grooves for your fingers. */
function handle() { const r: BufferGeometry[] = [new CapsuleGeometry(0.2, 1.05, 2, 10).rotateZ(Math.PI / 2)]; for (const x of [-0.36, -0.12, 0.12, 0.36]) r.push(new CylinderGeometry(0.245, 0.245, 0.13, 10).rotateZ(Math.PI / 2).translate(x, 0, 0)); return mergeGeometries(r)! }

/** White with a dark rim, so that it shows up on anything. Where a rod or somebody's head is over it, you can see it through them. */
export class BallView {
  readonly root = new Group()
  private body: Mesh
  private turning = new Matrix4()
  constructor() {
    const r = BALL * K, c = document.createElement('canvas'), ctx = c.getContext('2d')!; c.width = 256; c.height = 128
    ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 256, 128); ctx.fillStyle = '#20222b'
    for (const [x, y, n] of [[32, 40, 11], [96, 40, 11], [160, 40, 11], [224, 40, 11], [64, 88, 11], [128, 88, 11], [192, 88, 11], [0, 88, 11], [256, 88, 11]] as const) { ctx.beginPath(); ctx.ellipse(x, y, n * 1.25, n, 0, 0, 7); ctx.fill() }
    ctx.fillRect(0, 0, 256, 9); ctx.fillRect(0, 119, 256, 9)
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace
    const shape = new SphereGeometry(r, 24, 16); this.body = new Mesh(shape, new MeshStandardMaterial({ map, roughness: 0.35 })); this.body.castShadow = true; this.body.matrixAutoUpdate = false
    const disc = new CylinderGeometry(r * 1.17, r * 1.17, 0.02, 28).rotateX(Math.PI / 2), rim = new Mesh(disc, new MeshBasicMaterial({ color: '#17181f' })); rim.position.z = -0.12
    this.root.add(rim, this.body)
    for (const [g, color, order] of [[disc, '#17181f', 5], [new CylinderGeometry(r, r, 0.02, 28).rotateX(Math.PI / 2), '#fffdf6', 6]] as const) { const ghost = new Mesh(g, new MeshBasicMaterial({ color, transparent: true, opacity: 0.62, depthFunc: GreaterDepth, depthWrite: false })); ghost.renderOrder = order; ghost.position.z = r + 0.02; this.root.add(ghost) }
  }
  /** `sunk`: how far it has dropped into a goal, from 0 to 1. Less than 0 is above the table. */
  update(x: number, y: number, vx: number, vy: number, dt: number, sunk = 0) {
    this.root.position.set(x * K, y * K, BALL * K - sunk * 0.9); const v = Math.hypot(vx, vy); this.root.scale.setScalar(sunk > 0 ? 1 - sunk * 0.25 : 1 - sunk * 0.12)
    if (v > 0.01 && dt) this.turning.premultiply(m.makeRotationAxis(at.set(-vy / v, vx / v, 0), v * dt / BALL * 0.6))
    this.body.matrix.copy(this.turning); this.body.matrixWorldNeedsUpdate = true
  }
}
