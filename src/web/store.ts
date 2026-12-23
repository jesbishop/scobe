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

export async function removeValue(key: string): Promise<void> {
  await change(store => store.delete(key))
}

export async function listKeys(prefix: string): Promise<string[]> {
  const store = (await db()).transaction(STORE, 'readonly').objectStore(STORE)
  return new Promise<string[]>((resolve, reject) => {
    const request = store.getAllKeys()
    request.onsuccess = () => resolve(request.result.map(String).filter(key => key.startsWith(prefix)))
    request.onerror = () => reject(request.error)
  })
}

export async function writeValue(key: string, value: unknown): Promise<void> {
  await change(store => store.put(value, key))
}

async function change(work: (store: IDBObjectStore) => void): Promise<void> {
  const transaction = (await db()).transaction(STORE, 'readwrite')
  work(transaction.objectStore(STORE))
  // Without this, a save started while the page is closing is thrown away.
  transaction.commit()
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
