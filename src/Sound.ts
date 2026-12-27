import { clamp, lerp, mulberry32 } from './sim/Noise.ts'

const LOUD = 0.9

/** Every sound is synthesised, so there are no recordings to download. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private shots: GainNode
  private pink: AudioBuffer
  private murmur: GainNode

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 7
    this.master.connect(limit).connect(ctx.destination)
    this.shots = ctx.createGain(); this.shots.gain.value = 2.2; this.shots.connect(this.master)
    this.pink = this.noise()
    // The room: people talking, too far away to follow.
    this.murmur = ctx.createGain(); this.murmur.gain.value = 0; this.murmur.connect(this.master)
    for (const [f, wag] of [[310, 1.7], [520, 2.3], [860, 3.1]] as const) {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), depth = ctx.createGain()
      s.buffer = this.pink; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 5; g.gain.value = 0.5; l.frequency.value = wag; depth.gain.value = 0.35
      s.connect(b).connect(g).connect(this.murmur); l.connect(depth).connect(g.gain); s.start(0, wag); l.start()
    }
  }
  /** Paul Kellet's pink noise filter, with the end blended into the start so the loop has no click. */
  private noise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0), random = mulberry32(5)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < data.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; data[i] = (a + b + c + w * 0.1848) * 0.16 }
    const fade = Math.floor(ctx.sampleRate / 5)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }
  /** How loud the room is, from 0 to 1. */
  room(loud: number) { this.murmur.gain.setTargetAtTime(loud * 0.5, this.ctx.currentTime, loud ? 0.8 : 0.12) }

  /** One note that slides. */
  private hit(from: number, length: number, loud: number, type: OscillatorType = 'sine', to = from, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); o.start(t); o.stop(t + length + 0.02)
  }
  /** A burst of filtered noise that slides. */
  private swish(from: number, to: number, length: number, loud: number, q = 1, wait = 0, type: BiquadFilterType = 'bandpass', soft = 0.02) {
    const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.pink; f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(soft, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.shots); s.start(t, Math.random() * 3); s.stop(t + length + 0.02)
  }
  /** A spring let go: one note, wobbling less and less. */
  private boing(from: number, length: number, loud: number, wag = 13, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), depth = ctx.createGain()
    o.type = 'triangle'; o.frequency.setValueAtTime(from * 0.75, t); o.frequency.exponentialRampToValueAtTime(from * 1.25, t + length * 0.3); o.frequency.exponentialRampToValueAtTime(from, t + length)
    l.frequency.value = wag; depth.gain.setValueAtTime(from * 0.16, t); depth.gain.exponentialRampToValueAtTime(1, t + length); l.connect(depth).connect(o.frequency)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); for (const n of [o, l]) { n.start(t); n.stop(t + length + 0.02) }
  }

  /** A foot on the ball: plastic on cork. It gets sharper as it gets faster. */
  clack(speed: number) {
    const now = this.ctx.currentTime, s = clamp(speed / 4, 0.05, 1), f = 1050 + s * 900
    if (now - this.last < 0.03) return
    this.last = now
    this.hit(f, 0.045 + s * 0.02, 0.08 + s * 0.42, 'triangle', f * 0.6); this.hit(300 + s * 80, 0.07, 0.1 + s * 0.4, 'sine', 160); this.swish(2600 + s * 2600, 1500, 0.03, 0.12 + s * 0.7, 0.8, 0, 'bandpass', 0.001)
  }
  private last = -1
  private lastWall = -1
  /** The side of the table. */
  wall(speed: number) { const now = this.ctx.currentTime, s = clamp(speed / 3, 0.04, 1); if (now - this.lastWall < 0.03) return; this.lastWall = now; this.hit(210, 0.09, 0.08 + s * 0.4, 'sine', 95); this.swish(1300, 480, 0.06, 0.1 + s * 0.5, 0.8, 0, 'bandpass', 0.002) }
  /** A rod going round in its bearings. */
  swing(power: number) { this.swish(500 + power * 500, 1500 + power * 1500, 0.09, 0.16 + power * 0.3, 1.4); this.hit(880, 0.03, 0.05, 'square', 700, 0.08) }
  /** A rod hitting the end of its slide: a clank, and a rattle. */
  stop(speed: number) { const s = clamp(speed / 3, 0.15, 1); for (const [wait, k] of [[0, 1], [0.045, 0.5], [0.08, 0.25]] as const) { this.hit(1320, 0.09, 0.09 * s * k, 'triangle', 1290, wait); this.hit(2210, 0.05, 0.05 * s * k, 'sine', 2180, wait); this.hit(190, 0.05, 0.3 * s * k, 'sine', 110, wait) } }
  /** Into the back of the goal, and away along the inside of the table. */
  drop() {
    this.hit(180, 0.16, 0.8, 'sine', 55); this.swish(900, 260, 0.14, 0.9, 0.8)
    for (let i = 0; i < 9; i++) { const wait = 0.2 + i * 0.075 + i * i * 0.002, loud = 0.2 * (1 - i / 10); this.hit(420 - i * 14, 0.05, loud, 'sine', 250, wait); this.hit(980, 0.02, loud * 0.35, 'triangle', 700, wait) }
    this.swish(360, 230, 0.9, 0.45, 1.6, 0.2)
  }
  serve() { this.hit(700, 0.05, 0.14, 'triangle', 480); this.hit(240, 0.08, 0.22, 'sine', 120) }
  /** Somebody's fist, on the table. */
  thump() { this.hit(120, 0.22, 0.9, 'sine', 42); this.swish(420, 140, 0.12, 0.9, 0.8, 0, 'bandpass', 0.002); for (let i = 0; i < 4; i++) this.hit(1500 + i * 130, 0.04, 0.06, 'triangle', 1300, 0.05 + i * 0.03) }
  /** A whole team going round and round. */
  spin() { for (let i = 0; i < 9; i++) this.swish(700, 1500, 0.09, 0.28 * (1 - i / 12), 2, i * 0.12) }
  /** The tablecloth trick. */
  whip() { this.swish(380, 3600, 0.3, 1.3, 0.9, 0, 'bandpass', 0.12); this.swish(5200, 1600, 0.09, 1, 0.8, 0.27, 'bandpass', 0.002); for (let i = 0; i < 4; i++) this.hit(2300 - i * 170, 0.03, 0.09, 'triangle', 1700, 0.33 + i * 0.05 + Math.random() * 0.02) }
  toggle(on: boolean) { this.boing(on ? 300 : 210, 0.3, 0.22, 16) }

  /** One person making a noise like "oh": a buzz through two bandpass filters, for the shape of the mouth. */
  private voice(pitch: number, to: number, length: number, loud: number, wait: number, shape: [number, number]) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch, t); o.frequency.linearRampToValueAtTime(pitch * 1.05, t + length * 0.2); o.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + length * 0.25); g.gain.linearRampToValueAtTime(loud * 0.7, t + length * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    for (const f of shape) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 7; o.connect(b).connect(g) }
    g.connect(this.shots); o.start(t); o.stop(t + length + 0.05)
  }
  private clap(wait: number, loud: number) { this.swish(1100 + Math.random() * 700, 900, 0.05, loud, 1.6, wait, 'bandpass', 0.001) }
  /** A few people are watching. They are not easily pleased. */
  crowd(mood: 'pleased' | 'sorry' | 'won' | 'lost') {
    const at = 0.45
    if (mood === 'sorry' || mood === 'lost') { for (const [p, w] of [[131, 0], [165, 0.07], [110, 0.12]] as const) this.voice(p * 1.12, p * 0.8, mood === 'lost' ? 1.3 : 0.75, 0.3, at + w, [520, 900]) }
    if (mood === 'pleased') { this.voice(147, 175, 0.4, 0.4, at, [420, 800]); for (let i = 0; i < 5; i++) this.clap(at + 0.25 + i * 0.27 + Math.random() * 0.03, 0.55) }
    if (mood === 'won') {
      for (const [p, w] of [[196, 0], [247, 0.06], [165, 0.1]] as const) this.voice(p, p * 1.25, 0.8, 0.4, at + w, [640, 1150])
      for (let i = 0; i < 26; i++) this.clap(at + 0.2 + i * 0.075 + Math.random() * 0.07, 0.4 * (1 - i / 34))
    }
    if (mood === 'lost') { this.swish(700, 500, 0.12, 1.1, 1.8, 2); this.swish(620, 420, 0.14, 1, 1.8, 2.2) } // somebody coughs
  }
  win() { [392, 494, 587, 784].forEach((f, i) => { this.hit(f, 0.4, 0.16, 'triangle', f, i * 0.1); this.hit(f * 2, 0.25, 0.05, 'sine', f * 2, i * 0.1) }) }
  lose() { [392, 370, 349, 294].forEach((f, i) => this.hit(f, i === 3 ? 0.7 : 0.24, 0.16, 'triangle', i === 3 ? f * 0.9 : f, i * 0.22)) }
  tap() { this.hit(620, 0.04, 0.16, 'triangle', 420) }
}
