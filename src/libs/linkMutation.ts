import type { LINK_ITEM_TYPE, TAB_ITEM } from './const/type'
import { isValidLinkId } from './linkDragMerge'

export type LinkMutationMode = 'create' | 'edit'

export type LinkSaveFailureReason =
  | 'invalid-target'
  | 'target-missing'
  | 'target-moved'
  | 'parent-missing'
  | 'target-full'
  | 'id-conflict'
  | 'storage-failed'

export interface LinkSaveResult {
  ok: boolean;
  reason?: LinkSaveFailureReason;
}

export interface CommonLinkMutationIntent {
  mode: LinkMutationMode;
  data: LINK_ITEM_TYPE;
  targetId?: string | number;
}

export interface FolderLinkMutationIntent {
  mode: LinkMutationMode;
  tabId: string | number;
  data: LINK_ITEM_TYPE;
  targetId?: string | number;
}

export interface LinkTabMutationIntent {
  mode: LinkMutationMode;
  data: Partial<TAB_ITEM>;
  targetId?: string | number;
}

export type CommonLinkMutationPlan =
  | {
      status: 'apply';
      nextCommonList: LINK_ITEM_TYPE[];
    }
  | {
      status: 'abort';
      reason: LinkSaveFailureReason;
    }

export type FolderLinkMutationPlan =
  | {
      status: 'apply';
      nextAllLinkList: TAB_ITEM[];
    }
  | {
      status: 'abort';
      reason: LinkSaveFailureReason;
    }

export type LinkTabMutationPlan =
  | {
      status: 'apply';
      nextAllLinkList: TAB_ITEM[];
    }
  | {
      status: 'abort';
      reason: LinkSaveFailureReason;
    }

const cloneItem = (item: LINK_ITEM_TYPE): LINK_ITEM_TYPE => ({ ...item })

const cloneTab = (tab: TAB_ITEM): TAB_ITEM => ({
  ...tab,
  list: Array.isArray(tab.list) ? tab.list.map(cloneItem) : []
})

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

// 收集已有标识集合，保证新增时生成的 ID 不与当前常用栏或分类列表碰撞
const collectUsedLinkIds = (
  commonList: LINK_ITEM_TYPE[] = [],
  allLinkList: TAB_ITEM[] = []
): Set<string | number> => {
  const used = new Set<string | number>()
  for (const item of commonList) {
    if (isValidLinkId(item?.id)) {
      used.add(item.id)
    }
  }
  for (const tab of allLinkList) {
    if (!Array.isArray(tab?.list)) continue
    for (const item of tab.list) {
      if (isValidLinkId(item?.id)) {
        used.add(item.id)
      }
    }
  }
  return used
}

const allocateUniqueId = (
  preferredId: unknown,
  usedIds: Set<string | number>,
  now: number = Date.now()
): string | number => {
  if (isValidLinkId(preferredId) && !usedIds.has(preferredId)) {
    return preferredId
  }
  let candidate = now
  while (usedIds.has(candidate)) {
    candidate += 1
  }
  return candidate
}

const existsInFolders = (
  allLinkList: TAB_ITEM[] | undefined,
  itemId: string | number,
  excludeTabIndex = -1
): boolean => {
  if (!Array.isArray(allLinkList)) {
    return false
  }
  for (let i = 0; i < allLinkList.length; i++) {
    if (i === excludeTabIndex) continue
    const list = allLinkList[i]?.list
    if (Array.isArray(list) && list.some((item) => item?.id === itemId)) {
      return true
    }
  }
  return false
}

// 规划常用栏链接的新增与编辑：编辑时按稳定 ID 校验，目标已被删除或移走时安全中止
export const planCommonLinkMutation = (
  state: { commonList: LINK_ITEM_TYPE[]; allLinkList?: TAB_ITEM[] },
  intent: CommonLinkMutationIntent,
  limits: { maxCommonNum: number }
): CommonLinkMutationPlan => {
  const latestCommonList = Array.isArray(state.commonList) ? state.commonList : []

  if (intent.mode === 'create') {
    if (latestCommonList.length >= limits.maxCommonNum) {
      return { status: 'abort', reason: 'target-full' }
    }
    const usedIds = collectUsedLinkIds(latestCommonList, state.allLinkList)
    const nextId = allocateUniqueId(intent.data?.id, usedIds)
    const nextItem: LINK_ITEM_TYPE = {
      ...cloneItem(intent.data),
      id: nextId,
      parentId: ''
    }
    return {
      status: 'apply',
      nextCommonList: [ ...latestCommonList.map(cloneItem), nextItem ]
    }
  }

  const targetId = intent.targetId ?? intent.data?.id
  if (!isValidLinkId(targetId)) {
    return { status: 'abort', reason: 'invalid-target' }
  }

  const lookup = findUniqueItemIndex(latestCommonList, targetId)
  if (lookup.status === 'duplicate') {
    return { status: 'abort', reason: 'id-conflict' }
  }
  if (lookup.status === 'missing') {
    const movedToFolder = existsInFolders(state.allLinkList, targetId)
    return {
      status: 'abort',
      reason: movedToFolder ? 'target-moved' : 'target-missing'
    }
  }

  // 目标仍在常用栏（包括被另一页合法重排到新位置）：在最新下标处更新字段
  const nextCommonList = latestCommonList.map((item, index) => {
    if (index !== lookup.index) {
      return cloneItem(item)
    }
    return {
      ...cloneItem(item),
      ...cloneItem(intent.data),
      id: item.id,
      parentId: ''
    }
  })

  return {
    status: 'apply',
    nextCommonList
  }
}

