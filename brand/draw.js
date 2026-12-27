// What the logo, the icon and the scene share. The first part is the same in every Dog & Duffer game; the game's own pieces are at the end.
const SVG = 'http://www.w3.org/2000/svg'
const FONT = `@font-face { font-family: Fraunces; src: url(../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-soft-normal.woff2); font-weight: 100 900; } body { margin: 0; overflow: hidden; } svg { display: block; } text { font-family: Fraunces; font-weight: 900; font-variation-settings: 'SOFT' 100; }`
document.head.insertAdjacentHTML('beforeend', `<style>${FONT}</style>`)

const DEFS = `
  <radialGradient id="eye" cx="0.4" cy="0.32" r="0.75"><stop offset="0.5" stop-color="#fff"/><stop offset="1" stop-color="#cfd3dc"/></radialGradient>
  <radialGradient id="shine" cx="0.36" cy="0.26" r="0.85"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="0.28" stop-color="#fff" stop-opacity="0.1"/><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#ffe6a0"/><stop offset="0.45" stop-color="#e0ab3c"/><stop offset="1" stop-color="#a8701c"/></linearGradient>
  <linearGradient id="board" x1="0" y1="0" x2="0.1" y2="1"><stop offset="0" stop-color="#1d6047"/><stop offset="1" stop-color="#0c3527"/></linearGradient>
  <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6d7480"/><stop offset="0.3" stop-color="#f7f9fc"/><stop offset="0.55" stop-color="#b3bac6"/><stop offset="1" stop-color="#4b515d"/></linearGradient>
  <linearGradient id="chromeH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d7480"/><stop offset="0.3" stop-color="#f7f9fc"/><stop offset="0.55" stop-color="#b3bac6"/><stop offset="1" stop-color="#4b515d"/></linearGradient>
  <filter id="blur" x="-0.5" y="-0.5" width="2" height="2"><feGaussianBlur stdDeviation="10"/></filter>
  <pattern id="felt" width="512" height="512" patternUnits="userSpaceOnUse"><image href="../public/assets/textures/felt.webp" width="512" height="512"/></pattern>
  <pattern id="wood" width="900" height="512" patternUnits="userSpaceOnUse"><image href="../public/assets/textures/wood.webp" width="900" height="512" preserveAspectRatio="none"/></pattern>
  <pattern id="woodV" width="900" height="512" patternUnits="userSpaceOnUse" patternTransform="rotate(90)"><image href="../public/assets/textures/wood.webp" width="900" height="512" preserveAspectRatio="none"/></pattern>`

/** Two googly eyes, each `r` across the middle. They look towards `look` (-1 to 1 each way), and `lid` shuts them, from 0 to 1. */
const eyes = (x, y, r, { look = [0, 0], lid = 0, skin = '#000', brow = 0, gap = 0.98 } = {}) => [-1, 1].map(side => {
  const cx = x + side * r * gap, px = cx + look[0] * r * 0.42, py = y + look[1] * r * 0.42, h = -r + 2 * r * lid
  return `<circle cx="${cx}" cy="${y + r * 0.1}" r="${r * 1.06}" fill="#000" opacity="0.35"/><circle cx="${cx}" cy="${y}" r="${r}" fill="url(#eye)"/>
    <circle cx="${px}" cy="${py}" r="${r * 0.52}" fill="#101218"/><circle cx="${px - r * 0.17}" cy="${py - r * 0.19}" r="${r * 0.15}" fill="#fff"/>
    ${lid ? `<path d="M${cx - Math.sqrt(r * r - h * h)} ${y + h}A${r} ${r} 0 ${lid > 0.5 ? 1 : 0} 1 ${cx + Math.sqrt(r * r - h * h)} ${y + h}Z" fill="${skin}" stroke="#000" stroke-opacity="0.35" stroke-width="${r * 0.08}"/>` : ''}
    ${brow ? `<path d="M${cx - r * 0.9} ${y - r * (1.05 - side * brow)}L${cx + r * 0.9} ${y - r * (1.05 + side * brow)}" stroke="#17130f" stroke-width="${r * 0.32}" stroke-linecap="round"/>` : ''}`
}).join('')

