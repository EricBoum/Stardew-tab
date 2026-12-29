import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')
const plain = (value) => JSON.parse(JSON.stringify(value))

// 通用 TS 模块内存加载器，支持解析 @/ 与相对路径依赖，保持与项目既有 node:test 方式一致
const createTsLoader = (globals = {}) => {
  const cache = new Map()

  const resolveFile = (specifier, fromFile) => {
    let basePath
    if (specifier.startsWith('@/')) {
      basePath = path.join(ROOT_DIR, 'src', specifier.slice(2))
    } else if (specifier.startsWith('.')) {
      basePath = path.resolve(path.dirname(fromFile), specifier)
    } else {
      throw new Error(`Unsupported module specifier in unit test: ${specifier}`)
    }
    const candidates = [
      basePath,
      `${basePath}.ts`,
      path.join(basePath, 'index.ts')
    ]
    for (const candidate of candidates) {
      try {
        readFileSync(candidate, 'utf8')
        return candidate
      } catch {
      }
    }
    throw new Error(`Cannot resolve TS module ${specifier} from ${fromFile}`)
  }

  const loadFile = (absPath) => {
    if (cache.has(absPath)) {
      return cache.get(absPath).exports
    }
    const source = readFileSync(absPath, 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022
      }
    })
    const moduleRecord = { exports: {} }
    cache.set(absPath, moduleRecord)
    const customRequire = (specifier) => loadFile(resolveFile(specifier, absPath))
    runInNewContext(outputText, {
      exports: moduleRecord.exports,
      module: moduleRecord,
      require: customRequire,
      ...globals
    })
    return moduleRecord.exports
  }

  return (relPathFromSrc) => loadFile(path.join(ROOT_DIR, 'src', relPathFromSrc))
}

const createMockCanvas = () => {
  const ops = []
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    imageSmoothingEnabled: true,
    save() { ops.push('save') },
    restore() { ops.push('restore') },
    setTransform() {},
    clearRect(x, y, w, h) { ops.push(['clearRect', x, y, w, h]) },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, this.fillStyle, this.globalAlpha]) }
  }
  return {
    width: 0,
    height: 0,
    style: {},
    ops,
    getContext(kind) {
      return kind === '2d' ? ctx : null
    }
  }
}

describe('encounter auto policy, probability, conditions, cooldown and session gate', () => {
  const load = createTsLoader()
  const policy = load('libs/encounters/policy.ts')

  it('keeps default rare probability at 3% and checks exact night-starry and day-rain conditions', () => {
    assert.equal(policy.AUTO_ENCOUNTER_PROBABILITY, 0.03)

    // 夜间有星空 -> 仅候选流星雨
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 1260,
        weather: 'Sunny',
        celestialMode: 'auto',
        skyMode: 'weather',
        isNightTheme: true
      }),
      'meteor-shower'
    )
    // 夜间默认缺省天气（晴夜有星）-> 流星雨
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 1320,
        weather: 'Default',
        celestialMode: 'auto',
        skyMode: 'weather',
        isNightTheme: true
      }),
      'meteor-shower'
    )
    // 夜间阴雨且跟随天气（无星空）-> 不触发流星雨也不触发双彩虹
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 1260,
        weather: 'Rainy',
        celestialMode: 'auto',
        skyMode: 'weather',
        isNightTheme: true
      }),
      null
    )
    // 夜间雨雪但天空配色设为晴朗（场景真实有星空）-> 可触发流星雨
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 1260,
        weather: 'Snowy',
        celestialMode: 'show',
        skyMode: 'clear',
        isNightTheme: true
      }),
      'meteor-shower'
    )

    // 白天雨天 -> 双彩虹；太阳雨（Rainy + 显示日月 + 晴朗天空）-> 同样触发双彩虹
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 720,
        weather: 'Rainy',
        celestialMode: 'auto',
        skyMode: 'weather',
        isNightTheme: false
      }),
      'double-rainbow'
    )
    assert.equal(
      policy.resolveEligibleAutoEncounter({
        minute: 720,
        weather: 'Rainy',
        celestialMode: 'show',
        skyMode: 'clear',
        isNightTheme: false
      }),
      'double-rainbow'
    )

    // 白天晴天、多云、阴天、雪天、暴风雨与缺失预报 Default 均不触发双彩虹（绝不推断缺失预报）
    for (const weather of ['Sunny', 'Cloudy', 'Overcast', 'Snowy', 'Stormy', 'Foggy', 'Default']) {
      assert.equal(
        policy.resolveEligibleAutoEncounter({
          minute: 720,
          weather,
          celestialMode: 'auto',
          skyMode: 'weather',
          isNightTheme: false
        }),
        null,
        `expected no auto encounter for daytime ${weather}`
      )
    }
  })

  it('enforces 3% threshold, per-day cooldown per event, cross-day unlock, and cross-tab merge', () => {
    const dayRainScene = {
      minute: 720,
      weather: 'Rainy',
      celestialMode: 'show',
      skyMode: 'clear',
      isNightTheme: false
    }
    const starryNightScene = {
      minute: 1260,
      weather: 'Sunny',
      celestialMode: 'auto',
      skyMode: 'weather',
      isNightTheme: true
    }

    // 概率临界点：0.0299 命中，0.03 未命中
    assert.deepEqual(
      plain(policy.evaluateAutoEncounter({
        scene: dayRainScene,
        cooldown: {},
        dayKey: '2026-12-22',
        randomValue: 0.0299
      })),
      { shouldTrigger: true, encounterId: 'double-rainbow', reason: 'hit' }
    )
    assert.deepEqual(
      plain(policy.evaluateAutoEncounter({
        scene: dayRainScene,
        cooldown: {},
        dayKey: '2026-12-22',
        randomValue: 0.03
      })),
      { shouldTrigger: false, encounterId: null, reason: 'miss' }
    )

    // 仅命中才写入冷却，同日再次打开被冷却拦下，但不影响另一类事件
    const afterRainbow = policy.mergeEncounterCooldown({}, 'double-rainbow', '2026-12-22')
    assert.deepEqual(plain(afterRainbow), { 'double-rainbow': '2026-12-22' })
    assert.equal(
      policy.evaluateAutoEncounter({
        scene: dayRainScene,
        cooldown: afterRainbow,
        dayKey: '2026-12-22',
        randomValue: 0.001
      }).reason,
      'cooldown'
    )
    assert.equal(
      policy.evaluateAutoEncounter({
        scene: starryNightScene,
        cooldown: afterRainbow,
        dayKey: '2026-12-22',
        randomValue: 0.001
      }).encounterId,
      'meteor-shower'
    )

    // 多标签页合并：先写双彩虹、另一页晚些命中流星雨，合并后两者当日记录均保留
    const afterBothToday = policy.mergeEncounterCooldown(afterRainbow, 'meteor-shower', '2026-12-22')
    assert.deepEqual(plain(afterBothToday), {
      'double-rainbow': '2026-12-22',
      'meteor-shower': '2026-12-22'
    })

    // 跨自然日自动解锁，并在次日命中合并时自动清理过期旧日键
    assert.equal(
      policy.evaluateAutoEncounter({
        scene: dayRainScene,
        cooldown: afterBothToday,
        dayKey: '2026-12-23',
        randomValue: 0.01
      }).shouldTrigger,
      true
    )
    assert.deepEqual(
      plain(policy.mergeEncounterCooldown(afterBothToday, 'double-rainbow', '2026-12-23')),
      { 'double-rainbow': '2026-12-23' }
    )

    // 已有活跃自动天象时不重复触发，保证一次只出现一种自动天象
    assert.equal(
      policy.evaluateAutoEncounter({
        scene: starryNightScene,
        cooldown: {},
        dayKey: '2026-12-22',
        randomValue: 0.001,
        hasActiveAutoEncounter: true
      }).reason,
      'active-slot'
    )

    // 脏存储容错
    assert.deepEqual(
      plain(policy.normalizeEncounterCooldown({ 'meteor-shower': 'bad-date', 'double-rainbow': '2026-12-22', extra: '2026-12-22' })),
      { 'double-rainbow': '2026-12-22' }
    )
  })

  it('evaluates once per tab only after first visibility and scene initialization', () => {
    const gate = policy.createAutoEncounterSessionGate()
    assert.equal(gate.hasEvaluated(), false)
    // 后台打开或场景未就绪时均不消耗门禁
    assert.equal(gate.tryConsume(false, false), false)
    assert.equal(gate.tryConsume(false, true), false)
    assert.equal(gate.tryConsume(true, false), false)
    assert.equal(gate.hasEvaluated(), false)
    // 首次可见且场景初始化就绪 -> 唯一一次放行
    assert.equal(gate.tryConsume(true, true), true)
    assert.equal(gate.hasEvaluated(), true)
    // 后续预览切换、重新聚焦或切后台恢复均不再重复抽取
    assert.equal(gate.tryConsume(true, true), false)
    assert.equal(gate.tryConsume(false, true), false)
    assert.equal(gate.tryConsume(true, true), false)

    // 异步等锁期间页面变不可见或卸载时，abort 回滚不提前消费，恢复可见后仍可完成唯一一次评估
    const asyncGate = policy.createAutoEncounterSessionGate()
    assert.equal(asyncGate.begin(true, true), true)
    assert.equal(asyncGate.isInFlight(), true)
    assert.equal(asyncGate.begin(true, true), false)
    asyncGate.abort()
    assert.equal(asyncGate.isInFlight(), false)
    assert.equal(asyncGate.hasEvaluated(), false)
    assert.equal(asyncGate.begin(true, true), true)
    asyncGate.commit()
    assert.equal(asyncGate.hasEvaluated(), true)
    assert.equal(asyncGate.begin(true, true), false)
  })

  it('serializes concurrent cross-tab cooldown read-merge-write with Web Locks without losing distinct events or over-consuming on hide', async () => {
    // 模拟浏览器跨标签页共享的 Web Locks 与带异步延时的存储
    const lockQueues = new Map()
    const sharedLockManager = {
      request(name, callback) {
        const prev = lockQueues.get(name) ?? Promise.resolve()
        let release
        const next = new Promise((resolve) => { release = resolve })
        lockQueues.set(name, prev.then(() => next))
        return prev.then(async () => {
          try {
            return await callback()
          } finally {
            release()
          }
        })
      }
    }

    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    let storedCooldown = null
    let readCount = 0
    let writeCount = 0
    const fakeStorage = {
      async get() {
        readCount += 1
        const snapshot = storedCooldown ? JSON.parse(JSON.stringify(storedCooldown)) : null
        await delay(25)
        return snapshot
      },
      async set(val) {
        await delay(5)
        writeCount += 1
        storedCooldown = JSON.parse(JSON.stringify(val))
      }
    }

    const runWindowAttempt = async ({ scene, dayKey, isVisibleRef, roll = 0.01 }) => {
      const lock = policy.createEncounterCooldownLock(policy.VALLEY_ENCOUNTER_LOCK_NAME, () => sharedLockManager)
      const gate = policy.createAutoEncounterSessionGate()
      let rolls = 0
      let triggered = null

      const attempt = async () => {
        if (!gate.begin(isVisibleRef.current, true)) return
        await lock.runExclusive(async () => {
          if (!isVisibleRef.current) {
            gate.abort()
            return
          }
          const raw = await fakeStorage.get()
          if (!isVisibleRef.current) {
            gate.abort()
            return
          }
          const cooldown = policy.normalizeEncounterCooldown(raw)
          const eligible = policy.resolveEligibleAutoEncounter(scene)
          if (!eligible || policy.isAutoEncounterOnCooldown(cooldown, eligible, dayKey)) {
            gate.commit()
            return
          }
          rolls += 1
          const decision = policy.evaluateAutoEncounter({ scene, cooldown, dayKey, randomValue: roll })
          if (decision.shouldTrigger && decision.encounterId) {
            triggered = decision.encounterId
            await fakeStorage.set(policy.mergeEncounterCooldown(raw, decision.encounterId, dayKey))
          }
          gate.commit()
        })
      }

      await attempt()
      return { triggered, rolls, evaluated: gate.hasEvaluated(), retry: attempt }
    }

    // 1. 同日同种并发双窗口：仅一页触发并写入冷却，第二页读到冷却后跳过且零抽样
    const starryNight = { minute: 1260, weather: 'Sunny', celestialMode: 'auto', skyMode: 'weather', isNightTheme: true }
    const [w1, w2] = await Promise.all([
      runWindowAttempt({ scene: starryNight, dayKey: '2026-12-22', isVisibleRef: { current: true } }),
      runWindowAttempt({ scene: starryNight, dayKey: '2026-12-22', isVisibleRef: { current: true } })
    ])
    assert.deepEqual([w1.triggered, w2.triggered].filter(Boolean), ['meteor-shower'])
    assert.equal(w1.rolls + w2.rolls, 1)
    assert.equal(readCount, 2)
    assert.equal(writeCount, 1)
    assert.deepEqual(storedCooldown, { 'meteor-shower': '2026-12-22' })

    // 2. 同日不同种并发双窗口（已有流星雨冷却 + 白天雨天窗口并发 + 另一夜间窗口）：双彩虹合并写入且保留流星雨冷却
    const dayRain = { minute: 720, weather: 'Rainy', celestialMode: 'show', skyMode: 'clear', isNightTheme: false }
    const [wRain, wNight2] = await Promise.all([
      runWindowAttempt({ scene: dayRain, dayKey: '2026-12-22', isVisibleRef: { current: true } }),
      runWindowAttempt({ scene: starryNight, dayKey: '2026-12-22', isVisibleRef: { current: true } })
    ])
    assert.equal(wRain.triggered, 'double-rainbow')
    assert.equal(wNight2.triggered, null)
    assert.deepEqual(storedCooldown, {
      'meteor-shower': '2026-12-22',
      'double-rainbow': '2026-12-22'
    })

    // 3. 等锁期间页面切到后台不提前消费，恢复可见后仍可完成唯一一次跨日判定
    const visRef = { current: true }
    const blocker = sharedLockManager.request(policy.VALLEY_ENCOUNTER_LOCK_NAME, async () => {
      await delay(30)
    })
    const pendingAttempt = runWindowAttempt({ scene: starryNight, dayKey: '2026-12-23', isVisibleRef: visRef })
    visRef.current = false
    const [, hiddenResult] = await Promise.all([blocker, pendingAttempt])
    assert.equal(hiddenResult.triggered, null)
    assert.equal(hiddenResult.rolls, 0)
    assert.equal(hiddenResult.evaluated, false)
    visRef.current = true
    await hiddenResult.retry()
    assert.deepEqual(storedCooldown, { 'meteor-shower': '2026-12-23' })
  })
})

