#!/usr/bin/env node
/* The default app icon, the PWA icons and every splash screen, drawn from the mark of
 * resources/icons/default.svg (two plates joined by a pulse). White ink on the brand red for the
 * icons, the mark in red on black for the splash screens, like the boot screen in index.html.
 * The alternate icons live elsewhere (scripts/app-icons.mjs); the glyph they share,
 * resources/icon.svg, is not touched. No image dependencies, like that script: shapes are
 * supersampled 4x4 per pixel and the PNG is written with node:zlib, so the bytes are identical
 * on every machine.
 *
 * Written under the filenames the manifests, XMLs and Contents.json already point at:
 *   public/icon-180.png, public/icon-512.png             web (manifest.json, index.html)
 *   android .../mipmap-<dpi>/ic_launcher{,_round,_foreground,_background}.png
 *   android .../drawable dirs/splash.png                 26 files, every density and night set
 *   ios .../AppIcon.appiconset/AppIcon-512@2x.png        the one file its Contents.json names
 *   ios .../Splash.imageset/*.png                        9 files at 2732 px, light and dark alike
 *
 * Usage: node scripts/app-icon-default.mjs            write everything
 *        node scripts/app-icon-default.mjs --check    exit 1 when a committed file differs
 */
import { deflateSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROOT, scene } from './app-icons.mjs'

export const RES = 'android/app/src/main/res'
const RED = '#c8102e', WHITE = '#ffffff', BLACK = '#000000'
export const DENSITIES = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
export const IOS_SIZE = 1024
export const IOS_SPLASH_SIZE = 2732

// The square launcher icon keeps the transparent 12 px border @capacitor/assets gave it (the art
// sits on 11/12 of the canvas), so the launcher shows it at the size it always did.
const ART_FRACTION = 11 / 12

// Splash logo width: a share of the canvas width on Android (as the old files sit, 13.75 percent,
// which holds from 240 px to 1920 px), fixed pixels on the square 2732 px iOS splash.
const LOGO_SHARE = 0.1375
const IOS_LOGO = 142

// Every splash.png the Android project keeps, at the exact size each one is committed with: not a
// clean density ladder, so sizes are matched, not recomputed. The background is plain #000000 in
// day and night alike (the old night files sat on #111111; the app's splash colour is black).
const SPLASH = [
  ['drawable/splash.png', 320, 480],
  ['drawable-night/splash.png', 320, 240],
]
for (const [dpi, land, port] of [
  ['ldpi', [320, 240], [240, 320]],
  ['mdpi', [480, 320], [320, 480]],
  ['hdpi', [800, 480], [480, 800]],
  ['xhdpi', [1280, 720], [720, 1280]],
  ['xxhdpi', [1600, 960], [960, 1600]],
  ['xxxhdpi', [1920, 1280], [1280, 1920]],
]) {
  SPLASH.push([`drawable-land-${dpi}/splash.png`, ...land], [`drawable-land-night-${dpi}/splash.png`, ...land],
    [`drawable-port-${dpi}/splash.png`, ...port], [`drawable-port-night-${dpi}/splash.png`, ...port])
}

const IOS_SPLASH_FILES = [
  'Default@1x~universal~anyany.png', 'Default@2x~universal~anyany.png', 'Default@3x~universal~anyany.png',
  'Default@1x~universal~anyany-dark.png', 'Default@2x~universal~anyany-dark.png', 'Default@3x~universal~anyany-dark.png',
  'splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png',
]

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

/** The mark as the renderer sees it, straight from the committed source. */
export const markShapes = () => scene(readFileSync(join(ROOT, 'resources/icons/default.svg'), 'utf8'))

/** The same shapes for the splash screens: the red tile comes off, the ink goes red on black. */
export function splashShapes() {
  const splash = readFileSync(join(ROOT, 'resources/icons/default.svg'), 'utf8')
    .replace(/<rect width="512" height="512" fill="#c8102e"\/>\s*/, '')
    .replaceAll(WHITE, RED)
  return scene(splash)
}

/** The mark's ink as a share of its 512-unit grid: 316 wide, 190 tall, centred on 256. */
const MARK_W = 316

/** Shapes on a w*h canvas. ox/oy place the 512-unit grid, scale is px per unit. With `clip` a
 *  sample off the grid is transparent (the art square on the padded launcher icon); a miss takes
 *  `bg`, or is transparent when that is null. `round` cuts to the circle inscribed in the canvas.
 *  RGBA out, k samples per pixel edge. */
