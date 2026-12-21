import { COMMON_LINK_LIST_KEY, LINK_LIST_KEY } from '@/libs/const'
import { useStorage } from '@/libs/storage'
import { getDbValue, isIndexedDbSupported, setDbValue } from './index'
import { shouldMigrateLegacyValue } from './migrationRules'

const STORAGE_SCHEMA_VERSION_KEY = 'STORAGE_SCHEMA_VERSION'
const CURRENT_STORAGE_SCHEMA_VERSION = 1

interface StorageSchemaMeta {
  schemaVersion: number;
  migratedAt: number;
}

let migrationPromise: Promise<boolean> | null = null

const runStorageMigration = async (): Promise<boolean> => {
  if (!isIndexedDbSupported()) {
    return false
  }

  const {getStorage, setStorage} = useStorage()
  const meta = await getStorage<StorageSchemaMeta>(STORAGE_SCHEMA_VERSION_KEY)

  if (meta?.schemaVersion && meta.schemaVersion >= CURRENT_STORAGE_SCHEMA_VERSION) {
    return true
  }

  const [existingLinkList, existingCommonLinkList, legacyLinkList, legacyCommonLinkList] = await Promise.all([
    getDbValue(LINK_LIST_KEY),
    getDbValue(COMMON_LINK_LIST_KEY),
    getStorage(LINK_LIST_KEY),
    getStorage(COMMON_LINK_LIST_KEY)
  ])

  // 若 IndexedDB 已存在有效数据，说明曾完成迁移或已产生较新记录，绝不用旧存储覆盖
  if (shouldMigrateLegacyValue(existingLinkList, legacyLinkList)) {
    await setDbValue(LINK_LIST_KEY, legacyLinkList)
  }
  if (shouldMigrateLegacyValue(existingCommonLinkList, legacyCommonLinkList)) {
    await setDbValue(COMMON_LINK_LIST_KEY, legacyCommonLinkList)
  }

  try {
    await setStorage<StorageSchemaMeta>(STORAGE_SCHEMA_VERSION_KEY, {
      schemaVersion: CURRENT_STORAGE_SCHEMA_VERSION,
      migratedAt: Date.now()
    })
  } catch (error) {
    console.warn('Failed to persist storage schema metadata', error)
  }

  return true
}

export const ensureStorageMigrated = async (): Promise<boolean> => {
  if (!migrationPromise) {
    migrationPromise = runStorageMigration().catch((error) => {
      migrationPromise = null
      console.warn('Storage migration failed, falling back to chrome.storage/localStorage', error)
      return false
    })
  }
  return migrationPromise
}
