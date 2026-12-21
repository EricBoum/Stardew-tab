/// <reference types="chrome" />
type StorageArea = typeof chrome.storage.local
declare var browser: typeof chrome

const getRuntimeLastError = (): { message?: string } | null => {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.lastError) {
      return chrome.runtime.lastError
    }
    if (typeof browser !== 'undefined' && browser.runtime?.lastError) {
      return browser.runtime.lastError
    }
  } catch {
  }
  return null
}

const getExtensionStorageArea = (): StorageArea | null => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return chrome.storage.local
    }
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      return browser.storage.local
    }
  } catch {
  }
  return null
}

export const useStorage = () => {
  const getStorage = <T = any>(key: string): Promise<T | undefined> => {
    const extensionArea = getExtensionStorageArea()
    if (extensionArea) {
      return new Promise((resolve) => {
        let settled = false
        const finish = (value: T | undefined) => {
          if (settled) return
          settled = true
          resolve(value)
        }
        try {
          const maybePromise = extensionArea.get([ key ], (result) => {
            const lastError = getRuntimeLastError()
            if (lastError) {
              console.warn(`Failed to read ${ key } from extension storage`, lastError)
              finish(undefined)
              return
            }
            finish((result?.[key] ?? undefined) as T | undefined)
          }) as unknown as Promise<Record<string, unknown>> | undefined

          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(
              (result) => {
                if (result && typeof result === 'object') {
                  finish((result[key] ?? undefined) as T | undefined)
                }
              },
              (error) => {
                console.warn(`Failed to read ${ key } from extension storage`, error)
                finish(undefined)
              }
            )
          }
        } catch (error) {
          console.warn(`Failed to read ${ key } from extension storage`, error)
          finish(undefined)
        }
      })
    }

    try {
      const item = localStorage.getItem(key)
      return Promise.resolve((item !== null ? JSON.parse(item) : null) as T)
    } catch {
      return Promise.resolve(null as unknown as T)
    }
  }

  const setStorage = <T = any>(key: string, value: T): Promise<void> => {
    const extensionArea = getExtensionStorageArea()
    if (extensionArea) {
      return new Promise((resolve, reject) => {
        let settled = false
        const resolveOnce = () => {
          if (settled) return
          settled = true
          resolve()
        }
        const rejectOnce = (error: unknown) => {
          if (settled) return
          settled = true
          reject(error instanceof Error ? error : new Error(String(error ?? 'Storage write failed')))
        }
        try {
          const maybePromise = extensionArea.set({ [key]: value }, () => {
            const lastError = getRuntimeLastError()
            if (lastError) {
              rejectOnce(new Error(lastError.message || `Failed to store ${ key } in extension storage`))
              return
            }
            resolveOnce()
          }) as unknown as Promise<void> | undefined

          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(
              () => resolveOnce(),
              (error) => rejectOnce(error)
            )
          }
        } catch (error) {
          rejectOnce(error)
        }
      })
    }

    try {
      localStorage.setItem(key, JSON.stringify(value))
      return Promise.resolve()
    } catch (error) {
      console.warn(`Failed to store ${ key } in localStorage`, error)
      return Promise.reject(error instanceof Error ? error : new Error(`Failed to store ${ key } in localStorage`))
    }
  }

  const removeStorage = (key: string): Promise<void> => {
    const extensionArea = getExtensionStorageArea()
    if (extensionArea) {
      return new Promise((resolve, reject) => {
        let settled = false
        const resolveOnce = () => {
          if (settled) return
          settled = true
          resolve()
        }
        const rejectOnce = (error: unknown) => {
          if (settled) return
          settled = true
          reject(error instanceof Error ? error : new Error(String(error ?? 'Storage remove failed')))
        }
        try {
          const maybePromise = extensionArea.remove(key, () => {
            const lastError = getRuntimeLastError()
            if (lastError) {
              rejectOnce(new Error(lastError.message || `Failed to remove ${ key } from extension storage`))
              return
            }
            resolveOnce()
          }) as unknown as Promise<void> | undefined

          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(
              () => resolveOnce(),
              (error) => rejectOnce(error)
            )
          }
        } catch (error) {
          rejectOnce(error)
        }
      })
    }

    try {
      localStorage.removeItem(key)
      return Promise.resolve()
    } catch (error) {
      console.warn(`Failed to remove ${ key } from localStorage`, error)
      return Promise.reject(error instanceof Error ? error : new Error(`Failed to remove ${ key } from localStorage`))
    }
  }

  // 订阅跨标签页存储变更，兼容扩展 storage.onChanged 与开发页 localStorage 事件
  const onStorageChange = <T = any>(
    key: string,
    listener: (newValue: T | undefined) => void
  ): (() => void) => {
    const isFallbackSwitchForKey = (value: unknown): boolean => {
      if (value === true) return true
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Boolean((value as Record<string, unknown>)[key])
      }
      return false
    }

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
          if (areaName !== 'local') {
            return
          }
          if (key in changes) {
            listener(changes[key]?.newValue as T | undefined)
            return
          }
          if (
            key !== 'LINK_STORAGE_FALLBACK' &&
            'LINK_STORAGE_FALLBACK' in changes &&
            isFallbackSwitchForKey(changes.LINK_STORAGE_FALLBACK?.newValue)
          ) {
            listener(undefined)
          }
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
        if (event.key === 'LINK_STORAGE_FALLBACK' && key !== 'LINK_STORAGE_FALLBACK') {
          if (event.newValue !== null) {
            try {
              if (isFallbackSwitchForKey(JSON.parse(event.newValue))) {
                listener(undefined)
              }
            } catch {
            }
          }
          return
        }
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
