import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const loadTsModule = async (relativePath) => {
  const source = readFileSync(path.join(rootDir, relativePath), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`)
}

const logic = await loadTsModule('src/components/SearchInput/specialInputLogic.ts')
const suggestionNav = await loadTsModule('src/components/SearchInput/suggestionNavigation.ts')

describe('search input plain text and paste splicing', () => {
  it('normalizes nbsp and line breaks while preserving ordinary spaces and special characters', () => {
    assert.equal(logic.normalizeSearchInputText(''), '')
    assert.equal(logic.normalizeSearchInputText('星露谷\u00a0攻略'), '星露谷 攻略')
    assert.equal(logic.normalizeSearchInputText('星露谷\r\n攻略\n百科\r速查'), '星露谷 攻略 百科 速查')
    assert.equal(logic.normalizeSearchInputText('  a+b&c=1?x#y  '), '  a+b&c=1?x#y  ')
  })

  it('splices pasted plain text across empty, end, start, middle, partial and full selections', () => {
    assert.deepEqual(logic.applyPlainTextPaste('', 0, 0, '攻略'), {
      value: '攻略',
      caretOffset: 2,
    })
    assert.deepEqual(logic.applyPlainTextPaste('星露谷', 3, 3, '攻略'), {
      value: '星露谷攻略',
      caretOffset: 5,
    })
    assert.deepEqual(logic.applyPlainTextPaste('攻略', 0, 0, '星露谷'), {
      value: '星露谷攻略',
      caretOffset: 3,
    })
    assert.deepEqual(logic.applyPlainTextPaste('星露攻略', 2, 2, '谷'), {
      value: '星露谷攻略',
      caretOffset: 3,
    })
    assert.deepEqual(logic.applyPlainTextPaste('星露谷旧攻略', 3, 4, '新'), {
      value: '星露谷新攻略',
      caretOffset: 4,
    })
    assert.deepEqual(logic.applyPlainTextPaste('旧内容', 0, 3, '星露谷攻略'), {
      value: '星露谷攻略',
      caretOffset: 5,
    })
    // 反向选区与越界偏移应被安全归一化
    assert.deepEqual(logic.applyPlainTextPaste('星露谷旧攻略', 4, 3, '新'), {
      value: '星露谷新攻略',
      caretOffset: 4,
    })
    assert.deepEqual(logic.applyPlainTextPaste('星露谷', 99, 99, '攻略'), {
      value: '星露谷攻略',
      caretOffset: 5,
    })
  })

  it('preserves existing text and selection when clipboard has no plain text while keeping legitimate spaces', () => {
    assert.equal(logic.hasPasteablePlainText(''), false)
    assert.equal(logic.hasPasteablePlainText(null), false)
    assert.equal(logic.hasPasteablePlainText(undefined), false)
    assert.equal(logic.hasPasteablePlainText(' '), true)
    assert.equal(logic.hasPasteablePlainText('攻略'), true)

    assert.deepEqual(logic.applyPlainTextPaste('星露谷攻略', 0, 3, ''), {
      value: '星露谷攻略',
      caretOffset: 3,
    })
    assert.deepEqual(logic.applyPlainTextPaste('星露谷攻略', 3, 3, ' '), {
      value: '星露谷 攻略',
      caretOffset: 4,
    })
  })

  it('preserves full combined value with spaces and special characters for search URL trim and encoding', () => {
    const pasted = logic.applyPlainTextPaste('  星露谷 ', 6, 6, 'a+b&c=1?x#y  ')
    assert.equal(pasted.value, '  星露谷 a+b&c=1?x#y  ')
    assert.equal(
      `https://example.invalid/search?q=${encodeURIComponent(pasted.value.trim())}`,
      'https://example.invalid/search?q=%E6%98%9F%E9%9C%B2%E8%B0%B7%20a%2Bb%26c%3D1%3Fx%23y',
    )
  })
})