describe('secret click tracker, shared channel and timeout/switch reset', () => {
  const load = createTsLoader()
  const { createSecretClickTracker, SECRET_TRIGGER_RULES } = load('libs/encounters/clickTracker.ts')

  it('shares meteor-shower slot between moon secret and auto meteor shower and respects click rules', () => {
    assert.equal(SECRET_TRIGGER_RULES.moon.slotId, 'meteor-shower')
    assert.equal(SECRET_TRIGGER_RULES.rivet.requiredClicks, 5)
    assert.equal(SECRET_TRIGGER_RULES.moon.requiredClicks, 3)
    assert.equal(SECRET_TRIGGER_RULES.sun.requiredClicks, 3)
    assert.equal(SECRET_TRIGGER_RULES['tree-left'].requiredClicks, 1)
    assert.equal(SECRET_TRIGGER_RULES['tree-right'].requiredClicks, 1)

    let now = 1000
    let timerId = 0
    const pendingTimers = new Map()
    const activeSlots = new Set()
    const feedbacks = []
    const triggers = []

    const tracker = createSecretClickTracker({
      isSlotActive: (slotId) => activeSlots.has(slotId),
      onTapFeedback: (target, count, required) => feedbacks.push([target, count, required]),
      onTrigger: (target, slotId) => {
        triggers.push([target, slotId])
        activeSlots.add(slotId)
      },
      timers: {
        now: () => now,
        setTimeout: (fn, ms) => {
          const id = ++timerId
          pendingTimers.set(id, { fn, runAt: now + ms })
          return id
        },
        clearTimeout: (id) => pendingTimers.delete(id)
      }
    })

    // 自动流星雨正在播放（占用 meteor-shower 槽位）时，点月亮被忽略且不累积计数
    activeSlots.add('meteor-shower')
    assert.equal(tracker.registerHit('moon'), 'ignored')
    assert.equal(tracker.getCount('moon'), 0)
    activeSlots.delete('meteor-shower')

    // 结束后连点月亮 3 下可手动触发，且播放期间再次连点不叠加
    assert.equal(tracker.registerHit('moon'), 'progress')
    now += 400
    assert.equal(tracker.registerHit('moon'), 'progress')
    now += 400
    assert.equal(tracker.registerHit('moon'), 'triggered')
    assert.deepEqual(triggers, [['moon', 'meteor-shower']])
    assert.equal(tracker.registerHit('moon'), 'ignored')

    // 铜钉连点 2 下超过 1.4s 窗口后自动复位
    assert.equal(tracker.registerHit('rivet'), 'progress')
    now += 300
    assert.equal(tracker.registerHit('rivet'), 'progress')
    assert.equal(tracker.getCount('rivet'), 2)
    now += 1500
    for (const [id, item] of Array.from(pendingTimers.entries())) {
      if (item.runAt <= now) {
        pendingTimers.delete(id)
        item.fn()
      }
    }
    assert.equal(tracker.getCount('rivet'), 0)

    // 连续 5 下触发铜钉小精灵
    for (let i = 0; i < 4; i++) {
      now += 120
      assert.equal(tracker.registerHit('rivet'), 'progress')
    }
    now += 120
    assert.equal(tracker.registerHit('rivet'), 'triggered')
    assert.equal(triggers[1][1], 'rivet-sprite')

    // 左右树林独立单击触发，可并发
    assert.equal(tracker.registerHit('tree-left'), 'triggered')
    assert.equal(tracker.registerHit('tree-right'), 'triggered')
    assert.equal(tracker.registerHit('tree-left'), 'ignored')

    // 太阳连点 2 下后调用 resetAll（模拟场景切换）清空计数与挂起定时器
    assert.equal(tracker.registerHit('sun'), 'progress')
    assert.equal(tracker.registerHit('sun'), 'progress')
    assert.equal(tracker.getCount('sun'), 2)
    tracker.resetAll()
    assert.equal(tracker.getCount('sun'), 0)
    assert.equal(pendingTimers.size, 0)
    assert.ok(feedbacks.length >= 6)
    tracker.destroy()
  })
})

