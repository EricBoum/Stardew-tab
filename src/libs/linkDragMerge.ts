import type { LINK_ITEM_TYPE, TAB_ITEM } from './const/type'

export type LinkDragListType = 'common' | 'current'

export interface LinkDragIntent {
  fromType: LinkDragListType;
  toType: LinkDragListType;
  tabId: string | number;
  itemId: string | number;
  oldIndex: number;
  newIndex: number;
  // 拖拽后目标列表中位于被拖项前面的邻近项 ID（按从紧邻到远排列）
  prevIds: (string | number)[];
  // 拖拽后目标列表中位于被拖项后面的邻近项 ID（按从紧邻到远排列）
  nextIds: (string | number)[];
}

export interface LinkDragLimits {
  maxCommonNum: number;
  maxCurrentNum: number;
}

export interface LinkDragState {
  commonList: LINK_ITEM_TYPE[];
  allLinkList: TAB_ITEM[];
}

export interface LinkDragAnchors {
  placedIndex: number;
  prevIds: (string | number)[];
  nextIds: (string | number)[];
}

export type LinkDragAbortReason =
  | 'invalid-intent'
  | 'invalid-item-id'
  | 'target-tab-missing'
  | 'duplicate-tab-id'
  | 'item-missing'
  | 'duplicate-source-id'
  | 'target-full'
  | 'id-conflict'

export type LinkDragMergePlan =
  | {
      status: 'apply';
      writeCommon: boolean;
      writeLinks: boolean;
      nextCommonList: LINK_ITEM_TYPE[];
      nextAllLinkList: TAB_ITEM[];
    }
  | {
      status: 'noop';
      reason: 'unchanged';
    }
  | {
      status: 'abort';
      reason: LinkDragAbortReason;
    }

// 校验链接或分类 ID 是否为有效标识
export const isValidLinkId = (id: unknown): id is string | number => {
  if (typeof id === 'string') {
    return id.trim().length > 0
  }
  return typeof id === 'number' && Number.isFinite(id)
}

// 从拖拽结束后的本地目标列表提取被拖项的前后邻近锚点 ID
export const buildDragAnchors = (
  targetListAfterDrop: LINK_ITEM_TYPE[],
  itemId: string | number,
  reportedIndex?: number
): LinkDragAnchors | null => {
  if (!Array.isArray(targetListAfterDrop) || !isValidLinkId(itemId)) {
    return null
  }

  let matchedCount = 0
  let firstIndex = -1
  for (let i = 0; i < targetListAfterDrop.length; i++) {
    if (targetListAfterDrop[i]?.id === itemId) {
      matchedCount += 1
      if (firstIndex === -1) {
        firstIndex = i
      }
    }
  }

  // 若拖拽后本地列表缺失该项或出现同 ID 重复，则放弃本次定位
  if (matchedCount !== 1) {
    return null
  }

  const placedIndex =
    typeof reportedIndex === 'number' &&
    reportedIndex >= 0 &&
    reportedIndex < targetListAfterDrop.length &&
    targetListAfterDrop[reportedIndex]?.id === itemId
      ? reportedIndex
      : firstIndex

  const prevIds = targetListAfterDrop
    .slice(0, placedIndex)
    .reverse()
    .map((item) => item?.id)
    .filter(isValidLinkId)

  const nextIds = targetListAfterDrop
    .slice(placedIndex + 1)
    .map((item) => item?.id)
    .filter(isValidLinkId)

  return {
    placedIndex,
    prevIds,
    nextIds
  }
}

const findFirstAnchorIndex = (
  list: LINK_ITEM_TYPE[],
  anchorIds: (string | number)[]
): number => {
  for (const anchorId of anchorIds) {
    const matchedIndex = list.findIndex((item) => item?.id === anchorId)
    if (matchedIndex !== -1) {
      return matchedIndex
    }
  }
  return -1
}

// 基于最新列表与拖拽邻近锚点解析插入位置，保证未受影响项及其他标签页新增项不被覆盖
export const resolveAnchorInsertIndex = (
  remaining: LINK_ITEM_TYPE[],
  prevIds: (string | number)[],
  nextIds: (string | number)[],
  fallbackIndex: number,
  preferNext: boolean
): number => {
  if (remaining.length === 0) {
    return 0
  }

  if (prevIds.length === 0) {
    const nextMatch = findFirstAnchorIndex(remaining, nextIds)
    return nextMatch !== -1 ? nextMatch : 0
  }

  if (nextIds.length === 0) {
    const prevMatch = findFirstAnchorIndex(remaining, prevIds)
    return prevMatch !== -1 ? prevMatch + 1 : remaining.length
  }

  if (preferNext) {
    const nextMatch = findFirstAnchorIndex(remaining, nextIds)
    if (nextMatch !== -1) {
      return nextMatch
    }
    const prevMatch = findFirstAnchorIndex(remaining, prevIds)
    if (prevMatch !== -1) {
      return prevMatch + 1
    }
  } else {
    const prevMatch = findFirstAnchorIndex(remaining, prevIds)
    if (prevMatch !== -1) {
      return prevMatch + 1
    }
    const nextMatch = findFirstAnchorIndex(remaining, nextIds)
    if (nextMatch !== -1) {
      return nextMatch
    }
  }

  const safeIndex = Number.isFinite(fallbackIndex) ? Math.floor(fallbackIndex) : remaining.length
  return Math.max(0, Math.min(safeIndex, remaining.length))
}

