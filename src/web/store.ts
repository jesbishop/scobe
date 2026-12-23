// A tiny IndexedDB key-value store for the browser build (the desktop app saves to disk instead).
const DB_NAME = 'scobe-web'
const STORE = 'kv'
let database: Promise<IDBDatabase> | undefined

function db(): Promise<IDBDatabase> {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      database = undefined
      reject(request.error)
    }
  }))
}

export async function readValue<T>(key: string): Promise<T | undefined> {
  const store = (await db()).transaction(STORE, 'readonly').objectStore(STORE)
  return new Promise<T | undefined>((resolve, reject) => {
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result as T | undefined)
    request.onerror = () => reject(request.error)
  })
}

export async function writeValue(key: string, value: unknown): Promise<void> {
  const transaction = (await db()).transaction(STORE, 'readwrite')
  transaction.objectStore(STORE).put(value, key)
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
