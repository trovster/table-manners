interface Does {
  /** A finger moved this many pixels. */
  drag: (dx: number, dy: number) => void
  /** A key was pressed that points this way on the screen. */
  key: (x: number, y: number) => void
  /** The finger that drags went down, or came up. `quick`: it hardly moved, so it was a tap. */
  down: () => void; up: (quick: boolean) => void
  /** Another finger did. */
  second: (down: boolean) => void
  pause: () => void; mute: () => void; touched: () => void
}
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] }

/** Fingers, the mouse and the keyboard. */
export class Input {
  private held = new Set<string>()
  private finger?: { id: number; x: number; y: number; far: number; at: number }
  private other?: number
  private controller = new AbortController()

  constructor(surface: HTMLElement, on: Does) {
    const { signal } = this.controller
    surface.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') on.touched()
      if (e.button || (e.target as Element).closest('button')) return
      if (!this.finger) { this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, at: e.timeStamp }; on.down() }
      else if (this.other === undefined) { this.other = e.pointerId; on.second(true) }
    }, { signal })
    addEventListener('pointermove', e => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      const dx = e.clientX - f.x, dy = e.clientY - f.y
      f.far += Math.hypot(dx, dy); f.x = e.clientX; f.y = e.clientY; on.drag(dx, dy)
    }, { signal })
    const up = (e: PointerEvent) => {
      if (this.other === e.pointerId) { this.other = undefined; on.second(false) }
      if (this.finger?.id === e.pointerId) { const { far, at } = this.finger; this.finger = undefined; on.up(e.type === 'pointerup' && far < 12 && e.timeStamp - at < 250) }
    }
    addEventListener('pointerup', up, { signal }); addEventListener('pointercancel', up, { signal })
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = KEYS[e.code]
      if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) on.pause() } else if (e.code === 'KeyM') { if (!e.repeat) on.mute() } else if (k) { this.held.add(e.code); if (!e.repeat) on.key(...k) }
    }, { signal })
    addEventListener('keyup', e => this.held.delete(e.code), { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
  }
  /** Which way the keys push, on the screen. */
  get push() { let x = 0, y = 0; for (const k of this.held) { x += KEYS[k]![0]; y += KEYS[k]![1] } return { x: Math.sign(x), y: Math.sign(y) } }
  clear() { this.held.clear(); this.finger = this.other = undefined }
  dispose() { this.controller.abort() }
}
