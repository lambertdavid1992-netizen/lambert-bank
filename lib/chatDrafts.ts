export type DraftFile = { id: string; file: File; cents: number; voice?: boolean };

const DB_NAME = "deez-chat-drafts";
const STORE = "files";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export function draftKey(me: string, friend: string) {
  return `${me.toLowerCase()}:${friend.toLowerCase()}`;
}

export function loadDraftText(key: string) {
  try {
    return localStorage.getItem(`deez-draft:${key}`) || "";
  } catch {
    return "";
  }
}

export function saveDraftText(key: string, text: string) {
  try {
    if (text) localStorage.setItem(`deez-draft:${key}`, text);
    else localStorage.removeItem(`deez-draft:${key}`);
  } catch {
    // Storage can be full or blocked in private browsing.
  }
}

export async function loadDraftFiles(key: string): Promise<DraftFile[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
    request.onerror = () => resolve([]);
  });
}

export async function saveDraftFiles(key: string, files: DraftFile[]) {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    const request = files.length ? store.put(files, key) : store.delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
  });
}
