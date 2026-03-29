const STORAGE_KEY = "cambridge_bus_save_slots_v1";
export const MAX_SAVE_SLOTS = 10;

function getStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

function normalizeSlots(rawValue) {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue.filter((slot) => slot && typeof slot === "object" && typeof slot.id === "string");
}

export function readSaveSlots() {
  const storage = getStorage();
  if (!storage) {
    return [];
  }

  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "[]");
    return normalizeSlots(parsed);
  } catch {
    return [];
  }
}

function writeSaveSlots(slots) {
  const storage = getStorage();
  if (!storage) {
    return normalizeSlots(slots).slice(0, MAX_SAVE_SLOTS);
  }

  const safeSlots = normalizeSlots(slots).slice(0, MAX_SAVE_SLOTS);
  storage.setItem(STORAGE_KEY, JSON.stringify(safeSlots));
  return safeSlots;
}

export function saveGameSlot(payload) {
  const current = readSaveSlots();
  const nextSlot = {
    ...payload,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  };
  return writeSaveSlots([nextSlot, ...current]);
}

export function deleteSaveSlot(slotID) {
  const current = readSaveSlots();
  const next = current.filter((slot) => slot.id !== slotID);
  return writeSaveSlots(next);
}

export function findSaveSlotByID(slotID) {
  return readSaveSlots().find((slot) => slot.id === slotID) || null;
}

