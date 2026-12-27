// The moment on the social card. scripts/artwork.mjs runs this in the game: a shot on its way, and everybody watching it.
const g = game, wait = ms => new Promise(r => setTimeout(r, ms))
document.querySelectorAll('#hud, #title, .top, #splash, #status').forEach(e => { e.style.display = 'none' })
Object.assign(g, { sticks: 4, easy: true, cloth: { id: 'sunday', name: '', line: '' } }); g.spread(g.cloth); g.begin(); await wait(900); cancelAnimationFrame(g.frame)
document.getElementById('hud').style.cssText = 'display:block;visibility:hidden;padding:0'
const { rods, ball } = g.match.table, slid = [-0.02, 0.06, -0.05, 0.02, -0.03, 0.09, 0.05, 0.1]
rods.forEach((r, i) => { r.x = slid[i] }); rods[5].f = 0.085; rods[5].state = 'kick'
Object.assign(ball, { x: 0.39, y: rods[5].y + 0.15, vx: 0.3, vy: 2 }); g.match.step = () => []; g.effects.cut()
g.players.men.forEach(m => { m.blink = 9; m.shut = 0 })
for (let i = 0; i < 40; i++) { g.remember(); g.tick(1 / 120) }
g.effects.cut(); for (let i = 0; i < 9; i++) g.effects.streak(ball.x - 0.0035 * (8 - i), ball.y - 0.02 * (8 - i), 3, '#f4ffe9', false)
g.effects.hit(ball.x, ball.y - 0.04, 0, 1, 0.9, ['#ffffff', '#ffe9a8']); g.effects.update(0.05); g.stage.render()
const logo = new Image(); logo.src = 'assets/ui/logo.webp?' + Date.now()
logo.style.cssText = 'position:absolute;left:49%;top:47%;translate:-50% -50%;width:620px;height:auto;filter:drop-shadow(0 12px 22px rgb(0 0 0 / 0.5))'
document.getElementById('app').append(logo); await logo.decode()