describe('shared encounter scheduler lifecycle, on-demand canvases, pause/resume and zero spin', () => {
  const load = createTsLoader()
  const { createEncounterScheduler } = load('libs/encounters/scheduler.ts')

  it('allocates canvases strictly on demand, shares one loop, stops cleanly on settle and preserves pause timeline', () => {
    let now = 0
    let rafSeq = 0
    const rafQueue = new Map()
    const demandHistory = []

    const scheduler = createEncounterScheduler({
      getViewportSize: () => ({ width: 1280, height: 720 }),
      getAnchors: () => ({ search: null, sun: { cx: 640, cy: 120, radius: 34 }, moon: null }),
      onLayerDemandChange: (demands) => demandHistory.push(demands),
      requestFrame: (cb) => {
        const id = ++rafSeq
        rafQueue.set(id, cb)
        return id
      },
      cancelFrame: (id) => rafQueue.delete(id),
      now: () => now
    })

    const step = (ms) => {
      now += ms
      const batch = Array.from(rafQueue.values())
      rafQueue.clear()
      for (const cb of batch) cb(now)
    }

    // 初始无效果：零画布需求、零 rAF
    assert.deepEqual(plain(scheduler.getDemands()), {
      sky: false,
      valley: false,
      searchBack: false,
      searchFront: false,
      navBack: false,
      navFront: false
    })
    assert.equal(rafQueue.size, 0)
    assert.equal(scheduler.isRunning(), false)

    // 触发太阳星芒：仅需求 sky 画布，挂载后才启动单循环
    let sunDestroyed = 0
    let lastSunMs = -1
    const started = scheduler.trigger('sun-burst', {
      layers: ['sky'],
      render: ({ timeMs }) => {
        lastSunMs = timeMs
        return { settled: timeMs >= 100 }
      },
      destroy: () => { sunDestroyed += 1 }
    })
    assert.equal(started, true)
    // 同槽位不叠加
    assert.equal(scheduler.trigger('sun-burst', { layers: ['sky'], render: () => ({ settled: false }) }), false)
    assert.deepEqual(plain(scheduler.getDemands()), {
      sky: true,
      valley: false,
      searchBack: false,
      searchFront: false,
      navBack: false,
      navFront: false
    })
    assert.equal(rafQueue.size, 0)

    const skyCanvas = createMockCanvas()
    scheduler.attachCanvas('sky', skyCanvas)
    assert.equal(lastSunMs, 0)
    assert.equal(rafQueue.size, 1)
    assert.equal(scheduler.isRunning(), true)

    // 并发触发树林飞鸟：仅增加 valley 需求，仍共享 1 条 rAF 循环
    let birdMs = -1
    scheduler.trigger('tree-birds-left', {
      layers: ['valley'],
      render: ({ timeMs }) => {
        birdMs = timeMs
        return { settled: timeMs >= 220 }
      }
    })
    const valleyCanvas = createMockCanvas()
    scheduler.attachCanvas('valley', valleyCanvas)
    assert.equal(rafQueue.size, 1)

    // 推进 40ms，再模拟闲置暂停 5000ms，确认恢复不跳帧
    step(40)
    assert.equal(lastSunMs, 40)
    assert.equal(birdMs, 40)

    scheduler.pause('idle')
    assert.equal(rafQueue.size, 0)
    assert.equal(scheduler.isPaused(), true)
    now += 5000
    scheduler.resume('idle')
    assert.equal(rafQueue.size, 1)
    step(35)
    assert.equal(lastSunMs, 75)
    assert.equal(birdMs, 75)

    // 再推进 35ms -> sun-burst (110 >= 100) 自然结束并释放 sky 画布缓冲，valley 继续播
    step(35)
    assert.equal(sunDestroyed, 1)
    assert.equal(scheduler.isActive('sun-burst'), false)
    assert.equal(skyCanvas.width, 0)
    assert.equal(skyCanvas.height, 0)
    assert.equal(scheduler.getDemands().sky, false)
    assert.equal(scheduler.getDemands().valley, true)
    assert.equal(rafQueue.size, 1)

    // 继续推进至 tree-birds-left 结束 -> 所有槽位清空，停止循环并归零 valley 缓冲
    step(60)
    step(60)
    assert.equal(scheduler.getActiveSlotIds().length, 0)
    assert.equal(scheduler.isRunning(), false)
    assert.equal(rafQueue.size, 0)
    assert.equal(valleyCanvas.width, 0)
    assert.equal(valleyCanvas.height, 0)
    assert.deepEqual(plain(scheduler.getDemands()), {
      sky: false,
      valley: false,
      searchBack: false,
      searchFront: false,
      navBack: false,
      navFront: false
    })

    // 结束后缩放与暂停/恢复均绝不再空转启动循环
    scheduler.refreshLayout()
    scheduler.pause('hidden')
    scheduler.resume('hidden')
    assert.equal(rafQueue.size, 0)
    assert.equal(scheduler.isRunning(), false)
    assert.ok(demandHistory.length >= 3)
    scheduler.destroy()
  })

  it('atomically replaces conflicting primary encounter slots without canvas demand flicker or interrupting small secrets', () => {
    let now = 0
    let rafSeq = 0
    const rafQueue = new Map()
    const demandHistory = []

    const scheduler = createEncounterScheduler({
      getViewportSize: () => ({ width: 1280, height: 720 }),
      getAnchors: () => ({ search: null, sun: null, moon: null }),
      onLayerDemandChange: (demands) => demandHistory.push(plain(demands)),
      requestFrame: (cb) => {
        const id = ++rafSeq
        rafQueue.set(id, cb)
        return id
      },
      cancelFrame: (id) => rafQueue.delete(id),
      now: () => now
    })

    const skyCanvas = createMockCanvas()
    const valleyCanvas = createMockCanvas()
    const backCanvas = createMockCanvas()
    const frontCanvas = createMockCanvas()

    let rainbowDestroyed = 0
    let spriteDestroyed = 0
    let meteorFrames = 0

    // 先运行自动双彩虹与铜钉小精灵并发
    scheduler.trigger('double-rainbow', {
      layers: ['sky', 'valley'],
      render: () => ({ settled: false }),
      destroy: () => { rainbowDestroyed += 1 }
    })
    scheduler.attachCanvas('sky', skyCanvas)
    scheduler.attachCanvas('valley', valleyCanvas)
    scheduler.trigger('rivet-sprite', {
      layers: ['searchBack', 'searchFront'],
      render: ({ timeMs }) => ({ settled: timeMs >= 160 }),
      destroy: () => { spriteDestroyed += 1 }
    })
    scheduler.attachCanvas('searchBack', backCanvas)
    scheduler.attachCanvas('searchFront', frontCanvas)

    const historyCountBeforeReplace = demandHistory.length
    assert.equal(rafQueue.size, 1)

    // 手动月亮流星雨原子替换双彩虹：共享 sky/valley 画布无 false 抖动，小精灵继续并发，仍保持单循环
    const replaced = scheduler.trigger(
      'meteor-shower',
      {
        layers: ['sky', 'valley'],
        render: ({ timeMs }) => {
          meteorFrames += 1
          return { settled: timeMs >= 120 }
        }
      },
      { cancelSlots: ['double-rainbow'] }
    )
    assert.equal(replaced, true)
    assert.equal(rainbowDestroyed, 1)
    assert.equal(scheduler.isActive('double-rainbow'), false)
    assert.equal(scheduler.isActive('meteor-shower'), true)
    assert.equal(scheduler.isActive('rivet-sprite'), true)
    assert.equal(spriteDestroyed, 0)
    assert.equal(demandHistory.length, historyCountBeforeReplace)
    assert.ok(skyCanvas.width > 0 && valleyCanvas.width > 0)
    assert.ok(meteorFrames >= 1)
    assert.equal(rafQueue.size, 1)

    // 推进至流星雨与小精灵全部自然结束 -> 画布彻底释放归零且零空转
    const step = (ms) => {
      now += ms
      const batch = Array.from(rafQueue.values())
      rafQueue.clear()
      for (const cb of batch) cb(now)
    }
    step(70)
    step(70)
    assert.equal(scheduler.isActive('meteor-shower'), false)
    assert.equal(scheduler.isActive('rivet-sprite'), true)
    assert.equal(skyCanvas.width, 0)
    assert.equal(valleyCanvas.width, 0)
    step(50)
    assert.equal(scheduler.getActiveSlotIds().length, 0)
    assert.equal(rafQueue.size, 0)
    assert.equal(scheduler.isRunning(), false)
    scheduler.destroy()
  })
})

