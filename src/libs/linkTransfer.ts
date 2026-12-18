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

const IMAGE_DATA_URL_PATTERN = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/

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

  return Promise.all(
    linkList.map(async (group) => ({
      name: group.name,
      list: await Promise.all(
        (group.list || []).map(async (item) => {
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

// 校验并反序列化导入的快捷链接 JSON，将内嵌自定义图标写回 IndexedDB 并剥离大体积字段
export const deserializeImportedLinkList = async (
  rawJson: string,
  adapter: ImportIconAdapter
): Promise<TAB_ITEM[]> => {
  const parsed = JSON.parse(rawJson)
  if (!Array.isArray(parsed)) {
    throw new Error('Imported link data must be an array')
  }

  // 同批次共享同一原 iconId 的条目只写一次图标记录（缓存 Promise 避免并发重复写入）
  const restoredIconIdMap = new Map<string, Promise<string>>()

  return Promise.all(
    parsed.map(async (group: any, index: number) => {
      if (!group || typeof group !== 'object' || !Array.isArray(group.list)) {
        throw new Error('Invalid link group format')
      }

      const parentId = index + 1
      const list: LINK_ITEM_TYPE[] = await Promise.all(
        group.list.map(async (rawItem: any, secIndex: number) => {
          const { iconDataUrl, ...rest } = rawItem || {}
          let nextIconId = typeof rest.iconId === 'string' ? rest.iconId : undefined

          if (typeof iconDataUrl === 'string' && iconDataUrl) {
            const cacheKey = nextIconId ? `id:${nextIconId}` : `data:${iconDataUrl}`
            let pending = restoredIconIdMap.get(cacheKey)
            if (!pending) {
              const blob = dataUrlToBlob(iconDataUrl)
              if (blob) {
                pending = adapter.saveIconBlob(blob, adapter.createIconId())
                restoredIconIdMap.set(cacheKey, pending)
              }
            }
            if (pending) {
              nextIconId = await pending
            }
          }

          const item: LINK_ITEM_TYPE = {
            ...rest,
            parentId,
            id: `${parentId}-${secIndex + 1}`
          }
          if (nextIconId) {
            item.iconId = nextIconId
          } else {
            delete item.iconId
          }
          return item
        })
      )

      return {
        ...group,
        id: parentId,
        list
      }
    })
  )
}
