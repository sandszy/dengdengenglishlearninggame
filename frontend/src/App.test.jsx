import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import App from "./App";

vi.mock("./api", () => ({
  fetchLevels: vi.fn(),
  fetchLevel: vi.fn(),
  fetchProgress: vi.fn(),
  saveProgress: vi.fn(),
  checkWord: vi.fn(),
  fetchSaveSlots: vi.fn(),
  saveSlot: vi.fn(),
  deleteSaveSlot: vi.fn()
}));

import {
  checkWord,
  deleteSaveSlot,
  fetchLevel,
  fetchLevels,
  fetchProgress,
  fetchSaveSlots,
  saveProgress,
  saveSlot
} from "./api";

const sampleLevel = {
  id: "starters",
  difficulty: "Starters",
  title: "Cambridge YLE Starters",
  description: "Starter words",
  wordCount: 2,
  sentences: [
    {
      id: "starters-sentence-1",
      text: "I can see bee and baby.",
      wordIds: ["starters-bee", "starters-baby"],
      stations: [
        { kind: "helper", text: "I" },
        { kind: "helper", text: "can" },
        { kind: "helper", text: "see" },
        { kind: "word", text: "bee", wordId: "starters-bee" },
        { kind: "helper", text: "and" },
        { kind: "word", text: "baby", wordId: "starters-baby" }
      ]
    }
  ],
  words: [
    {
      id: "starters-baby",
      targetWord: "baby",
      letters: ["b", "a", "b", "y"],
      wrongLetters: ["e", "i", "o", "u"],
      prompt: "Spell the little child word.",
      hint: "A very young child.",
      busStops: ["Cot", "Toy", "Milk", "Moon"],
      illustrationHint: "A smiling baby.",
      emoji: "👶",
      theme: "orchard",
      rewardBadge: "Baby Buddy",
      sentenceIndex: 0,
      sentencePosition: 1,
      sentenceText: "I can see bee and baby."
    },
    {
      id: "starters-bee",
      targetWord: "bee",
      letters: ["b", "e", "e"],
      wrongLetters: ["a", "i", "o"],
      prompt: "Spell the buzzing insect.",
      hint: "It makes honey.",
      busStops: ["Hive", "Flower", "Tree"],
      illustrationHint: "A small bee.",
      emoji: "🐝",
      theme: "garden",
      rewardBadge: "Bee Buddy",
      sentenceIndex: 0,
      sentencePosition: 0,
      sentenceText: "I can see bee and baby."
    }
  ]
};

function clickMixedLetter(container, letter) {
  const target = within(container)
    .getAllByRole("button", { name: new RegExp(`Pick letter ${letter}`, "i") })
    .find((button) => !button.disabled);

  return target;
}

beforeEach(() => {
  vi.useRealTimers();
  fetchLevels.mockResolvedValue([
    {
      id: "starters",
      difficulty: "Starters",
      title: "Cambridge YLE Starters",
      description: "Starter words",
      wordCount: 2,
      completedWords: 0,
      bestScore: 0
    }
  ]);
  fetchLevel.mockResolvedValue(sampleLevel);
  fetchProgress.mockResolvedValue({ stages: {} });
  saveProgress.mockResolvedValue({ stages: { starters: { bestScore: 40, completedWords: 1, lastScore: 40 } } });
  checkWord.mockResolvedValue({
    correct: true,
    expected: ["b", "e", "e"],
    submitted: ["b", "e", "e"],
    progressPercent: 100,
    message: "Great job! The bus reached the next station."
  });
  fetchSaveSlots.mockResolvedValue([]);
  saveSlot.mockImplementation(async (payload) => [{ id: "slot-1", ...payload }]);
  deleteSaveSlot.mockResolvedValue([]);
});

