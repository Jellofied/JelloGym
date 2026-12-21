/* The default icon, splash set and boot screen: every file scripts/app-icon-default.mjs owns is
 * there, at the size and channel layout each platform wants; the mark sits centred and inside the
 * safe zone Android promises; and the boot screen in index.html hand-copies the same geometry the
 * icons and splash are drawn from. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DENSITIES, IOS_SIZE, IOS_SPLASH_SIZE, RES, artPaint, files, launcherPaint, markShapes, roundIconPaint, splash, splashPaint, splashShapes } from './app-icon-default.mjs'
import { ROOT, pngInfo } from './app-icons.mjs'

const read = rel => readFileSync(join(ROOT, rel))
const red = [200, 16, 46], white = [255, 255, 255]
const px = (buf, w, x, y) => [buf[(y * w + x) * 4], buf[(y * w + x) * 4 + 1], buf[(y * w + x) * 4 + 2]]
const near = (got, want, d = 24) => got.every((v, i) => Math.abs(v - want[i]) <= d)

describe('generated default files', () => {
  it('are all committed', () => {
    const missing = files().map(([rel]) => rel).filter(rel => { try { read(rel) } catch { return true } })
    expect(missing).toEqual([])
  })

  it('have the size and channels each platform wants', () => {
    for (const size of [180, 512]) expect(pngInfo(read(`public/icon-${size}.png`))).toEqual({ width: size, height: size, alpha: false })
    // Apple turns down an app icon with an alpha channel.
    const ios = pngInfo(read('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'))
    expect(ios).toEqual({ width: IOS_SIZE, height: IOS_SIZE, alpha: false })
    for (const [dpi, f] of Object.entries(DENSITIES)) {
      const png = name => pngInfo(read(`${RES}/mipmap-${dpi}/${name}.png`))
      expect(png('ic_launcher')).toMatchObject({ width: Math.round(48 * f), alpha: true })
      expect(png('ic_launcher_round')).toMatchObject({ width: Math.round(48 * f), alpha: true })
      expect(png('ic_launcher_foreground')).toMatchObject({ width: Math.round(108 * f), alpha: true })
      expect(png('ic_launcher_background')).toMatchObject({ width: Math.round(108 * f), alpha: true })
    }
  })

  it('keep every splash at the size it is committed with', () => {
    const sizes = [['drawable/splash.png', 320, 480], ['drawable-night/splash.png', 320, 240]]
    for (const [dpi, land, port] of [
      ['ldpi', [320, 240], [240, 320]],
      ['mdpi', [480, 320], [320, 480]],
      ['hdpi', [800, 480], [480, 800]],
      ['xhdpi', [1280, 720], [720, 1280]],
      ['xxhdpi', [1600, 960], [960, 1600]],
      ['xxxhdpi', [1920, 1280], [1280, 1920]],
    ]) {
      sizes.push([`drawable-land-${dpi}/splash.png`, ...land], [`drawable-land-night-${dpi}/splash.png`, ...land],
        [`drawable-port-${dpi}/splash.png`, ...port], [`drawable-port-night-${dpi}/splash.png`, ...port])
    }
    expect(sizes.length).toBe(26)
    for (const [rel, w, h] of sizes) expect(pngInfo(read(`${RES}/${rel}`)), rel).toEqual({ width: w, height: h, alpha: true })
    for (const name of ['Default@1x~universal~anyany.png', 'Default@2x~universal~anyany.png', 'Default@3x~universal~anyany.png',
      'Default@1x~universal~anyany-dark.png', 'Default@2x~universal~anyany-dark.png', 'Default@3x~universal~anyany-dark.png',
      'splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      expect(pngInfo(read(`ios/App/App/Assets.xcassets/Splash.imageset/${name}`))).toEqual({ width: IOS_SPLASH_SIZE, height: IOS_SPLASH_SIZE, alpha: true })
    }
  })

  it('paints the mark white on red, black behind it on the splash', () => {
    // A point on the flat of the pulse, and the tile / background beside it.
    const icon = artPaint(512)
    expect(near(px(icon, 512, 205, 256), white)).toBe(true)
    expect(near(px(icon, 512, 20, 20), red)).toBe(true)
    const launch = launcherPaint(192)
    expect(launch[(4 * 192 + 4) * 4 + 3]).toBe(0)                // the transparent border
    expect(near(px(launch, 192, 56, 100), white)).toBe(true)      // the left plate on the art square
    const round = roundIconPaint(192)
    expect(round[(4 * 192 + 4) * 4 + 3]).toBe(0)                  // outside the circle
    expect(near(px(round, 192, 30, 30), red)).toBe(true)
    expect(near(px(round, 192, 52, 96), white)).toBe(true)
    const sp = splashPaint(720, 1280)
    expect(near(px(sp, 720, 10, 10), [0, 0, 0])).toBe(true)
    expect(near(px(sp, 720, 359, 640), red, 30)).toBe(true)        // the pulse crosses the centre
    expect(near(px(sp, 720, 200, 640), [0, 0, 0])).toBe(true)
  })

  it('keeps the mark inside the safe zone Android promises', () => {
    // The round mask only guarantees 66 of 72 dp (about 234 of 512 units from the centre). Only
    // the ink counts: the red tile it sits on would read as lit in that rim, but is background.
    const ink = markShapes().filter(s => !(s.box[0] <= 0 && s.box[2] >= 512 && s.box[1] <= 0 && s.box[3] >= 512))
    let lit = 0
    for (let y = 0; y < 512; y += 2) for (let x = 0; x < 512; x += 2) {
      const d = Math.hypot(x - 256, y - 256)
      const s = ink.find(sh => sh.hit(x, y))
      if (d >= 234 && d <= 256 && s && s.color(x, y).some(v => v > 120)) lit++
    }
    expect(lit).toBe(0)
  })
})

describe('the boot screen', () => {
  const html = read('index.html').toString('utf8')
  const boot = html.match(/<div id="boot"[\s\S]*?<\/svg>\s*<\/div>/)[0]
  const numbers = svg => ({
    rects: [...svg.matchAll(/<rect\b[^>]*?\bx="(\d+)"\s+y="(\d+)"\s+width="(\d+)"\s+height="(\d+)"/g)].map(m => m.slice(1, 5).map(Number)),
    pulse: svg.match(/points="([^"]+)"/)[1],
    stroke: Number(svg.match(/stroke-width="(\d+)"/)[1]),
  })

  it('hand-copies the geometry of resources/icons/default.svg', () => {
    const source = numbers(read('resources/icons/default.svg').toString('utf8'))
    const bootSvg = numbers(boot)
    expect(bootSvg.rects).toEqual(source.rects)
    expect(bootSvg.pulse).toBe(source.pulse)
    expect(bootSvg.stroke).toBe(source.stroke)
  })

  it('keeps the timing contract lib/boot.js hides it by', () => {
    // The build ends and the beat loop starts and lasts exactly where bootWait() looks for it.
    expect(html).toMatch(/#boot \.db\{animation:boot-in .3s ease-out backwards,boot-beat 1\.25s ease-in-out \.75s infinite\}/)
    expect(html).toMatch(/stroke-dasharray:100/)
    expect(html).toMatch(/pathLength="100"/)
  })
})