export function paint(w, h, shapes, { ox, oy, scale, bg = null, round = false, clip = true, k = 4 } = {}) {
  const out = Buffer.alloc(w * h * 4)
  const half = Math.min(w, h) / 2
  for (let y = 0; y < h; y++) {
    const y0 = (y - oy) / scale, y1 = (y + 1 - oy) / scale
    const row = shapes.filter(s => s.box[1] <= y1 && s.box[3] >= y0)
    for (let x = 0; x < w; x++) {
      const x0 = (x - ox) / scale, x1 = (x + 1 - ox) / scale
      const here = row.filter(s => s.box[0] <= x1 && s.box[2] >= x0)
      const o = (y * w + x) * 4
      if (!round && bg && !here.length) {   // plain background, the fast path on every splash
        out[o] = bg[0]; out[o + 1] = bg[1]; out[o + 2] = bg[2]; out[o + 3] = 255
        continue
      }
      const sum = [0, 0, 0]
      let on = 0
      for (let sy = 0; sy < k; sy++) for (let sx = 0; sx < k; sx++) {
        const px = x + (sx + 0.5) / k, py = y + (sy + 0.5) / k
        if (round) {
          const dx = px - w / 2, dy = py - h / 2
          if (dx * dx + dy * dy > half * half) continue
        }
        const ax = (px - ox) / scale, ay = (py - oy) / scale
        if (clip && (ax < 0 || ax >= 512 || ay < 0 || ay >= 512)) continue
        const s = here.find(sh => sh.hit(ax, ay))
        if (!s && bg === null) continue
        const c = s ? s.color(ax, ay) : bg
        sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]
        on++
      }
      for (let c = 0; c < 3; c++) out[o + c] = on ? Math.round(sum[c] / on) : 0
      out[o + 3] = Math.round(255 * on / (k * k))
    }
  }
  return out
}

// --- PNG, the bare minimum: IHDR, one IDAT, IEND; filter 0 on every row (as app-icons.mjs) ---
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(w, h, rgba, alpha) {
  const ch = alpha ? 4 : 3
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = ch === 4 ? 6 : 2   // 8 bit, RGBA or RGB
  const raw = Buffer.alloc(h * (w * ch + 1))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, d = y * (w * ch + 1) + 1 + x * ch
    for (let c = 0; c < 3; c++) raw[d + c] = rgba[s + c]
    if (alpha) raw[d + 3] = rgba[s + 3]
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** The full art: the red tile with the mark in white, full bleed, opaque (web, iOS app icon). */
export const artPaint = size => paint(size, size, markShapes(), { ox: 0, oy: 0, scale: size / 512 })
export const art = size => png(size, size, artPaint(size), false)

/** The square launcher icon: the art on 11/12 of the canvas, transparent border around it. */
export const launcherPaint = size => {
  const a = Math.round(size * ART_FRACTION)
  return paint(size, size, markShapes(), { ox: (size - a) / 2, oy: (size - a) / 2, scale: a / 512 })
}
const launcher = size => png(size, size, launcherPaint(size), true)

/** The round launcher icon: the full art cut to the circle inscribed in the canvas. */
export const roundIconPaint = size => paint(size, size, markShapes(), { ox: 0, oy: 0, scale: size / 512, round: true })
const roundIcon = size => png(size, size, roundIconPaint(size), true)

/** The adaptive foreground layer: the full art on the 108 dp canvas, opaque, like the old file. */
const foreground = size => png(size, size, artPaint(size), true)

/** A flat colour layer, the adaptive background behind the layers. */
const solid = (size, hex) => {
  const c = rgb(hex), out = Buffer.alloc(size * size * 4)
  for (let i = 0; i < size * size; i++) { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255 }
  return png(size, size, out, true)
}

/** A splash: the mark in red on black, centred, `logo` px wide. */
export const splashPaint = (w, h, logo = Math.round(w * LOGO_SHARE)) => {
  const scale = logo / MARK_W
  return paint(w, h, splashShapes(), { ox: w / 2 - 256 * scale, oy: h / 2 - 256 * scale, scale, bg: rgb(BLACK), clip: false })
}
export const splash = (w, h, logo) => png(w, h, splashPaint(w, h, logo), true)

/** Every file this script owns, as [path relative to frontend/, () => contents]. */
export function files() {
  const out = []
  for (const size of [180, 512]) out.push([`public/icon-${size}.png`, () => art(size)])
  out.push(['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', () => art(IOS_SIZE)])
  for (const [dpi, f] of Object.entries(DENSITIES)) {
    out.push([`${RES}/mipmap-${dpi}/ic_launcher.png`, () => launcher(Math.round(48 * f))])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_round.png`, () => roundIcon(Math.round(48 * f))])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_foreground.png`, () => foreground(Math.round(108 * f))])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_background.png`, () => solid(Math.round(108 * f), RED)])
  }
  for (const [rel, w, h] of SPLASH) out.push([`${RES}/${rel}`, () => splash(w, h)])
  for (const name of IOS_SPLASH_FILES) out.push([`ios/App/App/Assets.xcassets/Splash.imageset/${name}`, () => splash(IOS_SPLASH_SIZE, IOS_SPLASH_SIZE, IOS_LOGO)])
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check')
  const bad = []
  for (const [rel, make] of files()) {
    const p = join(ROOT, rel)
    const body = make()
    if (check) {
      if (!existsSync(p) || !readFileSync(p).equals(body)) bad.push(rel)
      continue
    }
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, body)
  }
  if (bad.length) { console.error('default icons and splash out of date (run node scripts/app-icon-default.mjs):\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log(check ? 'default icons and splash up to date' : 'default icons and splash written')
}
