import DEFAULT_LINK_LIST from '@/assets/json/link.json'
import COMMON_LINK_LIST from '@/assets/json/commonly.json'
import defaultWikiIcon from '@/assets/image/icon-library/artifacts/dwarf-scroll-i.png'
import { COMMON_LINK_LIST_KEY, LINK_LIST_KEY, MAX_COMMON_NUM, MAX_CURRENT_NUM } from '@/libs/const/index.ts'
import { readLatestLinkList, readLinkStorageValue, writeLinkStorageValue } from '@/libs/db/linkRepository'
import {
  planLinkDragMerge,
  type LinkDragAbortReason,
  type LinkDragIntent
} from '@/libs/linkDragMerge'
import {
  planCommonLinkMutation,
  planFolderLinkMutation,
  planLinkTabMutation,
  type LinkMutationMode,
  type LinkSaveResult
} from '@/libs/linkMutation'
import type { LINK_ITEM_TYPE, TAB_ITEM } from '@/libs/const/type'

export type { LinkMutationMode, LinkSaveFailureReason, LinkSaveResult } from '@/libs/linkMutation'

// 旧版默认 wiki 外链在部分网络环境下易加载失败，默认常用项改用单独静态引入的本地图标（不触发整套内置图标库加载）
const LEGACY_WIKI_FAVICON_URL = 'https://stardewvalleywiki.com/mediawiki/extensions/StardewValley/images/favicon.png'
const DEFAULT_COMMON_LINK_LIST: LINK_ITEM_TYPE[] = (COMMON_LINK_LIST as LINK_ITEM_TYPE[]).map((item) => {
  if (item.logo === LEGACY_WIKI_FAVICON_URL) {
    return {
      ...item,
      logo: defaultWikiIcon
    }
  }
  return item
})

// 防抖
export const debounce = (fn: Function, delay: number = 300) => {
  let timer: number | null = null
  const debounced = function (this: any) {
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      fn.apply(this, arguments)
    }, delay)
  }
  debounced.cancel = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }
  return debounced
}

const LINK_STORAGE_LOCK_NAME = 'stardew-tab-link-storage'
let localLinkWriteQueue: Promise<void> = Promise.resolve()

// 在本页串行队列与跨标签页 Web Locks 下执行链接存储读写临界区，防止并发覆写
const withLinkStorageLock = <T>(task: () => Promise<T>): Promise<T> => {
  const runWithCrossTabLock = async (): Promise<T> => {
    const lockManager = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (lockManager && typeof lockManager.request === 'function') {
      return lockManager.request(LINK_STORAGE_LOCK_NAME, async () => task())
    }
    return task()
  }

  const execution = localLinkWriteQueue
    .catch(() => {})
    .then(runWithCrossTabLock)

  localLinkWriteQueue = execution.then(
    () => undefined,
    () => undefined
  )

  return execution
}

const readLatestCommonLinks = () => readLatestLinkList(COMMON_LINK_LIST_KEY, DEFAULT_COMMON_LINK_LIST)

const writeCommonLinkListDataRaw = async (data: LINK_ITEM_TYPE[]): Promise<boolean> => {
  try {
    return await writeLinkStorageValue(COMMON_LINK_LIST_KEY, data)
  } catch (error) {
    console.warn('Failed to persist common link list', error)
    return false
  }
}

const readLatestFolders = () => readLatestLinkList(LINK_LIST_KEY, DEFAULT_LINK_LIST as TAB_ITEM[])

const writeLinkListDataRaw = async (data: TAB_ITEM[]): Promise<boolean> => {
  try {
    return await writeLinkStorageValue(LINK_LIST_KEY, data)
  } catch (error) {
    console.warn('Failed to persist folder link list', error)
    return false
  }
}

export interface ApplyLinkDragResult {
  applied: boolean;
  status: 'apply' | 'noop' | 'abort';
  reason?: LinkDragAbortReason | 'unchanged' | 'write-failed';
  writeCommon: boolean;
  writeLinks: boolean;
}

// 获取常用快捷链接
export const getCommonLinkData = async (): Promise<LINK_ITEM_TYPE[]> => {
  return readLinkStorageValue(COMMON_LINK_LIST_KEY, DEFAULT_COMMON_LINK_LIST)
}

// 批量替换常用快捷链接数据
export const replaceCommonLinkListData = async (data: LINK_ITEM_TYPE[]): Promise<boolean> => {
  return withLinkStorageLock(() => writeCommonLinkListDataRaw(data))
}