test("auto-saves when passing to the next sentence", async () => {
  const user = userEvent.setup();
  const twoSentenceLevel = {
    ...sampleLevel,
    sentences: [
      {
        id: "starters-sentence-1",
        text: "I see bee.",
        wordIds: ["starters-bee"],
        stations: [
          { kind: "helper", text: "I" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "bee", wordId: "starters-bee" }
        ]
      },
      {
        id: "starters-sentence-2",
        text: "We see baby.",
        wordIds: ["starters-baby"],
        stations: [
          { kind: "helper", text: "We" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "baby", wordId: "starters-baby" }
        ]
      }
    ]
  };

  fetchLevel.mockResolvedValueOnce(twoSentenceLevel);
  render(<App />);

  await user.click(await screen.findByRole("button", { name: 'Tap "I"' }));
  await user.click(await screen.findByRole("button", { name: 'Tap "see"' }));

  const mixedLetters = await screen.findByLabelText("Mixed letters");
  await user.click(clickMixedLetter(mixedLetters, "B"));
  await user.click(clickMixedLetter(mixedLetters, "E"));
  await user.click(clickMixedLetter(mixedLetters, "E"));

  await user.click(await screen.findByRole("button", { name: "Continue route" }));
  await user.click(await screen.findByRole("button", { name: "Next sentence" }));
  await screen.findByRole("button", { name: 'Tap "We"' });

  await waitFor(() => {
    expect(saveSlot).toHaveBeenCalled();
  });
  const latestCallPayload = saveSlot.mock.calls.at(-1)?.[0];
  expect(latestCallPayload.savedAtLabel).toMatch(/^Auto · /);
  expect(latestCallPayload.activeSentenceIndex).toBe(1);
});

test("renders sentence route and helper stop", async () => {
  render(<App />);

  await screen.findByRole("heading", { name: "Build the sentence route" });
  expect(screen.getByRole("option", { name: "Starters: Cambridge YLE Starters" })).toBeInTheDocument();
  expect(screen.queryByText("I can see bee and baby.")).not.toBeInTheDocument();
  expect(screen.queryByText(/^bee$/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/^baby$/i)).not.toBeInTheDocument();
  expect(screen.queryByText("Picture Hint")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: 'Tap "I"' })).toBeInTheDocument();
  expect(screen.queryByText(/词根\/词族:/)).not.toBeInTheDocument();
  expect(screen.queryByText("Spell the Cambridge YLE word on this word card.")).not.toBeInTheDocument();
});

test("allows switching between car models", async () => {
  const user = userEvent.setup();
  render(<App />);

  const nautilusButton = await screen.findByRole("button", { name: /Lincoln Nautilus/i });
  const model3Button = screen.getByRole("button", { name: /Tesla Model 3/i });

  expect(nautilusButton).toHaveAttribute("aria-pressed", "true");
  expect(model3Button).toHaveAttribute("aria-pressed", "false");

  await user.click(model3Button);
  expect(model3Button).toHaveAttribute("aria-pressed", "true");
  expect(nautilusButton).toHaveAttribute("aria-pressed", "false");
});

async function advanceToFirstWord(user) {
  await user.click(await screen.findByRole("button", { name: 'Tap "I"' }));
  await user.click(await screen.findByRole("button", { name: 'Tap "can"' }));
  await user.click(await screen.findByRole("button", { name: 'Tap "see"' }));
}

