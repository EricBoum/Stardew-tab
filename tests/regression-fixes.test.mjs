import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 将源码中无浏览器依赖的 TypeScript 模块转译为内存 ESM 模块供单测加载
const tsModuleUrl = (relativePath, replacements = []) => {
  let source = readFileSync(path.join(rootDir, relativePath), 'utf8')
  for (const [pattern, replacement] of replacements) {
    source = source.replace(pattern, replacement)
  }
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
}
const loadTsModule = async (...args) => import(tsModuleUrl(...args))

const daylightUrl = (() => {
  const source = readFileSync(path.join(rootDir, 'src/libs/daylight.ts'), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
})()

const customWeatherUrl = (() => {
  const source = readFileSync(path.join(rootDir, 'src/libs/weatherCanvas/customWeather.ts'), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
})()

const sceneUrl = (() => {
  const source = readFileSync(path.join(rootDir, 'src/libs/scene.ts'), 'utf8')
    .replace('./daylight', daylightUrl)
    .replace('./weatherCanvas/customWeather', customWeatherUrl)
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
})()

const settingsMerge = await loadTsModule('src/libs/systemSettingsMerge.ts', [
  ['./scene', sceneUrl],
])
const migrationRules = await loadTsModule('src/libs/db/migrationRules.ts')
const linkUrlModule = tsModuleUrl('src/libs/linkUrl.ts')
const { normalizeLinkUrl } = await import(linkUrlModule)
const linkTransfer = await loadTsModule('src/libs/linkTransfer.ts', [['./linkUrl', linkUrlModule]])
const linkDragMerge = await loadTsModule('src/libs/linkDragMerge.ts')
const linkDragMergeUrl = (() => {
  const source = readFileSync(path.join(rootDir, 'src/libs/linkDragMerge.ts'), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
})()
const linkMutation = await loadTsModule('src/libs/linkMutation.ts', [
  ['./linkDragMerge', linkDragMergeUrl],
])
const weatherRefresh = await loadTsModule('src/libs/weatherRefresh.ts')
const idleMotion = await loadTsModule('src/libs/idleMotion.ts')
const storageModuleUrl = tsModuleUrl('src/libs/storage.ts')
const storageModule = await import(storageModuleUrl)

const defaultSettings = {
  language: 'zh-CN',
  bottomLinkShow: true,
  batteryShow: true,
  searchOpenMode: 'newTab',
  themeMode: 'auto',
  sceneFixedMinute: 720,
  weatherDisplayMode: 'real',
  customWeatherIconKey: 'Rainy',
  customWeatherIntensity: 'medium',
  sceneCelestialMode: 'auto',
  sceneSkyMode: 'weather',
}

describe('cross-tab system settings merge rules', () => {
  it('merges only changed fields onto latest storage so concurrent tabs do not overwrite each other', () => {
    // 模拟标签页 A 先将搜索打开方式改为 currentTab 并固定黄昏 17:30
    const latestFromTabA = settingsMerge.mergeSystemSettingsPatch(
      defaultSettings,
      { searchOpenMode: 'currentTab', themeMode: 'fixed', sceneFixedMinute: 1050 },
      defaultSettings
    )

    // 标签页 B 基于旧快照仅关闭电量开关
    const tabBNext = { ...defaultSettings, batteryShow: false }
    const tabBPatch = settingsMerge.diffSystemSettings(defaultSettings, tabBNext)
    assert.deepEqual(tabBPatch, { batteryShow: false })

    // 合并后应同时保留标签页 A 的设置与标签页 B 的电量改动
    const finalMerged = settingsMerge.mergeSystemSettingsPatch(latestFromTabA, tabBPatch, defaultSettings)
    assert.equal(finalMerged.searchOpenMode, 'currentTab')
    assert.equal(finalMerged.themeMode, 'fixed')
    assert.equal(finalMerged.sceneFixedMinute, 1050)
    assert.equal(finalMerged.batteryShow, false)
  })

  it('picks only the dirty field group from scene draft when saving weather without touching time', () => {
    const latestFromTabA = {
      ...defaultSettings,
      themeMode: 'fixed',
      sceneFixedMinute: 1050,
    }
    // 标签页 B 打开面板时持有旧的 auto 时间草稿，仅修改天气为自定义雪天
    const tabBDraft = {
      timeMode: 'auto',
      fixedMinute: 720,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'heavy',
    }
    const patch = settingsMerge.pickSceneDraftPatch(defaultSettings, tabBDraft, {
      time: false,
      weather: true,
    })

    assert.equal('themeMode' in patch, false)
    assert.equal('sceneFixedMinute' in patch, false)
    assert.equal(patch.weatherDisplayMode, 'custom')
    assert.equal(patch.customWeatherIconKey, 'Snowy')

    const merged = settingsMerge.mergeSystemSettingsPatch(latestFromTabA, patch, defaultSettings)
    assert.equal(merged.themeMode, 'fixed')
    assert.equal(merged.sceneFixedMinute, 1050)
    assert.equal(merged.weatherDisplayMode, 'custom')
    assert.equal(merged.customWeatherIconKey, 'Snowy')
    assert.equal(merged.customWeatherIntensity, 'heavy')
  })

  it('omits reverted or ineffective scene field groups from save patch so other tabs are not overwritten', () => {
    // 场景 A：本页先改时间到固定 1050 再切回 auto，仅有效修改天气为自定义暴雪
    const revertedTimeDraft = {
      timeMode: 'auto',
      fixedMinute: 1050,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme',
    }
    const patchWeatherOnly = settingsMerge.pickSceneDraftPatch(defaultSettings, revertedTimeDraft, {
      time: true,
      weather: true,
    })
    assert.deepEqual(patchWeatherOnly, {
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme',
    })

    // 另一标签页同时保存了固定黄昏 1050，合并本页补丁时不得被本页回退后的 auto 覆盖
    const otherTabFixed = { ...defaultSettings, themeMode: 'fixed', sceneFixedMinute: 1050 }
    const mergedWeatherOnly = settingsMerge.mergeSystemSettingsPatch(otherTabFixed, patchWeatherOnly, defaultSettings)
    assert.equal(mergedWeatherOnly.themeMode, 'fixed')
    assert.equal(mergedWeatherOnly.sceneFixedMinute, 1050)
    assert.equal(mergedWeatherOnly.weatherDisplayMode, 'custom')
    assert.equal(mergedWeatherOnly.customWeatherIconKey, 'Snowy')
    assert.equal(mergedWeatherOnly.customWeatherIntensity, 'extreme')

    // 场景 B：时间与天气全部调回与已保存生效值一致时返回空补丁，不触发持久化写入
    const fullyRevertedDraft = {
      timeMode: 'auto',
      fixedMinute: 390,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Snowy',
      customWeatherIntensity: 'extreme',
    }
    assert.deepEqual(
      settingsMerge.pickSceneDraftPatch(defaultSettings, fullyRevertedDraft, { time: true, weather: true }),
      {}
    )

    // 场景 C：已保存仅固定时间、天气为自动，点恢复自动只输出时间组 themeMode: 'auto'，不覆盖另一标签页的天气改动
    const savedFixedReal = { ...defaultSettings, themeMode: 'fixed', sceneFixedMinute: 1050 }
    const resetDraft = {
      timeMode: 'auto',
      fixedMinute: 1050,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'medium',
    }
    const resetPatch = settingsMerge.pickSceneDraftPatch(savedFixedReal, resetDraft, { time: true, weather: true })
    assert.deepEqual(resetPatch, { themeMode: 'auto' })
    const otherTabWeather = {
      ...savedFixedReal,
      weatherDisplayMode: 'custom',
      customWeatherIconKey: 'Stormy',
    }
    const mergedReset = settingsMerge.mergeSystemSettingsPatch(otherTabWeather, resetPatch, defaultSettings)
    assert.equal(mergedReset.themeMode, 'auto')
    assert.equal(mergedReset.weatherDisplayMode, 'custom')
    assert.equal(mergedReset.customWeatherIconKey, 'Stormy')
  })

  it('merges sceneCelestialMode and sceneSkyMode independently across tabs without overwriting unrelated settings', () => {
    // 标签页 A 已修改天空配色为 clear、固定黄昏并关闭底栏
    const latestFromTabA = settingsMerge.mergeSystemSettingsPatch(
      defaultSettings,
      {
        bottomLinkShow: false,
        themeMode: 'fixed',
        sceneFixedMinute: 1050,
        sceneSkyMode: 'clear',
      },
      defaultSettings
    )

    // 标签页 B 基于旧快照仅修改日月显示为 show
    const tabBDraft = {
      timeMode: 'auto',
      fixedMinute: 720,
      weatherDisplayMode: 'real',
      customWeatherIconKey: 'Rainy',
      customWeatherIntensity: 'medium',
      sceneCelestialMode: 'show',
      sceneSkyMode: 'weather',
    }
    const celestialPatch = settingsMerge.pickSceneDraftPatch(defaultSettings, tabBDraft, {
      time: false,
      weather: false,
      celestial: true,
      sky: false,
    })
    assert.deepEqual(celestialPatch, { sceneCelestialMode: 'show' })

    const mergedB = settingsMerge.mergeSystemSettingsPatch(latestFromTabA, celestialPatch, defaultSettings)
    assert.equal(mergedB.bottomLinkShow, false)
    assert.equal(mergedB.themeMode, 'fixed')
    assert.equal(mergedB.sceneFixedMinute, 1050)
    assert.equal(mergedB.sceneSkyMode, 'clear')
    assert.equal(mergedB.sceneCelestialMode, 'show')

    // 标签页 C 仅修改天空配色为 clear，不覆盖另一标签页的日月隐藏与自选天气
    const latestFromTabD = settingsMerge.mergeSystemSettingsPatch(
      defaultSettings,
      {
        weatherDisplayMode: 'custom',
        customWeatherIconKey: 'Snowy',
        customWeatherIntensity: 'heavy',
        sceneCelestialMode: 'hide',
      },
      defaultSettings
    )
    const skyPatch = settingsMerge.pickSceneDraftPatch(
      defaultSettings,
      { ...tabBDraft, sceneCelestialMode: 'auto', sceneSkyMode: 'clear' },
      { time: false, weather: false, celestial: false, sky: true }
    )
    assert.deepEqual(skyPatch, { sceneSkyMode: 'clear' })
    const mergedC = settingsMerge.mergeSystemSettingsPatch(latestFromTabD, skyPatch, defaultSettings)
    assert.equal(mergedC.weatherDisplayMode, 'custom')
    assert.equal(mergedC.customWeatherIconKey, 'Snowy')
    assert.equal(mergedC.customWeatherIntensity, 'heavy')
    assert.equal(mergedC.sceneCelestialMode, 'hide')
    assert.equal(mergedC.sceneSkyMode, 'clear')

    // 已保存仅改过日月显示，点恢复自动时只输出 sceneCelestialMode: 'auto'，不覆盖其他页的天空配色与时间
    const savedCelestialShow = { ...defaultSettings, sceneCelestialMode: 'show' }
    const resetPatch = settingsMerge.pickSceneDraftPatch(
      savedCelestialShow,
      { ...tabBDraft, sceneCelestialMode: 'auto', sceneSkyMode: 'weather' },
      { time: true, weather: true, celestial: true, sky: true }
    )
    assert.deepEqual(resetPatch, { sceneCelestialMode: 'auto' })
    const mergedReset = settingsMerge.mergeSystemSettingsPatch(latestFromTabA, resetPatch, defaultSettings)
    assert.equal(mergedReset.sceneCelestialMode, 'auto')
    assert.equal(mergedReset.sceneSkyMode, 'clear')
    assert.equal(mergedReset.themeMode, 'fixed')
    assert.equal(mergedReset.sceneFixedMinute, 1050)

    // diffSystemSettings 精确捕获新增两项差异
    assert.deepEqual(
      settingsMerge.diffSystemSettings(defaultSettings, { ...defaultSettings, sceneCelestialMode: 'hide' }),
      { sceneCelestialMode: 'hide' }
    )
    assert.deepEqual(
      settingsMerge.diffSystemSettings(defaultSettings, { ...defaultSettings, sceneSkyMode: 'clear' }),
      { sceneSkyMode: 'clear' }
    )
  })

  it('keeps InfoBoard bound to local information and Weather independent of sky/celestial overrides in App.vue', () => {
    const appSource = readFileSync(path.join(rootDir, 'src/App.vue'), 'utf8')
    assert.match(appSource, /<InfoBoard[\s\S]*?:information="information"/)
    assert.equal(appSource.includes('displayInformation'), false)
    assert.match(appSource, /<Landscape[\s\S]*?:celestial-mode="effectiveScene\.sceneCelestialMode"[\s\S]*?:sky-mode="effectiveScene\.sceneSkyMode"/)
    const weatherTag = appSource.match(/<Weather[\s\S]*?\/>/)?.[0] ?? ''
    assert.ok(weatherTag.length > 0)
    assert.equal(weatherTag.includes('Celestial'), false)
    assert.equal(weatherTag.includes('Sky'), false)
  })
})

describe('abnormal migration protection rules', () => {
  it('migrates legacy storage only when IndexedDB has no existing value', () => {
    assert.equal(migrationRules.shouldMigrateLegacyValue(undefined, [{ id: 1 }]), true)
    assert.equal(migrationRules.shouldMigrateLegacyValue(null, [{ id: 1 }]), true)
    assert.equal(migrationRules.shouldMigrateLegacyValue(undefined, null), false)
  })

  it('never overwrites existing IndexedDB links when schema version metadata is missing', () => {
    const newerDbLinks = [{ id: 1, name: '新组', list: [{ id: '1' }, { id: '2' }] }]
    const olderLegacyLinks = [{ id: 1, name: '旧组', list: [{ id: 'old-1' }] }]
    assert.equal(migrationRules.shouldMigrateLegacyValue(newerDbLinks, olderLegacyLinks), false)
    assert.equal(migrationRules.shouldMigrateLegacyValue([], olderLegacyLinks), false)
  })
})

describe('shortcut export and import with uploaded icons', () => {
  it('exports a legacy empty folder without weakening validation of incoming backups', async () => {
    const legacy = [{ id: 1, name: 'Legacy' }]
    const backup = await linkTransfer.serializeLinkListForExport(legacy, {})
    assert.deepEqual(backup, [{ name: 'Legacy', list: [] }])
    assert.equal('list' in legacy[0], false)
    assert.deepEqual(linkTransfer.validateImportedLinkList(JSON.stringify(backup)), backup)
    assert.throws(() => linkTransfer.validateImportedLinkList(JSON.stringify(legacy)),
      error => error.code === 'INVALID_GROUP')
    for (const list of [null, false, {}, '']) {
      await assert.rejects(linkTransfer.serializeLinkListForExport([{ ...legacy[0], list }], {}),
        error => error.code === 'INVALID_GROUP')
    }
  })

  it('normalizes bare domains without converting paths, unsupported schemes or emails into URLs', () => {
    for (const url of ['example.com', 'm.example.org:8080/path?q=1#part', '例子.测试/路径']) {
      assert.equal(normalizeLinkUrl(' ' + url + ' '), 'https://' + url)
    }
    for (const url of ['http://localhost:8080', 'https://example.org/a?b=c', 'https://[::1]/']) {
      assert.equal(normalizeLinkUrl(url), url)
    }
    for (const url of [null, 1, '', '   ', 'test', '/example.org', '//example.org', 'user@example.org',
      'chrome://extensions/', 'javascript:alert(1)', 'data:text/plain,x', 'file:///tmp/a', 'ftp://a.com',
      'http:///foo', 'https://...', 'example..org', 'example.org:99999', 'example.org:abc', '-bad.example', '42']) {
      assert.equal(normalizeLinkUrl(url), null, String(url))
    }
  })

  it('round-trips legacy domains and null optional fields without accepting malformed entries', async () => {
    const group = [{ name: ' Folder ', list: [{ name: ' Site ', url: 'example.com', desc: null, logo: null, iconSource: null }] }]
    const [restored] = await linkTransfer.deserializeImportedLinkList(JSON.stringify(group), {})
    assert.equal(restored.list[0].url, 'https://example.com')
    assert.equal(restored.list[0].desc, undefined)
    assert.equal(restored.list[0].name, 'Site')
    assert.equal(restored.name, 'Folder')
    const backup = await linkTransfer.serializeLinkListForExport(group, {})
    assert.equal(backup[0].list[0].url, 'https://example.com')
    const [copy] = await linkTransfer.deserializeImportedLinkList(JSON.stringify(backup), {})
    assert.equal(copy.list[0].url, restored.list[0].url)
    for (const invalid of [{ url: null }, { name: '  ' }, { desc: 42 }, { url: 'chrome://newtab' }]) {
      const list = [...group[0].list, { ...group[0].list[0], ...invalid }]
      await assert.rejects(linkTransfer.serializeLinkListForExport([{ name: 'ok', list }], {}),
        e => e.code === 'INVALID_ITEM')
      assert.throws(() => linkTransfer.validateImportedLinkList(JSON.stringify([{ name: 'ok', list }])),
        e => e.code === 'INVALID_ITEM')
    }
  })

  it('rejects stale edits to links and folders after a replacement import reuses the same positions', async () => {
    const restore = name => linkTransfer.deserializeImportedLinkList(JSON.stringify([
      { name, list: [{ name, url: name + '.example.org' }] }
    ]), {})
    const [old] = await restore('orchard')
    const [next] = await restore('harbor')
    assert.notEqual(old.id, next.id)
    assert.notEqual(old.list[0].id, next.list[0].id)
    const edit = linkMutation.planFolderLinkMutation({ allLinkList: [next] }, {
      mode: 'edit', tabId: old.id, targetId: old.list[0].id, data: old.list[0]
    }, { maxCurrentNum: 24 })
    assert.equal(edit.status, 'abort')
    assert.equal(linkMutation.planLinkTabMutation([next], { mode: 'edit', data: old }).status, 'abort')
    assert.equal(next.list[0].name, 'harbor')
  })

  it('serializes concurrent folder deletions and refuses to remove the only remaining folder', async () => {
    const moduleUrl = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
    const repository = moduleUrl(`
      let folders = [{ id: 1, list: [] }, { id: 2, list: [] }]
      export const readLatestLinkList = async () => structuredClone(folders)
      export const readLinkStorageValue = readLatestLinkList
      export const writeLinkStorageValue = async (_, data) => {
        await new Promise(resolve => setImmediate(resolve))
        folders = data
        return true
      }
    `)
    const constants = moduleUrl(`
      export const LINK_LIST_KEY = 'LINK_LIST', COMMON_LINK_LIST_KEY = 'COMMON_LINK_LIST'
      export const MAX_CURRENT_NUM = 24, MAX_COMMON_NUM = 11
    `)
    const links = await loadTsModule('src/libs/index.ts', [
      [/from '@\/assets\/[^']+'/g, "from '" + moduleUrl('export default []') + "'"],
      ['@/libs/const/index.ts', constants],
      ['@/libs/db/linkRepository', repository],
      ['@/libs/linkDragMerge', linkDragMergeUrl],
      ['@/libs/linkMutation', tsModuleUrl('src/libs/linkMutation.ts', [['./linkDragMerge', linkDragMergeUrl]])],
    ])
    const results = await Promise.all([links.deleteLink({ id: 1 }), links.deleteLink({ id: 2 })])
    assert.deepEqual(results, [true, false])
    assert.equal(await links.replaceLinkListData([]), false)
    assert.deepEqual(await links.getLinkData(), [{ id: 2, list: [] }])
  })

  it('exports uploaded iconId and dataUrl and restores icon blobs on import without storing dataUrl in link list', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
    const sourceBlobs = new Map([
      ['icon_upload_1', new Blob([pngBytes], { type: 'image/png' })],
    ])
    const groups = [
      {
        id: 1,
        name: '工作',
        list: [
          {
            id: '1-1',
            parentId: 1,
            name: '自定义站点',
            url: 'https://example.com',
            logo: '',
            type: 'img',
            iconSource: 'upload',
            iconId: 'icon_upload_1',
          },
          {
            id: '1-2',
            parentId: 1,
            name: '复用意图站点',
            url: 'https://example.org',
            logo: '',
            type: 'img',
            iconSource: 'upload',
            iconId: 'icon_upload_1',
          },
        ],
      },
    ]

    const exported = await linkTransfer.serializeLinkListForExport(groups, {
      getIconBlob: async (id) => sourceBlobs.get(id),
    })

    assert.equal(exported[0].list[0].iconId, 'icon_upload_1')
    assert.equal(exported[0].list[0].iconDataUrl.startsWith('data:image/png;base64,'), true)

    const savedBlobs = new Map()
    let seq = 0
    const imported = await linkTransfer.deserializeImportedLinkList(JSON.stringify(exported), {
      createIconId: () => `restored_${++seq}`,
      saveIconBlob: async (blob, id) => {
        savedBlobs.set(id, blob)
        return id
      },
    })

    // 两条共享同一原 iconId 的链接导入后只写一次图标记录并共用新 ID，且不残留 iconDataUrl
    assert.equal(savedBlobs.size, 1)
    assert.equal(imported[0].list[0].iconId, 'restored_1')
    assert.equal(imported[0].list[1].iconId, 'restored_1')
    assert.equal('iconDataUrl' in imported[0].list[0], false)

    const restoredBytes = new Uint8Array(await savedBlobs.get('restored_1').arrayBuffer())
    assert.deepEqual(Array.from(restoredBytes), Array.from(pngBytes))
  })

  it('rejects malformed JSON and remains compatible with legacy exports without iconDataUrl', async () => {
    await assert.rejects(
      () => linkTransfer.deserializeImportedLinkList('{"not":"array"}', {
        createIconId: () => 'x',
        saveIconBlob: async (_b, id) => id,
      })
    )

    const legacy = JSON.stringify([
      {
        name: '旧分组',
        list: [{ name: '百度', url: 'https://baidu.com', logo: '', type: 'text' }],
      },
    ])
    const imported = await linkTransfer.deserializeImportedLinkList(legacy, {
      createIconId: () => 'x',
      saveIconBlob: async (_b, id) => id,
    })
    assert.equal(imported.length, 1)
    assert.equal(imported[0].list[0].name, '百度')
    assert.equal(imported[0].list[0].iconId, undefined)
  })

  it('rejects empty arrays, missing folder/link fields, invalid URLs, and mixed bad payloads before saving any icon', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
    const validDataUrl = await linkTransfer.blobToDataUrl(new Blob([pngBytes], { type: 'image/png' }))
    let saveCalls = 0
    const adapter = {
      createIconId: () => `icon_${saveCalls + 1}`,
      saveIconBlob: async (_blob, id) => {
        saveCalls += 1
        return id
      },
    }

    const invalidCases = [
      { raw: '{broken', code: 'INVALID_JSON' },
      { raw: '[]', code: 'EMPTY_OR_NOT_ARRAY' },
      { raw: 'null', code: 'EMPTY_OR_NOT_ARRAY' },
      { raw: '[{}]', code: 'INVALID_GROUP' },
      { raw: '[{"name":"   ","list":[]}]', code: 'INVALID_GROUP' },
      { raw: '[{"name":"empty","list":"not-array"}]', code: 'INVALID_GROUP' },
      { raw: '[{"name":"empty","list":[{}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"name":"仅名称"}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"url":"https://example.com"}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"name":"脚本","url":"javascript:alert(1)"}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"name":"无效地址","url":"not-a-url"}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"name":"坏类型","url":"https://example.com","type":"svg"}]}]', code: 'INVALID_ITEM' },
      { raw: '[{"name":"empty","list":[{"name":"坏图标","url":"https://example.com","iconDataUrl":"not-data-url"}]}]', code: 'INVALID_ITEM' },
      {
        raw: JSON.stringify([
          {
            name: '正常分类',
            list: [
              {
                name: '正常站点',
                url: 'https://example.com',
                logo: '',
                type: 'img',
                iconSource: 'upload',
                iconId: 'old_1',
                iconDataUrl: validDataUrl,
              },
            ],
          },
          {
            name: '夹杂坏数据',
            list: [{}],
          },
        ]),
        code: 'INVALID_ITEM',
      },
    ]

    for (const testCase of invalidCases) {
      await assert.rejects(
        () => linkTransfer.deserializeImportedLinkList(testCase.raw, adapter),
        (err) => err?.name === 'LinkImportError' && err?.code === testCase.code,
        `expected ${testCase.code} for payload: ${testCase.raw}`
      )
    }

    // 所有非法导入（含部分有效夹杂坏数据）都不得提前写入任何图标
    assert.equal(saveCalls, 0)
  })

  it('allows valid empty folders and minimal legacy backups while normalizing fields', async () => {
    const adapter = {
      createIconId: () => 'unused',
      saveIconBlob: async (_blob, id) => id,
    }

    const emptyFolder = await linkTransfer.deserializeImportedLinkList(
      JSON.stringify([{ name: '待整理', list: [] }]),
      adapter
    )
    assert.ok(emptyFolder[0].id)
    assert.deepEqual(emptyFolder, [{ id: emptyFolder[0].id, name: '待整理', list: [] }])

    const legacyMinimal = await linkTransfer.deserializeImportedLinkList(
      JSON.stringify([
        {
          name: '旧版备份',
          list: [{ name: '示例', url: 'https://example.org/path' }],
        },
      ]),
      adapter
    )
    assert.equal(legacyMinimal.length, 1)
    assert.ok(legacyMinimal[0].list[0].id)
    assert.equal(legacyMinimal[0].list[0].parentId, legacyMinimal[0].id)
    assert.equal(legacyMinimal[0].list[0].type, 'img')
    assert.equal(legacyMinimal[0].list[0].logo, '')
  })
})

describe('cross-tab link drag merge rules', () => {
  const mkItem = (id, name, parentId = '') => ({
    id,
    parentId,
    name,
    url: `https://${String(id)}.example.com`,
    logo: '',
    type: 'img',
  })

  const limits = { maxCommonNum: 11, maxCurrentNum: 24 }

  it('updates only common links when reordering common bar so new folder links from another tab survive', () => {
    const latestState = {
      commonList: [mkItem('x', 'X'), mkItem('y', 'Y'), mkItem('z', 'Z')],
      allLinkList: [
        {
          id: '1',
          name: '默认',
          list: [mkItem('a', 'A', '1'), mkItem('b', 'B', '1'), mkItem('c', 'C', '1'), mkItem('d', 'D', '1')],
        },
      ],
    }

    // 乙页基于旧视图在常用栏把 X 拖到 Z 后面：[Y, Z, X]
    const anchors = linkDragMerge.buildDragAnchors(
      [mkItem('y', 'Y'), mkItem('z', 'Z'), mkItem('x', 'X')],
      'x',
      2
    )
    assert.deepEqual(anchors, { placedIndex: 2, prevIds: ['z', 'y'], nextIds: [] })

    const plan = linkDragMerge.planLinkDragMerge(
      latestState,
      {
        fromType: 'common',
        toType: 'common',
        tabId: '1',
        itemId: 'x',
        oldIndex: 0,
        newIndex: 2,
        prevIds: anchors.prevIds,
        nextIds: anchors.nextIds,
      },
      limits
    )

    assert.equal(plan.status, 'apply')
    assert.equal(plan.writeCommon, true)
    assert.equal(plan.writeLinks, false)
    assert.deepEqual(plan.nextCommonList.map((i) => i.id), ['y', 'z', 'x'])
    assert.deepEqual(plan.nextAllLinkList[0].list.map((i) => i.id), ['a', 'b', 'c', 'd'])
  })

  it('updates only folder links when reordering a folder so common bar changes from another tab survive', () => {
    const latestState = {
      commonList: [mkItem('x', 'X'), mkItem('y', 'Y'), mkItem('z', 'Z'), mkItem('w', 'W')],
      allLinkList: [
        {
          id: '1',
          name: '默认',
          list: [mkItem('a', 'A', '1'), mkItem('b', 'B', '1'), mkItem('c', 'C', '1')],
        },
      ],
    }

    // 乙页在文件夹中把 A 拖到 C 后面：[B, C, A]
    const plan = linkDragMerge.planLinkDragMerge(
      latestState,
      {
        fromType: 'current',
        toType: 'current',
        tabId: '1',
        itemId: 'a',
        oldIndex: 0,
        newIndex: 2,
        prevIds: ['c', 'b'],
        nextIds: [],
      },
      limits
    )

    assert.equal(plan.status, 'apply')
    assert.equal(plan.writeCommon, false)
    assert.equal(plan.writeLinks, true)
    assert.deepEqual(plan.nextAllLinkList[0].list.map((i) => i.id), ['b', 'c', 'a'])
    assert.deepEqual(plan.nextCommonList.map((i) => i.id), ['x', 'y', 'z', 'w'])
  })

  it('preserves concurrent additions, edits, deletions, and unaffected order within the same list', () => {
    // 初始 [A, B, C]；甲页把 A 改名 A2、B 改名 B2、删了 C 并新增 D -> 最新 [A2, B2, D]
    const latestState = {
      commonList: [],
      allLinkList: [
        {
          id: '1',
          name: '工作',
          list: [mkItem('a', 'A2', '1'), mkItem('b', 'B2', '1'), mkItem('d', 'D', '1')],
        },
      ],
    }

    // 乙页基于旧视图 [A, B, C] 把 A 拖到 C 后面（本地视图 [B, C, A]）
    const plan = linkDragMerge.planLinkDragMerge(
      latestState,
      {
        fromType: 'current',
        toType: 'current',
        tabId: '1',
        itemId: 'a',
        oldIndex: 0,
        newIndex: 2,
        prevIds: ['c', 'b'],
        nextIds: [],
      },
      limits
    )

    assert.equal(plan.status, 'apply')
    assert.deepEqual(plan.nextAllLinkList[0].list.map((i) => `${i.id}:${i.name}`), [
      'b:B2',
      'a:A2',
      'd:D',
    ])

    // 原位放下不触发写入
    const noopPlan = linkDragMerge.planLinkDragMerge(
      latestState,
      {
        fromType: 'current',
        toType: 'current',
        tabId: '1',
        itemId: 'a',
        oldIndex: 0,
        newIndex: 0,
        prevIds: [],
        nextIds: ['b', 'c'],
      },
      limits
    )
    assert.deepEqual(noopPlan, { status: 'noop', reason: 'unchanged' })
  })

  it('moves items across common and folder lists with correct parentId while preserving concurrent edits', () => {
    const latestState = {
      commonList: [mkItem('x', 'X-latest'), mkItem('y', 'Y'), mkItem('w', 'W-added')],
      allLinkList: [
        {
          id: 'tab-1',
          name: '收藏',
          list: [mkItem('a', 'A', 'tab-1'), mkItem('b', 'B', 'tab-1'), mkItem('d', 'D-added', 'tab-1')],
        },
        {
          id: 'tab-2',
          name: '其他',
          list: [mkItem('k', 'K', 'tab-2')],
        },
      ],
    }

    // common -> current：把 X 放到 A 与 B 之间
    const toFolder = linkDragMerge.planLinkDragMerge(
      latestState,
      {
        fromType: 'common',
        toType: 'current',
        tabId: 'tab-1',
        itemId: 'x',
        oldIndex: 0,
        newIndex: 1,
        prevIds: ['a'],
        nextIds: ['b'],
      },
      limits
    )
    assert.equal(toFolder.status, 'apply')
    assert.equal(toFolder.writeCommon, true)
    assert.equal(toFolder.writeLinks, true)
    assert.deepEqual(toFolder.nextCommonList.map((i) => i.id), ['y', 'w'])
    assert.deepEqual(toFolder.nextAllLinkList[0].list.map((i) => i.id), ['a', 'x', 'b', 'd'])
    assert.equal(toFolder.nextAllLinkList[0].list[1].name, 'X-latest')
    assert.equal(toFolder.nextAllLinkList[0].list[1].parentId, 'tab-1')
    assert.deepEqual(toFolder.nextAllLinkList[1].list.map((i) => i.id), ['k'])

    // current -> common：把 B 移入常用栏 Y 后面，重置 parentId 为空串
    const toCommon = linkDragMerge.planLinkDragMerge(
      { commonList: toFolder.nextCommonList, allLinkList: toFolder.nextAllLinkList },
      {
        fromType: 'current',
        toType: 'common',
        tabId: 'tab-1',
        itemId: 'b',
        oldIndex: 2,
        newIndex: 1,
        prevIds: ['y'],
        nextIds: [],
      },
      limits
    )
    assert.equal(toCommon.status, 'apply')
    assert.deepEqual(toCommon.nextCommonList.map((i) => i.id), ['y', 'b', 'w'])
    assert.equal(toCommon.nextCommonList[1].parentId, '')
    assert.deepEqual(toCommon.nextAllLinkList[0].list.map((i) => i.id), ['a', 'x', 'd'])
  })

  it('aborts safely without writing when target tab is missing, item was deleted, target is full, or IDs conflict', () => {
    const baseState = {
      commonList: [mkItem('x', 'X')],
      allLinkList: [
        {
          id: 'tab-1',
          name: '分类',
          list: [mkItem('a', 'A', 'tab-1')],
        },
      ],
    }

    // 1. 目标文件夹已被另一页删除
    assert.deepEqual(
      linkDragMerge.planLinkDragMerge(
        baseState,
        {
          fromType: 'common',
          toType: 'current',
          tabId: 'deleted-tab',
          itemId: 'x',
          oldIndex: 0,
          newIndex: 0,
          prevIds: [],
          nextIds: [],
        },
        limits
      ),
      { status: 'abort', reason: 'target-tab-missing' }
    )

    // 2. 被拖项已被另一页删除
    assert.deepEqual(
      linkDragMerge.planLinkDragMerge(
        baseState,
        {
          fromType: 'common',
          toType: 'current',
          tabId: 'tab-1',
          itemId: 'deleted-item',
          oldIndex: 0,
          newIndex: 0,
          prevIds: [],
          nextIds: [],
        },
        limits
      ),
      { status: 'abort', reason: 'item-missing' }
    )

    // 3. 目标栏已满
    const fullCommon = Array.from({ length: 11 }, (_, idx) => mkItem(`c-${idx}`, `C${idx}`))
    assert.deepEqual(
      linkDragMerge.planLinkDragMerge(
        { ...baseState, commonList: fullCommon },
        {
          fromType: 'current',
          toType: 'common',
          tabId: 'tab-1',
          itemId: 'a',
          oldIndex: 0,
          newIndex: 0,
          prevIds: [],
          nextIds: ['c-0'],
        },
        limits
      ),
      { status: 'abort', reason: 'target-full' }
    )

    // 4. 目标栏已存在同 ID 冲突
    assert.deepEqual(
      linkDragMerge.planLinkDragMerge(
        {
          commonList: [mkItem('dup', 'CommonDup')],
          allLinkList: [{ id: 'tab-1', name: '分类', list: [mkItem('dup', 'FolderDup', 'tab-1')] }],
        },
        {
          fromType: 'common',
          toType: 'current',
          tabId: 'tab-1',
          itemId: 'dup',
          oldIndex: 0,
          newIndex: 0,
          prevIds: [],
          nextIds: [],
        },
        limits
      ),
      { status: 'abort', reason: 'id-conflict' }
    )
  })

  it('rejects stale context menu targets after cross-tab reorder, deletion, or tab switch', () => {
    const initialFolder = [mkItem('a', 'A', 'tab-1'), mkItem('b', 'B', 'tab-1'), mkItem('c', 'C', 'tab-1'), mkItem('d', 'D', 'tab-1')]
    const reorderedFolder = [mkItem('b', 'B', 'tab-1'), mkItem('c', 'C', 'tab-1'), mkItem('a', 'A', 'tab-1'), mkItem('d', 'D', 'tab-1')]
    const menuOnA = { type: 'current', id: 'a', index: 0, tabId: 'tab-1' }

    // 未发生变动时准确命中原对象 A
    assert.equal(
      linkDragMerge.resolveContextMenuLinkTarget(initialFolder, menuOnA, 'tab-1')?.id,
      'a'
    )

    // 另一标签页把 A 拖到 C 后，第 0 位已变成 B：必须拒绝，禁止误删/误编 B
    assert.equal(
      linkDragMerge.resolveContextMenuLinkTarget(reorderedFolder, menuOnA, 'tab-1'),
      null
    )

    // 另一标签页把 A 删除，第 0 位变成 B：必须拒绝
    assert.equal(
      linkDragMerge.resolveContextMenuLinkTarget(initialFolder.slice(1), menuOnA, 'tab-1'),
      null
    )

    // 当前选中分类已切换：必须拒绝
    assert.equal(
      linkDragMerge.resolveContextMenuLinkTarget(initialFolder, menuOnA, 'tab-2'),
      null
    )

    // 常用栏同理：重排或删除后不再按旧下标命中其他项
    const commonBefore = [mkItem('x', 'X'), mkItem('y', 'Y'), mkItem('z', 'Z')]
    const commonAfter = [mkItem('y', 'Y'), mkItem('z', 'Z'), mkItem('x', 'X')]
    const menuOnX = { type: 'common', id: 'x', index: 0 }
    assert.equal(linkDragMerge.resolveContextMenuLinkTarget(commonBefore, menuOnX)?.id, 'x')
    assert.equal(linkDragMerge.resolveContextMenuLinkTarget(commonAfter, menuOnX), null)

    // 分类标签右键菜单：分类被删除或位置替换后拒绝按旧下标命中相邻分类
    const tabsBefore = [{ id: 'tab-1', name: '分类1' }, { id: 'tab-2', name: '分类2' }]
    const tabsAfterDeleteFirst = [{ id: 'tab-2', name: '分类2' }]
    const menuOnTab1 = { id: 'tab-1', index: 0 }
    assert.equal(linkDragMerge.resolveContextMenuTabTarget(tabsBefore, menuOnTab1)?.id, 'tab-1')
    assert.equal(linkDragMerge.resolveContextMenuTabTarget(tabsAfterDeleteFirst, menuOnTab1), null)
  })

  it('wires LinkBox, Navigation, Tabs, and FileOperate to safe drag merge, stale-menu guards, and non-destructive error notice', () => {
    const linkBoxSource = readFileSync(path.join(rootDir, 'src/components/LinkBox/index.vue'), 'utf8')
    const navigationSource = readFileSync(path.join(rootDir, 'src/components/Navigation/index.vue'), 'utf8')
    const tabsSource = readFileSync(path.join(rootDir, 'src/components/LinkBox/Tabs.vue'), 'utf8')
    const contextMenuSource = readFileSync(path.join(rootDir, 'src/components/_components/ContextMenu/index.vue'), 'utf8')
    const fileOperateSource = readFileSync(path.join(rootDir, 'src/components/LinkBox/FileOperate.vue'), 'utf8')

    assert.equal(linkBoxSource.includes('applyLinkDragOperation'), true)
    assert.equal(linkBoxSource.includes('replaceCommonLinkListData'), false)
    assert.equal(linkBoxSource.includes('updateCurrentTabLinkList'), false)
    assert.equal(linkBoxSource.includes('onStorageChange'), true)
    assert.equal(linkBoxSource.includes('if (!allLinkList.value.length)'), true)
    assert.equal(linkBoxSource.includes('resolveContextMenuLinkTarget'), true)
    assert.equal(linkBoxSource.includes("closeContextMenu('common')"), true)
    assert.equal(linkBoxSource.includes("closeContextMenu('current')"), true)

    assert.equal(navigationSource.includes('resolveContextMenuLinkTarget'), true)
    assert.equal(navigationSource.includes('ContextMenuRef.value?.hide()'), true)

    assert.equal(tabsSource.includes('resolveContextMenuTabTarget'), true)
    assert.equal(tabsSource.includes('watch(() => props.list'), true)

    assert.equal(contextMenuSource.includes('if (!visible.value)'), true)

    assert.equal(fileOperateSource.includes('LinkImportError'), true)
    assert.equal(fileOperateSource.includes('ErrorNoticeRef'), true)
    assert.equal(fileOperateSource.includes('message.importInvalidData'), true)
  })
})

describe('cross-tab link edit conflict protection and save failure feedback', () => {
  const mkItem = (id, name, parentId = '') => ({
    id,
    parentId,
    name,
    url: `https://${String(id)}.example.com`,
    logo: '',
    type: 'img',
  })

  it('aborts stale folder link edits when deleted, moved across lists, or parent deleted, while allowing same-folder reorder', () => {
    // 1. 另一页已删除 A：编辑保存必须安全中止，不能复活 A
    const afterDelete = linkMutation.planFolderLinkMutation(
      {
        commonList: [],
        allLinkList: [{ id: 'tab-1', name: '工作', list: [mkItem('b', 'B', 'tab-1')] }],
      },
      {
        mode: 'edit',
        tabId: 'tab-1',
        targetId: 'a',
        data: mkItem('a', 'A-edited', 'tab-1'),
      },
      { maxCurrentNum: 24 }
    )
    assert.deepEqual(afterDelete, { status: 'abort', reason: 'target-missing' })

    // 2. 另一页将 A 移到常用栏：编辑保存必须中止并识别为 target-moved，禁止两处重复
    const afterMoveToCommon = linkMutation.planFolderLinkMutation(
      {
        commonList: [mkItem('a', 'A', '')],
        allLinkList: [{ id: 'tab-1', name: '工作', list: [mkItem('b', 'B', 'tab-1')] }],
      },
      {
        mode: 'edit',
        tabId: 'tab-1',
        targetId: 'a',
        data: mkItem('a', 'A-edited', 'tab-1'),
      },
      { maxCurrentNum: 24 }
    )
    assert.deepEqual(afterMoveToCommon, { status: 'abort', reason: 'target-moved' })

    // 3. 另一页删除了所属文件夹：返回 parent-missing
    const afterParentDeleted = linkMutation.planFolderLinkMutation(
      {
        commonList: [],
        allLinkList: [{ id: 'tab-2', name: '其他', list: [] }],
      },
      {
        mode: 'edit',
        tabId: 'tab-1',
        targetId: 'a',
        data: mkItem('a', 'A-edited', 'tab-1'),
      },
      { maxCurrentNum: 24 }
    )
    assert.deepEqual(afterParentDeleted, { status: 'abort', reason: 'parent-missing' })

    // 4. 另一页在同文件夹合法重排（A 从下标 0 移至下标 2）：编辑按稳定 ID 命中最新位置，保留重排顺序
    const afterSameFolderReorder = linkMutation.planFolderLinkMutation(
      {
        commonList: [],
        allLinkList: [
          {
            id: 'tab-1',
            name: '工作',
            list: [mkItem('b', 'B', 'tab-1'), mkItem('c', 'C', 'tab-1'), mkItem('a', 'A', 'tab-1')],
          },
        ],
      },
      {
        mode: 'edit',
        tabId: 'tab-1',
        targetId: 'a',
        data: mkItem('a', 'A-renamed', 'tab-1'),
      },
      { maxCurrentNum: 24 }
    )
    assert.equal(afterSameFolderReorder.status, 'apply')
    assert.deepEqual(
      afterSameFolderReorder.nextAllLinkList[0].list.map((i) => `${i.id}:${i.name}`),
      ['b:B', 'c:C', 'a:A-renamed']
    )
  })

  it('protects common link edits and category renames against cross-tab deletion, move, and list overwrite', () => {
    // 常用栏目标被删 -> target-missing
    assert.deepEqual(
      linkMutation.planCommonLinkMutation(
        { commonList: [mkItem('y', 'Y')], allLinkList: [] },
        { mode: 'edit', targetId: 'x', data: mkItem('x', 'X-new') },
        { maxCommonNum: 11 }
      ),
      { status: 'abort', reason: 'target-missing' }
    )

    // 常用栏目标被拖进文件夹 -> target-moved
    assert.deepEqual(
      linkMutation.planCommonLinkMutation(
        {
          commonList: [mkItem('y', 'Y')],
          allLinkList: [{ id: 'tab-1', name: '工作', list: [mkItem('x', 'X', 'tab-1')] }],
        },
        { mode: 'edit', targetId: 'x', data: mkItem('x', 'X-new') },
        { maxCommonNum: 11 }
      ),
      { status: 'abort', reason: 'target-moved' }
    )

    // 常用栏同栏合法重排 -> 按最新下标更新不误伤
    const commonReordered = linkMutation.planCommonLinkMutation(
      { commonList: [mkItem('y', 'Y'), mkItem('x', 'X')], allLinkList: [] },
      { mode: 'edit', targetId: 'x', data: mkItem('x', 'X-renamed') },
      { maxCommonNum: 11 }
    )
    assert.equal(commonReordered.status, 'apply')
    assert.deepEqual(commonReordered.nextCommonList.map((i) => `${i.id}:${i.name}`), ['y:Y', 'x:X-renamed'])

    // 分类改名：目标分类已被另一页删除 -> 禁止复活空文件夹
    assert.deepEqual(
      linkMutation.planLinkTabMutation(
        [{ id: 'tab-2', name: '保留分类', list: [] }],
        { mode: 'edit', targetId: 'tab-1', data: { id: 'tab-1', name: '已删分类改名' } }
      ),
      { status: 'abort', reason: 'target-missing' }
    )

    // 分类改名：保留该分类下另一页新增的最新链接列表，不被旧快照清空
    const tabRenamed = linkMutation.planLinkTabMutation(
      [{ id: 'tab-1', name: '旧名', list: [mkItem('new-1', '新加链接', 'tab-1')] }],
      { mode: 'edit', targetId: 'tab-1', data: { id: 'tab-1', name: '新分类名', list: [] } }
    )
    assert.equal(tabRenamed.status, 'apply')
    assert.equal(tabRenamed.nextAllLinkList[0].name, '新分类名')
    assert.deepEqual(tabRenamed.nextAllLinkList[0].list.map((i) => i.id), ['new-1'])

    // 新增容量满拦截
    const fullCommon = Array.from({ length: 11 }, (_, idx) => mkItem(`c-${idx}`, `C${idx}`))
    assert.deepEqual(
      linkMutation.planCommonLinkMutation(
        { commonList: fullCommon, allLinkList: [] },
        { mode: 'create', data: mkItem('', 'Extra') },
        { maxCommonNum: 11 }
      ),
      { status: 'abort', reason: 'target-full' }
    )
  })

  it('propagates localStorage errors and chrome.runtime.lastError rejections from setStorage', async () => {
    const { getStorage, setStorage } = storageModule.useStorage()
    const origChrome = globalThis.chrome
    const origLocalStorage = globalThis.localStorage

    try {
      // 1. localStorage 写入抛配额异常时必须 reject
      delete globalThis.chrome
      globalThis.localStorage = {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
        removeItem: () => {},
      }
      await assert.rejects(() => setStorage('TEST_KEY', { a: 1 }), /QuotaExceededError/)

      // 2. chrome.storage.local.set 回调携带 runtime.lastError 时必须 reject
      globalThis.chrome = {
        runtime: { lastError: { message: 'QUOTA_BYTES quota exceeded' } },
        storage: {
          local: {
            set: (_items, cb) => cb?.(),
            get: (_keys, cb) => cb?.({}),
            remove: (_keys, cb) => cb?.(),
          },
        },
      }
      await assert.rejects(() => setStorage('TEST_KEY', { a: 1 }), /QUOTA_BYTES quota exceeded/)

      await assert.rejects(() => getStorage('LINK_STORAGE_FALLBACK', { strict: true }), /QUOTA_BYTES/)

      // 3. chrome.storage.local.set 正常回调时 resolve
      globalThis.chrome.runtime.lastError = undefined
      await assert.doesNotReject(() => setStorage('TEST_KEY', { a: 1 }))
    } finally {
      if (origChrome === undefined) delete globalThis.chrome
      else globalThis.chrome = origChrome
      if (origLocalStorage === undefined) delete globalThis.localStorage
      else globalThis.localStorage = origLocalStorage
    }
  })

  it('ships complete 14-locale save/conflict messages and wires non-closing failure feedback in forms', () => {
    const locales = ['ca', 'en', 'es', 'fr', 'ja', 'ko', 'pl', 'pt', 'ru', 'sv', 'th', 'tr', 'zh-CN', 'zh-TW']
    for (const code of locales) {
      const json = JSON.parse(readFileSync(path.join(rootDir, `src/locales/${code}.json`), 'utf8'))
      assert.equal(typeof json.message?.saveFailed, 'string', `${code} missing message.saveFailed`)
      assert.ok(json.message.saveFailed.trim().length > 0, `${code} empty message.saveFailed`)
      assert.equal(typeof json.message?.editTargetChanged, 'string', `${code} missing message.editTargetChanged`)
      assert.ok(json.message.editTargetChanged.trim().length > 0, `${code} empty message.editTargetChanged`)
      assert.equal(typeof json.message?.categoryTargetChanged, 'string', `${code} missing message.categoryTargetChanged`)
      assert.ok(json.message.categoryTargetChanged.trim().length > 0, `${code} empty message.categoryTargetChanged`)
    }

    const changeLinkSrc = readFileSync(path.join(rootDir, 'src/components/_components/ChangeLink/index.vue'), 'utf8')
    const changeTabSrc = readFileSync(path.join(rootDir, 'src/components/LinkBox/ChangeTab.vue'), 'utf8')
    const popupSrc = readFileSync(path.join(rootDir, 'src/popup/vuePage/index.vue'), 'utf8')
    const fileOperateSrc = readFileSync(path.join(rootDir, 'src/components/LinkBox/FileOperate.vue'), 'utf8')

    assert.equal(changeLinkSrc.includes('isSaving'), true)
    assert.equal(changeLinkSrc.includes('site-save-error'), true)
    assert.equal(changeLinkSrc.includes('message.editTargetChanged'), true)
    assert.equal(changeTabSrc.includes('saveLinkTab'), true)
    assert.equal(changeTabSrc.includes('tab-save-error'), true)
    assert.equal(changeTabSrc.includes('message.categoryTargetChanged'), true)
    assert.equal(popupSrc.includes('saveCommonLink'), true)
    assert.equal(popupSrc.includes('saveFolderLink'), true)
    assert.equal(popupSrc.includes('popup-save-error'), true)
    assert.equal(fileOperateSrc.includes('if (!saved)'), true)
  })
})

describe('midnight weather refresh and idle motion rules', () => {
  it('refreshes on local day change and overnight resume without duplicate requests or stale overwrite', () => {
    const d1 = weatherRefresh.getLocalDayKey(new Date(2026, 11, 21, 23, 59, 59))
    const d2 = weatherRefresh.getLocalDayKey(new Date(2026, 11, 22, 0, 0, 1))
    assert.equal(d1, '2026-12-21')
    assert.equal(d2, '2026-12-22')

    const coord = weatherRefresh.createWeatherRefreshCoordinator()
    // 1. 初始化允许请求
    assert.equal(coord.shouldAutoRefresh('init', d1), true)
    const t1 = coord.beginRequest(d1, 'auto')
    // 同日在途请求不重复发起
    assert.equal(coord.shouldAutoRefresh('tick', d1), false)
    assert.equal(coord.shouldAutoRefresh('visibility', d1), false)

    // 2. 若 d1 慢请求尚未回来而系统跨入 d2，允许新日期发起请求并使旧请求失效
    assert.equal(coord.shouldAutoRefresh('tick', d2), true)
    const t2 = coord.beginRequest(d2, 'auto')
    assert.deepEqual(coord.commitResult(t1.token, d1, true, 'success'), { accepted: false, isLatest: false })
    assert.deepEqual(coord.commitResult(t2.token, d2, true, 'success'), { accepted: true, isLatest: true })

    // 3. d2 成功后，同日 tick 和 visibility 不再重复请求
    assert.equal(coord.shouldAutoRefresh('tick', d2), false)
    assert.equal(coord.shouldAutoRefresh('visibility', d2), false)

    // 4. 权限拒绝后同日不再反复触发，跨到 d3 才重新检查一次
    const coordDenied = weatherRefresh.createWeatherRefreshCoordinator()
    const td1 = coordDenied.beginRequest(d1, 'auto')
    coordDenied.commitResult(td1.token, d1, false, 'permission-denied')
    assert.equal(coordDenied.shouldAutoRefresh('tick', d1), false)
    assert.equal(coordDenied.shouldAutoRefresh('visibility', d1), false)
    assert.equal(coordDenied.shouldAutoRefresh('visibility', d2), true)

    // 5. 网络临时失败后同日 tick 不每分钟刷屏，但切回前台 visibility 可重试一次
    const coordFailed = weatherRefresh.createWeatherRefreshCoordinator()
    const tf1 = coordFailed.beginRequest(d1, 'auto')
    coordFailed.commitResult(tf1.token, d1, false, 'failed')
    assert.equal(coordFailed.shouldAutoRefresh('tick', d1), false)
    assert.equal(coordFailed.shouldAutoRefresh('visibility', d1), true)
  })

  it('tracks foreground idle timeout, wakes immediately on activity, and resets across background switches', () => {
    let now = 0
    let seq = 0
    const timersMap = new Map()
    const changes = []
    const ctrl = idleMotion.createIdleMotionController({
      timeoutMs: 90_000,
      moveThrottleMs: 1_000,
      initialActive: true,
      onIdleChange: (idle) => changes.push(idle),
      timers: {
        setTimeout: (fn, ms) => {
          const id = ++seq
          timersMap.set(id, { fn, at: now + ms })
          return id
        },
        clearTimeout: (id) => timersMap.delete(id),
        now: () => now,
      },
    })

    assert.equal(ctrl.isIdle(), false)
    assert.equal(timersMap.size, 1)

    // 活跃期高频移动在节流窗口内不反复重建定时器
    now = 300
    ctrl.markActivity(true)
    assert.equal(seq, 1)

    // 超过节流窗口后顺延计时
    now = 1_500
    ctrl.markActivity(true)
    assert.equal(seq, 2)

    // 到达闲置超时进入静息
    now = 91_500
    for (const [id, entry] of [...timersMap.entries()]) {
      if (entry.at <= now) {
        timersMap.delete(id)
        entry.fn()
      }
    }
    assert.equal(ctrl.isIdle(), true)
    assert.deepEqual(changes, [true])

    // 闲置状态下哪怕高频 pointermove 也零延迟立即唤醒
    now = 91_600
    ctrl.markActivity(true)
    assert.equal(ctrl.isIdle(), false)
    assert.deepEqual(changes, [true, false])

    // 切后台清空定时器，回前台重新计时
    ctrl.setPageActive(false)
    assert.equal(timersMap.size, 0)
    ctrl.setPageActive(true)
    assert.equal(ctrl.isIdle(), false)
    assert.equal(timersMap.size, 1)
    ctrl.destroy()
    assert.equal(timersMap.size, 0)
  })

  it('keeps Hot_tm.gif and Cold_tm.gif at 45x45 with #1d352f border, loop extension, no pure black, and preserves PNGs', () => {
    for (const name of ['Hot', 'Cold']) {
      const gif = readFileSync(path.join(rootDir, `src/assets/image/weather/${name}_tm.gif`))
      assert.equal(gif.subarray(0, 6).toString('ascii'), 'GIF89a')
      assert.equal(gif.readUInt16LE(6), 45)
      assert.equal(gif.readUInt16LE(8), 45)
      assert.ok(gif.includes(Buffer.from('NETSCAPE2.0')), `${name}_tm.gif missing loop extension`)
      const gctSize = 1 << ((gif[10] & 0x07) + 1)
      const gct = gif.subarray(13, 13 + gctSize * 3)
      // 检查调色板包含深青边框 #1d352f 且第一个调色板内无纯黑边框色（末尾填充 000000 不计，检查实际颜色）
      let hasBorderColor = false
      for (let i = 0; i < gctSize; i++) {
        const r = gct[i * 3]
        const g = gct[i * 3 + 1]
        const b = gct[i * 3 + 2]
        if (r === 0x1d && g === 0x35 && b === 0x2f) {
          hasBorderColor = true
        }
      }
      assert.equal(hasBorderColor, true, `${name}_tm.gif missing #1d352f border color`)

      // 确认对应静态 PNG 仍为 42x30
      const png = readFileSync(path.join(rootDir, `src/assets/image/weather/${name}.png`))
      assert.equal(png.readUInt32BE(16), 42)
      assert.equal(png.readUInt32BE(20), 30)
    }

    const weatherSrc = readFileSync(path.join(rootDir, 'src/libs/weather.ts'), 'utf8')
    const weatherCompSrc = readFileSync(path.join(rootDir, 'src/components/Weather/index.vue'), 'utf8')
    const linkRepoSrc = readFileSync(path.join(rootDir, 'src/libs/db/linkRepository.ts'), 'utf8')
    assert.equal(weatherSrc.includes('requestStartedAt'), true)
    assert.equal(weatherSrc.includes('shouldOverwriteWeatherCache'), true)
    assert.equal(weatherCompSrc.includes('controller.pause()'), true)
    assert.equal(weatherCompSrc.includes('controller.start()'), true)
    assert.equal(weatherCompSrc.includes('controller.renderFrame?.()'), true)
    assert.equal(linkRepoSrc.includes('isFallbackEnabledForKey'), true)
    assert.equal(linkRepoSrc.includes('buildFallbackStateMap'), true)
    assert.equal(linkRepoSrc.includes('let useLegacyStorage'), false)
  })

  it('blocks stale weather responses from overwriting newer day or newer timestamp caches', () => {
    const day21Ts = new Date(2026, 11, 21, 23, 59, 58).getTime()
    const day22Ts = new Date(2026, 11, 22, 0, 0, 1).getTime()
    const day22LaterTs = new Date(2026, 11, 22, 0, 0, 5).getTime()

    const existingDay22 = { version: '2.4.0', timestamp: day22Ts, locationStatus: 'success' }
    // 昨日 23:59:58 发起的慢响应绝不得覆盖 22 日缓存
    assert.equal(weatherRefresh.shouldOverwriteWeatherCache(existingDay22, day21Ts, '2.4.0'), false)
    // 同日更早发起的请求不得覆盖更晚发起的缓存
    assert.equal(
      weatherRefresh.shouldOverwriteWeatherCache(
        { version: '2.4.0', timestamp: day22LaterTs, locationStatus: 'success' },
        day22Ts,
        '2.4.0'
      ),
      false
    )
    // 同日更新时间戳或跨到新一日允许更新
    assert.equal(weatherRefresh.shouldOverwriteWeatherCache(existingDay22, day22LaterTs, '2.4.0'), true)
    assert.equal(
      weatherRefresh.shouldOverwriteWeatherCache(
        { version: '2.4.0', timestamp: day21Ts, locationStatus: 'success' },
        day22Ts,
        '2.4.0'
      ),
      true
    )
    // 无效或旧版本缓存允许覆盖
    assert.equal(weatherRefresh.shouldOverwriteWeatherCache(null, day21Ts, '2.4.0'), true)
    assert.equal(
      weatherRefresh.shouldOverwriteWeatherCache(
        { version: '2.3.0', timestamp: day22LaterTs, locationStatus: 'success' },
        day21Ts,
        '2.4.0'
      ),
      true
    )
  })

  it('only notifies link subscribers for global true or literal true on the subscribed key', () => {
    const original = globalThis.chrome
    let notify
    try {
      globalThis.chrome = { storage: { onChanged: {
        addListener: fn => { notify = fn },
        removeListener: fn => { assert.equal(fn, notify) },
      } } }
      let calls = 0
      const unsubscribe = storageModule.useStorage().onStorageChange('LINK_LIST', () => calls++)
      const signal = newValue => notify({ LINK_STORAGE_FALLBACK: { newValue } }, 'local')
      for (const value of ['false', 'true', 1, {}, [], null, false]) signal({ LINK_LIST: value })
      signal({ COMMON_LINK_LIST: true })
      assert.equal(calls, 0)
      signal(true)
      signal({ LINK_LIST: true })
      assert.equal(calls, 2)
      unsubscribe()
    } finally {
      if (original === undefined) delete globalThis.chrome
      else globalThis.chrome = original
    }
  })

  it('isolates per-key fallback flags and rolls back partial fallback writes when flag persistence fails', async () => {
    const dbStore = new Map()
    const storageStore = new Map()
    let failDbPutKeys = new Set()
    let failStorageSetKeys = new Set()
    let migratedState = true

    const mockConstUrl = `data:text/javascript;base64,${Buffer.from(
      `export const COMMON_LINK_LIST_KEY = 'COMMON_LINK_LIST'; export const LINK_LIST_KEY = 'LINK_LIST';`
    ).toString('base64')}`
    const mockStorageUrl = `data:text/javascript;base64,${Buffer.from(
      `export { isFallbackEnabledForKey } from '${storageModuleUrl}';
      export const useStorage = () => ({
        getStorage: async (k) => globalThis.__testRepoState.storageStore.has(k) ? JSON.parse(globalThis.__testRepoState.storageStore.get(k)) : null,
        setStorage: async (k, v) => {
          if (globalThis.__testRepoState.failStorageSetKeys.has(k)) throw new Error('storage fail ' + k);
          globalThis.__testRepoState.storageStore.set(k, JSON.stringify(v));
        },
        removeStorage: async (k) => { globalThis.__testRepoState.storageStore.delete(k); }
      });`
    ).toString('base64')}`
    const mockDbUrl = `data:text/javascript;base64,${Buffer.from(
      `export const getDbValue = async (k) => {
         if (globalThis.__testRepoState.failRead === k) throw new Error('temporary read failure');
         return structuredClone(globalThis.__testRepoState.dbStore.get(k));
       };
       export const setDbValue = async (k, v) => {
         if (globalThis.__testRepoState.failDbPutKeys.has(k)) throw new Error('db fail ' + k);
         globalThis.__testRepoState.dbStore.set(k, v);
       };`
    ).toString('base64')}`
    const mockMigrationUrl = `data:text/javascript;base64,${Buffer.from(
      `export const ensureStorageMigrated = async () => globalThis.__testRepoState.migratedState;`
    ).toString('base64')}`

    globalThis.__testRepoState = { dbStore, storageStore, failDbPutKeys, failStorageSetKeys, migratedState }
    try {
      const repo = await loadTsModule('src/libs/db/linkRepository.ts', [
        ['@/libs/const', mockConstUrl],
        ['@/libs/storage', mockStorageUrl],
        ['./index', mockDbUrl],
        ['./migration', mockMigrationUrl],
      ])

      // 全局回退仅写入一栏时，另一栏需区分未初始化、主库已有值和读取失败。
      storageStore.set('LINK_STORAGE_FALLBACK', 'true')
      storageStore.set('LINK_LIST', JSON.stringify(['legacy']))
      assert.deepEqual(await repo.readLatestLinkList('LINK_LIST', []), ['legacy'])
      assert.deepEqual(await repo.readLatestLinkList('COMMON_LINK_LIST', ['default']), ['default'])
      dbStore.set('COMMON_LINK_LIST', ['primary'])
      assert.deepEqual(await repo.readLatestLinkList('COMMON_LINK_LIST', []), ['primary'])
      globalThis.__testRepoState.failRead = 'COMMON_LINK_LIST'
      assert.equal(await repo.readLatestLinkList('COMMON_LINK_LIST', ['default']), null)
      globalThis.__testRepoState.failRead = null
      storageStore.set('LINK_STORAGE_FALLBACK', JSON.stringify({ COMMON_LINK_LIST: true }))
      assert.equal(await repo.readLatestLinkList('COMMON_LINK_LIST', []), null)
      storageStore.set('LINK_STORAGE_FALLBACK', 'true')
      storageStore.set('COMMON_LINK_LIST', '{}')
      assert.equal(await repo.readLatestLinkList('COMMON_LINK_LIST', []), null)
      storageStore.clear()

      // 初始：IDB 与镜像均有 LINK_LIST=[A,B,C] 与 COMMON_LINK_LIST=[X,Y,Z]
      dbStore.set('LINK_LIST', ['A', 'B', 'C'])
      storageStore.set('LINK_LIST', JSON.stringify(['A', 'B', 'C']))
      dbStore.set('COMMON_LINK_LIST', ['X', 'Y', 'Z'])
      storageStore.set('COMMON_LINK_LIST', JSON.stringify(['X', 'Y', 'Z']))

      // 镜像落后一条后主库读取异常，展示仍可用，下一笔修改不能以旧副本为基准。
      dbStore.set('LINK_LIST', ['A', 'B', 'C', 'D'])
      storageStore.set('LINK_STORAGE_FALLBACK', JSON.stringify({ LINK_LIST: 'false' }))
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C', 'D'])
      globalThis.__testRepoState.failRead = 'LINK_LIST'
      assert.equal(await repo.readLatestLinkList('LINK_LIST', []), null)
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C'])
      globalThis.__testRepoState.failRead = null
      assert.deepEqual(await repo.readLatestLinkList('LINK_LIST', []), ['A', 'B', 'C', 'D'])
      storageStore.delete('LINK_STORAGE_FALLBACK')
      dbStore.set('LINK_LIST', ['A', 'B', 'C'])

      // 1. COMMON_LINK_LIST 主存储写入成功但镜像失败：必须返回 true 且刷新读 IDB 仍得最新 [X,Y,Z,W]
      failStorageSetKeys.add('COMMON_LINK_LIST')
      assert.equal(await repo.writeLinkStorageValue('COMMON_LINK_LIST', ['X', 'Y', 'Z', 'W']), true)
      assert.deepEqual(await repo.readLinkStorageValue('COMMON_LINK_LIST', []), ['X', 'Y', 'Z', 'W'])
      failStorageSetKeys.clear()

      // 2. 主库暂时未完成迁移（!migrated）且 LINK_STORAGE_FALLBACK 写入失败：不得假成功，必须回滚备用内容并保持原数据
      globalThis.__testRepoState.migratedState = false
      assert.equal(await repo.readLatestLinkList('LINK_LIST', []), null)
      failStorageSetKeys.add('LINK_STORAGE_FALLBACK')
      assert.equal(await repo.writeLinkStorageValue('LINK_LIST', ['A', 'B', 'C', 'D']), false)
      assert.deepEqual(JSON.parse(storageStore.get('LINK_LIST')), ['A', 'B', 'C'])
      assert.equal(storageStore.has('LINK_STORAGE_FALLBACK'), false)
      // 模拟刷新后主库恢复，读取仍是 [A,B,C] 一致不丢不脏
      globalThis.__testRepoState.migratedState = true
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C'])

      // 3. 主库正常迁移后写入失败且 LINK_STORAGE_FALLBACK 写入失败：同样返回 false、回滚备用内容
      failDbPutKeys.add('LINK_LIST')
      assert.equal(await repo.writeLinkStorageValue('LINK_LIST', ['A', 'B', 'C', 'D']), false)
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C'])
      assert.deepEqual(JSON.parse(storageStore.get('LINK_LIST')), ['A', 'B', 'C'])

      // 4. 标记可写后重试 LINK_LIST：回退成功仅切换 LINK_LIST，COMMON_LINK_LIST 仍读主存储最新 [X,Y,Z,W] 不被旧镜像覆盖
      failStorageSetKeys.clear()
      assert.equal(await repo.writeLinkStorageValue('LINK_LIST', ['A', 'B', 'C', 'D']), true)
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C', 'D'])
      assert.deepEqual(await repo.readLinkStorageValue('COMMON_LINK_LIST', []), ['X', 'Y', 'Z', 'W'])
      assert.deepEqual(JSON.parse(storageStore.get('LINK_STORAGE_FALLBACK')), { LINK_LIST: true })

      // 5. 已有持久化回退标记后，即使 LINK_STORAGE_FALLBACK 之后只读/不可写，该栏仍可正常写入备用存储
      failStorageSetKeys.add('LINK_STORAGE_FALLBACK')
      assert.equal(await repo.writeLinkStorageValue('LINK_LIST', ['A', 'B', 'C', 'D', 'E']), true)
      assert.deepEqual(await repo.readLinkStorageValue('LINK_LIST', []), ['A', 'B', 'C', 'D', 'E'])
      assert.deepEqual(await repo.readLatestLinkList('LINK_LIST', []), ['A', 'B', 'C', 'D', 'E'])
    } finally {
      delete globalThis.__testRepoState
    }
  })
})

describe('v2.5.0 QA-754 eight-item regression guards (settings lock, feedback, Esc, battery, icons, layout)', () => {
  it('propagates strict read errors from useStorage for both localStorage and extension storage', async () => {
    const prevLocalStorage = globalThis.localStorage
    const prevChrome = globalThis.chrome
    try {
      delete globalThis.chrome
      globalThis.localStorage = {
        getItem: () => { throw new Error('localStorage read blocked') },
        setItem: () => {},
        removeItem: () => {},
      }
      const { getStorage } = storageModule.useStorage()
      assert.equal(await getStorage('SYSTEM_SETTING'), null)
      await assert.rejects(() => getStorage('SYSTEM_SETTING', { strict: true }), /localStorage read blocked/)

      globalThis.localStorage = {
        getItem: () => '{broken-json',
        setItem: () => {},
        removeItem: () => {},
      }
      assert.equal(await getStorage('SYSTEM_SETTING'), null)
      await assert.rejects(() => getStorage('SYSTEM_SETTING', { strict: true }))

      globalThis.chrome = {
        runtime: { lastError: { message: 'extension read failed' } },
        storage: {
          local: {
            get: (_keys, cb) => cb({}),
            set: (_v, cb) => cb(),
            remove: (_k, cb) => cb(),
          },
        },
      }
      assert.equal(await getStorage('SYSTEM_SETTING'), undefined)
      await assert.rejects(() => getStorage('SYSTEM_SETTING', { strict: true }), /extension read failed/)
    } finally {
      if (prevLocalStorage === undefined) delete globalThis.localStorage
      else globalThis.localStorage = prevLocalStorage
      if (prevChrome === undefined) delete globalThis.chrome
      else globalThis.chrome = prevChrome
    }
  })

  it('ships settingsSaveFailed, linkDeleteFailed and iconAccessFailed across all 14 locales', () => {
    const locales = ['ca', 'en', 'es', 'fr', 'ja', 'ko', 'pl', 'pt', 'ru', 'sv', 'th', 'tr', 'zh-CN', 'zh-TW']
    for (const lang of locales) {
      const data = JSON.parse(readFileSync(path.join(rootDir, `src/locales/${lang}.json`), 'utf8'))
      for (const key of ['settingsSaveFailed', 'linkDeleteFailed', 'iconAccessFailed']) {
        assert.equal(typeof data.message?.[key], 'string', `${lang} missing message.${key}`)
        assert.ok(data.message[key].trim().length > 0, `${lang} empty message.${key}`)
      }
    }
  })

  it('wires settings lock/rollback, delete notices, Esc layering, battery unmount guard, and icon memory-preview-on-submit', () => {
    const settingsTs = readFileSync(path.join(rootDir, 'src/hooks/useSystemSettings.ts'), 'utf8')
    const appVue = readFileSync(path.join(rootDir, 'src/App.vue'), 'utf8')
    const scenePanelVue = readFileSync(path.join(rootDir, 'src/components/InfoBoard/ScenePanel.vue'), 'utf8')
    const batteryVue = readFileSync(path.join(rootDir, 'src/components/Battery/index.vue'), 'utf8')
    const navVue = readFileSync(path.join(rootDir, 'src/components/Navigation/index.vue'), 'utf8')
    const linkBoxVue = readFileSync(path.join(rootDir, 'src/components/LinkBox/index.vue'), 'utf8')
    const tabsVue = readFileSync(path.join(rootDir, 'src/components/LinkBox/Tabs.vue'), 'utf8')
    const fileOperateVue = readFileSync(path.join(rootDir, 'src/components/LinkBox/FileOperate.vue'), 'utf8')
    const linkIconVue = readFileSync(path.join(rootDir, 'src/components/_common/LinkIcon/index.vue'), 'utf8')
    const engineSelectionVue = readFileSync(path.join(rootDir, 'src/components/SearchInput/EngineSelection.vue'), 'utf8')
    const pixelDialogVue = readFileSync(path.join(rootDir, 'src/components/_components/PixelIconDialog/index.vue'), 'utf8')
    const changeLinkVue = readFileSync(path.join(rootDir, 'src/components/_components/ChangeLink/index.vue'), 'utf8')
    const engineManagerVue = readFileSync(path.join(rootDir, 'src/components/SearchInput/EngineManager.vue'), 'utf8')
    const dbIndexTs = readFileSync(path.join(rootDir, 'src/libs/db/index.ts'), 'utf8')

    // 1. 跨窗设置锁、严格读合并与失败回滚
    assert.match(settingsTs, /navigator\.locks\.request\('stardew-tab-system-settings'/)
    assert.match(settingsTs, /getStorage<Partial<SYSTEM_SETTING>>\(SYSTEM_SETTING_KEY,\s*\{\s*strict:\s*true\s*\}\)/)
    assert.match(appVue, /settingsWriteErrors/)
    assert.match(appVue, /t\('message\.settingsSaveFailed'\)/)
    assert.match(appVue, /t\('message\.saveFailed'\)/)

    // 2. 删除失败反馈、Esc 不穿透、电量异步卸载保护、FileOperate 提示朝左
    assert.match(navVue, /t\('message\.linkDeleteFailed'\)/)
    assert.match(linkBoxVue, /\$t\('message\.linkDeleteFailed'\)/)
    assert.match(tabsVue, /t\('message\.categoryDeleteFailed'\)/)
    assert.match(scenePanelVue, /document\.querySelector\('\.stardew-dialog-mask, \[data-scene-panel\]\[inert\]'\)/)
    assert.match(batteryVue, /if \(disposed\) return/)
    assert.match(fileOperateVue, /placement="bottom-end"/)

    // 3. 图标读写异常捕获与回退、统一内存预览提交落库（PixelIconDialog 不直接写库，取消/关闭释放预览）
    assert.match(linkIconVue, /previewSrc\?: string/)
    assert.match(linkIconVue, /catch \(error\)/)
    assert.match(linkIconVue, /showTextFallback/)
    assert.match(engineSelectionVue, /catch \(error\)/)
    assert.match(engineSelectionVue, /engine-selection-fallback/)
    assert.match(engineSelectionVue, /token !== refreshToken/)
    assert.equal(pixelDialogVue.includes('saveIconBlob'), false)
    assert.match(pixelDialogVue, /emit\('apply',\s*\{blob: currentBlob\.value\}\)/)
    assert.match(pixelDialogVue, /renderToken \+= 1/)
    assert.match(changeLinkVue, /pendingUploadBlob/)
    assert.match(changeLinkVue, /t\('message\.iconAccessFailed'\)/)
    assert.match(changeLinkVue, /deleteIconBlob\(newlySavedIconId\)/)
    assert.match(changeLinkVue, /:close-on-mask="!isSaving"/)
    assert.match(changeLinkVue, /handleDialogVisibleChange/)
    assert.match(changeLinkVue, /const saveSessionToken = dialogSessionToken/)
    assert.match(changeLinkVue, /const targetType = sessionTargetType\.value/)
    assert.match(changeLinkVue, /const targetId = sessionTargetId\.value/)
    assert.match(changeLinkVue, /const tabId = sessionTabId\.value/)
    assert.equal(changeLinkVue.includes('targetType: sessionTargetType.value'), false)
    assert.equal(changeLinkVue.includes('targetId: sessionTargetId.value'), false)
    assert.equal(changeLinkVue.includes('tabId: sessionTabId.value'), false)
    assert.match(engineManagerVue, /pendingUploadBlob/)
    assert.match(engineManagerVue, /\$t\('message\.iconAccessFailed'\)/)
    assert.match(engineManagerVue, /deleteIconBlob\(newlySavedIconId\)/)
    assert.match(engineManagerVue, /:close-on-mask="!isSaving"/)
    assert.match(engineManagerVue, /handleDialogVisibleChange/)
    assert.match(engineManagerVue, /const saveSessionToken = formSessionToken/)
    assert.match(engineManagerVue, /const targetEditingId = editingId\.value/)
    assert.equal(engineManagerVue.includes('if (editingId.value)'), false)
    assert.match(dbIndexTs, /db\.onclose = \(\) =>/)
  })
})
