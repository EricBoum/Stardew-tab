import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const loadModule = (file, globals = {}) => {
  const source = readFileSync(new URL('../src/libs/' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  runInNewContext(outputText, { exports, ...globals })
  return exports
}

describe('landscape theme', () => {
  const { getDaylight, getSceneMinute, getOrbit, getLandscape, getCloudMasks, resolveShowCelestial } = loadModule('daylight.ts')

  it('keeps explicit themes fixed and follows local time in auto mode', () => {
    const phases = [
      'midnight', 'midnight', 'midnight', 'midnight', 'midnight', 'night',
      'dawn', 'dawn', 'day', 'day', 'day', 'day',
      'day', 'afternoon', 'afternoon', 'afternoon', 'afternoon', 'sunset',
      'sunset', 'night', 'night', 'night', 'night', 'midnight'
    ]
    phases.forEach((phase, hour) => {
      assert.equal(getDaylight('auto', hour), phase)
      assert.equal(getDaylight('day', hour), 'day')
      assert.equal(getDaylight('night', hour), 'night')
    })
  })

  it('uses the local minute in auto mode and freezes both sky and orbit in fixed modes', () => {
    for (const minute of [0, 360, 720, 1080, 1439.5]) {
      assert.equal(getSceneMinute('auto', minute), minute)
      assert.equal(getSceneMinute('day', minute), 720)
      assert.equal(getSceneMinute('night', minute), 1260)
    }
  })

  it('tracks both arcs through the ridge and keeps the moon moving through midnight', () => {
    for (const moon of [false, true]) {
      const at = offset => getOrbit(((moon ? 1080 : 360) + offset) % 1440, moon)
      assert.equal(at(-30).opacity, 0)
      assert.equal(at(0).y, 72)
      assert.equal(at(360).y, 10)
      assert.ok(Math.abs(at(720).y - 72) < 1e-6)
      assert.equal(at(750).visible, false)
      for (let m = 1; m <= 720; m++) {
        const a = at(m - 1)
        const b = at(m)
        assert.ok(b.visible && b.x > a.x)
        assert.ok(m <= 360 ? b.y < a.y : b.y > a.y)
        assert.ok(Math.abs(b.x - a.x) < .2 && Math.abs(b.y - a.y) < .3)
      }
    }
    assert.equal(getOrbit(0, false).visible, false)
    assert.equal(getOrbit(720, true).visible, false)
    assert.deepEqual(getOrbit(1440, true), getOrbit(0, true))
    // 校验高空、晨昏与山脊下三个区间的 low 值，确保附加光晕与像素光芒的按需挂载边界稳定。
    assert.equal(getOrbit(720, false).low, 0)
    assert.equal(getOrbit(1380, true).low, 0)
    assert.ok(getOrbit(390, false).low > 0 && getOrbit(390, false).low < 1)
    assert.ok(getOrbit(1110, true).low > 0 && getOrbit(1110, true).low < 1)
    assert.equal(getOrbit(350, false).low, 1)
    assert.equal(getOrbit(1070, true).low, 1)
  })

  it('keeps the sun and moon clear of search, engine bar, info board, and large-viewport location prompts', () => {
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
    const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    const viewports = [
      { width: 1280, height: 720, checkPrompt: false },
      { width: 1440, height: 900, checkPrompt: true },
      { width: 1920, height: 1080, checkPrompt: true }
    ]

    for (const { width, height, checkPrompt } of viewports) {
      // 按前景组件实际布局尺寸构建碰撞盒（搜索框含 3px outline，引擎栏覆盖全部 7 个内置引擎宽度）
      const searchBox = {
        left: width * 0.25 - 3,
        right: width * 0.75 + 3,
        top: height * 0.29 - 3,
        bottom: height * 0.29 + 53
      }
      const engineBox = {
        left: width * 0.25 + 3,
        right: width * 0.25 + 363,
        top: height * 0.29 - 43,
        bottom: height * 0.29 - 13
      }
      const boardBox = { left: width - 230, right: width, top: 30, bottom: 159 }
      const boardButtonsBox = { left: width - 150, right: width - 10, top: 169, bottom: 209 }
      const promptBox = { left: width - 268, right: width, top: 220, bottom: 332 }

      for (const moon of [false, true]) {
        const base = moon
          ? clamp(Math.min(width * 0.042, height * 0.08), 38, 72)
          : clamp(Math.min(width * 0.052, height * 0.1), 46, 88)
        const start = moon ? 1080 : 360
        for (let offset = 0; offset <= 720; offset++) {
          const minute = (start + offset) % 1440
          const orbit = getOrbit(minute, moon)
          const size = base * (moon ? 1 : 1 + orbit.low * 0.38)
          const cx = (orbit.x / 100) * width
          const cy = (orbit.y / 100) * height
          const orbBox = { left: cx - size / 2, right: cx + size / 2, top: cy - size / 2, bottom: cy + size / 2 }
          const label = `${width}x${height} ${moon ? 'moon' : 'sun'} @ ${minute}`
          assert.equal(intersects(orbBox, searchBox), false, `search overlap: ${label}`)
          assert.equal(intersects(orbBox, engineBox), false, `engine overlap: ${label}`)
          assert.equal(intersects(orbBox, boardBox), false, `board overlap: ${label}`)
          assert.equal(intersects(orbBox, boardButtonsBox), false, `board buttons overlap: ${label}`)
          if (checkPrompt) {
            assert.equal(intersects(orbBox, promptBox), false, `prompt overlap: ${label}`)
          }
        }
      }
    }
  })

  it('interpolates the sky through keyframes, including midnight', () => {
    const sunny = m => getLandscape(m, 'Sunny')
    assert.equal(sunny(720).style['--sky-top'], '#2678d9')
    assert.equal(sunny(330).style['--horizon'], '#ffc2ab')
    assert.equal(sunny(360).style['--horizon'], '#ffd2a9')
    assert.equal(sunny(720).stars, 0)
    assert.ok(sunny(1140).stars > sunny(1080).stars)
    for (const weather of ['Sunny', 'Cloudy', 'Overcast', 'Rainy', 'Stormy', 'Foggy', 'Hazy', 'Snowy', 'Sleet', 'Dusty']) {
      let previous = getLandscape(0, weather)
      for (let minute = 1; minute <= 1440; minute++) {
        const scene = getLandscape(minute % 1440, weather)
        for (const key of ['--sky-top', '--sky-middle', '--horizon', '--mountain-tint', '--cloud', '--rim']) {
          const rgb = value => value.slice(1).match(/../g).map(hex => parseInt(hex, 16))
          const before = rgb(previous.style[key])
          const after = rgb(scene.style[key])
          assert.ok(after.every((value, i) => Math.abs(value - before[i]) <= 5), weather + ' at ' + minute)
        }
        previous = scene
      }
    }
  })

  it('keeps a blue undertone in the mountain shadows between afternoon and sunset', () => {
    for (let minute = 960; minute <= 1005; minute++) {
      const style = getLandscape(minute, 'Sunny').style
      const [red, green, blue] = style['--mountain-tint'].slice(1).match(/../g).map(hex => parseInt(hex, 16))
      assert.ok(blue > Math.max(red, green) && style['--tint-strength'] > .8, 'minute ' + minute)
    }
  })

  it('keeps the noon mountain tint stronger under clouds, fog and storms than in direct sun or light rain', () => {
    const noonTint = weather => getLandscape(720, weather).style['--tint-strength']
    for (const weather of ['Cloudy', 'Overcast', 'Foggy', 'Hazy', 'Stormy']) {
      assert.ok(noonTint(weather) > noonTint('Sunny'), weather)
    }
    assert.equal(noonTint('Rainy'), noonTint('Sunny'))
    assert.ok(noonTint('Stormy') > noonTint('Rainy'))
  })

  it('inherits daylight landscape in rain with a gentle sky wash while hiding celestial bodies', () => {
    const inheritedKeys = [
      '--horizon',
      '--glow',
      '--rim',
      '--cloud',
      '--shade',
      '--cloud-opacity',
      '--bank-opacity',
      '--mountain-tint',
      '--tint-strength',
      '--haze',
      '--darkness'
    ]
    // 全天任意时刻均应继承正常昼夜的山脉、地平线、云层、雾气与暗度，并保持天体隐藏。
    for (let minute = 0; minute < 1440; minute++) {
      const rainy = getLandscape(minute, 'Rainy')
      const sunny = getLandscape(minute, 'Sunny')
      assert.equal(rainy.clear, false, 'clear at ' + minute)
      assert.equal(rainy.stars, 0, 'stars at ' + minute)
      for (const key of inheritedKeys) {
        assert.equal(rainy.style[key], sunny.style[key], `${key} at ${minute}`)
      }
    }

    const morning = getLandscape(540, 'Rainy')
    const noon = getLandscape(720, 'Rainy')
    const afternoon = getLandscape(900, 'Rainy')
    const night = getLandscape(1320, 'Rainy')
    const midnight = getLandscape(0, 'Rainy')
    const sunnyNoon = getLandscape(720, 'Sunny')
    const sunnyNight = getLandscape(1320, 'Sunny')
    const sunnyMidnight = getLandscape(0, 'Sunny')

    // 正午天空顶色与中间色按 25% 轻混柔和浅蓝 #bddff6，不压暗、不额外染山。
    assert.equal(noon.style['--sky-top'], '#4c92e0')
    assert.equal(noon.style['--sky-middle'], '#62c3fa')
    assert.notEqual(noon.style['--sky-top'], sunnyNoon.style['--sky-top'])
    assert.notEqual(noon.style['--sky-middle'], sunnyNoon.style['--sky-middle'])
    assert.equal(noon.style['--darkness'], 0)
    assert.ok(noon.style['--darkness'] < getLandscape(720, 'Stormy').style['--darkness'])

    // 上午 09:00、正午 12:00、午后 15:00 保留明显的日间时段色彩差异。
    assert.equal(new Set([morning.style['--sky-top'], noon.style['--sky-top'], afternoon.style['--sky-top']]).size, 3)
    assert.equal(new Set([morning.style['--sky-middle'], noon.style['--sky-middle'], afternoon.style['--sky-middle']]).size, 3)
    assert.equal(new Set([morning.style['--horizon'], noon.style['--horizon'], afternoon.style['--horizon']]).size, 3)
    assert.notEqual(noon.style['--horizon'], getLandscape(1080, 'Rainy').style['--horizon'])

    // 夜间与午夜保持深蓝夜色，daylight 归零时与正常夜空完全一致。
    assert.equal(night.style['--sky-top'], sunnyNight.style['--sky-top'])
    assert.equal(night.style['--sky-middle'], sunnyNight.style['--sky-middle'])
    assert.deepEqual(midnight.style, sunnyMidnight.style)
    assert.equal(midnight.style['--darkness'], .72)

    for (const key of ['Cloudy', 'Overcast', 'Stormy', 'Rainy', 'Sleet', 'Snowy', 'Foggy', 'Hazy', 'Dusty']) {
      assert.equal(getLandscape(720, key).clear, false)
      assert.equal(getLandscape(0, key).stars, 0)
    }
    for (const key of ['Sunny', 'Default', 'Windy', 'Cold', 'Hot']) {
      assert.equal(getLandscape(720, key).clear, true)
      assert.equal(getLandscape(0, key).stars, 1)
    }
  })

  it('computes localized cloud translucency masks for banks and drifting clouds without leaking into non-clear weather', () => {
    const parseMask = gradient => {
      const match = gradient.match(
        /^radial-gradient\(circle at (-?\d+(?:\.\d+)?)% (-?\d+(?:\.\d+)?)%, rgb\(0 0 0 \/ (\d+(?:\.\d+)?)\) clamp\(.+\), #000 clamp\(.+\)\)$/
      )
      assert.ok(match, 'unexpected radial mask format: ' + gradient)
      return {
        x: Number(match[1]),
        y: Number(match[2]),
        alpha: Number(match[3])
      }
    }

    // 清晨 06:30：太阳处于云海高度，云海中心 0.4、浮云中心 0.64，且垂直坐标精确换算到 .banks 内部。
    const dawn = getCloudMasks(390, 'Sunny')
    assert.equal(dawn.bankGradients.length, 1)
    assert.equal(dawn.cloudGradients.length, 1)
    const dawnSun = getOrbit(390, false)
    const dawnBank = parseMask(dawn.bankGradients[0])
    const dawnCloud = parseMask(dawn.cloudGradients[0])
    assert.equal(dawnBank.alpha, 0.4)
    assert.equal(dawnCloud.alpha, 0.64)
    assert.ok(Math.abs(dawnBank.x - dawnSun.x) < 0.02)
    const expectedDawnBankY = ((dawnSun.y - (390 / 1080) * 100) / ((450 / 1080) * 100)) * 100
    assert.ok(Math.abs(dawnBank.y - expectedDawnBankY) < 0.02)
    assert.ok(Math.abs(dawnCloud.x - dawnSun.x) < 0.02 && Math.abs(dawnCloud.y - dawnSun.y) < 0.02)

    // 正午 12:00 与上午 09:45：太阳在高空远离云海，跳过云海合成；浮云中心保持 0.64 透光。
    for (const minute of [585, 720]) {
      const highSun = getCloudMasks(minute, 'Sunny')
      assert.equal(highSun.bankGradients.length, 0, 'high sun should skip bank mask at ' + minute)
      assert.equal(highSun.cloudGradients.length, 1)
      assert.equal(parseMask(highSun.cloudGradients[0]).alpha, 0.64)
    }

    // 午后 16:40：太阳进入云海高度区间，云海与浮云均生效。
    const afternoon = getCloudMasks(1000, 'Sunny')
    assert.equal(afternoon.bankGradients.length, 1)
    assert.equal(afternoon.cloudGradients.length, 1)
    assert.equal(parseMask(afternoon.bankGradients[0]).alpha, 0.4)
    assert.equal(parseMask(afternoon.cloudGradients[0]).alpha, 0.64)

    // 晨昏日月短时共存（06:00、17:55、18:00、18:20）：两个天体同时在云海内生成独立遮罩，按各自 opacity 平滑。
    for (const minute of [360, 1075, 1080, 1100]) {
      const dual = getCloudMasks(minute, 'Sunny')
      assert.equal(dual.bankGradients.length, 2, 'dual celestial bank masks at ' + minute)
      const [first, second] = dual.bankGradients.map(parseMask)
      assert.ok(Math.abs(first.x - second.x) > 50, 'sun and moon masks stay on opposite sides at ' + minute)
    }
    const dusk1755 = getCloudMasks(1075, 'Sunny').bankGradients.map(parseMask)
    assert.equal(dusk1755[0].alpha, 0.4)
    assert.ok(dusk1755[1].alpha > 0.4 && dusk1755[1].alpha < 0.65)
    const moonrise1820 = getCloudMasks(1100, 'Sunny').bankGradients.map(parseMask)
    assert.ok(moonrise1820[0].alpha > 0.7 && moonrise1820[0].alpha < 0.95)
    assert.equal(moonrise1820[1].alpha, 0.4)

    // 夜晚 21:45 与午夜 00:00：月亮位于高空且夜间浮云本身已很淡，保留浮云与云海原状、不叠加额外径向遮罩。
    for (const minute of [1305, 0]) {
      const night = getCloudMasks(minute, 'Sunny')
      assert.equal(night.bankGradients.length, 0)
      assert.equal(night.cloudGradients.length, 0)
    }

    // 非晴天全天关键时段均不得残留任何云海或浮云透光遮罩。
    for (const weather of ['Cloudy', 'Overcast', 'Stormy', 'Rainy', 'Sleet', 'Snowy', 'Foggy', 'Hazy', 'Dusty']) {
      for (const minute of [0, 360, 390, 585, 720, 1000, 1075, 1080, 1100, 1305]) {
        const masked = getCloudMasks(minute, weather)
        assert.equal(masked.bankGradients.length, 0, `${weather} bank @ ${minute}`)
        assert.equal(masked.cloudGradients.length, 0, `${weather} cloud @ ${minute}`)
      }
    }
  })

  it('orders celestial bodies behind cloud banks and drifting clouds and keeps star-2 clear of the moon', () => {
    const landscapeVue = readFileSync(new URL('../src/components/Landscape/index.vue', import.meta.url), 'utf8')
    const template = landscapeVue.slice(landscapeVue.indexOf('<template>'), landscapeVue.lastIndexOf('</template>'))

    // 验证实际渲染层级：星空流星 -> 日月 -> 固定云海 -> 三层浮云 -> 山脊 -> 萤火虫。
    const orderMarkers = ['class="starry"', '<CelestialBody', 'class="banks"', '<SkyClouds', 'class="ridge"', 'class="fireflies"']
    const positions = orderMarkers.map(marker => template.indexOf(marker))
    positions.forEach((pos, index) => {
      assert.ok(pos !== -1, 'missing layer marker: ' + orderMarkers[index])
      if (index > 0) {
        assert.ok(pos > positions[index - 1], `${orderMarkers[index]} must render after ${orderMarkers[index - 1]}`)
      }
    })

    // 解析 starSpecs，确认保留 6 颗闪烁星，且 star-2 与全夜月亮轨道（含 21:45）在常见视口下保持充足间距。
    const starMatches = [...landscapeVue.matchAll(/\{\s*id:\s*'(star-\d+)',\s*x:\s*(\d+(?:\.\d+)?),\s*y:\s*(\d+(?:\.\d+)?)/g)]
    assert.equal(starMatches.length, 6)
    const star2 = starMatches.find(match => match[1] === 'star-2')
    assert.ok(star2)
    const sx = Number(star2[2])
    const sy = Number(star2[3])

    for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
      const moonSize = Math.min(72, Math.max(38, Math.min(width * 0.042, height * 0.08)))
      for (let minute = 0; minute < 1440; minute++) {
        const orbit = getOrbit(minute, true)
        if (!orbit.visible || orbit.opacity <= 0) continue
        const distance = Math.hypot(((orbit.x - sx) / 100) * width, ((orbit.y - sy) / 100) * height)
        assert.ok(
          distance > moonSize * 1.25,
          `star-2 too close to moon at ${width}x${height} minute ${minute}: ${distance.toFixed(1)}px`
        )
      }
    }
  })

  it('decouples celestial visibility and sky palette while preserving weather defaults and masks', () => {
    const plain = value => JSON.parse(JSON.stringify(value))
    // 1. 默认自动+跟随天气与旧版完全一致
    for (const weather of ['Sunny', 'Cloudy', 'Overcast', 'Rainy', 'Stormy', 'Snowy', 'Foggy', 'Hazy', 'Dusty', 'Sleet']) {
      for (const minute of [0, 390, 555, 720, 1050, 1260]) {
        assert.deepEqual(
          getLandscape(minute, weather),
          getLandscape(minute, weather, { celestialMode: 'auto', skyMode: 'weather' })
        )
        assert.deepEqual(
          getCloudMasks(minute, weather),
          getCloudMasks(minute, weather, 'auto')
        )
      }
    }

    // 2. 四组核心组合：12:00 太阳雨、17:30 落日细雨、21:00 月光雪夜、09:15 晴空飞雪
    const sunshower = getLandscape(720, 'Rainy', { celestialMode: 'show', skyMode: 'clear' })
    assert.equal(sunshower.showCelestial, true)
    assert.equal(sunshower.stars, 0)
    assert.deepEqual(sunshower.style, getLandscape(720, 'Sunny').style)
    assert.deepEqual(getCloudMasks(720, 'Rainy', 'show'), getCloudMasks(720, 'Sunny'))

    const duskRain = getLandscape(1050, 'Rainy', { celestialMode: 'show', skyMode: 'weather' })
    assert.equal(duskRain.showCelestial, true)
    assert.equal(duskRain.stars, 0)
    assert.deepEqual(duskRain.style, getLandscape(1050, 'Rainy').style)
    assert.deepEqual(getCloudMasks(1050, 'Rainy', 'show'), getCloudMasks(1050, 'Sunny'))

    const moonSnow = getLandscape(1260, 'Snowy', { celestialMode: 'show', skyMode: 'clear' })
    assert.equal(moonSnow.showCelestial, true)
    assert.equal(moonSnow.stars, getLandscape(1260, 'Sunny').stars)
    assert.ok(moonSnow.stars > 0.9)
    assert.deepEqual(moonSnow.style, getLandscape(1260, 'Sunny').style)
    assert.deepEqual(getCloudMasks(1260, 'Snowy', 'show'), getCloudMasks(1260, 'Sunny'))

    const clearSnow = getLandscape(555, 'Snowy', { celestialMode: 'show', skyMode: 'clear' })
    assert.equal(clearSnow.showCelestial, true)
    assert.equal(clearSnow.stars, 0)
    assert.deepEqual(clearSnow.style, getLandscape(555, 'Sunny').style)
    assert.deepEqual(getCloudMasks(555, 'Snowy', 'show'), getCloudMasks(555, 'Sunny'))

    // 3. 日月自动模式独立于天空配色选择：雨雪+晴朗天空+自动日月时，天空晴朗且夜间有星，但日月及透光遮罩仍按原天气隐藏
    for (const weather of ['Rainy', 'Snowy', 'Stormy', 'Overcast']) {
      assert.equal(resolveShowCelestial(weather, 'auto'), false)
      const nightClearAuto = getLandscape(1260, weather, { celestialMode: 'auto', skyMode: 'clear' })
      assert.equal(nightClearAuto.showCelestial, false)
      assert.ok(nightClearAuto.stars > 0.9)
      assert.deepEqual(nightClearAuto.style, getLandscape(1260, 'Sunny').style)
      assert.deepEqual(plain(getCloudMasks(1050, weather, 'auto')), { bankGradients: [], cloudGradients: [] })
    }

    // 4. 隐藏日月时清除天体与局部遮罩，但晴夜仍保留星空与萤火虫（stars > 0）
    const hiddenSunnyNight = getLandscape(1260, 'Sunny', { celestialMode: 'hide', skyMode: 'weather' })
    assert.equal(hiddenSunnyNight.showCelestial, false)
    assert.ok(hiddenSunnyNight.stars > 0.9)
    assert.deepEqual(plain(getCloudMasks(1050, 'Sunny', 'hide')), { bankGradients: [], cloudGradients: [] })
    assert.deepEqual(plain(getCloudMasks(720, 'Sunny', 'hide')), { bankGradients: [], cloudGradients: [] })

    const hiddenClearSnowNight = getLandscape(1260, 'Snowy', { celestialMode: 'hide', skyMode: 'clear' })
    assert.equal(hiddenClearSnowNight.showCelestial, false)
    assert.ok(hiddenClearSnowNight.stars > 0.9)
    assert.deepEqual(plain(getCloudMasks(1260, 'Snowy', 'hide')), { bankGradients: [], cloudGradients: [] })

    // 5. 晨昏双天体在雨雪+显示日月下保持双云海遮罩
    for (const minute of [360, 1075, 1080]) {
      assert.equal(getCloudMasks(minute, 'Rainy', 'show').bankGradients.length, 2)
      assert.deepEqual(getCloudMasks(minute, 'Rainy', 'show'), getCloudMasks(minute, 'Sunny'))
    }
  })
})

const simulateCanvas = () => {
  let now = 0
  let id = 0
  const callbacks = new Map()
  const listeners = new Map()
  const frames = []
  const window = {
    innerWidth: 3840, innerHeight: 2160, devicePixelRatio: 2,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => {
      if (listeners.get(name) === fn) listeners.delete(name)
    }
  }
  const canvas = { style: {}, getContext: () => ({ setTransform() {}, clearRect() {} }) }
  const { createCanvasLoop } = loadModule('weatherCanvas/createCanvasLoop.ts', {
    window,
    performance: { now: () => now },
    requestAnimationFrame(fn) {
      callbacks.set(++id, fn)
      return id
    },
    cancelAnimationFrame: key => callbacks.delete(key)
  })
  const loop = createCanvasLoop(canvas, {
    onFrame: (_, size, frame) => frames.push({ size, ...frame })
  })
  const tick = ms => {
    now += ms
    const batch = Array.from(callbacks.values())
    callbacks.clear()
    batch.forEach(fn => fn(now))
  }
  return { loop, canvas, window, tick, callbacks, listeners, frames }
}

describe('weather rendering budget', () => {
  it('draws visible rain streaks and splashes with a single canvas state save and batched style assignments', () => {
    const calls = { save: 0, restore: 0, stroke: 0, fillRect: 0, strokeStyleSets: 0, fillStyleSets: 0 }
    let currentStrokeStyle = ''
    let currentFillStyle = ''
    const ctx = {
      beginPath() {},
      moveTo() {},
      lineTo() {},
      get strokeStyle() { return currentStrokeStyle },
      set strokeStyle(value) { currentStrokeStyle = value; calls.strokeStyleSets++ },
      get fillStyle() { return currentFillStyle },
      set fillStyle(value) { currentFillStyle = value; calls.fillStyleSets++ }
    }
    for (const key of ['save', 'restore', 'stroke', 'fillRect']) ctx[key] = () => calls[key]++
    const canvas = { getContext: () => ctx }
    const createCanvasLoop = (_, options) => ({
      start: () => options.onFrame(null, null, { delta: 1 })
    })
    // 固定随机序列使全部雨滴落在画布内部，验证全量主体与高光描边及批量样式赋值。
    const { createRainEffect } = loadModule('weatherCanvas/rain.ts', {
      window: { innerWidth: 1440, innerHeight: 1 },
      Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
      require: () => ({ createCanvasLoop })
    })
    createRainEffect(canvas, { rainIntensity: 300 })
    assert.equal(calls.save, 1)
    assert.equal(calls.restore, 1)
    assert.equal(calls.stroke, 600)
    assert.equal(calls.strokeStyleSets, 2)
    assert.equal(calls.fillStyleSets, 2)
    assert.ok(calls.fillRect >= 900)
  })

  it('culls fully off-canvas raindrops while preserving edge-visible streaks and highlights', () => {
    const runWithRandom = (sequence, width = 100, height = 100, windForce = 1, dpr = 1) => {
      let idx = 0
      const strokes = []
      let currentStrokeStyle = ''
      const ctx = {
        lineWidth: 0,
        globalAlpha: 1,
        beginPath() {},
        moveTo() {},
        lineTo() {},
        save() {},
        restore() {},
        fillRect() {},
        get strokeStyle() { return currentStrokeStyle },
        set strokeStyle(v) { currentStrokeStyle = v },
        stroke() { strokes.push({ style: currentStrokeStyle, lineWidth: this.lineWidth, alpha: this.globalAlpha }) }
      }
      const canvas = { getContext: () => ctx }
      const createCanvasLoop = (_, options) => ({
        start() {
          options.onResize(null, { width, height, dpr })
          options.onFrame(null, null, { delta: 1 })
        }
      })
      const { createRainEffect } = loadModule('weatherCanvas/rain.ts', {
        window: { innerWidth: width, innerHeight: height },
        Math: Object.assign(Object.create(Math), {
          random: () => sequence[Math.min(idx++, sequence.length - 1)]
        }),
        require: () => ({ createCanvasLoop })
      })
      createRainEffect(canvas, { rainIntensity: 1, windForce, dropSizeMultiplier: 1, speedMultiplier: 0 })
      return strokes
    }
    // 1. 左侧完全出界（x = -100，右边界远小于 0）应跳过绘制。
    assert.equal(runWithRandom([0, 0.5, 0.5, 0, 0.5, 0.5, 0.5]).length, 0)
    // 2. 贴近左边缘（x = -1，风偏 +2 使线段右端进入画布 x = +1）必须完整绘制冷色暗边与柔和亮面。
    const edgeIn = runWithRandom([99 / 300, 0.5, 0.5, 0, 0.5, 0.5, 0.5], 100, 100, 1)
    assert.equal(edgeIn.length, 2)
    assert.deepEqual(edgeIn.map(s => s.style), ['#345e87', '#e6f7ff'])
    const luminance = hex => {
      const [r, g, b] = hex.slice(1).match(/../g).map(v => parseInt(v, 16))
      return 0.299 * r + 0.587 * g + 0.114 * b
    }
    // 冷色暗边明显暗于柔和亮面，且亮面更细、透明度克制，兼顾昼夜可读性与防刺眼。
    assert.ok(luminance(edgeIn[0].style) < 110 && luminance(edgeIn[1].style) > 220)
    assert.ok(edgeIn[1].lineWidth < edgeIn[0].lineWidth)
    assert.ok(edgeIn[1].alpha > 0.2 && edgeIn[1].alpha < edgeIn[0].alpha)
    // 3. 贴近右边缘（x = 100.4，高光偏移 -0.5 后进入画布）同样必须保留绘制。
    const rightEdgeIn = runWithRandom([200.4 / 300, 0.5, 0.5, 0, 0, 0.5, 0.5], 100, 100, 0)
    assert.equal(rightEdgeIn.length, 2)
    // 圆端帽与左边界间隔 1.5 CSS 像素。半分辨率画布上仍处于一像素抗锯齿范围内。
    const edge = [98 / 300, 0.5, 0.5, 0, 0, 0.5, 0.5]
    assert.equal(runWithRandom(edge, 100, 100, 0, 0.5).length, 2)
    assert.equal(runWithRandom(edge, 100, 100, 0, 1).length, 0)
  })

  it('renders layered snow silhouettes in medium and blizzard modes with single save/restore and batched styles', () => {
    const runSnow = (snowOptions, seed = 1112026) => {
      let state = seed
      const seededRandom = () => {
        state |= 0
        state = (state + 0x6D2B79F5) | 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const calls = { save: 0, restore: 0, fillStyleSets: 0 }
      const rects = []
      let currentFillStyle = ''
      const ctx = {
        globalAlpha: 1,
        imageSmoothingEnabled: true,
        save() { calls.save++ },
        restore() { calls.restore++ },
        get fillStyle() { return currentFillStyle },
        set fillStyle(value) { currentFillStyle = value; calls.fillStyleSets++ },
        fillRect(x, y, w, h) {
          rects.push({ style: currentFillStyle, alpha: this.globalAlpha, x, y, w, h })
        }
      }
      const canvas = { getContext: () => ctx }
      const createCanvasLoop = (_, options) => ({
        start() {
          options.onResize(null, { width: 1440, height: 900, dpr: 1 })
          options.onFrame(null, null, { delta: 1 })
        },
        pause() {},
        destroy() {}
      })
      const { createSnowEffect } = loadModule('weatherCanvas/snow.ts', {
        window: { innerWidth: 1440, innerHeight: 900 },
        Math: Object.assign(Object.create(Math), { random: seededRandom }),
        require: () => ({ createCanvasLoop })
      })
      createSnowEffect(canvas, snowOptions)
      return { calls, rects }
    }

    // 1. 中雪（1~4 无近景占比）：不再全为 1px 白点，应拉开远点/中粒/十字雪花/少量大雪花与明暗层次。
    const medium = runSnow({ minSize: 1, maxSize: 4, flakeCount: 280, minSpeed: 0.55, maxSpeed: 1.65, swirl: 0.65 })
    assert.equal(medium.calls.save, 1)
    assert.equal(medium.calls.restore, 1)
    assert.equal(medium.calls.fillStyleSets, 2)
    const mediumShadows = medium.rects.filter(r => r.style === '#5478a6')
    const mediumBodies = medium.rects.filter(r => r.style === '#f7fbff')
    const farDots = mediumBodies.filter(r => r.w === 1 && r.h === 1)
    const midSquares = mediumBodies.filter(r => r.w === 2 && r.h === 2)
    const crossArms3 = mediumBodies.filter(r => (r.w === 1 && r.h === 3) || (r.w === 3 && r.h === 1))
    const crossArms5 = mediumBodies.filter(r => (r.w === 1 && r.h === 5) || (r.w === 5 && r.h === 1))
    assert.ok(mediumShadows.length > 100)
    assert.ok(farDots.length > 60 && midSquares.length > 60)
    assert.ok(crossArms3.length >= 60 && crossArms5.length >= 16)
    const avgAlpha = list => list.reduce((sum, item) => sum + item.alpha, 0) / list.length
    assert.ok(avgAlpha(farDots) < avgAlpha(midSquares) && avgAlpha(midSquares) < avgAlpha(crossArms3))

    // 2. 暴雪（1100 片）：保持单次 save/restore 与两次样式赋值，同时保留大量远处小雪、限制 5px 大雪花比例防止糊屏。
    const extreme = runSnow({
      minSize: 1,
      maxSize: 7,
      flakeCount: 1100,
      minSpeed: 1.35,
      maxSpeed: 3.8,
      swirl: 0.9,
      windForce: 0.14,
      foregroundRatio: 0.22,
      foregroundSizeMultiplier: 1.35,
      foregroundSpeedMultiplier: 1.25
    })
    assert.equal(extreme.calls.save, 1)
    assert.equal(extreme.calls.restore, 1)
    assert.equal(extreme.calls.fillStyleSets, 2)
    const extremeBodies = extreme.rects.filter(r => r.style === '#f7fbff')
    const extremeFarDots = extremeBodies.filter(r => r.w === 1 && r.h === 1)
    const extremeBigFlakes = extremeBodies.filter(r => r.w === 5 && r.h === 1)
    assert.ok(extremeFarDots.length > 400)
    assert.ok(extremeBigFlakes.length > 30 && extremeBigFlakes.length < 110)
  })

  it('culls fully off-canvas snowflakes while preserving edge-visible flakes', () => {
    const runSingleFlake = (randomSeq, width = 100, height = 100, dpr = 1) => {
      let idx = 0
      const calls = { save: 0, fillRect: 0 }
      const ctx = {
        globalAlpha: 1,
        fillStyle: '',
        imageSmoothingEnabled: true,
        save() { calls.save++ },
        restore() {},
        fillRect() { calls.fillRect++ }
      }
      const canvas = { getContext: () => ctx }
      const createCanvasLoop = (_, options) => ({
        start() {
          options.onResize(null, { width, height, dpr })
          options.onFrame(null, null, { delta: 1 })
        },
        pause() {},
        destroy() {}
      })
      const { createSnowEffect } = loadModule('weatherCanvas/snow.ts', {
        window: { innerWidth: width, innerHeight: height },
        Math: Object.assign(Object.create(Math), {
          random: () => randomSeq[Math.min(idx++, randomSeq.length - 1)]
        }),
        require: () => ({ createCanvasLoop })
      })
      createSnowEffect(canvas, {
        flakeCount: 1,
        minSize: 4,
        maxSize: 4,
        minSpeed: 0,
        maxSpeed: 0,
        swirl: 0,
        windForce: -20,
        scaleCountWithViewport: false
      })
      return calls
    }
    // 风力把雪花推到画布外（x = -20，远小于 0）时整帧跳过，不产生绘制调用。
    const offCanvas = runSingleFlake([0.5, 0.5, 0, 0.5, 0, 0, 0, 0.5])
    assert.equal(offCanvas.save, 0)
    assert.equal(offCanvas.fillRect, 0)
    // 位于画布内部时正常绘制阴影与雪花主体。
    const onCanvas = runSingleFlake([0.5, 0.5, 0.5, 0.5, 0, 0, 0, 0.5])
    assert.equal(onCanvas.save, 1)
    assert.ok(onCanvas.fillRect >= 2)
  })

  for (const hz of [60, 90, 120, 144]) {
    it(`renders 30 frames per second on a simulated ${hz} Hz display`, () => {
      const { loop, tick, frames } = simulateCanvas()
      for (let i = 0; i < hz * 5; i++) tick(1000 / hz)
      assert.equal(frames.length, 150)
      assert.ok(Math.abs(frames.reduce((sum, f) => sum + f.delta, 0) - 300) < 0.01)
      loop.destroy()
    })
  }

  it('caps high DPI buffers and keeps CSS dimensions on resize', () => {
    const { loop, window, canvas, listeners } = simulateCanvas()
    assert.equal(canvas.width * canvas.height, 1920 * 1080)
    assert.equal(canvas.style.width, '3840px')
    window.innerWidth = 1280
    window.innerHeight = 720
    listeners.get('resize')()
    assert.equal(canvas.width, 1280)
    assert.equal(canvas.height, 720)
    loop.destroy()
    assert.equal(listeners.size, 0)
  })

  it('cancels frames on pause, resumes once without catching up, and stops on destroy', () => {
    const { loop, tick, frames, callbacks } = simulateCanvas()
    loop.pause()
    assert.equal(callbacks.size, 0)
    tick(60000)
    assert.equal(frames.length, 0)
    loop.start()
    loop.start()
    assert.equal(callbacks.size, 1)
    tick(34)
    assert.equal(frames.length, 1)
    assert.equal(frames[0].elapsed, 34)
    loop.destroy()
    loop.start()
    assert.equal(callbacks.size, 0)
  })

  it('redraws a static frame on resize while paused and supports explicit initial static frame without starting rAF', () => {
    const { loop, window, tick, frames, callbacks, listeners } = simulateCanvas()
    // 先正常渲染一帧并暂停（模拟前台静息态）
    tick(34)
    assert.equal(frames.length, 1)
    loop.pause()
    assert.equal(callbacks.size, 0)

    // 静息态下窗口尺寸变化必须同步补绘一帧（delta=0），且不重新启动 rAF
    window.innerWidth = 1060
    window.innerHeight = 710
    listeners.get('resize')()
    assert.equal(frames.length, 2)
    assert.equal(frames[1].delta, 0)
    assert.equal(frames[1].size.width, 1060)
    assert.equal(frames[1].size.height, 710)
    assert.equal(callbacks.size, 0)

    // 显式 renderFrame 可用于静息态新画布补绘首帧，同样不启动 rAF
    loop.renderFrame()
    assert.equal(frames.length, 3)
    assert.equal(frames[2].delta, 0)
    assert.equal(callbacks.size, 0)

    loop.destroy()
  })
})

describe('scene settings and preview', () => {
  const plain = value => JSON.parse(JSON.stringify(value))
  const daylight = loadModule('daylight.ts')
  const customWeather = loadModule('weatherCanvas/customWeather.ts')
  const effectMap = loadModule('weatherCanvas/effectMap.ts')
  const scene = loadModule('scene.ts', {
    require(specifier) {
      if (specifier === './daylight') return daylight
      if (specifier === './weatherCanvas/customWeather') return customWeather
      throw new Error('Unexpected import: ' + specifier)
    }
  })

  it('validates fixed time boundaries and preserves legacy auto/day/night compatibility', () => {
    assert.equal(daylight.normalizeSceneMinute(0), 0)
    assert.equal(daylight.normalizeSceneMinute(1439), 1439)
    assert.equal(daylight.normalizeSceneMinute(-15), 0)
    assert.equal(daylight.normalizeSceneMinute(1440), 1439)
    assert.equal(daylight.normalizeSceneMinute(9999), 1439)
    assert.equal(daylight.normalizeSceneMinute(390.4), 390)
    assert.equal(daylight.normalizeSceneMinute(390.6), 391)
    for (const invalid of [NaN, Infinity, -Infinity, null, undefined, '', '720']) {
      assert.equal(daylight.normalizeSceneMinute(invalid), 720)
    }

    assert.equal(scene.formatSceneMinute(0), '00:00')
    assert.equal(scene.formatSceneMinute(390), '06:30')
    assert.equal(scene.formatSceneMinute(720), '12:00')
    assert.equal(scene.formatSceneMinute(1050), '17:30')
    assert.equal(scene.formatSceneMinute(1260), '21:00')
    assert.equal(scene.formatSceneMinute(1439), '23:59')
    assert.equal(scene.formatSceneMinute(2000), '23:59')

    // 旧配置 day/night 分别映射至 720/1260 分钟，同时支持 fixed 模式任意时刻。
    assert.equal(daylight.getSceneMinute('day', 100), 720)
    assert.equal(daylight.getSceneMinute('night', 100), 1260)
    assert.equal(daylight.getSceneMinute('fixed', 100, 1050), 1050)
    assert.equal(daylight.getSceneMinute('fixed', 100, -5), 0)
    assert.equal(daylight.getSceneMinute('fixed', 100, 1800), 1439)
    assert.equal(daylight.getSceneMinute('fixed', 100, undefined), 720)

    assert.equal(daylight.getDaylight('fixed', 12, 390), 'dawn')
    assert.equal(daylight.getDaylight('fixed', 22, 720), 'day')
    assert.equal(daylight.getDaylight('fixed', 12, 1050), 'sunset')
    assert.equal(daylight.getDaylight('fixed', 12, 1260), 'night')
    assert.equal(daylight.getDaylight('fixed', 12, 0), 'midnight')
    assert.equal(daylight.getDaylight('fixed', 12, 1439), 'midnight')

    const legacyDay = scene.normalizeSceneSettings({ themeMode: 'day' })
    assert.equal(legacyDay.themeMode, 'day')
    assert.equal(legacyDay.sceneFixedMinute, 720)
    assert.equal(legacyDay.sceneCelestialMode, 'auto')
    assert.equal(legacyDay.sceneSkyMode, 'weather')
    assert.deepEqual(plain(scene.createSceneDraft(legacyDay)), {
      timeMode: 'fixed',
      fixedMinute: 720,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'medium',
      sceneCelestialMode: 'auto',
      sceneSkyMode: 'weather'
    })

    const legacyNight = scene.normalizeSceneSettings({
      themeMode: 'night',
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'heavy'
    })
    assert.equal(legacyNight.themeMode, 'night')
    assert.equal(legacyNight.sceneFixedMinute, 1260)
    assert.deepEqual(plain(scene.createSceneDraft(legacyNight)), {
      timeMode: 'fixed',
      fixedMinute: 1260,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'heavy',
      sceneCelestialMode: 'auto',
      sceneSkyMode: 'weather'
    })

    const corrupted = scene.normalizeSceneSettings({
      themeMode: 'broken',
      sceneFixedMinute: NaN,
      weatherDisplayMode: 'broken',
      customWeatherIconKey: 'Unknown',
      customWeatherIntensity: 'max',
      sceneCelestialMode: 'always',
      sceneSkyMode: 'neon'
    })
    assert.deepEqual(plain(corrupted), {
      themeMode: 'auto',
      sceneFixedMinute: 720,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'medium',
      sceneCelestialMode: 'auto',
      sceneSkyMode: 'weather'
    })
  })

  it('maps all six custom weather types and restricts intensity strictly to custom Rainy and Snowy', () => {
    const expected = [
      ['Sunny', '100'],
      ['Cloudy', '101'],
      ['Overcast', '104'],
      ['Rainy', '306'],
      ['Stormy', '302'],
      ['Snowy', '401']
    ]
    assert.deepEqual(
      plain(customWeather.CUSTOM_WEATHER_OPTIONS.map(item => [item.iconKey, item.weatherKey])),
      expected
    )
    for (const [iconKey, weatherKey] of expected) {
      assert.deepEqual(plain(customWeather.createCustomTodayWeather(iconKey)), { iconKey, weatherKey })
    }

    assert.equal(customWeather.supportsCustomWeatherIntensity('Rainy'), true)
    assert.equal(customWeather.supportsCustomWeatherIntensity('Snowy'), true)
    for (const iconKey of ['Sunny', 'Cloudy', 'Overcast', 'Stormy']) {
      assert.equal(customWeather.supportsCustomWeatherIntensity(iconKey), false)
      assert.equal(customWeather.resolveCustomWeatherIntensity('custom', iconKey, 'light'), undefined)
    }

    // 跟随当地天气时不传递自定义强度。
    assert.equal(customWeather.resolveCustomWeatherIntensity('real', 'Rainy', 'extreme'), undefined)
    assert.equal(customWeather.resolveCustomWeatherIntensity('real', 'Snowy', 'light'), undefined)

    // 暴风雨必须保持固有强雨参数，不受上次普通小雨强度影响。
    const stormyIntensity = customWeather.resolveCustomWeatherIntensity('custom', 'Stormy', 'light')
    assert.equal(stormyIntensity, undefined)
    assert.deepEqual(plain(effectMap.resolveWeatherEffect('302', stormyIntensity)), {
      type: 'rain',
      options: { dropSizeMultiplier: 1, rainIntensity: 800 }
    })

    // 普通雨雪四档强度正常生效。
    assert.deepEqual(
      plain(effectMap.resolveWeatherEffect('306', customWeather.resolveCustomWeatherIntensity('custom', 'Rainy', 'light'))),
      { type: 'rain', options: { dropSizeMultiplier: 0.3, rainIntensity: 150 } }
    )
    assert.equal(
      effectMap.resolveWeatherEffect('401', customWeather.resolveCustomWeatherIntensity('custom', 'Snowy', 'extreme')).options.flakeCount,
      1100
    )
  })

  it('isolates draft preview, reset-to-auto, and save while preserving non-scene settings and independent combinations', () => {
    const saved = {
      language: 'en',
      bottomLinkShow: false,
      batteryShow: false,
      searchOpenMode: 'currentTab',
      themeMode: 'auto',
      sceneFixedMinute: 720,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'medium',
      sceneCelestialMode: 'auto',
      sceneSkyMode: 'weather'
    }

    // 1. 独立组合：固定黄昏 + 跟随当地天气
    const draftDuskReal = { ...scene.createSceneDraft(saved), timeMode: 'fixed', fixedMinute: 1050 }
    const previewDuskReal = scene.resolveEffectiveScene(saved, draftDuskReal)
    assert.equal(previewDuskReal.themeMode, 'fixed')
    assert.equal(previewDuskReal.sceneFixedMinute, 1050)
    assert.equal(previewDuskReal.weatherDisplayMode, 'real')
    assert.equal(saved.themeMode, 'auto')

    // 2. 独立组合：跟随系统时间 + 指定极强暴雪
    const draftAutoSnow = {
      ...scene.createSceneDraft(saved),
      timeMode: 'auto',
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme'
    }
    const previewAutoSnow = scene.resolveEffectiveScene(saved, draftAutoSnow)
    assert.equal(previewAutoSnow.themeMode, 'auto')
    assert.equal(previewAutoSnow.weatherDisplayMode, 'custom')
    assert.equal(previewAutoSnow.customWeatherIconKey, 'Snowy')
    assert.equal(previewAutoSnow.customWeatherIntensity, 'extreme')

    // 3. 恢复自动把草稿的时间、天气、日月显示与天空配色一并切回默认，不改已保存对象
    const customSaved = {
      ...saved,
      themeMode: 'fixed',
      sceneFixedMinute: 390,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'light',
      sceneCelestialMode: 'show',
      sceneSkyMode: 'clear'
    }
    const resetDraft = scene.resetSceneDraftToAuto(scene.createSceneDraft(customSaved))
    assert.equal(resetDraft.timeMode, 'auto')
    assert.equal(resetDraft.weatherDisplayMode, 'real')
    assert.equal(resetDraft.sceneCelestialMode, 'auto')
    assert.equal(resetDraft.sceneSkyMode, 'weather')
    assert.equal(customSaved.themeMode, 'fixed')
    assert.equal(customSaved.weatherDisplayMode, 'custom')
    assert.equal(customSaved.sceneCelestialMode, 'show')
    assert.equal(customSaved.sceneSkyMode, 'clear')

    // 4. 取消（draft = null）回到已保存场景
    assert.deepEqual(plain(scene.resolveEffectiveScene(customSaved, null)), plain(scene.normalizeSceneSettings(customSaved)))

    // 5. 保存一次性更新场景字段并完整保留非场景设置
    const nextSaved = scene.applySceneDraft(saved, {
      timeMode: 'fixed',
      fixedMinute: 1260,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Stormy',
      customWeatherIntensity: 'light',
      sceneCelestialMode: 'show',
      sceneSkyMode: 'clear'
    })
    assert.deepEqual(plain(nextSaved), {
      language: 'en',
      bottomLinkShow: false,
      batteryShow: false,
      searchOpenMode: 'currentTab',
      themeMode: 'fixed',
      sceneFixedMinute: 1260,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Stormy',
      customWeatherIntensity: 'light',
      sceneCelestialMode: 'show',
      sceneSkyMode: 'clear'
    })
  })

  it('keeps local forecast intact while resolving custom scene weather and computes effective draft diffs', () => {
    // 自定义天气只返回场景渲染天气，不改动传入的当地今日天气（晴天与缺省均保持原样）
    const localSunny = { iconKey: 'Sunny', weatherKey: '100' }
    const localDefault = { iconKey: 'Default', weatherKey: '' }
    const customSnowScene = scene.normalizeSceneSettings({
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme'
    })
    const realScene = scene.normalizeSceneSettings({ weatherDisplayMode: 'real' })

    assert.deepEqual(plain(scene.resolveSceneTodayWeather(localSunny, customSnowScene)), {
      iconKey: 'Snowy',
      weatherKey: '401'
    })
    assert.deepEqual(localSunny, { iconKey: 'Sunny', weatherKey: '100' })
    assert.deepEqual(plain(scene.resolveSceneTodayWeather(localDefault, customSnowScene)), {
      iconKey: 'Snowy',
      weatherKey: '401'
    })
    assert.deepEqual(localDefault, { iconKey: 'Default', weatherKey: '' })
    assert.deepEqual(plain(scene.resolveSceneTodayWeather(localSunny, realScene)), localSunny)
    assert.deepEqual(plain(scene.resolveSceneTodayWeather(localDefault, realScene)), localDefault)

    // 1. 初始打开无改动
    const baseAutoReal = scene.normalizeSceneSettings({})
    const initialDraft = scene.createSceneDraft(baseAutoReal)
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, initialDraft)), {
      time: false,
      weather: false,
      celestial: false,
      sky: false,
      hasChanges: false
    })

    // 2. 自动 -> 固定时间(1050) -> 自动：自动模式下固定分钟不生效，应重新判定为无改动
    const fixedDusk = { ...initialDraft, timeMode: 'fixed', fixedMinute: 1050 }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, fixedDusk)), {
      time: true,
      weather: false,
      celestial: false,
      sky: false,
      hasChanges: true
    })
    const backToAuto = { ...fixedDusk, timeMode: 'auto' }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, backToAuto)), {
      time: false,
      weather: false,
      celestial: false,
      sky: false,
      hasChanges: false
    })

    // 3. 当地 -> 自选暴雪 -> 当地：当地模式下自定义图标和强度不生效，应重新判定为无改动
    const customBlizzard = {
      ...initialDraft,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme'
    }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, customBlizzard)), {
      time: false,
      weather: true,
      celestial: false,
      sky: false,
      hasChanges: true
    })
    const backToReal = { ...customBlizzard, weatherDisplayMode: 'real' }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, backToReal)), {
      time: false,
      weather: false,
      celestial: false,
      sky: false,
      hasChanges: false
    })

    // 4. 调改雨雪强度再调回原强度；以及非雨雪自定义天气切出去改过强度再切回原晴天
    const savedSnowMedium = scene.normalizeSceneSettings({
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'medium'
    })
    const snowExtreme = { ...scene.createSceneDraft(savedSnowMedium), customWeatherIntensity: 'extreme' }
    assert.equal(scene.getSceneDraftChanges(savedSnowMedium, snowExtreme).hasChanges, true)
    const snowBackToMedium = { ...snowExtreme, customWeatherIntensity: 'medium' }
    assert.equal(scene.getSceneDraftChanges(savedSnowMedium, snowBackToMedium).hasChanges, false)

    const savedCustomSunny = scene.normalizeSceneSettings({
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Sunny',
      customWeatherIntensity: 'medium'
    })
    const sunnyAfterIntensityTouch = {
      ...scene.createSceneDraft(savedCustomSunny),
      customWeatherIconKey: 'Sunny',
      customWeatherIntensity: 'extreme'
    }
    assert.equal(scene.getSceneDraftChanges(savedCustomSunny, sunnyAfterIntensityTouch).hasChanges, false)

    // 5. 恢复自动：全自动时无变化；仅时间固定时仅 time 变化
    assert.equal(
      scene.getSceneDraftChanges(baseAutoReal, scene.resetSceneDraftToAuto(initialDraft)).hasChanges,
      false
    )
    const savedFixedOnly = scene.normalizeSceneSettings({ themeMode: 'fixed', sceneFixedMinute: 1050 })
    assert.deepEqual(
      plain(scene.getSceneDraftChanges(savedFixedOnly, scene.resetSceneDraftToAuto(scene.createSceneDraft(savedFixedOnly)))),
      { time: true, weather: false, celestial: false, sky: false, hasChanges: true }
    )

    // 5b. 日月显示与天空配色彼此独立：单项改动、调回原值与恢复自动均精确反馈变更状态
    const celestialOnly = { ...initialDraft, sceneCelestialMode: 'show' }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, celestialOnly)), {
      time: false,
      weather: false,
      celestial: true,
      sky: false,
      hasChanges: true
    })
    assert.equal(scene.getSceneDraftChanges(baseAutoReal, { ...celestialOnly, sceneCelestialMode: 'auto' }).hasChanges, false)

    const skyOnly = { ...initialDraft, sceneSkyMode: 'clear' }
    assert.deepEqual(plain(scene.getSceneDraftChanges(baseAutoReal, skyOnly)), {
      time: false,
      weather: false,
      celestial: false,
      sky: true,
      hasChanges: true
    })
    assert.equal(scene.getSceneDraftChanges(baseAutoReal, { ...skyOnly, sceneSkyMode: 'weather' }).hasChanges, false)

    const savedCelestialOnly = scene.normalizeSceneSettings({ sceneCelestialMode: 'hide' })
    assert.deepEqual(
      plain(scene.getSceneDraftChanges(savedCelestialOnly, scene.resetSceneDraftToAuto(scene.createSceneDraft(savedCelestialOnly)))),
      { time: false, weather: false, celestial: true, sky: false, hasChanges: true }
    )
    const savedSkyOnly = scene.normalizeSceneSettings({ sceneSkyMode: 'clear' })
    assert.deepEqual(
      plain(scene.getSceneDraftChanges(savedSkyOnly, scene.resetSceneDraftToAuto(scene.createSceneDraft(savedSkyOnly)))),
      { time: false, weather: false, celestial: false, sky: true, hasChanges: true }
    )

    // 6. 旧版 day/night 打开初始无改动，修改后生效，调回 720/1260 重新无改动
    const legacyDay = scene.normalizeSceneSettings({ themeMode: 'day' })
    const legacyDayDraft = scene.createSceneDraft(legacyDay)
    assert.equal(scene.getSceneDraftChanges(legacyDay, legacyDayDraft).hasChanges, false)
    assert.equal(scene.getSceneDraftChanges(legacyDay, { ...legacyDayDraft, fixedMinute: 1050 }).hasChanges, true)
    assert.equal(scene.getSceneDraftChanges(legacyDay, { ...legacyDayDraft, fixedMinute: 720 }).hasChanges, false)

    const legacyNight = scene.normalizeSceneSettings({ themeMode: 'night' })
    const legacyNightDraft = scene.createSceneDraft(legacyNight)
    assert.equal(scene.getSceneDraftChanges(legacyNight, legacyNightDraft).hasChanges, false)
    assert.equal(scene.getSceneDraftChanges(legacyNight, { ...legacyNightDraft, fixedMinute: 390 }).hasChanges, true)
    assert.equal(scene.getSceneDraftChanges(legacyNight, { ...legacyNightDraft, fixedMinute: 1260 }).hasChanges, false)
  })
})