describe('rivet sprite adaptive choreography across 1 / 3 / 12 engines and narrow viewports', () => {
  const load = createTsLoader()
  const {
    computeRivetSpriteFrame,
    createRivetSpriteEffect,
    RIVET_SPRITE_DURATION_MS
  } = load('libs/encounters/effects/rivetSprite.ts')

  const makeTabs = (count, activeIndex = 0, startLeft = 15, step = 54) => {
    return Array.from({ length: count }, (_, idx) => {
      const left = startLeft + idx * step
      const right = left + 52
      const isActive = idx === activeIndex
      return {
        left,
        right,
        top: isActive ? -49 : -41,
        cx: (left + right) * 0.5,
        width: 52,
        isActive
      }
    })
  }

  it('keeps back-to-front layered choreography, stays inside bounds, and never covers input across 1, 3, and 12 engines', () => {
    const scenarios = [
      { label: '1 engine @ 1280x720', railWidth: 640, unit: 3, tabs: makeTabs(1, 0) },
      { label: '3 engines @ 1280x720', railWidth: 640, unit: 3, tabs: makeTabs(3, 0) },
      { label: '12 engines scrolled @ 1280x720', railWidth: 640, unit: 3, tabs: makeTabs(11, 5) },
      { label: '12 engines narrow @ 960x480', railWidth: 480, unit: 2, tabs: makeTabs(8, 2) }
    ]

    for (const sc of scenarios) {
      const size = { unit: sc.unit, searchWidth: sc.railWidth }
      const anchor = { railWidth: sc.railWidth, railHeight: 62, tabs: sc.tabs }

      // 先露叶尖（后层）-> 探头张望（后层）-> 跃上页签（切前层）-> 挥手（前层）-> 滑回框后（后层）
      const fLeaf = computeRivetSpriteFrame(700, size, anchor)
      assert.equal(fLeaf.visible, true, sc.label)
      assert.equal(fLeaf.layer, 'back', sc.label)
      assert.equal(fLeaf.pose.body, 'leafOnly', sc.label)

      const fPeek = computeRivetSpriteFrame(1200, size, anchor)
      assert.equal(fPeek.layer, 'back', sc.label)
      assert.equal(fPeek.pose.body, 'peekBlink', sc.label)

      const fWalk = computeRivetSpriteFrame(3000, size, anchor)
      assert.equal(fWalk.layer, 'front', sc.label)
      assert.ok(fWalk.footY <= 2, `${sc.label} walk footY should stay on tab/rail top: ${fWalk.footY}`)

      const fWave = computeRivetSpriteFrame(4500, size, anchor)
      assert.equal(fWave.layer, 'front', sc.label)
      assert.equal(fWave.pose.body, 'happyWave', sc.label)
      assert.ok(fWave.footY <= 2, `${sc.label} wave footY should not cover input: ${fWave.footY}`)
      assert.ok(fWave.x >= 16 && fWave.x <= sc.railWidth - 16, `${sc.label} wave x clipped: ${fWave.x}`)

      const fSlide = computeRivetSpriteFrame(4950, size, anchor)
      assert.equal(fSlide.layer, 'back', sc.label)

      // 采样前层阶段全帧，确认绝不越出木框左右边缘且不遮挡输入文字区域
      for (let t = 2550; t <= 4590; t += 120) {
        const frame = computeRivetSpriteFrame(t, size, anchor)
        assert.ok(frame.x >= 14 && frame.x <= sc.railWidth - 14, `${sc.label} @ ${t}ms x=${frame.x}`)
        assert.ok(frame.footY <= 2, `${sc.label} @ ${t}ms footY=${frame.footY}`)
      }
    }
  })

  it('resets rail shake back to zero after intro and on settle/destroy', () => {
    const shakes = []
    const effect = createRivetSpriteEffect({
      setRailShake: (x, y) => shakes.push([x, y])
    })
    const back = createMockCanvas()
    const front = createMockCanvas()
    const contexts = {
      sky: null,
      valley: null,
      searchBack: back.getContext('2d'),
      searchFront: front.getContext('2d')
    }
    const size = {
      width: 1280,
      height: 720,
      dpr: 1,
      unit: 3,
      searchWidth: 640,
      searchHeight: 62,
      searchPadX: 72,
      searchPadTop: 160,
      searchPadBottom: 40
    }
    const anchors = { search: { railWidth: 640, railHeight: 62, tabs: makeTabs(3, 0) }, sun: null, moon: null }

    assert.equal(effect.render({ contexts, size, anchors, timeMs: 120 }).settled, false)
    assert.ok(shakes.length > 0)
    assert.equal(effect.render({ contexts, size, anchors, timeMs: 600 }).settled, false)
    assert.deepEqual(shakes[shakes.length - 1], [0, 0])
    assert.equal(effect.render({ contexts, size, anchors, timeMs: RIVET_SPRITE_DURATION_MS }).settled, true)
    assert.deepEqual(shakes[shakes.length - 1], [0, 0])
    effect.destroy()
  })
})

