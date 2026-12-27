import { BackSide, BoxGeometry, CanvasTexture, Color, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Scene, SpotLight, WebGLRenderer } from 'three'
import type { WebGLRenderTarget } from 'three'
import { END, HALF } from '../sim/Table.ts'
import { bumps } from './Fabric.ts'

/** Everything in the scene is ten times the size of the rules' table widths, so that a player is one unit across. */
export const K = 10
/** The wood round the pitch, and the room to show the handles at the sides, in table widths. */
export const RAIL = 0.09
const SIDE = 0.145
const SLOPE = Math.tan(12 * Math.PI / 180)

/** The renderer, one lamp over the table, and a camera that looks straight down. */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(24, 1, 5, 200)
  readonly lamp = new SpotLight('#fff9f0', 3.1, 0, 0.72, 1, 0)
  width = 1
  height = 1
  /** Pixels in a table width, and where the middle of the table is on the screen. */
  scale = 1
  middle = { x: 0, y: 0 }
  /** The table can lie on its side, with your goal on the left. */
  turned = false
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = { time: 0, frames: 0 }
  private floor: Mesh

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    const r = this.renderer, { lamp, scene } = this
    r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap
    lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -0.0008; lamp.shadow.normalBias = 0.03
    lamp.shadow.camera.near = 12; lamp.shadow.camera.far = 50
    scene.background = new Color('#161c30')
    scene.add(lamp, lamp.target, new HemisphereLight('#fff4e2', '#8a8a78', 1.15))
    // What shiny things reflect: a dark room, a bright shade over the table and two windows.
    const room = new Scene(), box = (w: number, h: number, d: number, x: number, y: number, z: number, light: number) => { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial()); (m.material as MeshBasicMaterial).color.set('#fff6e6').multiplyScalar(light); m.position.set(x, y, z); room.add(m) }
    room.add(new Mesh(new BoxGeometry(40, 40, 40), new MeshBasicMaterial({ color: '#3c4038', side: BackSide })))
    box(9, 3, 0.5, -6, 8, 15, 7); box(3, 9, 0.5, 9, -3, 14, 3); box(14, 14, 0.5, 0, 0, 19, 0.9)
    const generator = new PMREMGenerator(r)
    scene.environment = generator.fromScene(room, 0.02).texture; scene.environmentIntensity = 0.5
    generator.dispose()
    this.floor = carpet(); scene.add(this.floor)
  }

  /** `inset`: what to keep clear of, in pixels. `zoom` and `shift` (in pixels) move the table out of the way of the menus. */
  fit(width: number, height: number, inset: { top: number; right: number; bottom: number; left: number }, turned: boolean, zoom = 1, shift = { x: 0, y: 0 }) {
    if (width !== this.width || height !== this.height) { this.width = width; this.height = height; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false) }
    const long = 2 * (END + RAIL), short = 2 * (HALF + SIDE), w = width - inset.left - inset.right, h = height - inset.top - inset.bottom
    this.turned = turned
    this.scale = Math.min(w / (turned ? long : short), h / (turned ? short : long)) * zoom
    this.middle = { x: inset.left + w / 2 + shift.x, y: inset.top + h / 2 + shift.y }
    const { camera, lamp } = this, tall = height / this.scale * K
    camera.position.set(0, 0, tall / 2 / SLOPE); camera.up.set(turned ? -1 : 0, turned ? 0 : 1, 0); camera.lookAt(0, 0, 0)
    camera.aspect = width / height
    camera.setViewOffset(width, height, width / 2 - this.middle.x, height / 2 - this.middle.y, width, height)
    // The lamp hangs towards the top left of the screen.
    const from = this.world(-7, 6)
    lamp.position.set(from.x, from.y, 25)
  }
  /** Turns a direction on the screen (y is up) into one on the table. */
  world(x: number, y: number) { return this.turned ? { x: -y, y: x } : { x, y } }
  /** Where a place on the screen is on the table, in table widths. */
  toTable(x: number, y: number) { return this.world((x - this.middle.x) / this.scale, (this.middle.y - y) / this.scale) }
  toScreen(x: number, y: number) { const { middle: m, scale: s } = this; return this.turned ? { x: m.x + y * s, y: m.y + x * s } : { x: m.x + x * s, y: m.y - y * s } }

  render() { this.renderer.render(this.scene, this.camera) }
  /** Takes a picture of part of the screen (in pixels, even off its edges), with nothing behind the table. */
  picture(target: WebGLRenderTarget, { left, top, width, height }: { left: number; top: number; width: number; height: number }) {
    const { renderer: r, scene, camera, floor } = this, { view } = camera, shot = camera.clone(), { background } = scene
    shot.setViewOffset(view!.fullWidth, view!.fullHeight, view!.offsetX + left, view!.offsetY + top, width, height)
    floor.visible = false; scene.background = null; r.setClearColor(0, 0); r.setRenderTarget(target)
    r.render(scene, shot)
    floor.visible = true; scene.background = background; r.setRenderTarget(null)
  }

  /** Draws fewer pixels if this device can't keep up. */
  pace(ms: number) {
    if (ms > 200) return
    this.slow.time += ms; this.slow.frames++
    if (this.slow.time < 2500) return
    const average = this.slow.time / this.slow.frames, { lamp } = this
    this.slow = { time: 0, frames: 0 }
    if (average > 21 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.35); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(this.width, this.height, false) }
    else if (average > 26 && lamp.shadow.mapSize.x > 1024) { lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.map?.dispose(); lamp.shadow.map = null }
  }
  dispose() { this.renderer.dispose() }
}

/** The pub's carpet: diamonds and flowers, in colours that hide everything. */
function carpet() {
  const S = 128, k = 2, c = document.createElement('canvas'), ctx = c.getContext('2d')!; c.width = c.height = S * k; ctx.scale(k, k)
  ctx.fillStyle = '#141a30'; ctx.fillRect(0, 0, S, S)
  const diamond = (x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) ctx.lineTo(x + a * r, y + b * r); ctx.fill() }
  const flower = (x: number, y: number) => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.fillStyle = '#c08a35'; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 13, y + Math.sin(a) * 13, 12, 6, a, 0, 7); ctx.fill() } ctx.fillStyle = '#1b2442'; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill() }
  for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S], [S / 2, S / 2]] as const) { diamond(x, y, 56, '#4a1626'); diamond(x, y, 48, '#1b2442'); diamond(x, y, 38, '#5b1a2c'); flower(x, y) }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.wrapS = map.wrapT = RepeatWrapping; map.repeat.setScalar(120 / 3.4)
  const m = new Mesh(new PlaneGeometry(120, 120), new MeshStandardMaterial({ color: '#9a9a9a', map, normalMap: bumps('felt', 14), roughness: 1, envMapIntensity: 0 }))
  m.position.z = -5; m.receiveShadow = true
  return m
}
