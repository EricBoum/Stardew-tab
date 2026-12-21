// 搜索输入框纯逻辑工具：纯文本规范化、选区粘贴拼接、删除判定、镰刀定位与横向滚动计算

export const SICKLE_ICON_SIZE = 20
export const SICKLE_CARET_GAP = 8
export const SICKLE_EDGE_PADDING = 5
export const SICKLE_RESERVE_WIDTH = SICKLE_CARET_GAP + SICKLE_ICON_SIZE + SICKLE_EDGE_PADDING + 1
export const CARET_SCROLL_PADDING = 4

export interface PasteResult {
  value: string
  caretOffset: number
}

export interface DeleteSickleContext {
  inputType?: string
  pendingDeleteKey: boolean
  previousText: string
  nextText: string
}

export interface SicklePositionInput {
  caretOffsetX: number
  containerWidth: number
  sickleSize?: number
  gap?: number
  edgePadding?: number
}

export interface HorizontalScrollInput {
  caretOffsetX: number
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
  padding?: number
}

const clamp = (value: number, min: number, max: number): number => {
  return Math.min(Math.max(value, min), max)
}

// 判断剪贴板是否包含可粘贴的纯文本；保留合法空格，不对其做 trim
export const hasPasteablePlainText = (raw: string | null | undefined): boolean => {
  return typeof raw === 'string' && raw.length > 0
}

// 规范化单行搜索文本：将不间断空格与换行统一为普通空格，保留首尾及中间空格供搜索提交时再做 trim
export const normalizeSearchInputText = (raw: string): string => {
  if (!raw) {
    return ''
  }
  return raw.replace(/\r\n?|\n/g, ' ').replace(/\u00a0/g, ' ')
}

// 按光标或选区将纯文本插入当前内容；无纯文本时不改写现有内容与选区
export const applyPlainTextPaste = (
  currentValue: string,
  selectionStart: number,
  selectionEnd: number,
  pastedRawText: string,
): PasteResult => {
  const normalizedCurrent = normalizeSearchInputText(currentValue)
  const start = clamp(Math.min(selectionStart, selectionEnd), 0, normalizedCurrent.length)
  const end = clamp(Math.max(selectionStart, selectionEnd), 0, normalizedCurrent.length)
  if (!hasPasteablePlainText(pastedRawText)) {
    return {
      value: normalizedCurrent,
      caretOffset: end,
    }
  }
  const normalizedPaste = normalizeSearchInputText(pastedRawText)
  const value = normalizedCurrent.slice(0, start) + normalizedPaste + normalizedCurrent.slice(end)
  return {
    value,
    caretOffset: start + normalizedPaste.length,
  }
}

// 仅在实际删除且删除后仍有剩余内容时触发镰刀动画，删空或非删除输入立即抑制
export const shouldShowDeleteSickle = (context: DeleteSickleContext): boolean => {
  if (context.nextText.length === 0) {
    return false
  }
  const hasActualShrink = context.nextText.length < context.previousText.length
  if (!hasActualShrink) {
    return false
  }
  if (context.inputType) {
    return context.inputType.startsWith('delete')
  }
  return context.pendingDeleteKey
}

// 基于滚动后光标横坐标与输入区可用宽度计算镰刀 left，避免遮挡末字、越界、挤扁或遮挡清空按钮
export const computeSickleLeft = (input: SicklePositionInput): number | null => {
  const sickleSize = input.sickleSize ?? SICKLE_ICON_SIZE
  const gap = input.gap ?? SICKLE_CARET_GAP
  const edgePadding = input.edgePadding ?? SICKLE_EDGE_PADDING
  if (input.containerWidth < sickleSize) {
    return null
  }
  const maxLeft = Math.max(0, input.containerWidth - sickleSize - edgePadding)
  const preferredLeft = input.caretOffsetX + gap
  return clamp(preferredLeft, 0, maxLeft)
}

// 仅在光标超出可见区域或最大滚动距离缩小时调整 scrollLeft，避免中间编辑被强拉到末尾
export const computeHorizontalScrollLeft = (input: HorizontalScrollInput): number => {
  const padding = input.padding ?? CARET_SCROLL_PADDING
  const maxScrollLeft = Math.max(0, input.scrollWidth - input.clientWidth)
  if (maxScrollLeft === 0) {
    return 0
  }
  if (input.caretOffsetX < padding) {
    return clamp(input.scrollLeft + input.caretOffsetX - padding, 0, maxScrollLeft)
  }
  const rightBoundary = Math.max(padding, input.clientWidth - padding)
  if (input.caretOffsetX > rightBoundary) {
    return clamp(input.scrollLeft + input.caretOffsetX - rightBoundary, 0, maxScrollLeft)
  }
  return clamp(input.scrollLeft, 0, maxScrollLeft)
}
