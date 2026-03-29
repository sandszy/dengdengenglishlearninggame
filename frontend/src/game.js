export const STARTING_LIVES = 3;
export const SCORE_PER_CORRECT_LETTER = 10;
export const PERFECT_WORD_BONUS = 15;
export const STAGE_CLEAR_BONUS = 30;

function buildLetterChoices(word, randomValue) {
  const choices = (word?.letters || []).map((letter, index) => ({
    id: `${letter}-${index}`,
    letter,
    used: false
  }));

  for (let index = choices.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(randomValue() * (index + 1));
    [choices[index], choices[nextIndex]] = [choices[nextIndex], choices[index]];
  }

  return choices;
}

export function createWordRound(word, randomValue = Math.random) {
  const steps = word?.letters?.length || 0;

  return {
    wordId: word?.id || "",
    currentStep: 0,
    pickedLetters: Array.from({ length: steps }, () => ""),
    letterChoices: buildLetterChoices(word, randomValue),
    perfectWord: true
  };
}

export function applyChoice(roundState, choiceId, word) {
  const nextState = {
    ...roundState,
    pickedLetters: [...roundState.pickedLetters],
    letterChoices: roundState.letterChoices.map((choice) => ({ ...choice }))
  };

  const choice = nextState.letterChoices.find((item) => item.id === choiceId);
  if (!choice || choice.used) {
    return {
      nextRound: nextState,
      lifeDelta: 0,
      scoreDelta: 0,
      completedWord: false
    };
  }

  const expectedLetter = word?.letters?.[roundState.currentStep] || "";
  if (choice.letter !== expectedLetter) {
    nextState.perfectWord = false;

    return {
      nextRound: nextState,
      lifeDelta: -1,
      scoreDelta: 0,
      completedWord: false
    };
  }

  choice.used = true;
  nextState.pickedLetters[roundState.currentStep] = choice.letter;
  nextState.currentStep += 1;

  return {
    nextRound: nextState,
    lifeDelta: 0,
    scoreDelta: SCORE_PER_CORRECT_LETTER,
    completedWord: nextState.currentStep === nextState.pickedLetters.length
  };
}

export function calculateWordBonus(perfectWord) {
  return perfectWord ? PERFECT_WORD_BONUS : 0;
}

export function clampResumeWordIndex(level, stageProgress) {
  if (!level || !level.words.length) {
    return 0;
  }

  if (!stageProgress || stageProgress.completedStage) {
    return 0;
  }

  return Math.min(stageProgress.completedWords || 0, level.words.length - 1);
}

export function buildProgressUpdate(levelId, completedWords, lastScore, previousBestScore, lastPlayedWord, completedStage) {
  return {
    stageId: levelId,
    completedWords,
    lastScore,
    bestScore: Math.max(previousBestScore || 0, lastScore),
    lastPlayedWord,
    completedStage
  };
}
