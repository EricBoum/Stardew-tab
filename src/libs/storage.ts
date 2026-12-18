/// <reference types="chrome" />
type StorageArea = typeof chrome.storage.local
declare var browser: typeof chrome

const storage: StorageArea = ( () => {
  try {
    if (
      typeof chrome !== 'undefined' &&
      chrome.storage?.local
    ) {
      return chrome.storage.local
    } else if (typeof browser !== 'undefined' && browser.storage?.local) {
      return browser.storage.local
    }
  } catch (_) {
  }

  // fallback: use localStorage when chrome.storage is unavailable (e.g. dev mode)
  return {
    get: (keys: string[], callback: (items: Record<string, any>) => void) => {
      const result: Record<string, any> = {}
      keys.forEach((key: string) => {
        try {
          const item = localStorage.getItem(key)
          result[key] = item !== null ? JSON.parse(item) : null
        } catch {
          result[key] = null
        }
      })
      callback(result)
    },
    set: (
      items: Record<string, any>,
      callback?: () => void
    ) => {
      Object.entries(items).forEach(([ key, value ]) => {
        try {
          localStorage.setItem(key, JSON.stringify(value))
        } catch {
          console.warn(`Failed to store ${ key } in localStorage`)
        }
      })
      callback?.()
    },
    remove: (keys: string | string[], callback?: () => void) => {
      const keyArray = Array.isArray(keys) ? keys : [keys]
      keyArray.forEach((key: string) => {
        try {
          localStorage.removeItem(key)
        } catch {
          console.warn(`Failed to remove ${ key } from localStorage`)
        }
      })
      callback?.()
    }
  } as StorageArea
} )()

export const useStorage = () => {
  const getStorage = <T = any>(key: string): Promise<T | undefined> => {
    return new Promise((resolve) => {
      storage.get([ key ], (result) => {
        resolve(result[key] as T)
      })
    })
  }

  const setStorage = <T = any>(key: string, value: T): Promise<void> => {
    return new Promise((resolve) => {
      storage.set({[key]: value}, () => resolve())
    })
  }

  const removeStorage = (key: string): Promise<void> => {
    return new Promise((resolve) => {
      storage.remove(key, () => resolve())
    })
  }

  // 订阅跨标签页存储变更，兼容扩展 storage.onChanged 与开发页 localStorage 事件
  const onStorageChange = <T = any>(
    key: string,
    listener: (newValue: T | undefined) => void
  ): (() => void) => {
    try {
      const extensionStorage =
        typeof chrome !== 'undefined' && chrome.storage?.onChanged
          ? chrome.storage
          : typeof browser !== 'undefined' && browser.storage?.onChanged
            ? browser.storage
            : null

      if (extensionStorage?.onChanged) {
        const handleExtensionChange = (
          changes: Record<string, { newValue?: unknown }>,
          areaName: string
        ) => {
          if (areaName !== 'local' || !(key in changes)) {
            return
          }
          listener(changes[key]?.newValue as T | undefined)
        }
        extensionStorage.onChanged.addListener(handleExtensionChange)
        return () => {
          extensionStorage.onChanged.removeListener(handleExtensionChange)
        }
      }
    } catch (_) {
    }

    if (typeof window !== 'undefined') {
      const handleWindowStorage = (event: StorageEvent) => {
        if (event.key !== key) {
          return
        }
        if (event.newValue === null) {
          listener(undefined)
          return
        }
        try {
          listener(JSON.parse(event.newValue) as T)
        } catch {
          listener(undefined)
        }
      }
      window.addEventListener('storage', handleWindowStorage)
      return () => {
        window.removeEventListener('storage', handleWindowStorage)
      }
    }

    return () => {}
  }

  return {getStorage, setStorage, removeStorage, onStorageChange}
}