describe('stage 4 valley creatures: eligibility, probabilities, cooldown, choreography and coexistence', () => {
  const load = createTsLoader()
  const policy = load('libs/encounters/policy.ts')
  const { createEncounterScheduler, ENCOUNTER_NAV_TOP_SURFACE_Y } = load('libs/encounters/scheduler.ts')
  const { createAutoEncounterEffect } = load('libs/encounters/autoFactory.ts')
  const butterflyFrames = load('libs/encounters/effects/butterflyFrames.ts')
  const butterflyMod = load('libs/encounters/effects/butterfly.ts')
  const squirrelFrames = load('libs/encounters/effects/squirrelFrames.ts')
  const squirrelMod = load('libs/encounters/effects/squirrel.ts')
  const owlFrames = load('libs/encounters/effects/owlFrames.ts')
  const owlMod = load('libs/encounters/effects/owl.ts')
  const chickFrames = load('libs/encounters/effects/goldenChickFrames.ts')
  const chickMod = load('libs/encounters/effects/goldenChick.ts')
  const treeBirdsMod = load('libs/encounters/effects/treeBirds.ts')

  it('enforces exact probabilities, priority intervals, daytime/nighttime/weather/navigation eligibility and per-day cooldown for all 4 creatures', () => {
    assert.deepEqual(plain(policy.AUTO_ENCOUNTER_PROBABILITIES), {
      'meteor-shower': 0.03,
      'double-rainbow': 0.03,
      'golden-chick': 0.005,
      squirrel: 0.08,
      owl: 0.08,
      butterfly: 0.2
    })

    const sunnyDayNav = {
      minute: 720,
      weather: 'Sunny',
      celestialMode: 'auto',
      skyMode: 'weather',
      isNightTheme: false,
      hasVisibleNavigation: true
    }
    const cloudyDayNav = {
      ...sunnyDayNav,
      weather: 'Cloudy'
    }
    const cloudyClearDayNav = {
      ...cloudyDayNav,
      skyMode: 'clear'
    }
    const rainyDayNav = {
      ...sunnyDayNav,
      weather: 'Rainy',
      celestialMode: 'show',
      skyMode: 'clear'
    }
    const starryNightNav = {
      minute: 1260,
      weather: 'Sunny',
      celestialMode: 'auto',
      skyMode: 'weather',
      isNightTheme: true,
      hasVisibleNavigation: true
    }
    const starlessRainNightNav = {
      ...starryNightNav,
      weather: 'Rainy'
    }

    // 1. 晴朗白天 + 可见物品栏：金色小鸡 [0, 0.005)、松鼠 [0.005, 0.085)、蝴蝶 [0.085, 0.285)、>=0.285 未命中
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(sunnyDayNav)), ['golden-chick', 'squirrel', 'butterfly'])
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.0049 }).encounterId, 'golden-chick')
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.005 }).encounterId, 'squirrel')
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.0849 }).encounterId, 'squirrel')
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.085 }).encounterId, 'butterfly')
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.2849 }).encounterId, 'butterfly')
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.285 }).reason, 'miss')

    // 2. 白天多云（天气配色）无蝴蝶；切换晴朗天空配色（生效场景晴朗无降水）后蝴蝶合法；太阳雨有降水无蝴蝶且保留双彩虹 3% 优先
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(cloudyDayNav)), ['golden-chick', 'squirrel'])
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(cloudyClearDayNav)), ['golden-chick', 'squirrel', 'butterfly'])
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(rainyDayNav)), ['double-rainbow', 'golden-chick', 'squirrel'])
    assert.equal(policy.evaluateAutoEncounter({ scene: rainyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.0299 }).encounterId, 'double-rainbow')
    assert.equal(policy.evaluateAutoEncounter({ scene: rainyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.03 }).encounterId, 'golden-chick')
    assert.equal(policy.evaluateAutoEncounter({ scene: rainyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.035 }).encounterId, 'squirrel')
    assert.equal(policy.evaluateAutoEncounter({ scene: rainyDayNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.115 }).reason, 'miss')

    // 3. 晴夜有星 + 可见物品栏：优先保留流星雨 [0, 0.03)，随后金色小鸡 [0.03, 0.035)、猫头鹰 [0.035, 0.115)
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(starryNightNav)), ['meteor-shower', 'golden-chick', 'owl'])
    assert.equal(policy.evaluateAutoEncounter({ scene: starryNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.0299 }).encounterId, 'meteor-shower')
    assert.equal(policy.evaluateAutoEncounter({ scene: starryNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.03 }).encounterId, 'golden-chick')
    assert.equal(policy.evaluateAutoEncounter({ scene: starryNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.035 }).encounterId, 'owl')
    assert.equal(policy.evaluateAutoEncounter({ scene: starryNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.115 }).reason, 'miss')

    // 无星雨夜无流星雨，但猫头鹰与金色小鸡仍按各自条件独立生效
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(starlessRainNightNav)), ['golden-chick', 'owl'])
    assert.equal(policy.evaluateAutoEncounter({ scene: starlessRainNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.004 }).encounterId, 'golden-chick')
    assert.equal(policy.evaluateAutoEncounter({ scene: starlessRainNightNav, cooldown: {}, dayKey: '2026-12-22', randomValue: 0.005 }).encounterId, 'owl')

    // 4. 物品栏隐藏时绝不触发松鼠与金色小鸡
    const sunnyDayNoNav = { ...sunnyDayNav, hasVisibleNavigation: false }
    const rainyDayNoNav = { ...rainyDayNav, hasVisibleNavigation: false }
    const nightNoNav = { ...starryNightNav, hasVisibleNavigation: false }
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(sunnyDayNoNav)), ['butterfly'])
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(rainyDayNoNav)), ['double-rainbow'])
    assert.deepEqual(plain(policy.resolveEligibleAutoEncounters(nightNoNav)), ['meteor-shower', 'owl'])
    assert.equal(policy.isAutoEncounterEligible('squirrel', sunnyDayNoNav), false)
    assert.equal(policy.isAutoEncounterEligible('golden-chick', nightNoNav), false)
    assert.equal(policy.isAutoEncounterEligible('owl', sunnyDayNav), false)
    assert.equal(policy.isAutoEncounterEligible('butterfly', starryNightNav), false)

    // 5. 同类按日冷却、异类同日合并、跨日解锁清理旧键
    let cd = policy.mergeEncounterCooldown({}, 'butterfly', '2026-12-22')
    cd = policy.mergeEncounterCooldown(cd, 'squirrel', '2026-12-22')
    cd = policy.mergeEncounterCooldown(cd, 'owl', '2026-12-22')
    cd = policy.mergeEncounterCooldown(cd, 'golden-chick', '2026-12-22')
    assert.deepEqual(plain(cd), {
      'golden-chick': '2026-12-22',
      squirrel: '2026-12-22',
      owl: '2026-12-22',
      butterfly: '2026-12-22'
    })
    assert.equal(policy.evaluateAutoEncounter({ scene: sunnyDayNav, cooldown: cd, dayKey: '2026-12-22', randomValue: 0.001 }).reason, 'cooldown')
    // 晴夜流星雨未冷却时，即使夜间生灵全部冷却，流星雨仍独立可触发
    assert.equal(policy.evaluateAutoEncounter({ scene: starryNightNav, cooldown: cd, dayKey: '2026-12-22', randomValue: 0.01 }).encounterId, 'meteor-shower')
    // 跨自然日自动解锁，写入次日冷却时清理旧日记录
    const nextDayCd = policy.mergeEncounterCooldown(cd, 'golden-chick', '2026-12-23')
    assert.deepEqual(plain(nextDayCd), { 'golden-chick': '2026-12-23' })
  })

  it('validates pixel sprite matrix integrity and distinct frame choreography for all 4 creatures across regular and 960x480 viewports', () => {
    const assertGridIntegrity = (label, map, palette) => {
      for (const [poseName, rows] of Object.entries(map)) {
        assert.ok(rows.length > 0, `${label}.${poseName} must have rows`)
        const width = rows[0].length
        assert.ok(width > 0, `${label}.${poseName} must have width`)
        for (const row of rows) {
          assert.equal(row.length, width, `${label}.${poseName} row width mismatch`)
          for (const ch of row) {
            if (ch === '.' || ch === ' ') continue
            assert.ok(palette[ch], `${label}.${poseName} unknown palette token '${ch}'`)
          }
        }
      }
    }

    assertGridIntegrity('butterfly', butterflyFrames.BUTTERFLY_POSES, butterflyFrames.BUTTERFLY_PALETTE)
    assertGridIntegrity('squirrelBody', squirrelFrames.SQUIRREL_BODY_POSES, squirrelFrames.SQUIRREL_PALETTE)
    assertGridIntegrity('squirrelTail', squirrelFrames.SQUIRREL_TAIL_POSES, squirrelFrames.SQUIRREL_PALETTE)
    assertGridIntegrity('owlNear', owlFrames.OWL_SPRITES.near, owlFrames.OWL_PALETTE)
    assertGridIntegrity('owlMid', owlFrames.OWL_SPRITES.mid, owlFrames.OWL_PALETTE)
    assertGridIntegrity('owlFar', owlFrames.OWL_SPRITES.far, owlFrames.OWL_PALETTE)
    assertGridIntegrity('goldenChick', chickFrames.GOLDEN_CHICK_POSES, chickFrames.GOLDEN_CHICK_PALETTE)

    const viewports = [
      { label: '1440x900', width: 1440, height: 900, unit: 3, nav: { left: 370, top: 805, width: 700, height: 85 } },
      { label: '960x480', width: 960, height: 480, unit: 2, nav: { left: 130, top: 385, width: 700, height: 85 } }
    ]

    for (const vp of viewports) {
      // 1. 蝴蝶：下方树林区活动、明确开合与停顿、避让搜索框（y > 0.55h）与底部物品栏主体、按时结束
      const bPoses = new Set()
      let sawRestFold = false
      for (let t = 100; t < butterflyMod.BUTTERFLY_DURATION_MS; t += 110) {
        const f = butterflyMod.computeButterflyFrame(t, vp, vp.nav, 'left')
        if (!f.visible) continue
        bPoses.add(f.pose)
        if (f.phase === 'rest' && f.pose === 'wingsFold') sawRestFold = true
        assert.ok(f.y >= vp.height * 0.55, `${vp.label} butterfly entered upper search area: y=${f.y}`)
      }
      assert.ok(bPoses.has('wingsWide') && bPoses.has('wingsUp') && bPoses.has('wingsFold'), `${vp.label} butterfly must open and close wings`)
      assert.equal(sawRestFold, true, `${vp.label} butterfly must pause and fold wings`)
      assert.equal(butterflyMod.computeButterflyFrame(butterflyMod.BUTTERFLY_DURATION_MS, vp, vp.nav, 'left').visible, false)

      // 2. 松鼠：从后层跃上前层、沿物品栏上沿稳踩 ENCOUNTER_NAV_TOP_SURFACE_Y 奔跑与停步张望、蓬松卷尾同步变化、边缘翻回后层
      const sEnterBack = squirrelMod.computeSquirrelFrame(120, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(sEnterBack.layer, 'back')
      const sRun = squirrelMod.computeSquirrelFrame(1200, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(sRun.layer, 'front')
      assert.ok(sRun.footY <= ENCOUNTER_NAV_TOP_SURFACE_Y && sRun.footY >= ENCOUNTER_NAV_TOP_SURFACE_Y - 6)
      const sLook = squirrelMod.computeSquirrelFrame(3000, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(sLook.layer, 'front')
      assert.equal(sLook.phase, 'look')
      assert.equal(sLook.footY, ENCOUNTER_NAV_TOP_SURFACE_Y)
      assert.ok(sLook.tail === 'tailCurl' || sLook.tail === 'tailSway')
      const sExitBack = squirrelMod.computeSquirrelFrame(6020, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(sExitBack.layer, 'back')
      assert.equal(squirrelMod.computeSquirrelFrame(squirrelMod.SQUIRREL_DURATION_MS, { unit: vp.unit, navWidth: 700 }, vp.nav, 1).visible, false)

      // 3. 猫头鹰：树林起飞、拍翼与滑翔交替、近→中→远缩档淡出、避让搜索框中心与右上看板
      const oPoses = new Set()
      const oTiers = new Set()
      for (let t = 200; t < owlMod.OWL_DURATION_MS; t += 180) {
        const f = owlMod.computeOwlFrame(t, vp, 'left')
        if (!f.visible) continue
        oPoses.add(f.pose)
        oTiers.add(f.tier)
        assert.ok(f.x <= vp.width * 0.25, `${vp.label} left owl should stay in left sky corridor: x=${f.x}`)
      }
      assert.ok(oPoses.has('wingsUp') && oPoses.has('wingsDown') && oPoses.has('glide'), `${vp.label} owl must alternate flap and glide`)
      assert.ok(oTiers.has('near') && oTiers.has('mid') && oTiers.has('far'), `${vp.label} owl must shrink across tiers`)
      assert.equal(owlMod.computeOwlFrame(owlMod.OWL_DURATION_MS, vp, 'left').visible, false)

      // 4. 金色小鸡：后层探头遮挡 -> 跃上物品栏上沿切前层 -> 稳踩 ENCOUNTER_NAV_TOP_SURFACE_Y 迈小步跑开 -> 边缘翻回后层隐去
      const cCrown = chickMod.computeGoldenChickFrame(250, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(cCrown.layer, 'back')
      assert.equal(cCrown.pose, 'crownOnly')
      const cPeek = chickMod.computeGoldenChickFrame(1200, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(cPeek.layer, 'back')
      assert.ok(cPeek.footY > ENCOUNTER_NAV_TOP_SURFACE_Y, `${vp.label} peeking chick lower body must sit behind navigation bar`)
      const cLand = chickMod.computeGoldenChickFrame(2700, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(cLand.layer, 'front')
      assert.equal(cLand.footY, ENCOUNTER_NAV_TOP_SURFACE_Y)
      const cRun = chickMod.computeGoldenChickFrame(3800, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(cRun.layer, 'front')
      assert.ok(cRun.footY <= ENCOUNTER_NAV_TOP_SURFACE_Y && cRun.footY >= ENCOUNTER_NAV_TOP_SURFACE_Y - 4)
      const cExit = chickMod.computeGoldenChickFrame(5600, { unit: vp.unit, navWidth: 700 }, vp.nav, 1)
      assert.equal(cExit.layer, 'back')
      assert.equal(chickMod.computeGoldenChickFrame(chickMod.GOLDEN_CHICK_DURATION_MS, { unit: vp.unit, navWidth: 700 }, vp.nav, 1).visible, false)
    }
  })

  it('runs creatures cleanly on the shared scheduler alongside manual tree birds and releases all canvas buffers on settle or nav hide', () => {
    let now = 0
    let rafSeq = 0
    const rafQueue = new Map()
    const navAnchor = { left: 370, top: 805, width: 700, height: 85 }
    const scheduler = createEncounterScheduler({
      getViewportSize: () => ({ width: 1440, height: 900 }),
      getAnchors: () => ({ search: null, navigation: navAnchor, sun: null, moon: null }),
      requestFrame: (cb) => {
        const id = ++rafSeq
        rafQueue.set(id, cb)
        return id
      },
      cancelFrame: (id) => rafQueue.delete(id),
      now: () => now
    })

    const valleyCanvas = createMockCanvas()
    const navBackCanvas = createMockCanvas()
    const navFrontCanvas = createMockCanvas()

    // 蝴蝶 + 手动树林飞鸟并发共享 valley 与单一 rAF，同时松鼠按需挂载 navBack/navFront
    const butterfly = createAutoEncounterEffect('butterfly', {
      getMeteorClearance: () => ({ x: 0.5, y: 0.15 }),
      pickSign: () => 1
    })
    const squirrel = createAutoEncounterEffect('squirrel', {
      getMeteorClearance: () => ({ x: 0.5, y: 0.15 }),
      pickSign: () => 1
    })
    const birds = treeBirdsMod.createTreeBirdsEffect({ side: 'right', isNight: false })

    assert.equal(scheduler.trigger('butterfly', butterfly), true)
    assert.equal(scheduler.trigger('tree-birds-right', birds), true)
    assert.equal(scheduler.trigger('squirrel', squirrel), true)
    assert.deepEqual(plain(scheduler.getDemands()), {
      sky: false,
      valley: true,
      searchBack: false,
      searchFront: false,
      navBack: true,
      navFront: true
    })

    scheduler.attachCanvas('valley', valleyCanvas)
    scheduler.attachCanvas('navBack', navBackCanvas)
    scheduler.attachCanvas('navFront', navFrontCanvas)
    assert.equal(rafQueue.size, 1)
    assert.ok(navBackCanvas.width > 0 && navFrontCanvas.width > 0)

    // 模拟底部物品栏隐藏取消松鼠：立即释放 navBack/navFront 缓冲，valley 上蝴蝶与飞鸟不受影响
    assert.equal(scheduler.cancelSlot('squirrel'), true)
    assert.equal(navBackCanvas.width, 0)
    assert.equal(navFrontCanvas.width, 0)
    assert.equal(scheduler.getDemands().navBack, false)
    assert.equal(scheduler.getDemands().navFront, false)
    assert.equal(scheduler.getDemands().valley, true)
    assert.equal(rafQueue.size, 1)

    // 推进至蝴蝶与树林飞鸟自然结束：所有画布归零、循环停止零空转
    const step = (ms) => {
      now += ms
      const batch = Array.from(rafQueue.values())
      rafQueue.clear()
      for (const cb of batch) cb(now)
    }
    for (let i = 0; i < 120 && scheduler.isRunning(); i++) {
      step(80)
    }
    assert.equal(scheduler.getActiveSlotIds().length, 0)
    assert.equal(scheduler.isRunning(), false)
    assert.equal(rafQueue.size, 0)
    assert.equal(valleyCanvas.width, 0)
    assert.equal(valleyCanvas.height, 0)
    scheduler.destroy()
  })

  it('merges adjacent same-color sprite pixels accurately for both normal and mirrored orientations to reduce draw calls', () => {
    const pixelDraw = load('libs/encounters/pixelDraw.ts')
    const palette = { A: '#ff8f28', B: '#24140d' }
    const rows = ['AA.BB', '.AAA.']

    const renderCoverage = (flipX) => {
      const canvas = createMockCanvas()
      const ctx = canvas.getContext('2d')
      pixelDraw.drawSpriteGrid(ctx, rows, palette, 10, 20, 3, { flipX, alpha: 1 })
      const fillOps = canvas.ops.filter((op) => Array.isArray(op) && op[0] === 'fillRect')
      const cells = new Map()
      for (const [, x, y, w, h, color] of fillOps) {
        assert.equal(h, 3)
        for (let px = x; px < x + w; px += 3) {
          cells.set(`${(px - 10) / 3},${(y - 20) / 3}`, color)
        }
      }
      return { fillCount: fillOps.length, cells }
    }

    const normal = renderCoverage(false)
    assert.equal(normal.fillCount, 3)
    assert.equal(normal.cells.get('0,0'), '#ff8f28')
    assert.equal(normal.cells.get('1,0'), '#ff8f28')
    assert.equal(normal.cells.get('3,0'), '#24140d')
    assert.equal(normal.cells.get('4,0'), '#24140d')
    assert.equal(normal.cells.get('1,1'), '#ff8f28')
    assert.equal(normal.cells.get('2,1'), '#ff8f28')
    assert.equal(normal.cells.get('3,1'), '#ff8f28')

    const mirrored = renderCoverage(true)
    assert.equal(mirrored.fillCount, 3)
    assert.equal(mirrored.cells.get('0,0'), '#24140d')
    assert.equal(mirrored.cells.get('1,0'), '#24140d')
    assert.equal(mirrored.cells.get('3,0'), '#ff8f28')
    assert.equal(mirrored.cells.get('4,0'), '#ff8f28')
    assert.equal(mirrored.cells.get('1,1'), '#ff8f28')
    assert.equal(mirrored.cells.get('2,1'), '#ff8f28')
    assert.equal(mirrored.cells.get('3,1'), '#ff8f28')
  })

  it('keeps owl full-flight pixel bounds clear of multi-engine tabs, search rail, info board, navigation and battery across 960x480, 1280x720 and 1440x900 on both sides', () => {
    const viewports = [
      { label: '960x480', width: 960, height: 480, unit: 2 },
      { label: '1280x720', width: 1280, height: 720, unit: 3 },
      { label: '1440x900', width: 1440, height: 900, unit: 3 }
    ]

    const measureSpriteOpaqueBox = (frame) => {
      const rows = owlFrames.OWL_SPRITES[frame.tier][frame.pose]
      const cols = rows[0].length
      const ps = frame.pixelSize
      const ox = Math.round(frame.x - (cols * ps) * 0.5)
      const oy = Math.round(frame.y - (rows.length * ps) * 0.5)
      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      for (let r = 0; r < rows.length; r++) {
        const line = rows[r]
        for (let c = 0; c < cols; c++) {
          if (line[c] === '.' || line[c] === ' ') continue
          const drawCol = frame.flipX ? cols - 1 - c : c
          const px = ox + drawCol * ps
          const py = oy + r * ps
          if (px < minX) minX = px
          if (px + ps > maxX) maxX = px + ps
          if (py < minY) minY = py
          if (py + ps > maxY) maxY = py + ps
        }
      }
      return { left: minX, right: maxX, top: minY, bottom: maxY }
    }

    const overlapsRect = (a, b) => {
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    }

    for (const vp of viewports) {
      const searchLeft = vp.width * 0.25
      const searchRight = vp.width * 0.75
      const searchTop = vp.height * 0.29
      const navLeft = (vp.width - 700) * 0.5
      // 覆盖 1 / 3 / 12 引擎（多引擎横铺满整个搜索框顶沿）与所有前景实体区域
      const obstacles = [
        { name: 'search-rail', left: searchLeft, right: searchRight, top: searchTop, bottom: searchTop + 62 },
        { name: 'engine-tabs-multi', left: searchLeft + 15, right: searchRight - 15, top: searchTop - 49, bottom: searchTop },
        { name: 'info-board', left: vp.width - 230, right: vp.width, top: 30, bottom: 159 },
        { name: 'info-board-actions', left: vp.width - 150, right: vp.width - 10, top: 169, bottom: 209 },
        { name: 'navigation', left: navLeft, right: navLeft + 700, top: vp.height - 95, bottom: vp.height - 10 },
        { name: 'battery', left: vp.width - 40, right: vp.width - 20, top: vp.height - 140, bottom: vp.height - 20 }
      ]

      for (const side of ['left', 'right']) {
        const poses = new Set()
        const tiers = new Set()
        for (let t = 30; t < owlMod.OWL_DURATION_MS; t += 30) {
          const frame = owlMod.computeOwlFrame(t, vp, side)
          if (!frame.visible) continue
          poses.add(frame.pose)
          tiers.add(frame.tier)
          const box = measureSpriteOpaqueBox(frame)
          for (const obs of obstacles) {
            assert.equal(
              overlapsRect(box, obs),
              false,
              `${vp.label} ${side} owl @ ${t}ms (${JSON.stringify(box)}) overlaps ${obs.name} (${JSON.stringify(obs)})`
            )
          }
        }
        assert.ok(poses.has('wingsUp') && poses.has('wingsDown') && poses.has('glide'), `${vp.label} ${side} owl must keep flap+glide rhythm`)
        assert.ok(tiers.has('near') && tiers.has('mid') && tiers.has('far'), `${vp.label} ${side} owl must keep near->mid->far scaling`)
      }
    }
  })
})

describe('production integration hygiene and boundary guards', () => {
  it('keeps App.vue thin, preserves Landscape and Navigation layers, and avoids debug globals or new media queries', () => {
    const appVue = readFileSync(path.join(ROOT_DIR, 'src/App.vue'), 'utf8')
    const landscapeVue = readFileSync(path.join(ROOT_DIR, 'src/components/Landscape/index.vue'), 'utf8')
    const searchInputVue = readFileSync(path.join(ROOT_DIR, 'src/components/SearchInput/index.vue'), 'utf8')
    const navigationVue = readFileSync(path.join(ROOT_DIR, 'src/components/Navigation/index.vue'), 'utf8')
    const hookTs = readFileSync(path.join(ROOT_DIR, 'src/hooks/useValleyEncounters.ts'), 'utf8')

    // 确认复用既有闲置控制器，未在奇遇模块中另起闲置计时器，且使用独立跨页锁并移除冗余冷却订阅
    assert.equal(hookTs.includes('createIdleMotionController'), false)
    assert.equal(hookTs.includes('createEncounterCooldownLock'), true)
    assert.equal(hookTs.includes('onStorageChange'), false)
    assert.equal(hookTs.includes("cancelSlots = source === 'manual' ? (['double-rainbow'] as const) : undefined"), true)
    assert.equal(appVue.includes('useValleyEncounters'), true)

    // 确认无生产调试全局变量、键盘 1/2 预览开关、极光/飞碟残留、以及未新增媒体查询
    for (const src of [appVue, landscapeVue, searchInputVue, navigationVue, hookTs]) {
      assert.equal(src.includes('__VALLEY_'), false)
      assert.equal(src.includes('@media'), false)
      assert.equal(/aurora/i.test(src), false)
    }

    // 确认天象画布位于日月与云海之间、山谷前景画布位于山脊之后、物品栏前后双层画布分层清晰且全部按需 v-if 渲染
    const skyIdx = landscapeVue.indexOf('encounter-sky-canvas')
    const banksIdx = landscapeVue.indexOf('class="banks"')
    const ridgeIdx = landscapeVue.indexOf('class="ridge"')
    const valleyIdx = landscapeVue.indexOf('encounter-valley-canvas')
    assert.ok(skyIdx !== -1 && skyIdx < banksIdx)
    assert.ok(valleyIdx !== -1 && valleyIdx > ridgeIdx)
    assert.equal(landscapeVue.includes('v-if="needSkyCanvas"'), true)
    assert.equal(landscapeVue.includes('v-if="needValleyCanvas"'), true)
    assert.equal(searchInputVue.includes('v-if="props.needSpriteCanvas"'), true)

    const navBackIdx = navigationVue.indexOf('encounter-nav-back-canvas')
    const navBgIdx = navigationVue.indexOf('class="Navigation-bg"')
    const navFrontIdx = navigationVue.indexOf('encounter-nav-front-canvas')
    const navListIdx = navigationVue.indexOf('<ul ')
    assert.ok(navBackIdx !== -1 && navBackIdx < navBgIdx)
    assert.ok(navFrontIdx !== -1 && navBgIdx < navFrontIdx && navFrontIdx < navListIdx)
    assert.equal(navigationVue.includes('v-if="props.needEncounterCanvas"'), true)

    // 确认 goldenChick 不再直接依赖 squirrel，且 policy 收口为唯一资格真源
    const goldenChickTs = readFileSync(path.join(ROOT_DIR, 'src/libs/encounters/effects/goldenChick.ts'), 'utf8')
    const squirrelTs = readFileSync(path.join(ROOT_DIR, 'src/libs/encounters/effects/squirrel.ts'), 'utf8')
    const policyTs = readFileSync(path.join(ROOT_DIR, 'src/libs/encounters/policy.ts'), 'utf8')
    assert.equal(goldenChickTs.includes('./squirrel'), false)
    assert.equal(goldenChickTs.includes('ENCOUNTER_NAV_TOP_SURFACE_Y'), true)
    assert.equal(squirrelTs.includes('ENCOUNTER_NAV_TOP_SURFACE_Y'), true)
    assert.equal(policyTs.includes('evaluateEncounterEligibility'), true)
  })
})

describe('double rainbow offscreen cache, shimmer throttling, adaptive frame interval and buffer release', () => {
  it('caches a low-resolution rainbow grid offscreen, throttles steady shimmer updates, and releases buffers on destroy', () => {
    const createdCanvases = []
    let putImageDataCalls = 0

    const mockDocument = {
      createElement(tag) {
        assert.equal(tag, 'canvas')
        const canvas = {
          width: 0,
          height: 0,
          getContext(kind) {
            if (kind !== '2d') return null
            return {
              createImageData(w, h) {
                return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
              },
              putImageData(imageData) {
                putImageDataCalls += 1
                canvas.lastImageData = imageData
              }
            }
          }
        }
        createdCanvases.push(canvas)
        return canvas
      }
    }

    const load = createTsLoader({ document: mockDocument })
    const { createDoubleRainbowEffect } = load('libs/encounters/effects/doubleRainbow.ts')
    const effect = createDoubleRainbowEffect()

    const skyDrawImages = []
    const skyFillRects = []
    const skyCtx = {
      globalAlpha: 1,
      fillStyle: '',
      imageSmoothingEnabled: true,
      drawImage(img, x, y, w, h) {
        skyDrawImages.push({ img, x, y, w, h })
      },
      fillRect(x, y, w, h) {
        skyFillRects.push([x, y, w, h])
      }
    }
    const valleyFillRects = []
    const valleyCtx = {
      globalAlpha: 1,
      fillStyle: '',
      fillRect(x, y, w, h) {
        valleyFillRects.push([x, y, w, h, this.fillStyle, this.globalAlpha])
      }
    }

    const size = {
      width: 1440,
      height: 900,
      dpr: 1,
      unit: 3,
      searchWidth: 720,
      searchHeight: 62,
      searchPadX: 72,
      searchPadTop: 160,
      searchPadBottom: 40,
      navWidth: 700,
      navHeight: 85,
      navPadX: 64,
      navPadTop: 96,
      navPadBottom: 24
    }
    const anchors = { search: null, navigation: null, sun: null, moon: null }
    const countVisiblePixels = (data) => {
      let count = 0
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) count += 1
      }
      return count
    }
    const sumAlpha = (data) => {
      let total = 0
      for (let i = 3; i < data.length; i += 4) {
        total += data[i]
      }
      return total
    }

    // 首次渲染（渐显起点）：创建低分辨率网格缓存（480x241）并通过单次 drawImage 放大绘制，sky 无逐格 fillRect
    effect.render({ contexts: { sky: skyCtx, valley: valleyCtx, searchBack: null, searchFront: null, navBack: null, navFront: null }, size, anchors, timeMs: 0 })
    assert.equal(createdCanvases.length, 1)
    assert.equal(createdCanvases[0].width, 480)
    assert.equal(createdCanvases[0].height, 241)
    assert.equal(skyFillRects.length, 0)
    assert.equal(skyDrawImages.length, 1)
    assert.equal(skyDrawImages[0].w, 480 * 3)
    assert.equal(skyDrawImages[0].h, 241 * 3)
    assert.equal(putImageDataCalls, 1)
    const initialVisible = countVisiblePixels(createdCanvases[0].lastImageData.data)
    const initialAlphaSum = sumAlpha(createdCanvases[0].lastImageData.data)
    assert.ok(initialVisible > 0)
    assert.ok(valleyFillRects.length > 0)

    // 渐显完成后可见像素数与整体不透明度应明显增长，且包含主虹外红与副虹外紫像素
    effect.render({ contexts: { sky: skyCtx, valley: valleyCtx, searchBack: null, searchFront: null, navBack: null, navFront: null }, size, anchors, timeMs: 3200 })
    assert.equal(putImageDataCalls, 2)
    const revealedData = createdCanvases[0].lastImageData.data
    const revealedVisible = countVisiblePixels(revealedData)
    const revealedAlphaSum = sumAlpha(revealedData)
    assert.ok(revealedVisible > initialVisible)
    assert.ok(revealedAlphaSum > initialAlphaSum * 1.4)
    let hasPrimaryRed = false
    let hasSecondaryViolet = false
    for (let i = 0; i < revealedData.length; i += 4) {
      if (revealedData[i + 3] === 0) continue
      if (revealedData[i] === 0xff && revealedData[i + 1] === 0x66 && revealedData[i + 2] === 0x66) hasPrimaryRed = true
      if (revealedData[i] === 0xa4 && revealedData[i + 1] === 0x76 && revealedData[i + 2] === 0xff) hasSecondaryViolet = true
    }
    assert.equal(hasPrimaryRed, true)
    assert.equal(hasSecondaryViolet, true)

    // 稳态微光节流：短间隔（+80ms）复用离屏缓冲不重复 putImageData，达到节流周期（+200ms）后再更新一次
    const snapshotBefore = Uint8ClampedArray.from(revealedData)
    effect.render({ contexts: { sky: skyCtx, valley: valleyCtx, searchBack: null, searchFront: null, navBack: null, navFront: null }, size, anchors, timeMs: 3280 })
    assert.equal(putImageDataCalls, 2)
    assert.equal(skyDrawImages.length, 3)

    effect.render({ contexts: { sky: skyCtx, valley: valleyCtx, searchBack: null, searchFront: null, navBack: null, navFront: null }, size, anchors, timeMs: 3420 })
    assert.equal(putImageDataCalls, 3)
    let alphaChanged = false
    for (let i = 3; i < revealedData.length; i += 4) {
      if (revealedData[i] !== snapshotBefore[i]) {
        alphaChanged = true
        break
      }
    }
    assert.equal(alphaChanged, true)

    // 销毁时立刻归零离屏画布尺寸以释放显存/位图缓冲
    effect.destroy()
    assert.equal(createdCanvases[0].width, 0)
    assert.equal(createdCanvases[0].height, 0)
  })

  it('throttles scheduler cadence for double-rainbow alone and restores 30fps immediately when a foreground effect joins', () => {
    const load = createTsLoader()
    const { createEncounterScheduler, ENCOUNTER_FRAME_INTERVAL_MS } = load('libs/encounters/scheduler.ts')
    const { createDoubleRainbowEffect } = load('libs/encounters/effects/doubleRainbow.ts')

    let now = 0
    let rafSeq = 0
    const rafQueue = new Map()
    const scheduler = createEncounterScheduler({
      getViewportSize: () => ({ width: 1280, height: 720 }),
      getAnchors: () => ({ search: null, navigation: null, sun: null, moon: null }),
      requestFrame: (cb) => {
        const id = ++rafSeq
        rafQueue.set(id, cb)
        return id
      },
      cancelFrame: (id) => rafQueue.delete(id),
      now: () => now
    })

    const step = (ms) => {
      now += ms
      const batch = Array.from(rafQueue.values())
      rafQueue.clear()
      for (const cb of batch) cb(now)
    }

    const rainbow = createDoubleRainbowEffect()
    let rainbowRenders = 0
    let lastRainbowTime = 0
    const wrappedRainbow = {
      layers: rainbow.layers,
      getFrameIntervalMs: rainbow.getFrameIntervalMs,
      resize: rainbow.resize,
      destroy: rainbow.destroy,
      render: (ctx) => {
        rainbowRenders += 1
        lastRainbowTime = ctx.timeMs
        return rainbow.render(ctx)
      }
    }

    scheduler.trigger('double-rainbow', wrappedRainbow)
    scheduler.attachCanvas('sky', createMockCanvas())
    scheduler.attachCanvas('valley', createMockCanvas())

    // 推进到稳态阶段（> 3000ms）
    for (let i = 0; i < 65; i++) {
      step(50)
    }
    assert.ok(lastRainbowTime >= 3000)

    // 稳态下以 16ms 刷新率推进 500ms：应按 100ms（10fps）而非 30fps 渲染，同时时间线保持 1:1 准确推进
    const rendersBeforeSteady = rainbowRenders
    const timeBeforeSteady = lastRainbowTime
    for (let i = 0; i < 30; i++) {
      step(16.7)
    }
    const steadyRenders = rainbowRenders - rendersBeforeSteady
    assert.ok(steadyRenders >= 4 && steadyRenders <= 6, `expected ~5 steady renders in 500ms, got ${steadyRenders}`)
    assert.ok(lastRainbowTime - timeBeforeSteady >= 400, 'timeline should stay accurate at 100ms cadence')

    // 并发触发 30fps 彩蛋时，调度器立即切回 30fps，结束后自动回到低频稳态
    let burstRenders = 0
    scheduler.trigger('sun-burst', {
      layers: ['sky'],
      render: ({ timeMs }) => {
        burstRenders += 1
        return { settled: timeMs >= 160 }
      }
    })
    const burstStart = burstRenders
    for (let i = 0; i < 10; i++) {
      step(Math.ceil(ENCOUNTER_FRAME_INTERVAL_MS))
    }
    assert.ok(burstRenders - burstStart >= 4, `expected 30fps burst renders, got ${burstRenders - burstStart}`)
    assert.equal(scheduler.isActive('sun-burst'), false)
    assert.equal(scheduler.isActive('double-rainbow'), true)

    scheduler.destroy()
  })
})
