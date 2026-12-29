import { normalizeLinkUrl } from './linkUrl'
import type { LINK_ITEM_TYPE, TAB_ITEM } from './const/type'

export interface ExportedLinkItem {
  name: string;
  url: string;
  logo: string;
  iconSource?: LINK_ITEM_TYPE['iconSource'];
  iconId?: string;
  iconDataUrl?: string;
  builtinIconKey?: string;
  desc?: string;
  type: LINK_ITEM_TYPE['type'];
  bgColor?: string;
  textColor?: string;
}

export interface ExportedLinkGroup {
  name: string;
  list: ExportedLinkItem[];
}

export interface ExportIconAdapter {
  getIconBlob: (id: string) => Promise<Blob | undefined>;
}

export interface ImportIconAdapter {
  saveIconBlob: (blob: Blob, id?: string) => Promise<string>;
  createIconId: () => string;
}

export type LinkImportErrorCode =
  | 'INVALID_JSON'
  | 'EMPTY_OR_NOT_ARRAY'
  | 'INVALID_GROUP'
  | 'INVALID_ITEM'

export class LinkImportError extends Error {
  code: LinkImportErrorCode

  constructor(code: LinkImportErrorCode, message: string) {
    super(message)
    this.name = 'LinkImportError'
    this.code = code
  }
}

interface ValidatedImportItem {
  name: string;
  url: string;
  logo: string;
  type: LINK_ITEM_TYPE['type'];
  iconSource?: LINK_ITEM_TYPE['iconSource'];
  iconId?: string;
  builtinIconKey?: string;
  desc?: string;
  bgColor?: string;
  textColor?: string;
  iconDataUrl?: string;
  iconBlob: Blob | null;
}

export interface ValidatedImportGroup {
  name: string;
  list: ValidatedImportItem[];
}

const IMAGE_DATA_URL_PATTERN = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/
const VALID_LINK_TYPES = new Set(['img', 'text'])
const VALID_ICON_SOURCES = new Set(['favicon', 'text', 'upload', 'builtin'])

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const isOptionalString = (value: unknown): value is string | undefined | null => {
  return value == null || typeof value === 'string'
}

// 将字节数组编码为 Base64，兼容浏览器与 Node 测试环境
const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

// 将 Blob 编码为可序列化的图片 DataURL
export const blobToDataUrl = async (blob: Blob): Promise<string> => {
  const buffer = await blob.arrayBuffer()
  const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/png'
  return `data:${mimeType};base64,${bytesToBase64(new Uint8Array(buffer))}`
}

