import { describe, expect, test } from "vitest";
import {
  STAGE_CLEAR_BONUS,
  STARTING_LIVES,
  applyChoice,
  buildProgressUpdate,
  calculateWordBonus,
  clampResumeWordIndex,
  createWordRound
} from "./game";

const sampleWord = {
  letters: ["b", "o", "o", "k"]
};

describe("game helpers", () => {
  test("creates one shuffled tile per letter", () => {
    const round = createWordRound(sampleWord, () => 0.5);

    expect(round.letterChoices).toHaveLength(4);
    expect(round.letterChoices.map((choice) => choice.letter).sort()).toEqual(["b", "k", "o", "o"]);
  });

  test("correct choice advances word progress", () => {
    const round = createWordRound(sampleWord, () => 0);
    const correctChoice = round.letterChoices.find((choice) => choice.letter === "b");
    const outcome = applyChoice(round, correctChoice.id, sampleWord);

    expect(outcome.nextRound.currentStep).toBe(1);
    expect(outcome.scoreDelta).toBe(10);
    expect(outcome.lifeDelta).toBe(0);
  });

  test("wrong order costs one life", () => {
    const round = createWordRound(sampleWord, () => 0);
    const wrongChoice = round.letterChoices.find((choice) => choice.letter === "o");
    const outcome = applyChoice(round, wrongChoice.id, sampleWord);

    expect(outcome.lifeDelta).toBe(-1);
    expect(outcome.nextRound.currentStep).toBe(0);
  });

  test("resume index respects saved completed words", () => {
    const level = { words: [{}, {}, {}] };
    expect(clampResumeWordIndex(level, { completedWords: 2, completedStage: false })).toBe(2);
    expect(clampResumeWordIndex(level, { completedWords: 5, completedStage: false })).toBe(2);
    expect(clampResumeWordIndex(level, { completedStage: true })).toBe(0);
  });

  test("builds persisted progress update with best score", () => {
    const update = buildProgressUpdate("starters", 4, 90, 80, 4, false);
    expect(update.bestScore).toBe(90);
  });

  test("bonuses keep stage score additive", () => {
    expect(calculateWordBonus(true) + STAGE_CLEAR_BONUS + STARTING_LIVES).toBeGreaterThan(0);
  });
});
