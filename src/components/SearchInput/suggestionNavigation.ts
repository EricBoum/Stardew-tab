// 搜索建议键盘导航、提交目标解析、异步响应有效性判定与列表滚动计算

export type SuggestionNavDirection = 'next' | 'prev'

export interface SuggestionOptionLike {
  title: string
}

export interface SuggestionResponseGuard {
  requestId: number
  latestRequestId: number
  requestKeyword: string
  currentInputValue: string
  requestEngineKey: string
  currentEngineKey: string
}

export interface SuggestionScrollInput {
  itemTop: number
  itemBottom: number
  listTop: number
  listBottom: number
  currentScrollTop: number
  paddingTop?: number
  paddingBottom?: number
}

export interface PointerPoint {
  x: number
  y: number
}

// 判定输入值是否真正变化，避免同值事件触发重复建议请求或在 Esc 后重开列表
export const hasSearchInputChanged = (previousValue: string, nextValue: string): boolean => {
  return previousValue !== nextValue
}

// 统一计算列表当前唯一高亮行索引：键盘有选中时仅突出回车目标，无键盘选择时才回退到鼠标悬停项
export const resolveHighlightedSuggestionIndex = (
  activeIndex: number,
  hoveredIndex: number,
  count: number,
): number => {
  if (count <= 0) {
    return -1
  }
  if (activeIndex >= 0 && activeIndex < count) {
    return activeIndex
  }
  if (hoveredIndex >= 0 && hoveredIndex < count) {
    return hoveredIndex
  }
  return -1
}

// 判断指针是否相对上次记录发生真实位移，过滤静止鼠标及列表自动滚动引发的误触
export const hasPointerMoved = (
  previous: PointerPoint | null,
  next: PointerPoint,
): boolean => {
  if (!previous) {
    return true
  }
  return previous.x !== next.x || previous.y !== next.y
}

// 在可见建议列表内循环切换选中项索引；列表为空时始终返回 -1
export const moveSuggestionIndex = (
  currentIndex: number,
  count: number,
  direction: SuggestionNavDirection,
): number => {
  if (count <= 0) {
    return -1
  }
  if (direction === 'next') {
    if (currentIndex < 0 || currentIndex >= count - 1) {
      return 0
    }
    return currentIndex + 1
  }
  if (currentIndex <= 0 || currentIndex >= count) {
    return count - 1
  }
  return currentIndex - 1
}

// 解析回车提交的搜索词：存在有效选中建议时提交该项，否则回退提交用户输入原文
export const resolveSearchSubmissionKeyword = (
  inputValue: string,
  suggestions: readonly SuggestionOptionLike[],
  activeIndex: number,
): string => {
  if (activeIndex >= 0 && activeIndex < suggestions.length) {
    const selectedTitle = suggestions[activeIndex]?.title?.trim() ?? ''
    if (selectedTitle.length > 0) {
      return selectedTitle
    }
  }
  return inputValue.trim()
}

// 校验异步返回的建议是否仍匹配最新请求、当前关键词与当前引擎，防止过期或 Esc 后迟到响应重开列表
export const shouldApplySuggestionResponse = (guard: SuggestionResponseGuard): boolean => {
  if (guard.requestId !== guard.latestRequestId) {
    return false
  }
  const normalizedRequestKeyword = guard.requestKeyword.trim()
  if (!normalizedRequestKeyword) {
    return false
  }
  if (normalizedRequestKeyword !== guard.currentInputValue.trim()) {
    return false
  }
  return guard.requestEngineKey === guard.currentEngineKey
}

// 计算使当前高亮项完整落入建议列表可视区所需的容器 scrollTop，不滚动外层视口
export const computeSuggestionScrollTop = (input: SuggestionScrollInput): number => {
  const paddingTop = input.paddingTop ?? 0
  const paddingBottom = input.paddingBottom ?? 0
  const visibleTop = input.listTop + paddingTop
  const visibleBottom = input.listBottom - paddingBottom

  if (input.itemTop < visibleTop) {
    return Math.max(0, input.currentScrollTop - (visibleTop - input.itemTop))
  }
  if (input.itemBottom > visibleBottom) {
    return Math.max(0, input.currentScrollTop + (input.itemBottom - visibleBottom))
  }
  return Math.max(0, input.currentScrollTop)
}