describe('search input sickle trigger, clamping and horizontal scroll', () => {
  it('shows sickle only for actual delete operations with remaining text and never carries stale delete state', () => {
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'deleteContentBackward',
        pendingDeleteKey: true,
        previousText: '星露谷',
        nextText: '星露',
      }),
      true,
    )
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'deleteContentForward',
        pendingDeleteKey: true,
        previousText: '星露谷',
        nextText: '露谷',
      }),
      true,
    )
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'deleteByCut',
        pendingDeleteKey: false,
        previousText: '星露谷攻略',
        nextText: '星露谷',
      }),
      true,
    )
    // 删空时必须立即隐藏，不能盖住占位提示
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'deleteContentBackward',
        pendingDeleteKey: true,
        previousText: '星',
        nextText: '',
      }),
      false,
    )
    // 选区被更短文本替换或前一次删除状态残留到后续输入/粘贴时不得触发镰刀
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'insertText',
        pendingDeleteKey: true,
        previousText: '星露谷攻略',
        nextText: '新',
      }),
      false,
    )
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: 'insertFromPaste',
        pendingDeleteKey: true,
        previousText: '星露谷攻略',
        nextText: '攻略',
      }),
      false,
    )
    // 缺少 inputType 的合成事件按兜底键位与实际缩短判定
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: '',
        pendingDeleteKey: true,
        previousText: '星露',
        nextText: '星',
      }),
      true,
    )
    assert.equal(
      logic.shouldShowDeleteSickle({
        inputType: '',
        pendingDeleteKey: false,
        previousText: '星露',
        nextText: '星',
      }),
      false,
    )
  })

  it('clamps sickle position inside the visible input area and keeps long-text end sickle clear of the last character', () => {
    assert.equal(logic.computeSickleLeft({ caretOffsetX: 80, containerWidth: 588 }), 88)
    assert.equal(logic.computeSickleLeft({ caretOffsetX: 1, containerWidth: 588 }), 9)
    // 1440 与 960 视口下长文本末端结合 34px 右侧预留区，镰刀应位于光标右侧且不越界
    const left1440 = logic.computeSickleLeft({
      caretOffsetX: 588 - logic.SICKLE_RESERVE_WIDTH - 2,
      containerWidth: 588,
    })
    assert.equal(left1440, 560)
    assert.ok(left1440 > 588 - logic.SICKLE_RESERVE_WIDTH, '1440 长文本末端镰刀应位于光标右侧不遮挡末字')
    assert.ok(left1440 + logic.SICKLE_ICON_SIZE + logic.SICKLE_EDGE_PADDING <= 588)

    const left960 = logic.computeSickleLeft({
      caretOffsetX: 348 - logic.SICKLE_RESERVE_WIDTH - 2,
      containerWidth: 348,
    })
    assert.equal(left960, 320)
    assert.ok(left960 > 348 - logic.SICKLE_RESERVE_WIDTH, '960 长文本末端镰刀应位于光标右侧不遮挡末字')
    assert.ok(left960 + logic.SICKLE_ICON_SIZE + logic.SICKLE_EDGE_PADDING <= 348)

    assert.equal(logic.computeSickleLeft({ caretOffsetX: 586, containerWidth: 588 }), 563)
    assert.equal(logic.computeSickleLeft({ caretOffsetX: -30, containerWidth: 588 }), 0)
    assert.equal(logic.computeSickleLeft({ caretOffsetX: 10, containerWidth: 16 }), null)
  })

  it('adjusts horizontal scroll only when caret leaves the visible window or overflow shrinks', () => {
    // 无需滚动时归零
    assert.equal(
      logic.computeHorizontalScrollLeft({
        caretOffsetX: 120,
        scrollLeft: 40,
        clientWidth: 588,
        scrollWidth: 588,
      }),
      0,
    )
    // 中间编辑且光标在可见区内时保持当前滚动位置，不强拉到末尾
    assert.equal(
      logic.computeHorizontalScrollLeft({
        caretOffsetX: 168,
        scrollLeft: 0,
        clientWidth: 588,
        scrollWidth: 1163,
      }),
      0,
    )
    assert.equal(
      logic.computeHorizontalScrollLeft({
        caretOffsetX: 240,
        scrollLeft: 200,
        clientWidth: 588,
        scrollWidth: 1163,
      }),
      200,
    )
    // 光标超出右缘时仅向右滚动到可见边界
    assert.equal(
      logic.computeHorizontalScrollLeft({
        caretOffsetX: 620,
        scrollLeft: 200,
        clientWidth: 588,
        scrollWidth: 1163,
      }),
      236,
    )
    // 光标超出左缘时仅向左滚动到可见边界
    assert.equal(
      logic.computeHorizontalScrollLeft({
        caretOffsetX: -16,
        scrollLeft: 200,
        clientWidth: 588,
        scrollWidth: 1163,
      }),
      180,
    )
  })

  it('eliminates nbsp pseudo-placeholder from SpecialInput.vue', () => {
    const sfcSource = readFileSync(
      path.join(rootDir, 'src/components/SearchInput/SpecialInput.vue'),
      'utf8',
    )
    assert.equal(sfcSource.includes('&nbsp;'), false, 'SpecialInput.vue should not inject &nbsp; placeholder')
  })
})

