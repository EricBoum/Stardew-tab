// 判定迁移时是否应将旧存储数据写入 IndexedDB：若 IndexedDB 已有有效数据则保留新数据，防止异常迁移回退
export const shouldMigrateLegacyValue = (
  existingDbValue: unknown,
  legacyValue: unknown
): boolean => {
  const hasExisting = existingDbValue !== undefined && existingDbValue !== null
  if (hasExisting) {
    return false
  }
  return legacyValue !== undefined && legacyValue !== null
}