// 明确意图保存常用快捷链接（锁内读取最新数据并校验目标归属与容量）
export const saveCommonLink = async (
  data: LINK_ITEM_TYPE,
  options: { mode: LinkMutationMode; targetId?: string | number }
): Promise<LinkSaveResult> => {
  return withLinkStorageLock(async () => {
    const [ latestCommonList, latestAllLinkList ] = await Promise.all([
      readLatestCommonLinks(),
      readLatestFolders()
    ])
    if (!latestCommonList || !latestAllLinkList) return { ok: false, reason: 'storage-failed' }
    const plan = planCommonLinkMutation(
      { commonList: latestCommonList, allLinkList: latestAllLinkList },
      {
        mode: options.mode,
        data,
        targetId: options.targetId
      },
      { maxCommonNum: MAX_COMMON_NUM }
    )
    if (plan.status !== 'apply') {
      return { ok: false, reason: plan.reason }
    }
    const saved = await writeCommonLinkListDataRaw(plan.nextCommonList)
    return saved ? { ok: true } : { ok: false, reason: 'storage-failed' }
  })
}

// 明确意图保存文件夹内链接（锁内读取最新数据，按稳定身份和原归属文件夹校验）
export const saveFolderLink = async (
  data: LINK_ITEM_TYPE,
  options: { mode: LinkMutationMode; tabId: string | number; targetId?: string | number }
): Promise<LinkSaveResult> => {
  return withLinkStorageLock(async () => {
    const [ latestAllLinkList, latestCommonList ] = await Promise.all([
      readLatestFolders(),
      readLatestCommonLinks()
    ])
    if (!latestAllLinkList || !latestCommonList) return { ok: false, reason: 'storage-failed' }
    const plan = planFolderLinkMutation(
      { allLinkList: latestAllLinkList, commonList: latestCommonList },
      {
        mode: options.mode,
        tabId: options.tabId,
        data,
        targetId: options.targetId
      },
      { maxCurrentNum: MAX_CURRENT_NUM }
    )
    if (plan.status !== 'apply') {
      return { ok: false, reason: plan.reason }
    }
    const saved = await writeLinkListDataRaw(plan.nextAllLinkList)
    return saved ? { ok: true } : { ok: false, reason: 'storage-failed' }
  })
}

// 明确意图保存分类（新增或改名，改名时拒绝复活已删分类并保留其最新链接列表）
export const saveLinkTab = async (
  data: Partial<TAB_ITEM>,
  options: { mode: LinkMutationMode; targetId?: string | number }
): Promise<LinkSaveResult> => {
  return withLinkStorageLock(async () => {
    const latestAllLinkList = await readLatestFolders()
    if (!latestAllLinkList) return { ok: false, reason: 'storage-failed' }
    const plan = planLinkTabMutation(latestAllLinkList, {
      mode: options.mode,
      data,
      targetId: options.targetId
    })
    if (plan.status !== 'apply') {
      return { ok: false, reason: plan.reason }
    }
    const saved = await writeLinkListDataRaw(plan.nextAllLinkList)
    return saved ? { ok: true } : { ok: false, reason: 'storage-failed' }
  })
}

// 修改常用link数据（兼容旧调用签名）
export const setCommonLinkData = async (
  data: any,
  mode?: LinkMutationMode
): Promise<boolean> => {
  const resolvedMode: LinkMutationMode = mode ?? (data?.id ? 'edit' : 'create')
  const result = await saveCommonLink(data, {
    mode: resolvedMode,
    targetId: data?.id
  })
  return result.ok
}

// 删除常用link数据
export const deleteCommonLinkData = async (data: any): Promise<boolean> => {
  return withLinkStorageLock(async () => {
    const {id} = data
    const LIST = await readLatestCommonLinks()
    if (!LIST) return false
    const index = LIST.findIndex((item: any) => item.id === id)
    if (index === -1) {
      return false
    }
    LIST.splice(index, 1)
    return writeCommonLinkListDataRaw(LIST)
  })
}

// 获取全量快捷链接数据
export const getLinkData = async (): Promise<TAB_ITEM[]> => {
  return readLinkStorageValue(LINK_LIST_KEY, DEFAULT_LINK_LIST as TAB_ITEM[])
}

export const getLinkDataForExport = () => withLinkStorageLock(readLatestFolders)

// 批量替换全量快捷链接数据
export const replaceLinkListData = async (data: TAB_ITEM[]): Promise<boolean> => {
  if (!data.length) return false
  return withLinkStorageLock(() => writeLinkListDataRaw(data))
}

// 修改link数据（兼容旧调用签名）
export const setLinkData = async (
  data: any,
  mode?: LinkMutationMode
): Promise<boolean> => {
  const resolvedMode: LinkMutationMode = mode ?? (data?.id ? 'edit' : 'create')
  if (data?.parentId) {
    const result = await saveFolderLink(data, {
      mode: resolvedMode,
      tabId: data.parentId,
      targetId: data.id
    })
    return result.ok
  }
  const result = await saveLinkTab(data, {
    mode: resolvedMode,
    targetId: data?.id
  })
  return result.ok
}