/** The tagline, on a little pub sign that hangs from the letters. */
const sign = (text, x, y, width) => `
  <g stroke="#17181d" stroke-width="9" stroke-linecap="round"><path d="M${x - width * 0.36} ${y - 34}v44M${x + width * 0.36} ${y - 34}v44"/></g>
  <rect x="${x - width / 2 - 7}" y="${y - 7}" width="${width + 14}" height="106" rx="23" fill="#fff3dc"/>
  <rect x="${x - width / 2}" y="${y}" width="${width}" height="92" rx="17" fill="url(#board)"/>
  <rect x="${x - width / 2 + 9}" y="${y + 9}" width="${width - 18}" height="74" rx="10" fill="none" stroke="url(#gold)" stroke-width="4"/>
  <circle cx="${x - width * 0.36}" cy="${y + 11}" r="8" fill="url(#gold)"/><circle cx="${x + width * 0.36}" cy="${y + 11}" r="8" fill="url(#gold)"/>
  <text x="${x}" y="${y + 63}" text-anchor="middle" font-size="51" fill="#fff3dc">${text}</text>`

/**
 * The logo, 1200 × 720, laid out here because the gaps for the pieces depend on the letters. Each line is letters and pieces: { width, edge, draw },
 * where `edge` is the piece's outline, so that the cream goes round it too, and `draw` is what goes on top. Both are about the middle of the gap, on the line.
 */
async function logo({ lines, fill, stitch, tag, tagWidth, tagY = 596, turn = -4, defs = '', behind = '' }) {
  await document.fonts.load('900 300px Fraunces', 'Abc'); await document.fonts.ready
  document.body.innerHTML = `<svg viewBox="0 0 1200 720" width="1200" height="720" xmlns="${SVG}"><defs>${DEFS}${defs}<g id="words"></g></defs><g transform="rotate(${turn} 600 330)">${behind}
    <use href="#words" stroke="#fff3dc" stroke-width="58" stroke-linejoin="round" fill="#fff3dc"/><use href="#words" fill="none" stroke="${stitch}" stroke-width="42" stroke-linejoin="round"/>
    <use href="#words" stroke="#fff3dc" stroke-width="35" stroke-linejoin="round" fill="#fff3dc"/><g id="top"></g><g id="pieces"></g>${sign(tag, 610, tagY, tagWidth)}</g></svg>`
  const words = document.getElementById('words'), top = document.getElementById('top'), pieces = document.getElementById('pieces')
  for (const { y, size, parts, x: shift = 0, color = fill } of lines) {
    const spans = parts.map(part => {
      if (typeof part !== 'string') return part
      const t = document.createElementNS(SVG, 'text'); t.textContent = part; t.setAttribute('font-size', size); t.setAttribute('y', y); words.append(t)
      return { t, width: t.getComputedTextLength() }
    })
    let x = 600 + shift - spans.reduce((sum, s) => sum + s.width, 0) / 2
    for (const s of spans) {
      if (s.t) { s.t.setAttribute('x', x); const c = s.t.cloneNode(true); c.setAttribute('fill', color); top.append(c) }
      else { const at = `transform="translate(${x + s.width / 2} ${y})"`; words.insertAdjacentHTML('beforeend', `<g ${at}>${s.edge}</g>`); pieces.insertAdjacentHTML('beforeend', `<g ${at}>${s.draw}</g>`) }
      x += s.width
    }
  }
  document.body.className = 'ready'
}

/** The icon, square and full-bleed: iOS and Android cut their own corners. */
function icon(inside, defs = '') {
  document.body.innerHTML = `<svg viewBox="0 0 512 512" style="width:100vw" xmlns="${SVG}"><defs>${DEFS}${defs}</defs>${inside}</svg>`
  document.body.className = 'ready'
}