const findUniqueItemIndex = (
  list: LINK_ITEM_TYPE[],
  itemId: string | number
): { status: 'found'; index: number } | { status: 'missing' } | { status: 'duplicate' } => {
  let foundIndex = -1
  for (let i = 0; i < list.length; i++) {
    if (list[i]?.id === itemId) {
      if (foundIndex !== -1) {
        return { status: 'duplicate' }
      }
      foundIndex = i
    }
  }
  if (foundIndex === -1) {
    return { status: 'missing' }
  }
  return { status: 'found', index: foundIndex }
}

const findUniqueTabIndex = (
  allLinkList: TAB_ITEM[],
  tabId: string | number
): { status: 'found'; index: number } | { status: 'missing' } | { status: 'duplicate' } => {
  let foundIndex = -1
  for (let i = 0; i < allLinkList.length; i++) {
    if (allLinkList[i]?.id === tabId) {
      if (foundIndex !== -1) {
        return { status: 'duplicate' }
      }
      foundIndex = i
    }
  }
  if (foundIndex === -1) {
    return { status: 'missing' }
  }
  return { status: 'found', index: foundIndex }
}

const cloneItem = (item: LINK_ITEM_TYPE): LINK_ITEM_TYPE => ({ ...item })

const replaceTabList = (
  allLinkList: TAB_ITEM[],
  tabIndex: number,
  nextList: LINK_ITEM_TYPE[]
): TAB_ITEM[] => {
  return allLinkList.map((tab, index) => {
    if (index !== tabIndex) {
      return {
        ...tab,
        list: Array.isArray(tab.list) ? tab.list.map(cloneItem) : []
      }
    }
    return {
      ...tab,
      list: nextList.map(cloneItem)
    }
  })
}

export interface ContextMenuLinkTarget {
  type: LinkDragListType;
  id: string | number;
  index: number;
  tabId?: string | number;
}

export interface ContextMenuTabTarget {
  id: string | number;
  index: number;
}

// 校验右键菜单绑定的链接对象是否仍在原列表与原位置，防止跨页重排或删除后按旧下标误操作其他对象
export const resolveContextMenuLinkTarget = (
  list: LINK_ITEM_TYPE[],
  target: ContextMenuLinkTarget | null | undefined,
  currentTabId?: string | number
): LINK_ITEM_TYPE | null => {
  if (!target || !Array.isArray(list) || !isValidLinkId(target.id)) {
    return null
  }
  if (target.type === 'current' && target.tabId !== currentTabId) {
    return null
  }
  if (!Number.isInteger(target.index) || target.index < 0 || target.index >= list.length) {
    return null
  }
  const candidate = list[target.index]
  if (!candidate || candidate.id !== target.id) {
    return null
  }
  return candidate
}

// 校验分类右键菜单绑定的分类对象是否仍在原位置且未发生对象替换
export const resolveContextMenuTabTarget = (
  list: TAB_ITEM[],
  target: ContextMenuTabTarget | null | undefined
): TAB_ITEM | null => {
  if (!target || !Array.isArray(list) || !isValidLinkId(target.id)) {
    return null
  }
  if (!Number.isInteger(target.index) || target.index < 0 || target.index >= list.length) {
    return null
  }
  const candidate = list[target.index]
  if (!candidate || candidate.id !== target.id) {
    return null
  }
  return candidate
}