// 删除link数据
export const deleteLink = async (data: any): Promise<boolean> => {
  return withLinkStorageLock(async () => {
    const {id, parentId} = data
    const LIST = await readLatestFolders()
    if (!LIST) return false
    if (parentId) {
      // 子级更新
      const parentIndex = LIST.findIndex((item: any) => item.id === parentId)
      if (parentIndex === -1) {
        return false
      }
      const parent = LIST[parentIndex]
      if (!parent?.list) {
        return false
      }
      const current = parent.list.findIndex((item: any) => item.id === id)
      if (current === -1) {
        return false
      }
      parent.list.splice(current, 1)
    } else {
      // 两个窗口可能先后确认删除不同分类，必须在写锁内重新检查。
      if (LIST.length <= 1) return false
      const index = LIST.findIndex((item: any) => item.id === id)
      if (index === -1) {
        return false
      }
      LIST.splice(index, 1)
    }
    return writeLinkListDataRaw(LIST)
  })
}

// 更新当前选中tab的链接列表
export const updateCurrentTabLinkList = async (data: any): Promise<boolean> => {
  return withLinkStorageLock(async () => {
    const {id, linkList} = data
    const LIST = await readLatestFolders()
    if (!LIST) return false
    const index = LIST.findIndex((item: any) => item.id === id)
    if (index === -1) {
      return false
    }
    LIST[index].list = linkList
    return writeLinkListDataRaw(LIST)
  })
}

// 按实际拖拽意图基于最新持久化记录安全合并，只写入发生变化的列表
export const applyLinkDragOperation = async (
  intent: LinkDragIntent
): Promise<ApplyLinkDragResult> => {
  return withLinkStorageLock(async () => {
    const needsCommon = intent.fromType === 'common' || intent.toType === 'common'
    const needsLinks = intent.fromType === 'current' || intent.toType === 'current'

    const [latestCommonList, latestAllLinkList] = await Promise.all([
      needsCommon ? readLatestCommonLinks() : Promise.resolve<LINK_ITEM_TYPE[]>([]),
      needsLinks ? readLatestFolders() : Promise.resolve<TAB_ITEM[]>([])
    ])

    if (!latestCommonList || !latestAllLinkList) {
      return { applied: false, status: 'abort', reason: 'write-failed', writeCommon: false, writeLinks: false }
    }
    const plan = planLinkDragMerge(
      {
        commonList: latestCommonList,
        allLinkList: latestAllLinkList
      },
      intent,
      {
        maxCommonNum: MAX_COMMON_NUM,
        maxCurrentNum: MAX_CURRENT_NUM
      }
    )

    if (plan.status !== 'apply') {
      return {
        applied: false,
        status: plan.status,
        reason: plan.reason,
        writeCommon: false,
        writeLinks: false
      }
    }

    if (plan.writeCommon && !plan.writeLinks) {
      const saved = await writeCommonLinkListDataRaw(plan.nextCommonList)
      if (!saved) {
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
      return {
        applied: true,
        status: 'apply',
        writeCommon: true,
        writeLinks: false
      }
    }

    if (plan.writeLinks && !plan.writeCommon) {
      const saved = await writeLinkListDataRaw(plan.nextAllLinkList)
      if (!saved) {
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
      return {
        applied: true,
        status: 'apply',
        writeCommon: false,
        writeLinks: true
      }
    }

    // 跨栏双写：先写目标列表，再写源列表；任一步骤失败均不误报成功并在第二步失败时回滚第一步
    if (intent.toType === 'current') {
      const firstSaved = await writeLinkListDataRaw(plan.nextAllLinkList)
      if (!firstSaved) {
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
      const secondSaved = await writeCommonLinkListDataRaw(plan.nextCommonList)
      if (!secondSaved) {
        console.warn('Cross-list drag failed while updating common links, rolling back links')
        await writeLinkListDataRaw(latestAllLinkList)
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
    } else {
      const firstSaved = await writeCommonLinkListDataRaw(plan.nextCommonList)
      if (!firstSaved) {
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
      const secondSaved = await writeLinkListDataRaw(plan.nextAllLinkList)
      if (!secondSaved) {
        console.warn('Cross-list drag failed while updating folder links, rolling back common links')
        await writeCommonLinkListDataRaw(latestCommonList)
        return {
          applied: false,
          status: 'abort',
          reason: 'write-failed',
          writeCommon: false,
          writeLinks: false
        }
      }
    }

    return {
      applied: true,
      status: 'apply',
      writeCommon: true,
      writeLinks: true
    }
  })
}