// 将合法图片 DataURL 还原为 Blob，非法输入返回 null
export const dataUrlToBlob = (dataUrl: string): Blob | null => {
  const match = IMAGE_DATA_URL_PATTERN.exec(dataUrl.trim())
  if (!match) return null
  try {
    const mimeType = match[1]
    const binary = atob(match[2].replace(/\s+/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new Blob([bytes], { type: mimeType })
  } catch {
    return null
  }
}

// 在任何持久化或恢复图标前完成全量结构与必要字段校验
export const validateImportedLinkList = (rawJson: string): ValidatedImportGroup[] => {
  if (typeof rawJson !== 'string') {
    throw new LinkImportError('INVALID_JSON', 'Imported link data must be a JSON string')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new LinkImportError('INVALID_JSON', 'Imported link data is not valid JSON')
  }

  return validateLinkGroups(parsed)
}

// 旧版本可能保存了当前导入器不接受的内容，导出和导入使用相同的字段规则。
const validateLinkGroups = (parsed: unknown): ValidatedImportGroup[] => {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new LinkImportError('EMPTY_OR_NOT_ARRAY', 'Imported link data must be a non-empty array')
  }

  const validatedGroups: ValidatedImportGroup[] = []

  for (let groupIndex = 0; groupIndex < parsed.length; groupIndex++) {
    const group = parsed[groupIndex]
    if (!isPlainObject(group)) {
      throw new LinkImportError('INVALID_GROUP', `Link group at index ${groupIndex} must be an object`)
    }

    if (typeof group.name !== 'string' || group.name.trim().length === 0) {
      throw new LinkImportError('INVALID_GROUP', `Link group at index ${groupIndex} is missing a valid name`)
    }

    if (!Array.isArray(group.list)) {
      throw new LinkImportError('INVALID_GROUP', `Link group at index ${groupIndex} is missing a valid list`)
    }

    const validatedItems: ValidatedImportItem[] = []

    for (let itemIndex = 0; itemIndex < group.list.length; itemIndex++) {
      const rawItem = group.list[itemIndex]
      if (!isPlainObject(rawItem)) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} must be an object`
        )
      }

      if (typeof rawItem.name !== 'string' || rawItem.name.trim().length === 0) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} is missing a valid name`
        )
      }

      const url = normalizeLinkUrl(rawItem.url)
      if (!url) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} is missing a valid URL`
        )
      }

      if (
        !isOptionalString(rawItem.logo) ||
        !isOptionalString(rawItem.desc) ||
        !isOptionalString(rawItem.iconId) ||
        !isOptionalString(rawItem.builtinIconKey) ||
        !isOptionalString(rawItem.bgColor) ||
        !isOptionalString(rawItem.textColor) ||
        !isOptionalString(rawItem.iconDataUrl)
      ) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} contains invalid field types`
        )
      }

      if (rawItem.type != null && (typeof rawItem.type !== 'string' || !VALID_LINK_TYPES.has(rawItem.type))) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} has an invalid type`
        )
      }

      if (
        rawItem.iconSource != null &&
        (typeof rawItem.iconSource !== 'string' || !VALID_ICON_SOURCES.has(rawItem.iconSource))
      ) {
        throw new LinkImportError(
          'INVALID_ITEM',
          `Link item at group ${groupIndex}, index ${itemIndex} has an invalid iconSource`
        )
      }

      let iconBlob: Blob | null = null
      const trimmedDataUrl = typeof rawItem.iconDataUrl === 'string' ? rawItem.iconDataUrl.trim() : ''
      if (trimmedDataUrl) {
        iconBlob = dataUrlToBlob(trimmedDataUrl)
        if (!iconBlob) {
          throw new LinkImportError(
            'INVALID_ITEM',
            `Link item at group ${groupIndex}, index ${itemIndex} has an invalid iconDataUrl`
          )
        }
      }

      const iconSource = (rawItem.iconSource ?? undefined) as LINK_ITEM_TYPE['iconSource']
      const resolvedType: LINK_ITEM_TYPE['type'] =
        (rawItem.type as LINK_ITEM_TYPE['type'] | undefined) ??
        (iconSource === 'text' ? 'text' : 'img')

      validatedItems.push({
        name: rawItem.name.trim(),
        url,
        logo: rawItem.logo ?? '',
        type: resolvedType,
        iconSource,
        iconId: rawItem.iconId ?? undefined,
        builtinIconKey: rawItem.builtinIconKey ?? undefined,
        desc: rawItem.desc ?? undefined,
        bgColor: rawItem.bgColor ?? undefined,
        textColor: rawItem.textColor ?? undefined,
        iconDataUrl: trimmedDataUrl || undefined,
        iconBlob
      })
    }

    validatedGroups.push({
      name: group.name.trim(),
      list: validatedItems
    })
  }

  return validatedGroups
}

// 构建导出用快捷链接数据，保留自定义上传图标标识及内嵌图片数据
export const serializeLinkListForExport = async (
  linkList: TAB_ITEM[],
  adapter: ExportIconAdapter
): Promise<ExportedLinkGroup[]> => {
  const encodedCache = new Map<string, Promise<string | undefined>>()

  const resolveIconDataUrl = (iconId?: string): Promise<string | undefined> => {
    if (!iconId) return Promise.resolve(undefined)
    if (!encodedCache.has(iconId)) {
      encodedCache.set(iconId, (async () => {
        try {
          const blob = await adapter.getIconBlob(iconId)
          return blob ? await blobToDataUrl(blob) : undefined
        } catch {
          return undefined
        }
      })())
    }
    return encodedCache.get(iconId)!
  }

  // 旧版本地空分类可省略 list，导出的备份仍须包含完整列表。
  const groups = linkList.map(group => group?.list === undefined ? { ...group, list: [] } : group)
  return Promise.all(
    validateLinkGroups(groups).map(async (group) => ({
      name: group.name,
      list: await Promise.all(
        group.list.map(async (item) => {
          const exported: ExportedLinkItem = {
            name: item.name,
            url: item.url,
            logo: item.logo,
            iconSource: item.iconSource,
            builtinIconKey: item.builtinIconKey,
            desc: item.desc,
            type: item.type,
            bgColor: item.bgColor,
            textColor: item.textColor
          }

          if (item.iconId) {
            exported.iconId = item.iconId
            const dataUrl = await resolveIconDataUrl(item.iconId)
            if (dataUrl) {
              exported.iconDataUrl = dataUrl
            }
          }

          return exported
        })
      )
    }))
  )
}

// 先执行全量结构与字段校验，通过后再将内嵌自定义图标写回 IndexedDB 并生成标准分类列表
export const deserializeImportedLinkList = async (
  rawJson: string,
  adapter: ImportIconAdapter
): Promise<TAB_ITEM[]> => {
  const validatedGroups = validateImportedLinkList(rawJson)

  // 每次整份替换都分配新身份，避免旧编辑窗口按相同的位置编号修改新收藏。
  const batchId = crypto.randomUUID()

  // 同批次共享同一原 iconId 的条目只写一次图标记录（缓存 Promise 避免并发重复写入）
  const restoredIconIdMap = new Map<string, Promise<string>>()

  return Promise.all(
    validatedGroups.map(async (group, index) => {
      const parentId = `${batchId}-${index + 1}`
      const list: LINK_ITEM_TYPE[] = await Promise.all(
        group.list.map(async (validatedItem, secIndex) => {
          let nextIconId = validatedItem.iconId || undefined

          if (validatedItem.iconBlob && validatedItem.iconDataUrl) {
            const cacheKey = nextIconId ? `id:${nextIconId}` : `data:${validatedItem.iconDataUrl}`
            let pending = restoredIconIdMap.get(cacheKey)
            if (!pending) {
              pending = adapter.saveIconBlob(validatedItem.iconBlob, adapter.createIconId())
              restoredIconIdMap.set(cacheKey, pending)
            }
            nextIconId = await pending
          }

          const item: LINK_ITEM_TYPE = {
            parentId,
            id: `${parentId}-${secIndex + 1}`,
            name: validatedItem.name,
            url: validatedItem.url,
            logo: validatedItem.logo,
            type: validatedItem.type
          }

          if (validatedItem.iconSource !== undefined) {
            item.iconSource = validatedItem.iconSource
          }
          if (validatedItem.builtinIconKey !== undefined) {
            item.builtinIconKey = validatedItem.builtinIconKey
          }
          if (validatedItem.desc !== undefined) {
            item.desc = validatedItem.desc
          }
          if (validatedItem.bgColor !== undefined) {
            item.bgColor = validatedItem.bgColor
          }
          if (validatedItem.textColor !== undefined) {
            item.textColor = validatedItem.textColor
          }
          if (nextIconId) {
            item.iconId = nextIconId
          }

          return item
        })
      )

      return {
        id: parentId,
        name: group.name,
        list
      }
    })
  )
}