// 基于最新持久化数据规划拖拽合并结果：只更新受影响的列表，冲突或陈旧目标安全中止
export const planLinkDragMerge = (
  state: LinkDragState,
  intent: LinkDragIntent,
  limits: LinkDragLimits
): LinkDragMergePlan => {
  if (
    (intent.fromType !== 'common' && intent.fromType !== 'current') ||
    (intent.toType !== 'common' && intent.toType !== 'current')
  ) {
    return { status: 'abort', reason: 'invalid-intent' }
  }

  if (!isValidLinkId(intent.itemId)) {
    return { status: 'abort', reason: 'invalid-item-id' }
  }

  const latestCommonList = Array.isArray(state.commonList) ? state.commonList : []
  const latestAllLinkList = Array.isArray(state.allLinkList) ? state.allLinkList : []

  const involvesCurrent = intent.fromType === 'current' || intent.toType === 'current'
  let tabIndex = -1
  if (involvesCurrent) {
    if (!isValidLinkId(intent.tabId)) {
      return { status: 'abort', reason: 'target-tab-missing' }
    }
    const tabLookup = findUniqueTabIndex(latestAllLinkList, intent.tabId)
    if (tabLookup.status === 'missing') {
      return { status: 'abort', reason: 'target-tab-missing' }
    }
    if (tabLookup.status === 'duplicate') {
      return { status: 'abort', reason: 'duplicate-tab-id' }
    }
    tabIndex = tabLookup.index
  }

  // 同栏重排：仅操作单个目标列表，绝不覆盖另一个列表
  if (intent.fromType === intent.toType) {
    if (intent.oldIndex === intent.newIndex) {
      return { status: 'noop', reason: 'unchanged' }
    }

    const latestList =
      intent.fromType === 'common'
        ? latestCommonList
        : Array.isArray(latestAllLinkList[tabIndex]?.list)
          ? latestAllLinkList[tabIndex].list!
          : []

    const itemLookup = findUniqueItemIndex(latestList, intent.itemId)
    if (itemLookup.status === 'missing') {
      return { status: 'abort', reason: 'item-missing' }
    }
    if (itemLookup.status === 'duplicate') {
      return { status: 'abort', reason: 'duplicate-source-id' }
    }

    const latestItem = cloneItem(latestList[itemLookup.index])
    const remaining = latestList
      .filter((_, index) => index !== itemLookup.index)
      .map(cloneItem)

    const insertIndex = resolveAnchorInsertIndex(
      remaining,
      intent.prevIds,
      intent.nextIds,
      intent.newIndex,
      intent.newIndex < intent.oldIndex
    )

    if (insertIndex === itemLookup.index) {
      return { status: 'noop', reason: 'unchanged' }
    }

    const reordered = [
      ...remaining.slice(0, insertIndex),
      latestItem,
      ...remaining.slice(insertIndex)
    ]

    if (intent.fromType === 'common') {
      return {
        status: 'apply',
        writeCommon: true,
        writeLinks: false,
        nextCommonList: reordered,
        nextAllLinkList: latestAllLinkList
      }
    }

    return {
      status: 'apply',
      writeCommon: false,
      writeLinks: true,
      nextCommonList: latestCommonList,
      nextAllLinkList: replaceTabList(latestAllLinkList, tabIndex, reordered)
    }
  }

  // 跨栏移动：先全量校验源项、目标容量与 ID 冲突，确保两边一致且 parentId 正确
  const targetTab = latestAllLinkList[tabIndex]
  const currentTabItems = Array.isArray(targetTab.list) ? targetTab.list : []
  const sourceList = intent.fromType === 'common' ? latestCommonList : currentTabItems
  const targetList = intent.toType === 'common' ? latestCommonList : currentTabItems
  const maxTargetLength =
    intent.toType === 'common' ? limits.maxCommonNum : limits.maxCurrentNum

  const sourceLookup = findUniqueItemIndex(sourceList, intent.itemId)
  if (sourceLookup.status === 'missing') {
    return { status: 'abort', reason: 'item-missing' }
  }
  if (sourceLookup.status === 'duplicate') {
    return { status: 'abort', reason: 'duplicate-source-id' }
  }

  if (targetList.length >= maxTargetLength) {
    return { status: 'abort', reason: 'target-full' }
  }

  if (targetList.some((item) => item?.id === intent.itemId)) {
    return { status: 'abort', reason: 'id-conflict' }
  }

  const latestItem = cloneItem(sourceList[sourceLookup.index])
  const movedItem: LINK_ITEM_TYPE = {
    ...latestItem,
    parentId: intent.toType === 'current' ? targetTab.id : ''
  }

  const nextSourceList = sourceList
    .filter((_, index) => index !== sourceLookup.index)
    .map(cloneItem)

  const targetCloned = targetList.map(cloneItem)
  const insertIndex = resolveAnchorInsertIndex(
    targetCloned,
    intent.prevIds,
    intent.nextIds,
    intent.newIndex,
    false
  )

  const nextTargetList = [
    ...targetCloned.slice(0, insertIndex),
    movedItem,
    ...targetCloned.slice(insertIndex)
  ]

  if (intent.fromType === 'common' && intent.toType === 'current') {
    return {
      status: 'apply',
      writeCommon: true,
      writeLinks: true,
      nextCommonList: nextSourceList,
      nextAllLinkList: replaceTabList(latestAllLinkList, tabIndex, nextTargetList)
    }
  }

  return {
    status: 'apply',
    writeCommon: true,
    writeLinks: true,
    nextCommonList: nextTargetList,
    nextAllLinkList: replaceTabList(latestAllLinkList, tabIndex, nextSourceList)
  }
}
