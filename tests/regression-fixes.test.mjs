import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 将源码中无浏览器依赖的 TypeScript 模块转译为内存 ESM 模块供单测加载
const loadTsModule = async (relativePath, replacements = []) => {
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
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`)
}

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
const linkTransfer = await loadTsModule('src/libs/linkTransfer.ts')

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

  it('keeps InfoBoard bound to local information rather than custom scene weather in App.vue', () => {
    const appSource = readFileSync(path.join(rootDir, 'src/App.vue'), 'utf8')
    assert.match(appSource, /<InfoBoard[\s\S]*?:information="information"/)
    assert.equal(appSource.includes('displayInformation'), false)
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
})