/** The scene, 2400 × 1200: scene.html is the artwork, and scene.html?card the social card, with the logo over it at `x`, a share of the width. */
async function scene(inside, { defs = '', x = 0.5, y = 0.51, wide = 610 } = {}) {
  const card = location.search === '?card'
  document.body.innerHTML = `<svg viewBox="0 0 2400 1200" preserveAspectRatio="xMidYMid slice" style="width:100vw;height:100vh" xmlns="${SVG}"><defs>${DEFS}${defs}</defs>${inside}</svg>`
    + (card ? `<img src="../public/assets/ui/logo.webp" style="position:absolute;left:${x * 100}%;top:${y * 100}%;translate:-50% -50%;width:${wide}px;filter:drop-shadow(0 12px 22px rgb(0 0 0 / 0.5))">` : '')
  await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode()))
  document.body.className = 'ready'
}

/** Texture over a colour: the pattern is pale, so multiplying keeps the colour. */
const cover = (shape, color, texture, opacity = 1) => shape.replace('/>', ` fill="${color}"/>`) + shape.replace('/>', ` fill="url(#${texture})" style="mix-blend-mode:multiply" opacity="${opacity}"/>`)

// Table Manners: the players, from the front (the l in Table) and from above.
const RED = '#cf2a25', BLUE = '#1b5fc4'
/** Standing on (0, 0), 250 tall. The rod goes through his chest. */
const front = (color, options = {}) => `
  <path d="M-34-96L-26-22-32 0H32L26-22 34-96Z" fill="#f4e3c4" stroke="#17181d" stroke-width="5" stroke-linejoin="round"/><path d="M-31-26L-34 0H34L31-26Z" fill="#17181d"/>
  <path d="M-46-112H46L40-68H-40Z" fill="#fffaf0" stroke="#17181d" stroke-width="5" stroke-linejoin="round"/>
  <path d="M-58-158Q-58-182-32-182H32Q58-182 58-158L48-100H-48Z" fill="${color}" stroke="#17181d" stroke-width="5" stroke-linejoin="round"/><path d="M-20-180L-15-102H15L20-180Z" fill="#fffaf0" opacity="0.85"/>
  <circle cy="-214" r="47" fill="#f0b48e" stroke="#17181d" stroke-width="5"/><path d="M-46-222A47 47 0 0 1 46-222Q0-250-46-222Z" fill="#3b2114"/>${eyes(0, -212, 22, options)}<path d="M-12-180q12 9 24 0" fill="none" stroke="#17181d" stroke-width="5" stroke-linecap="round"/>`
/** From above, facing right, or left with side = -1. `kick` is how far his foot is off to the front. */
const above = (x, y, color, side = 1, kick = 0, options = {}) => `<g transform="translate(${x} ${y})"><ellipse cx="12" cy="20" rx="46" ry="60" fill="#000" opacity="0.45" filter="url(#blur)"/>
  ${kick ? `<path d="M0-17L${side * (40 + kick)}-20V20L0 17Z" fill="#f4e3c4" stroke="#17181d" stroke-width="4" stroke-linejoin="round"/><rect x="${side > 0 ? 22 + kick : -44 - kick}" y="-21" width="22" height="42" rx="5" fill="#17181d"/>` : ''}
  <rect x="-31" y="-58" width="62" height="116" rx="29" fill="${color}" stroke="#17181d" stroke-width="4"/><rect x="-31" y="-58" width="62" height="116" rx="29" fill="url(#shine)" opacity="0.5"/>
  <circle r="37" fill="#f0b48e" stroke="#17181d" stroke-width="4"/><path d="M${side * -6}-36.500A37 37 0 0 ${side > 0 ? 0 : 1} ${side * -6} 36.500Q${side * -20} 0 ${side * -6}-36.500Z" fill="#3b2114"/>${eyes(side * 6, 0, 17, options)}</g>`
