/**
 * FUNDAÇÃO SCP — SISTEMA DE CAMPO
 * storage.js — Persistência local híbrida (IndexedDB para registros/imagens + LocalStorage para preferências)
 */

const DB_NAME = 'SCP_Campo_DB';
const DB_VERSION = 1;

const STORES = {
  CHARACTERS: 'characters',
  ITEMS: 'items',
  IMAGES: 'images'
};

const PREFS_KEY = 'scp_campo_prefs_v1';

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORES.CHARACTERS)) {
        db.createObjectStore(STORES.CHARACTERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.ITEMS)) {
        db.createObjectStore(STORES.ITEMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.IMAGES)) {
        db.createObjectStore(STORES.IMAGES, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha ao abrir IndexedDB.'));
  });

  return dbPromise;
}

async function runTx(storeName, mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = callback(store);

    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error || new Error('Erro na transação IndexedDB.'));
  });
}

export function generateId(prefix = 'scp') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getPreferences() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : { defaultStaffSkillLimit: 4 };
  } catch {
    return { defaultStaffSkillLimit: 4 };
  }
}

export function savePreferences(partial) {
  try {
    const current = getPreferences();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...current, ...partial }));
  } catch (err) {
    console.warn('Não foi possível salvar preferências no LocalStorage:', err);
  }
}

export async function saveImage(dataUrl, existingId = null) {
  if (!dataUrl) return null;
  const id = existingId || generateId('img');
  await runTx(STORES.IMAGES, 'readwrite', (store) =>
    store.put({ id, dataUrl, updatedAt: new Date().toISOString() })
  );
  return id;
}

export async function getImage(imageId) {
  if (!imageId) return null;
  const record = await runTx(STORES.IMAGES, 'readonly', (store) => store.get(imageId));
  return record ? record.dataUrl : null;
}

export async function deleteImage(imageId) {
  if (!imageId) return;
  await runTx(STORES.IMAGES, 'readwrite', (store) => store.delete(imageId));
}

export async function getAllCharacters() {
  const list = await runTx(STORES.CHARACTERS, 'readonly', (store) => store.getAll());
  return (list || []).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export async function getCharacterById(id) {
  if (!id) return null;
  return await runTx(STORES.CHARACTERS, 'readonly', (store) => store.get(id));
}

export async function saveCharacter(character) {
  const record = {
    ...character,
    id: character.id || generateId('char'),
    updatedAt: new Date().toISOString()
  };
  await runTx(STORES.CHARACTERS, 'readwrite', (store) => store.put(record));
  return record;
}

export async function deleteCharacter(id) {
  const char = await getCharacterById(id);
  if (char?.portraitId) {
    const all = await getAllCharacters();
    const inUse = all.some((c) => c.id !== id && c.portraitId === char.portraitId);
    if (!inUse) {
      await deleteImage(char.portraitId);
    }
  }
  await runTx(STORES.CHARACTERS, 'readwrite', (store) => store.delete(id));
}

export async function getAllItems() {
  const list = await runTx(STORES.ITEMS, 'readonly', (store) => store.getAll());
  return (list || []).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function getItemById(id) {
  if (!id) return null;
  return await runTx(STORES.ITEMS, 'readonly', (store) => store.get(id));
}

export async function saveItem(item) {
  const record = {
    ...item,
    id: item.id || generateId('item'),
    updatedAt: new Date().toISOString()
  };
  await runTx(STORES.ITEMS, 'readwrite', (store) => store.put(record));
  return record;
}

export async function deleteItemFromLibrary(itemId) {
  const item = await getItemById(itemId);
  if (item?.imageId) {
    await deleteImage(item.imageId);
  }
  await runTx(STORES.ITEMS, 'readwrite', (store) => store.delete(itemId));

  const chars = await getAllCharacters();
  for (const c of chars) {
    if (Array.isArray(c.inventory) && c.inventory.some((entry) => entry.itemId === itemId)) {
      c.inventory = c.inventory.filter((entry) => entry.itemId !== itemId);
      await saveCharacter(c);
    }
  }
}