// 规划文件夹链接的新增与编辑：编辑时按稳定 ID 与原归属文件夹校验，禁止复活或跨栏重复写入
export const planFolderLinkMutation = (
  state: { allLinkList: TAB_ITEM[]; commonList?: LINK_ITEM_TYPE[] },
  intent: FolderLinkMutationIntent,
  limits: { maxCurrentNum: number }
): FolderLinkMutationPlan => {
  const latestAllLinkList = Array.isArray(state.allLinkList) ? state.allLinkList : []
  if (!isValidLinkId(intent.tabId)) {
    return { status: 'abort', reason: 'parent-missing' }
  }

  const tabLookup = findUniqueTabIndex(latestAllLinkList, intent.tabId)
  if (tabLookup.status === 'missing') {
    return { status: 'abort', reason: 'parent-missing' }
  }
  if (tabLookup.status === 'duplicate') {
    return { status: 'abort', reason: 'id-conflict' }
  }

  const targetTab = latestAllLinkList[tabLookup.index]
  const currentItems = Array.isArray(targetTab.list) ? targetTab.list : []

  if (intent.mode === 'create') {
    if (currentItems.length >= limits.maxCurrentNum) {
      return { status: 'abort', reason: 'target-full' }
    }
    const usedIds = collectUsedLinkIds(state.commonList, latestAllLinkList)
    const nextId = allocateUniqueId(intent.data?.id, usedIds)
    const nextItem: LINK_ITEM_TYPE = {
      ...cloneItem(intent.data),
      id: nextId,
      parentId: targetTab.id
    }
    const nextAllLinkList = latestAllLinkList.map((tab, index) => {
      if (index !== tabLookup.index) {
        return cloneTab(tab)
      }
      return {
        ...cloneTab(tab),
        list: [ ...currentItems.map(cloneItem), nextItem ]
      }
    })
    return {
      status: 'apply',
      nextAllLinkList
    }
  }

  const targetId = intent.targetId ?? intent.data?.id
  if (!isValidLinkId(targetId)) {
    return { status: 'abort', reason: 'invalid-target' }
  }

  const itemLookup = findUniqueItemIndex(currentItems, targetId)
  if (itemLookup.status === 'duplicate') {
    return { status: 'abort', reason: 'id-conflict' }
  }
  if (itemLookup.status === 'missing') {
    const movedToCommon = Array.isArray(state.commonList) && state.commonList.some((item) => item?.id === targetId)
    const movedToOtherFolder = existsInFolders(latestAllLinkList, targetId, tabLookup.index)
    return {
      status: 'abort',
      reason: movedToCommon || movedToOtherFolder ? 'target-moved' : 'target-missing'
    }
  }

  // 目标仍在原文件夹（含合法同栏重排后的新下标）：按最新位置合并字段，保留最新顺序
  const nextAllLinkList = latestAllLinkList.map((tab, index) => {
    if (index !== tabLookup.index) {
      return cloneTab(tab)
    }
    return {
      ...cloneTab(tab),
      list: currentItems.map((item, itemIdx) => {
        if (itemIdx !== itemLookup.index) {
          return cloneItem(item)
        }
        return {
          ...cloneItem(item),
          ...cloneItem(intent.data),
          id: item.id,
          parentId: targetTab.id
        }
      })
    }
  })

  return {
    status: 'apply',
    nextAllLinkList
  }
}

// 规划分类的新增与改名：编辑时严格要求分类仍存在，并保留其最新链接列表不覆盖
export const planLinkTabMutation = (
  allLinkList: TAB_ITEM[],
  intent: LinkTabMutationIntent
): LinkTabMutationPlan => {
  const latestAllLinkList = Array.isArray(allLinkList) ? allLinkList : []

  if (intent.mode === 'create') {
    const usedIds = new Set<string | number>()
    for (const tab of latestAllLinkList) {
      if (isValidLinkId(tab?.id)) {
        usedIds.add(tab.id)
      }
    }
    const nextId = allocateUniqueId(intent.data?.id, usedIds)
    const nextTab: TAB_ITEM = {
      name: typeof intent.data?.name === 'string' ? intent.data.name : '',
      id: nextId,
      list: Array.isArray(intent.data?.list) ? intent.data.list.map(cloneItem) : []
    }
    return {
      status: 'apply',
      nextAllLinkList: [ ...latestAllLinkList.map(cloneTab), nextTab ]
    }
  }

  const targetId = intent.targetId ?? intent.data?.id
  if (!isValidLinkId(targetId)) {
    return { status: 'abort', reason: 'invalid-target' }
  }

  const tabLookup = findUniqueTabIndex(latestAllLinkList, targetId)
  if (tabLookup.status === 'missing') {
    return { status: 'abort', reason: 'target-missing' }
  }
  if (tabLookup.status === 'duplicate') {
    return { status: 'abort', reason: 'id-conflict' }
  }

  const nextAllLinkList = latestAllLinkList.map((tab, index) => {
    const cloned = cloneTab(tab)
    if (index !== tabLookup.index) {
      return cloned
    }
    return {
      ...cloned,
      name: typeof intent.data?.name === 'string' ? intent.data.name : cloned.name,
      id: cloned.id,
      list: cloned.list
    }
  })

  return {
    status: 'apply',
    nextAllLinkList
  }
}