describe('search suggestion keyboard navigation and stale response guards', () => {
  it('cycles active index with ArrowDown/ArrowUp and returns -1 for empty lists', () => {
    assert.equal(suggestionNav.moveSuggestionIndex(-1, 0, 'next'), -1)
    assert.equal(suggestionNav.moveSuggestionIndex(-1, 0, 'prev'), -1)

    // 从无选中态开始：下键选首条，上键选末条
    assert.equal(suggestionNav.moveSuggestionIndex(-1, 4, 'next'), 0)
    assert.equal(suggestionNav.moveSuggestionIndex(-1, 4, 'prev'), 3)

    // 正常递增递减及首尾循环
    assert.equal(suggestionNav.moveSuggestionIndex(0, 4, 'next'), 1)
    assert.equal(suggestionNav.moveSuggestionIndex(3, 4, 'next'), 0)
    assert.equal(suggestionNav.moveSuggestionIndex(2, 4, 'prev'), 1)
    assert.equal(suggestionNav.moveSuggestionIndex(0, 4, 'prev'), 3)

    // 单条建议下按键始终稳定选中第 0 条
    assert.equal(suggestionNav.moveSuggestionIndex(-1, 1, 'next'), 0)
    assert.equal(suggestionNav.moveSuggestionIndex(0, 1, 'next'), 0)
    assert.equal(suggestionNav.moveSuggestionIndex(0, 1, 'prev'), 0)
  })

  it('resolves Enter submission to the selected suggestion or falls back to raw input', () => {
    const suggestions = [{ title: '星露谷攻略' }, { title: '星露谷百科' }]
    assert.equal(suggestionNav.resolveSearchSubmissionKeyword('星露谷', suggestions, 0), '星露谷攻略')
    assert.equal(suggestionNav.resolveSearchSubmissionKeyword('星露谷', suggestions, 1), '星露谷百科')
    assert.equal(suggestionNav.resolveSearchSubmissionKeyword('  星露谷  ', suggestions, -1), '星露谷')
    assert.equal(suggestionNav.resolveSearchSubmissionKeyword('星露谷', suggestions, 9), '星露谷')
    assert.equal(suggestionNav.resolveSearchSubmissionKeyword('', [], -1), '')
  })

  it('rejects stale, cleared, engine-switched, or post-Esc late suggestion responses', () => {
    const validGuard = {
      requestId: 3,
      latestRequestId: 3,
      requestKeyword: '星露谷',
      currentInputValue: ' 星露谷 ',
      requestEngineKey: 'baidu:baidu',
      currentEngineKey: 'baidu:baidu',
    }
    assert.equal(suggestionNav.shouldApplySuggestionResponse(validGuard), true)

    // Esc 或新请求使 latestRequestId 递增后，迟到响应不得重开列表
    assert.equal(
      suggestionNav.shouldApplySuggestionResponse({ ...validGuard, latestRequestId: 4 }),
      false,
    )
    // 输入变化或清空后，旧关键词响应被拒绝
    assert.equal(
      suggestionNav.shouldApplySuggestionResponse({ ...validGuard, currentInputValue: '星露谷物语' }),
      false,
    )
    assert.equal(
      suggestionNav.shouldApplySuggestionResponse({ ...validGuard, currentInputValue: '' }),
      false,
    )
    // 切换搜索引擎后，旧引擎响应被拒绝
    assert.equal(
      suggestionNav.shouldApplySuggestionResponse({ ...validGuard, currentEngineKey: 'google:google' }),
      false,
    )
  })

  it('scrolls narrow suggestion lists just enough to keep the active option visible', () => {
    // 选项已在可视区内时保持当前滚动位置
    assert.equal(
      suggestionNav.computeSuggestionScrollTop({
        itemTop: 244,
        itemBottom: 284,
        listTop: 200,
        listBottom: 360,
        currentScrollTop: 40,
        paddingTop: 4,
        paddingBottom: 4,
      }),
      40,
    )
    // 选项超出底部时向下滚入可视区并保留下内边距
    assert.equal(
      suggestionNav.computeSuggestionScrollTop({
        itemTop: 344,
        itemBottom: 384,
        listTop: 200,
        listBottom: 360,
        currentScrollTop: 40,
        paddingTop: 4,
        paddingBottom: 4,
      }),
      68,
    )
    // 选项超出顶部时向上滚入可视区并保留上内边距
    assert.equal(
      suggestionNav.computeSuggestionScrollTop({
        itemTop: 184,
        itemBottom: 224,
        listTop: 200,
        listBottom: 360,
        currentScrollTop: 80,
        paddingTop: 4,
        paddingBottom: 4,
      }),
      60,
    )
    // 首项循环跳回顶部时不会出现负值 scrollTop
    assert.equal(
      suggestionNav.computeSuggestionScrollTop({
        itemTop: 100,
        itemBottom: 140,
        listTop: 200,
        listBottom: 360,
        currentScrollTop: 60,
        paddingTop: 4,
        paddingBottom: 4,
      }),
      0,
    )
  })

  it('unifies highlight to a single row, filters stationary pointer, and skips unchanged input updates', () => {
    // 键盘有选中时仅突出回车目标，静止悬停项不得叠加高亮
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(0, 2, 10), 0)
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(5, 2, 10), 5)
    // 无键盘选中时才展示鼠标悬停项
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(-1, 2, 10), 2)
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(-1, -1, 10), -1)
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(0, 2, 0), -1)
    assert.equal(suggestionNav.resolveHighlightedSuggestionIndex(-1, 12, 10), -1)

    // 指针真实位移判定：静止同坐标返回 false，位移返回 true
    assert.equal(suggestionNav.hasPointerMoved(null, { x: 400, y: 300 }), true)
    assert.equal(suggestionNav.hasPointerMoved({ x: 400, y: 300 }, { x: 400, y: 300 }), false)
    assert.equal(suggestionNav.hasPointerMoved({ x: 400, y: 300 }, { x: 401, y: 300 }), true)
    assert.equal(suggestionNav.hasPointerMoved({ x: 400, y: 300 }, { x: 400, y: 340 }), true)

    // 同值更新跳过重复请求与重置，避免 Esc 后空组合结束重开建议
    assert.equal(suggestionNav.hasSearchInputChanged('星露谷物语', '星露谷物语'), false)
    assert.equal(suggestionNav.hasSearchInputChanged('', ''), false)
    assert.equal(suggestionNav.hasSearchInputChanged('星露谷物语', '星露谷物语攻略'), true)
    assert.equal(suggestionNav.hasSearchInputChanged('星露谷物语', ''), true)

    // 校验无障碍 combobox <-> listbox 关联与移除裸 &:hover 双高亮
    const specialSource = readFileSync(
      path.join(rootDir, 'src/components/SearchInput/SpecialInput.vue'),
      'utf8',
    )
    const quickJumpSource = readFileSync(
      path.join(rootDir, 'src/components/SearchInput/QuickJump.vue'),
      'utf8',
    )
    assert.match(specialSource, /role="combobox"/)
    assert.match(specialSource, /:aria-controls="/)
    assert.match(specialSource, /:aria-label="\$t\('form\.placeholderSearch'\)"/)
    assert.match(quickJumpSource, /role="listbox"/)
    assert.match(quickJumpSource, /:aria-label="\$t\('form\.placeholderSearch'\)"/)
    assert.equal(quickJumpSource.includes('&:hover'), false, 'QuickJump.vue should not mix native :hover with .is-active')
  })
})
