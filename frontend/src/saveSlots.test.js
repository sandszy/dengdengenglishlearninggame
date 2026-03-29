import { beforeEach, describe, expect, test } from "vitest";
import { MAX_SAVE_SLOTS, deleteSaveSlot, findSaveSlotByID, readSaveSlots, saveGameSlot } from "./saveSlots";

function createPayload(index) {
  return {
    levelId: "starters",
    levelLabel: "Starters",
    progressLabel: `${index}/20`,
    savedAtLabel: `save-${index}`,
    currentWordIndex: index,
    activeSentenceIndex: 0,
    currentStationIndex: 0,
    stageScore: index * 10,
    lives: 3,
    selectedCar: "lincoln-nautilus"
  };
}

describe("save slots", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test("stores and reads save slots", () => {
    const [first] = saveGameSlot(createPayload(1));
    const slots = readSaveSlots();

    expect(slots).toHaveLength(1);
    expect(slots[0].id).toBe(first.id);
    expect(slots[0].currentWordIndex).toBe(1);
  });

  test("keeps at most ten records", () => {
    for (let index = 0; index < 14; index += 1) {
      saveGameSlot(createPayload(index));
    }

    const slots = readSaveSlots();
    expect(slots).toHaveLength(MAX_SAVE_SLOTS);
  });

  test("can find and delete a slot", () => {
    const [first] = saveGameSlot(createPayload(1));
    saveGameSlot(createPayload(2));

    const found = findSaveSlotByID(first.id);
    expect(found).not.toBeNull();

    const afterDelete = deleteSaveSlot(first.id);
    expect(afterDelete.find((slot) => slot.id === first.id)).toBeUndefined();
  });
});