test("clearing a word shows reward card and helper stop before the next word", async () => {
  const user = userEvent.setup();
  render(<App />);

  await advanceToFirstWord(user);
  await screen.findByRole("heading", { name: "Tap the letters in the correct order" });
  expect(screen.queryByText(/^bee$/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/^baby$/i)).not.toBeInTheDocument();
  const mixedLetters = screen.getByLabelText("Mixed letters");

  await user.click(clickMixedLetter(mixedLetters, "B"));
  await user.click(clickMixedLetter(mixedLetters, "E"));
  await user.click(clickMixedLetter(mixedLetters, "E"));

  await waitFor(() => {
    expect(checkWord).toHaveBeenCalledWith("starters", "starters-bee", ["b", "e", "e"]);
  });

  expect(await screen.findByRole("button", { name: "Continue route" })).toBeInTheDocument();
  expect(screen.queryByText("Picture Hint")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Continue route" }));
  await user.click(await screen.findByRole("button", { name: 'Tap "and"' }));

  const nextWordBoard = await screen.findByLabelText("Mixed letters");
  expect(within(nextWordBoard).getByRole("button", { name: "Pick letter A" })).toBeInTheDocument();
  expect(screen.getAllByText("4 letters").length).toBeGreaterThan(0);
  expect(screen.queryByText(/^baby$/i)).not.toBeInTheDocument();
});

test("wrong order reduces lives", async () => {
  const user = userEvent.setup();
  render(<App />);

  await advanceToFirstWord(user);
  await screen.findByRole("heading", { name: "Tap the letters in the correct order" });
  const mixedLetters = screen.getByLabelText("Mixed letters");
  await user.click(clickMixedLetter(mixedLetters, "E"));

  expect(screen.getByLabelText("Lives: 2")).toBeInTheDocument();
});

test("replay sentence restarts from current sentence, not whole stage", async () => {
  const user = userEvent.setup();
  const twoSentenceLevel = {
    ...sampleLevel,
    sentences: [
      {
        id: "starters-sentence-1",
        text: "I see bee.",
        wordIds: ["starters-bee"],
        stations: [
          { kind: "helper", text: "I" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "bee", wordId: "starters-bee" }
        ]
      },
      {
        id: "starters-sentence-2",
        text: "We see baby.",
        wordIds: ["starters-baby"],
        stations: [
          { kind: "helper", text: "We" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "baby", wordId: "starters-baby" }
        ]
      }
    ]
  };

  fetchLevel.mockResolvedValueOnce(twoSentenceLevel);
  fetchProgress.mockResolvedValueOnce({
    stages: {
      starters: {
        completedWords: 1,
        completedStage: false,
        lastScore: 25,
        bestScore: 25
      }
    }
  });

  render(<App />);

  await screen.findByRole("button", { name: 'Tap "We"' });
  await user.click(screen.getByRole("button", { name: 'Tap "We"' }));
  await user.click(await screen.findByRole("button", { name: 'Tap "see"' }));

  const mixedLetters = await screen.findByLabelText("Mixed letters");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wrongChoice = within(mixedLetters)
      .getAllByRole("button")
      .find((button) => !button.disabled && !/pick letter b/i.test(button.getAttribute("aria-label") || ""));
    await user.click(wrongChoice);
  }

  const restartSentenceButtons = await screen.findAllByRole("button", { name: "Restart sentence" });
  expect(restartSentenceButtons.length).toBeGreaterThan(0);
  await user.click(restartSentenceButtons[0]);

  expect(await screen.findByRole("button", { name: 'Tap "We"' })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: 'Tap "I"' })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Lives: 3")).toBeInTheDocument();
});

test("restart stage goes back to the first sentence", async () => {
  const user = userEvent.setup();
  const twoSentenceLevel = {
    ...sampleLevel,
    sentences: [
      {
        id: "starters-sentence-1",
        text: "I see bee.",
        wordIds: ["starters-bee"],
        stations: [
          { kind: "helper", text: "I" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "bee", wordId: "starters-bee" }
        ]
      },
      {
        id: "starters-sentence-2",
        text: "We see baby.",
        wordIds: ["starters-baby"],
        stations: [
          { kind: "helper", text: "We" },
          { kind: "helper", text: "see" },
          { kind: "word", text: "baby", wordId: "starters-baby" }
        ]
      }
    ]
  };

  fetchLevel.mockResolvedValueOnce(twoSentenceLevel);
  fetchProgress.mockResolvedValueOnce({
    stages: {
      starters: {
        completedWords: 1,
        completedStage: false,
        lastScore: 25,
        bestScore: 25
      }
    }
  });

  render(<App />);

  await screen.findByRole("button", { name: 'Tap "We"' });
  await user.click(screen.getByRole("button", { name: 'Tap "We"' }));
  await user.click(await screen.findByRole("button", { name: 'Tap "see"' }));

  const mixedLetters = await screen.findByLabelText("Mixed letters");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wrongChoice = within(mixedLetters)
      .getAllByRole("button")
      .find((button) => !button.disabled && !/pick letter b/i.test(button.getAttribute("aria-label") || ""));
    await user.click(wrongChoice);
  }

  const restartStageButtons = await screen.findAllByRole("button", { name: "Restart stage" });
  expect(restartStageButtons.length).toBeGreaterThan(0);
  await user.click(restartStageButtons[0]);

  expect(await screen.findByRole("button", { name: 'Tap "I"' })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: 'Tap "We"' })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Lives: 3")).toBeInTheDocument();
});
