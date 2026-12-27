import { generate } from 'lean-qr'
import { Link } from './Link.ts'

/** What the card says while two devices find each other, or lose each other: a heading, a line and its button. */
const CARDS = {
  waiting: ['Two can play.', 'Point the other phone’s camera at this. It helps to share the same Wi-Fi.', 'Never mind'],
  joining: ['Pulling up a chair…', 'Looking for the other player.', 'Never mind'],
  offline: ['Nobody’s picking up.', 'You both need the internet for a moment, just to be introduced.', 'Back to the start'],
  silent: ['No answer.', 'Get on the same Wi-Fi, ask them for a new code, and scan that.', 'Back to the start'],
  left: ['They’ve gone.', 'Either they left, or the Wi-Fi did.', 'Back to the start'],
} as const
interface Does {
  /** The card is up. */
  show: () => void; open: (hosting: boolean) => void; gone: () => void
  /** Both come from another device, so don't trust them. */
  fast: (numbers: number[]) => void; sure: (message: unknown) => void
}

/** Two people on two devices: one shows a code, and the other scans it. */
export class Meeting {
  private link?: Link
  private on: Does
  private title = document.getElementById('meeting-title')!
  private line = document.getElementById('meeting-line')!
  private leave = document.getElementById('meeting-leave')!
  private code = document.getElementById('code') as HTMLCanvasElement
  constructor(on: Does) { this.on = on }
  /** Whether there is somebody else, or might be soon. */
  get busy() { return !!this.link }
  get hosting() { return !!this.link?.hosting }

  /** Shows a code to scan, or calls whoever is showing one. */
  call(host?: string) {
    this.close(); this.card(host ? 'joining' : 'waiting')
    const link: Link = this.link = new Link(host, {
      ready: () => generate(`${location.origin}${location.pathname}#join=${link.id}`).toCanvas(this.code, { off: [255, 255, 255] }),
      open: () => this.on.open(link.hosting), gone: why => { this.link = undefined; this.on.gone(); this.card(why) },
      fast: numbers => this.on.fast(numbers), sure: message => { if (message && typeof message === 'object') this.on.sure(message) },
    })
  }
  /** Opened from somebody's code. It only works once, so it doesn't stay in the address. */
  arrive() {
    const host = /^#join=([0-9a-f]{24})$/.exec(location.hash)?.[1]
    if (host) { history.replaceState(null, '', location.pathname + location.search); this.on.gone(); this.call(host) }
  }
  private card(which: keyof typeof CARDS) {
    const { title, line, leave, code } = this, [heading, words, button] = CARDS[which]
    title.textContent = heading; line.textContent = words; leave.firstElementChild!.textContent = button
    code.hidden = which !== 'waiting'; code.width = code.width // blank, until there is a new one
    this.on.show(); leave.focus({ preventScroll: true })
  }
  fast(...numbers: number[]) { this.link?.fast(numbers) }
  sure(message: object) { this.link?.sure(message) }
  close() { this.link?.close(); this.link = undefined }
}
