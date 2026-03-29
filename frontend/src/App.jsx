import { useEffect, useRef, useState } from "react";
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
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { Progress } from "./components/ui/progress";
import {
  STAGE_CLEAR_BONUS,
  STARTING_LIVES,
  applyChoice,
  buildProgressUpdate,
  calculateWordBonus,
  clampResumeWordIndex,
  createWordRound
} from "./game";
import { MAX_SAVE_SLOTS } from "./saveSlots";
import { cn } from "./lib/utils";

const loadingMessage = "Loading bus route...";
const rewardBursts = Array.from({ length: 12 }, (_, index) => index);
const CAR_OPTIONS = [
  {
    id: "lincoln-nautilus",
    name: "Lincoln Nautilus",
    subtitle: "Luxury SUV"
  },
  {
    id: "tesla-model-3",
    name: "Tesla Model 3",
    subtitle: "Electric sedan"
  }
];

function pickPreferredEnglishVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) {
    return null;
  }

  const preferredNamePattern = /Samantha|Alex|Google US English|Jenny|Aria|Natural|Neural/i;
  const englishVoices = voices.filter((voice) => /^en(-|$)/i.test(voice.lang || ""));
  if (!englishVoices.length) {
    return null;
  }

  return englishVoices
    .slice()
    .sort((a, b) => {
      const score = (voice) => {
        let value = 0;
        if (/^en-US/i.test(voice.lang || "")) {
          value += 6;
        } else if (/^en-GB/i.test(voice.lang || "")) {
          value += 5;
        } else {
          value += 4;
        }
        if (preferredNamePattern.test(voice.name || "")) {
          value += 4;
        }
        if (voice.localService) {
          value += 2;
        }
        return value;
      };

      return score(b) - score(a);
    })[0];
}

function isValidCarOption(carID) {
  return CAR_OPTIONS.some((option) => option.id === carID);
}

function formatLevelLabel(level) {
  return `${level.difficulty}: ${level.title}`;
}

function getCompletedWordsCount(currentWordIndex, level, wordReward, stageResult) {
  if (!level?.words?.length) {
    return 0;
  }

  if (stageResult?.correct) {
    return level.words.length;
  }

  if (wordReward?.nextIndex != null) {
    return wordReward.nextIndex;
  }

  return Math.max(0, Math.min(currentWordIndex, level.words.length));
}

function getStageProgress(completedWordsCount, level, stageResult) {
  if (!level?.words?.length) {
    return 0;
  }

  if (stageResult?.correct) {
    return 100;
  }

  return Math.round((completedWordsCount / level.words.length) * 100);
}

function getWordProgress(round, currentWord, wordReward, stationKind) {
  if (wordReward) {
    return 100;
  }

  if (stationKind !== "word") {
    return 0;
  }

  if (!currentWord?.letters?.length) {
    return 0;
  }

  return Math.round((round.currentStep / currentWord.letters.length) * 100);
}

function getWordById(level, wordId) {
  if (!level?.words?.length || !wordId) {
    return null;
  }

  return level.words.find((word) => word.id === wordId) || null;
}

function getSentenceStations(level, sentence) {
  if (!level || !sentence) {
    return [];
  }

  if (sentence.stations?.length) {
    return sentence.stations;
  }

  return (sentence.wordIds || [])
    .map((wordId) => getWordById(level, wordId))
    .filter(Boolean)
    .map((word) => ({
      kind: "word",
      text: word.targetWord,
      wordId: word.id
    }));
}

function getRouteWordIds(level) {
  if (!level?.sentences?.length) {
    return (level?.words || []).map((word) => word.id);
  }

  return level.sentences.flatMap((sentence) =>
    getSentenceStations(level, sentence)
      .filter((station) => station.kind === "word" && station.wordId)
      .map((station) => station.wordId)
  );
}

function getRouteWordByIndex(level, routeWordIndex) {
  const routeWordIds = getRouteWordIds(level);
  const boundedIndex = Math.max(0, Math.min(routeWordIndex ?? 0, Math.max(routeWordIds.length - 1, 0)));
  return getWordById(level, routeWordIds[boundedIndex]);
}

function getSentenceWordStartIndex(level, sentenceIndex) {
  if (!level?.sentences?.length) {
    return 0;
  }

  let wordOffset = 0;
  const boundedSentenceIndex = Math.max(0, Math.min(sentenceIndex ?? 0, level.sentences.length - 1));

  for (let index = 0; index < boundedSentenceIndex; index += 1) {
    wordOffset += level.sentences[index]?.wordIds?.length || 0;
  }

  return wordOffset;
}

function countWordStationsBefore(stations, stationIndex) {
  return stations.slice(0, Math.max(stationIndex, 0)).filter((station) => station.kind === "word").length;
}

function findFirstUnvisitedStationIndex(stations, completedWordsInSentence) {
  let seenWords = 0;

  for (let index = 0; index < stations.length; index += 1) {
    if (seenWords === completedWordsInSentence) {
      return index;
    }

    if (stations[index].kind === "word") {
      seenWords += 1;
    }
  }

  return stations.length;
}

function resolveRouteProgress(level, completedWords) {
  if (!level?.sentences?.length) {
    return { sentenceIndex: 0, stationIndex: 0 };
  }

  let coveredWords = 0;

  for (let sentenceIndex = 0; sentenceIndex < level.sentences.length; sentenceIndex += 1) {
    const sentence = level.sentences[sentenceIndex];
    const stations = getSentenceStations(level, sentence);
    const sentenceWordCount = sentence.wordIds?.length || 0;
    const completedInSentence = Math.max(0, Math.min(completedWords - coveredWords, sentenceWordCount));
    const stationIndex = findFirstUnvisitedStationIndex(stations, completedInSentence);

    if (completedInSentence < sentenceWordCount || stationIndex < stations.length) {
      return { sentenceIndex, stationIndex };
    }

    coveredWords += sentenceWordCount;
  }

  const lastSentenceIndex = Math.max(0, level.sentences.length - 1);
  return {
    sentenceIndex: lastSentenceIndex,
    stationIndex: getSentenceStations(level, level.sentences[lastSentenceIndex]).length
  };
}

function buildJourneyLayout(stationCount) {
  const count = stationCount || 0;
  const start = { x: 88, y: 258 };
  const stepX = 224;
  const yPattern = [258, 182, 276, 168];
  const stops = Array.from({ length: count }, (_, index) => ({
    x: 200 + index * stepX,
    y: yPattern[index % yPattern.length]
  }));
  const finish = { x: 200 + count * stepX + 160, y: count ? yPattern[count % yPattern.length] : 230 };

  return { start, stops, finish, width: finish.x + 120, height: 420 };
}

function buildJourneyPath(layout) {
  const points = [layout.start, ...layout.stops, layout.finish];

  return points
    .map((point, index) => {
      if (index === 0) {
        return `M ${point.x} ${point.y}`;
      }

      const previous = points[index - 1];
      const controlX = (previous.x + point.x) / 2;
      const controlYOffset = index % 2 === 0 ? 48 : -48;
      return `C ${controlX - 34} ${previous.y + controlYOffset} ${controlX + 34} ${point.y - controlYOffset} ${point.x} ${point.y}`;
    })
    .join(" ");
}

function getJourneyPosition(layout, busStopIndex) {
  const positions = [layout.start, ...layout.stops, layout.finish];
  return positions[Math.max(0, Math.min(busStopIndex, positions.length - 1))];
}

function getSentenceState(level, activeSentenceIndex, currentStationIndex) {
  if (!level?.sentences?.length) {
    return {
      currentSentence: null,
      stations: [],
      currentStation: null,
      currentStationIndex: 0,
      completedSentenceWords: 0,
      currentWord: null,
      sentenceIndex: 0
    };
  }

  const sentenceIndex = Math.max(0, Math.min(activeSentenceIndex ?? 0, level.sentences.length - 1));
  const currentSentence = level.sentences?.[sentenceIndex] || null;
  const stations = getSentenceStations(level, currentSentence);
  const boundedStationIndex = Math.max(0, Math.min(currentStationIndex ?? 0, Math.max(stations.length - 1, 0)));
  const currentStation = stations[boundedStationIndex] || null;
  const completedSentenceWords = countWordStationsBefore(stations, boundedStationIndex);
  const currentWord = currentStation?.kind === "word" ? getWordById(level, currentStation.wordId) : null;

  return {
    currentSentence,
    stations,
    currentStation,
    currentStationIndex: boundedStationIndex,
    completedSentenceWords,
    currentWord,
    sentenceIndex
  };
}

function Hero({ difficulty }) {
  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-24 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.9),_transparent_55%)]" />
      <CardContent className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl space-y-3">
          <p className="text-sm font-black uppercase tracking-[0.32em] text-orange-500">
            Cambridge YLE Bus Adventure
          </p>
          <h1 className="max-w-2xl text-4xl font-black leading-tight text-slate-900 md:text-5xl">
            Build a sentence, one stop at a time.
          </h1>
          <p className="max-w-2xl text-base leading-7 text-slate-600 md:text-lg">
            The bus follows one winding road. Each station is one level word, and all station words together form the
            sentence route for this stage.
          </p>
        </div>
        <div className="flex min-w-48 flex-col items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#ffb648,#ff7a59)] px-6 py-5 text-center text-white shadow-[0_18px_40px_rgba(255,140,80,0.25)]">
          <span className="text-xs font-bold uppercase tracking-[0.24em] text-white/80">Current Stage</span>
          <strong className="mt-2 text-3xl font-black">{difficulty || "YLE"}</strong>
        </div>
      </CardContent>
    </Card>
  );
}

function StagePicker({ levels, selectedLevelId, onChange, description }) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <p className="text-sm font-bold uppercase tracking-[0.24em] text-sky-500">Route Planner</p>
          <h2 className="text-2xl font-black text-slate-900">Choose stage</h2>
        </div>
        <label className="block">
          <span className="sr-only">Choose stage</span>
          <select
            className="w-full rounded-[20px] border border-sky-200 bg-sky-50/80 px-4 py-3 text-base font-semibold text-slate-700 outline-none transition focus:border-sky-300"
            value={selectedLevelId}
            onChange={(event) => onChange(event.target.value)}
          >
            {levels.map((item) => (
              <option key={item.id} value={item.id}>
                {formatLevelLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm leading-6 text-slate-600">{description}</p>
      </CardContent>
    </Card>
  );
}

function Scoreboard({ stageScore, lives, progressLabel, bestScore, stageProgress, wordProgress }) {
  const metrics = [
    { label: "Stage score", value: stageScore },
    { label: "Lives", value: `${"❤️".repeat(lives)}${"🩶".repeat(STARTING_LIVES - lives)}`, ariaLabel: `Lives: ${lives}` },
    { label: "Progress", value: progressLabel },
    { label: "Best score", value: bestScore }
  ];

  return (
    <Card>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((item) => (
            <div key={item.label} className="rounded-[24px] bg-slate-50/80 p-4 ring-1 ring-slate-100">
              <p className="text-sm font-bold text-slate-500">{item.label}</p>
              <strong aria-label={item.ariaLabel} className="mt-2 block text-2xl font-black text-slate-900">
                {item.value}
              </strong>
            </div>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm font-semibold text-slate-600">
              <span>Sentence route</span>
              <span>{stageProgress}%</span>
            </div>
            <Progress value={stageProgress} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm font-semibold text-slate-600">
              <span>Current word</span>
              <span>{wordProgress}%</span>
            </div>
            <Progress value={wordProgress} className="bg-amber-100" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CarSwitchPanel({ selectedCar, onChange }) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.24em] text-sky-500">Car Switch</p>
            <h2 className="text-2xl font-black text-slate-900">Choose your car</h2>
          </div>
          <Badge className="bg-white text-slate-700 ring-slate-200">2 cars</Badge>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {CAR_OPTIONS.map((car) => {
            const active = selectedCar === car.id;
            return (
              <button
                key={car.id}
                type="button"
                aria-pressed={active}
                className={cn(
                  "rounded-[20px] border px-4 py-3 text-left transition",
                  active
                    ? "border-sky-300 bg-sky-50 ring-2 ring-sky-200"
                    : "border-slate-200 bg-white hover:border-sky-200 hover:bg-sky-50/40"
                )}
                onClick={() => onChange(car.id)}
              >
                <p className="text-base font-black text-slate-900">{car.name}</p>
                <p className="text-sm font-semibold text-slate-600">{car.subtitle}</p>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function SaveLoadPanel({ saves, onSave, onLoad, onDelete, disabled }) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.24em] text-sky-500">Save / Load</p>
            <h2 className="text-2xl font-black text-slate-900">Saved records</h2>
          </div>
          <Button type="button" onClick={onSave} disabled={disabled}>
            Save now
          </Button>
        </div>
        <p className="text-sm leading-6 text-slate-600">
          Up to {MAX_SAVE_SLOTS} records. Loading a record restores sentence, station, score, lives, and selected car.
        </p>
        {saves.length ? (
          <div className="space-y-2">
            {saves.map((slot, index) => (
              <div
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-slate-200 bg-white px-3 py-2"
              >
                <div>
                  <p className="text-sm font-black text-slate-900">
                    #{index + 1} {slot.levelLabel}
                  </p>
                  <p className="text-xs font-semibold text-slate-600">
                    {slot.progressLabel} · {slot.savedAtLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" onClick={() => onLoad(slot.id)}>
                    Load
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => onDelete(slot.id)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[16px] border border-slate-200 bg-slate-50 px-3 py-4 text-sm font-semibold text-slate-600">
            No saved records yet.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SentenceRibbon({ level, sentenceState, wordReward, stageResult }) {
  const wordStops = sentenceState.stations.filter((station) => station.kind === "word").length;
  const helperStops = sentenceState.stations.length - wordStops;

  return (
    <div className="space-y-3 rounded-[24px] bg-slate-50/80 p-4 ring-1 ring-slate-100">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">Sentence Route</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">Finish each stop in order to unlock the next sentence.</p>
        </div>
        <Badge className="bg-white text-slate-700 ring-slate-200">
          Sentence {sentenceState.sentenceIndex + 1}/{level?.sentences?.length || 1}
        </Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {sentenceState.stations.map((station, index) => {
          const done = index < sentenceState.currentStationIndex || Boolean(stageResult?.correct) || Boolean(wordReward && index === sentenceState.currentStationIndex);
          const current = index === sentenceState.currentStationIndex && !wordReward && !stageResult;

          return (
            <span
              key={`${station.kind}-${station.wordId || station.text}-${index}`}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-black uppercase tracking-[0.1em] ring-1",
                done && "bg-emerald-100 text-emerald-700 ring-emerald-200",
                current && "bg-amber-100 text-amber-700 ring-amber-200",
                !done && !current && "bg-white text-slate-500 ring-slate-200",
                station.kind === "helper" && "normal-case tracking-[0.06em]"
              )}
            >
              {station.kind === "helper" ? station.text : "____"}
            </span>
          );
        })}
      </div>
      <p className="text-sm font-semibold text-slate-600">
        {wordStops} word stops and {helperStops} helper stops on this route.
      </p>
    </div>
  );
}

function HelperStationCard({ station, onAdvance }) {
  return (
    <div className="rounded-[28px] bg-[linear-gradient(135deg,rgba(224,242,254,0.96),rgba(254,249,195,0.92))] p-5 ring-1 ring-sky-100">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-sky-500">Helper Stop</p>
          <h3 className="text-3xl font-black text-slate-900">{station.text}</h3>
          <p className="text-base leading-7 text-slate-700">
            This is a sentence helper stop. Tap it to move the bus along the route.
          </p>
        </div>
        <Button type="button" size="lg" onClick={onAdvance}>
          Tap "{station.text}"
        </Button>
      </div>
    </div>
  );
}

function WordSlots({ currentWord, round }) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-1" aria-label="Spelling progress">
      {currentWord.letters.map((_, index) => (
        <div
          className={cn(
            "relative flex h-20 w-16 shrink-0 items-center justify-center rounded-[22px] border-2 border-dashed text-2xl font-black uppercase transition",
            round.pickedLetters[index]
              ? "border-amber-300 bg-amber-100 text-amber-700"
              : "border-sky-200 bg-sky-50 text-sky-400"
          )}
          key={`${currentWord.id}-${index}`}
        >
          {round.pickedLetters[index] || "_"}
          <span className="absolute bottom-2 right-2 text-[10px] font-bold text-slate-400">{index + 1}</span>
        </div>
      ))}
    </div>
  );
}

function ScrambleBoard({ currentWord, round, locked, onPickLetter }) {
  return (
    <div className="rounded-[28px] bg-[linear-gradient(180deg,#fffef8_0%,#fff7ed_100%)] p-5 ring-1 ring-orange-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-orange-500">Mixed Letters</p>
          <h3 className="mt-1 text-2xl font-black text-slate-900">Tap the letters in the correct order</h3>
        </div>
        <Badge className="bg-white text-orange-700 ring-orange-200">{currentWord.targetWord.length} letters</Badge>
      </div>
      <div className="mt-4 flex flex-wrap gap-3" aria-label="Mixed letters">
        {round.letterChoices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className={cn(
              "h-16 min-w-16 rounded-[20px] border-2 px-5 text-2xl font-black uppercase shadow-[0_12px_24px_rgba(251,146,60,0.12)] transition",
              choice.used
                ? "border-slate-200 bg-slate-100 text-slate-300"
                : "border-orange-200 bg-white text-slate-900 hover:-translate-y-0.5 hover:border-orange-300"
            )}
            aria-label={`Pick letter ${choice.letter.toUpperCase()}`}
            disabled={locked || choice.used}
            onClick={() => onPickLetter(choice.id)}
          >
            {choice.letter}
          </button>
        ))}
      </div>
    </div>
  );
}

function JourneyMap({
  sentenceState,
  wordReward,
  sentenceReward,
  stageResult,
  selectedCar,
  onActivateHelper,
  onPronounceWord,
  onContinueRoute,
  onContinueSentence,
  onReplaySentence,
  onReplayStage
}) {
  const stations = sentenceState.stations;
  const layout = buildJourneyLayout(stations.length);
  const routePath = buildJourneyPath(layout);
  const busPosition = getJourneyPosition(layout, sentenceState.currentStationIndex + 1);
  const selectedCarLabel = CAR_OPTIONS.find((car) => car.id === selectedCar)?.name || "Lincoln Nautilus";
  const currentStop = layout.stops[Math.max(0, Math.min(sentenceState.currentStationIndex, Math.max(layout.stops.length - 1, 0)))];
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const wordRewardStyle = currentStop
    ? {
        left: `${clamp(currentStop.x + 34, 12, Math.max(layout.width - 388, 12))}px`,
        top: `${clamp(currentStop.y - 108, 12, Math.max(layout.height - 190, 12))}px`
      }
    : { left: "12px", top: "12px" };

  return (
    <div className="rounded-[30px] border border-sky-100 bg-[linear-gradient(180deg,#eff8ff_0%,#fbfdff_65%,#fff7ed_100%)] p-4 md:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">Route Board</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">The bus moves to the next word stop only after you spell the current word.</p>
        </div>
        <Badge className="bg-white text-sky-700 ring-sky-200">{selectedCarLabel}</Badge>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="route-board relative" style={{ width: `${layout.width}px`, height: `${layout.height}px` }}>
          <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="journeyRoad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#7dd3fc" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
            </defs>
            <path d={routePath} className="road-outline" />
            <path d={routePath} className="road-center" stroke="url(#journeyRoad)" />
            <circle cx={layout.start.x} cy={layout.start.y} r="12" className="road-node" />
            {layout.stops.map((stop, index) => {
              const done = index < sentenceState.currentStationIndex || Boolean(stageResult?.correct) || Boolean(wordReward && index === sentenceState.currentStationIndex);
              const current = index === sentenceState.currentStationIndex && !stageResult && !wordReward;

              return (
              <circle
                key={`${stations[index].kind}-${stations[index].wordId || stations[index].text}-${index}`}
                cx={stop.x}
                cy={stop.y}
                r="12"
                className={cn("road-node", done && "road-node-done", current && "road-node-current")}
              />
              );
            })}
            <circle cx={layout.finish.x} cy={layout.finish.y} r="12" className="road-node" />
          </svg>

          <div className="route-label route-start-label" style={{ left: `${layout.start.x - 22}px`, top: `${layout.start.y - 78}px` }}>
            <span>Start</span>
          </div>

          <div className="route-label route-finish-label" style={{ left: `${layout.finish.x - 28}px`, top: `${layout.finish.y - 76}px` }}>
            <div className="route-finish-badge">🏁</div>
            <span>Finish</span>
          </div>

          {layout.stops.map((stop, index) => {
            const station = stations[index];
            const done = index < sentenceState.currentStationIndex || Boolean(stageResult?.correct) || Boolean(wordReward && index === sentenceState.currentStationIndex);
            const current = index === sentenceState.currentStationIndex && !stageResult && !wordReward;
            const sharedClassName = cn(
              "route-stop-chip",
              done && "route-stop-chip-done",
              current && "route-stop-chip-current",
              station.kind === "helper" && "route-stop-chip-helper"
            );
            const sharedStyle = { left: `${stop.x - 58}px`, top: `${stop.y - 114}px` };

            if (current && station.kind === "helper" && onActivateHelper) {
              return (
                <button
                  key={`${station.kind}-${station.wordId || station.text}-${index}`}
                  type="button"
                  className={cn(sharedClassName, "route-stop-chip-button")}
                  style={sharedStyle}
                  aria-label={`Activate helper stop ${station.text}`}
                  onClick={onActivateHelper}
                >
                  <span className={cn("route-stop-index", done && "route-stop-index-done", current && "route-stop-index-current")}>
                    {index + 1}
                  </span>
                  <div>
                    <p className="route-stop-kicker">{station.kind === "word" ? "Word stop" : "Helper stop"}</p>
                    <p className="route-stop-name">{station.kind === "word" ? "\u00a0" : station.text}</p>
                  </div>
                </button>
              );
            }

            if (current && station.kind === "word" && onPronounceWord) {
              return (
                <button
                  key={`${station.kind}-${station.wordId || station.text}-${index}`}
                  type="button"
                  className={cn(sharedClassName, "route-stop-chip-button")}
                  style={sharedStyle}
                  aria-label="Pronounce current word"
                  onClick={onPronounceWord}
                >
                  <span className={cn("route-stop-index", done && "route-stop-index-done", current && "route-stop-index-current")}>
                    {index + 1}
                  </span>
                  <div>
                    <p className="route-stop-kicker">{station.kind === "word" ? "Word stop" : "Helper stop"}</p>
                    <p className="route-stop-name">{station.kind === "word" ? "\u00a0" : station.text}</p>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={`${station.kind}-${station.wordId || station.text}-${index}`}
                className={sharedClassName}
                style={sharedStyle}
              >
                <span className={cn("route-stop-index", done && "route-stop-index-done", current && "route-stop-index-current")}>
                  {index + 1}
                </span>
                <div>
                  <p className="route-stop-kicker">{station.kind === "word" ? "Word stop" : "Helper stop"}</p>
                  <p className="route-stop-name">{station.kind === "word" ? "\u00a0" : station.text}</p>
                </div>
              </div>
            );
          })}

          <div
            className="route-bus global-route-bus"
            style={{ left: `${busPosition.x - 26}px`, top: `${busPosition.y - 18}px` }}
            aria-hidden="true"
          >
            <div className={cn("mini-car route-mini-car", selectedCar === "tesla-model-3" ? "mini-car-model-3" : "mini-car-nautilus")}>
              <span className="car-roof" />
              <span className="car-window car-window-front" />
              <span className="car-window car-window-back" />
              <span className="car-light car-light-front" />
              <span className="car-light car-light-back" />
              <span className="car-wheel car-wheel-front" />
              <span className="car-wheel car-wheel-back" />
            </div>
          </div>

          {wordReward ? (
            <div className="absolute z-30 w-[360px] max-w-[92%]" style={wordRewardStyle}>
              <WordRewardCard reward={wordReward} onNext={onContinueRoute} />
            </div>
          ) : null}

          {sentenceReward ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[24px] bg-white/65 p-3 backdrop-blur-[2px] md:p-5">
              <SentenceRewardCard sentenceReward={sentenceReward} onNext={onContinueSentence} />
            </div>
          ) : null}

          {stageResult ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[24px] bg-white/65 p-3 backdrop-blur-[2px] md:p-5">
              <StageResult stageResult={stageResult} onReplaySentence={onReplaySentence} onReplayStage={onReplayStage} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function WordRewardCard({ reward, onNext }) {
  return (
    <Card className="relative w-full overflow-hidden border-amber-200 bg-[linear-gradient(135deg,rgba(254,243,199,0.98),rgba(254,249,195,0.98))] shadow-[0_20px_40px_rgba(251,146,60,0.2)]">
      <CardContent className="relative flex flex-col gap-4 p-4">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {rewardBursts.slice(0, 8).map((burst) => (
            <span
              key={burst}
              className="absolute h-3 w-3 rounded-full bg-orange-300 opacity-80 animate-bounce"
              style={{
                left: `${12 + (burst % 4) * 20}%`,
                top: `${16 + Math.floor(burst / 4) * 44}%`,
                animationDelay: `${burst * 80}ms`
              }}
            />
          ))}
        </div>
        <div className="relative space-y-2">
          <Badge className="bg-white text-orange-700 ring-orange-200">Word complete</Badge>
          <h3 className="text-xl font-black text-slate-900">{reward.word.toUpperCase()}</h3>
          <p className="text-sm leading-5 text-slate-700">{reward.message}</p>
          <p className="text-base font-black text-slate-900">+{reward.bonus} word bonus</p>
          <p className="text-xs font-semibold text-slate-600">Badge earned: {reward.rewardBadge}</p>
        </div>
        <Button type="button" className="self-start" onClick={onNext}>
          {reward.actionLabel || "Continue route"}
        </Button>
      </CardContent>
    </Card>
  );
}

function SentenceRewardCard({ sentenceReward, onNext }) {
  return (
    <Card className="relative w-full max-w-xl overflow-hidden border-sky-200 bg-[linear-gradient(135deg,rgba(224,242,254,0.96),rgba(240,249,255,0.96))]">
      <CardContent className="space-y-3">
        <Badge className="bg-white text-sky-700 ring-sky-200">Sentence complete</Badge>
        <h3 className="text-2xl font-black text-slate-900">Great sentence!</h3>
        <p className="text-base leading-7 text-slate-700">{sentenceReward.message}</p>
        <Button type="button" onClick={onNext}>
          {sentenceReward.actionLabel || "Next sentence"}
        </Button>
      </CardContent>
    </Card>
  );
}

function StageResult({ stageResult, onReplaySentence, onReplayStage }) {
  return (
    <Card
      className={cn(
        "relative overflow-hidden",
        stageResult.correct
          ? "border-emerald-200 bg-[linear-gradient(135deg,rgba(236,253,245,0.96),rgba(254,252,232,0.96))]"
          : "border-rose-200 bg-[linear-gradient(135deg,rgba(255,241,242,0.96),rgba(255,247,237,0.96))]"
      )}
    >
      <CardContent className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        {stageResult.correct ? (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {rewardBursts.map((burst) => (
              <span
                key={burst}
                className="absolute h-3 w-3 rounded-full bg-emerald-300 opacity-80 animate-bounce"
                style={{
                  left: `${8 + (burst % 6) * 15}%`,
                  top: `${12 + Math.floor(burst / 6) * 35}%`,
                  animationDelay: `${burst * 70}ms`
                }}
              />
            ))}
          </div>
        ) : null}
        <div className="relative space-y-2">
          <h2 className="text-3xl font-black text-slate-900">{stageResult.correct ? "Stage complete!" : "Stage paused!"}</h2>
          <p className="text-base leading-7 text-slate-700">{stageResult.message}</p>
          <p className="text-sm font-semibold text-slate-600">Last target word: {stageResult.lastWord || "-"}</p>
          <p className="text-lg font-black text-slate-900">Total score: {stageResult.score}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={onReplaySentence}>
            Restart sentence
          </Button>
          <Button type="button" variant="outline" onClick={onReplayStage}>
            Restart stage
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function App() {
  const [levels, setLevels] = useState([]);
  const [selectedLevelId, setSelectedLevelId] = useState("");
  const [level, setLevel] = useState(null);
  const [progress, setProgress] = useState({ stages: {} });
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [activeSentenceIndex, setActiveSentenceIndex] = useState(0);
  const [currentStationIndex, setCurrentStationIndex] = useState(0);
  const [round, setRound] = useState(createWordRound(null));
  const [lives, setLives] = useState(STARTING_LIVES);
  const [stageScore, setStageScore] = useState(0);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [wordReward, setWordReward] = useState(null);
  const [sentenceReward, setSentenceReward] = useState(null);
  const [stageResult, setStageResult] = useState(null);
  const [pendingStageResult, setPendingStageResult] = useState(null);
  const [selectedCar, setSelectedCar] = useState("lincoln-nautilus");
  const [saveSlots, setSaveSlots] = useState([]);
  const [pendingLoadSlot, setPendingLoadSlot] = useState(null);
  const timerRefs = useRef([]);
  const speechVoiceRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      return undefined;
    }

    const synth = window.speechSynthesis;
    const assignVoice = () => {
      speechVoiceRef.current = pickPreferredEnglishVoice(synth.getVoices());
    };

    assignVoice();
    synth.onvoiceschanged = assignVoice;

    return () => {
      if (synth.onvoiceschanged === assignVoice) {
        synth.onvoiceschanged = null;
      }
    };
  }, []);

  function pronounceWord(word) {
    if (!word || typeof window === "undefined" || !window.speechSynthesis) {
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(word);
    const selectedVoice = speechVoiceRef.current;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      utterance.lang = selectedVoice.lang || "en-US";
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = 0.88;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }

  function clearTimers() {
    timerRefs.current.forEach((timer) => window.clearTimeout(timer));
    timerRefs.current = [];
  }

  function buildFeedbackForStation(nextLevel, sentenceIndex, stationIndex) {
    if (!nextLevel?.sentences?.length) {
      return "";
    }

    const sentence = nextLevel.sentences[sentenceIndex];
    const stations = getSentenceStations(nextLevel, sentence);
    const station = stations[stationIndex];

    if (!station) {
      return "The bus is waiting at the finish.";
    }

    if (station.kind === "helper") {
      return `Tap helper stop ${stationIndex + 1} to move the bus to the next stop.`;
    }

    const wordNumber = countWordStationsBefore(stations, stationIndex) + 1;
    return `Spell word stop ${wordNumber} in sentence ${sentenceIndex + 1}.`;
  }

  function getNextRoutePosition(nextLevel, sentenceIndex, stationIndex) {
    const sentence = nextLevel?.sentences?.[sentenceIndex];
    const stations = getSentenceStations(nextLevel, sentence);

    if (stationIndex + 1 < stations.length) {
      return { sentenceIndex, stationIndex: stationIndex + 1, finished: false };
    }

    if (sentenceIndex + 1 < (nextLevel?.sentences?.length || 0)) {
      return { sentenceIndex: sentenceIndex + 1, stationIndex: 0, finished: false };
    }

    return { sentenceIndex, stationIndex: stations.length, finished: true };
  }

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [levelSummaries, progressData, slots] = await Promise.all([fetchLevels(), fetchProgress(), fetchSaveSlots()]);
        if (cancelled) {
          return;
        }

        setLevels(levelSummaries);
        setProgress(progressData);
        setSelectedLevelId(levelSummaries[0]?.id || "");
        setSaveSlots(slots);
        setStatus("ready");
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError.message);
          setStatus("error");
        }
      }
    }

    loadInitialData();

    return () => {
      cancelled = true;
      clearTimers();
    };
  }, []);

  useEffect(() => {
    if (!selectedLevelId) {
      return;
    }

    let cancelled = false;

    async function loadStage() {
      try {
        const nextLevel = await fetchLevel(selectedLevelId);
        if (cancelled) {
          return;
        }

        clearTimers();
        if (pendingLoadSlot?.levelId === selectedLevelId) {
          applyLoadedSlot(nextLevel, pendingLoadSlot);
          setPendingLoadSlot(null);
          return;
        }

        const savedStage = progress.stages?.[selectedLevelId];
        const resumeIndex = clampResumeWordIndex(nextLevel, savedStage);
        const resumeScore = savedStage?.completedStage ? 0 : savedStage?.lastScore || 0;
        const routeProgress = resolveRouteProgress(nextLevel, resumeIndex);

        setLevel(nextLevel);
        setCurrentWordIndex(resumeIndex);
        setRound(createWordRound(getRouteWordByIndex(nextLevel, resumeIndex)));
        setStageScore(resumeScore);
        setLives(STARTING_LIVES);
        setStageResult(null);
        setSentenceReward(null);
        setPendingStageResult(null);
        setWordReward(null);
        setActiveSentenceIndex(routeProgress.sentenceIndex);
        setCurrentStationIndex(routeProgress.stationIndex);
        setFeedback(buildFeedbackForStation(nextLevel, routeProgress.sentenceIndex, routeProgress.stationIndex));
        setError("");
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError.message);
        }
      }
    }

    loadStage();

    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [selectedLevelId, pendingLoadSlot]);

  const sentenceState = getSentenceState(level, activeSentenceIndex, currentStationIndex);
  const currentWord = sentenceState.currentWord;
  const currentStation = sentenceState.currentStation;
  const savedStage = level ? progress.stages?.[level.id] : null;
  const completedWordsCount = getCompletedWordsCount(currentWordIndex, level, wordReward, stageResult);
  const stageProgress = getStageProgress(completedWordsCount, level, stageResult);
  const wordProgress = getWordProgress(round, currentWord, wordReward, currentStation?.kind);

  useEffect(() => {
    if (!currentWord || currentStation?.kind !== "word") {
      return;
    }

    if (round.wordId !== currentWord.id) {
      setRound(createWordRound(currentWord));
    }
  }, [currentWord, currentStation?.kind, round.wordId]);

  function getPronounceTargetWord() {
    if (level && round.wordId) {
      const roundWord = getWordById(level, round.wordId);
      if (roundWord?.targetWord) {
        return roundWord.targetWord;
      }
    }
    return currentWord?.targetWord || "";
  }

  async function persistStage(nextCompletedWords, nextStageScore, completedStage) {
    if (!level) {
      return;
    }

    const update = buildProgressUpdate(
      level.id,
      nextCompletedWords,
      nextStageScore,
      savedStage?.bestScore || 0,
      nextCompletedWords,
      completedStage
    );
    const nextProgress = await saveProgress(update);
    setProgress(nextProgress);
  }

  async function handlePickLetter(choiceId) {
    if (!currentWord || currentStation?.kind !== "word" || stageResult || sentenceReward || wordReward) {
      return;
    }

    const outcome = applyChoice(round, choiceId, currentWord);

    if (outcome.lifeDelta < 0) {
      const nextLives = Math.max(0, lives + outcome.lifeDelta);
      setRound(outcome.nextRound);
      setLives(nextLives);
      setFeedback("That letter belongs in the word, but not at this position. Try the next sound in order.");

      if (nextLives === 0) {
        const finalScore = stageScore;
        await persistStage(currentWordIndex, finalScore, false);
        setStageResult({
          correct: false,
          message: "No hearts left. The bus could not finish the sentence route.",
          expected: currentWord.letters,
          score: finalScore,
          lastWord: currentWord.targetWord
        });
      }
      return;
    }

    setRound(outcome.nextRound);
    const nextScore = stageScore + outcome.scoreDelta;
    setStageScore(nextScore);

    if (!outcome.completedWord) {
      setFeedback(`Good. "${currentWord.letters[outcome.nextRound.currentStep - 1].toUpperCase()}" is in the correct place.`);
      return;
    }

    pronounceWord(currentWord.targetWord);
    setFeedback("Word complete. The bus is waiting for your next tap.");
    const completedWords = currentWordIndex + 1;
    const isLastWord = completedWords >= level.words.length;
    const hasMoreRouteStops =
      sentenceState.currentStationIndex + 1 < sentenceState.stations.length ||
      sentenceState.sentenceIndex + 1 < (level.sentences?.length || 0);
    const response = await checkWord(level.id, currentWord.id, outcome.nextRound.pickedLetters);
    const bonus = calculateWordBonus(outcome.nextRound.perfectWord);
    const scoreAfterWord = nextScore + bonus;

    timerRefs.current.push(
      window.setTimeout(async () => {
        if (isLastWord) {
          const finalScore = scoreAfterWord + STAGE_CLEAR_BONUS;
          await persistStage(level.words.length, finalScore, true);
          setStageScore(finalScore);
          setWordReward({
            word: currentWord.targetWord,
            rewardBadge: currentWord.rewardBadge,
            bonus: bonus + STAGE_CLEAR_BONUS,
            nextIndex: completedWords,
            actionLabel: hasMoreRouteStops ? "Continue route" : "See result",
            message: hasMoreRouteStops
              ? "Amazing spelling. Tap continue and ride through the final helper stops."
              : "Amazing finish. Tap to open the stage result.",
            finalStageResult: {
              ...response,
              correct: true,
              message: "Stage clear! You finished the full sentence route.",
              rewardBadge: currentWord.rewardBadge,
              score: finalScore,
              lastWord: currentWord.targetWord
            }
          });
          setFeedback(
            hasMoreRouteStops
              ? "Final word clear. Tap continue, then finish the helper stops to reach the result."
              : "Final stop reached. Tap to view the stage result."
          );
          return;
        }

        await persistStage(completedWords, scoreAfterWord, false);
        setStageScore(scoreAfterWord);
        setWordReward({
          word: currentWord.targetWord,
          rewardBadge: currentWord.rewardBadge,
          bonus,
          nextIndex: completedWords,
          actionLabel: "Continue route",
          message: response.message
        });
        setFeedback(`Word stop cleared. Tap continue when you are ready.`);
      }, 520)
    );
  }

  function handleContinueRoute() {
    if (!level || !wordReward) {
      return;
    }

    clearTimers();
    const nextPosition = getNextRoutePosition(level, activeSentenceIndex, currentStationIndex);
    const nextIndex = wordReward.nextIndex;
    const nextWord = getRouteWordByIndex(level, nextIndex);
    setWordReward(null);

    if (nextPosition.finished) {
      setCurrentWordIndex(nextIndex);
      setRound(createWordRound(nextWord));
      if (wordReward.finalStageResult) {
        setStageResult(wordReward.finalStageResult);
        setPendingStageResult(null);
        setFeedback(`Stage complete. Final bonus +${STAGE_CLEAR_BONUS}.`);
      }
      return;
    }

    if (nextPosition.sentenceIndex > activeSentenceIndex) {
      setSentenceReward({
        message: sentenceState.currentSentence?.text || "Sentence complete.",
        actionLabel: "Next sentence",
        activeSentenceIndex: nextPosition.sentenceIndex,
        currentStationIndex: nextPosition.stationIndex,
        currentWordIndex: nextIndex
      });
      pronounceWord(sentenceState.currentSentence?.text || "");
      setFeedback("Sentence complete. Tap next sentence when you are ready.");
      return;
    }

    setCurrentWordIndex(nextIndex);
    setRound(createWordRound(nextWord));
    setActiveSentenceIndex(nextPosition.sentenceIndex);
    setCurrentStationIndex(nextPosition.stationIndex);

    if (wordReward.finalStageResult && nextIndex >= level.words.length) {
      setPendingStageResult(wordReward.finalStageResult);
    }

    setFeedback(buildFeedbackForStation(level, nextPosition.sentenceIndex, nextPosition.stationIndex));
  }

  async function handleContinueSentence() {
    if (!level || !sentenceReward) {
      return;
    }

    const nextWord = getRouteWordByIndex(level, sentenceReward.currentWordIndex);
    setCurrentWordIndex(sentenceReward.currentWordIndex);
    setRound(createWordRound(nextWord));
    setActiveSentenceIndex(sentenceReward.activeSentenceIndex);
    setCurrentStationIndex(sentenceReward.currentStationIndex);

    await handleAutoSaveRecord({
      currentWordIndex: sentenceReward.currentWordIndex,
      activeSentenceIndex: sentenceReward.activeSentenceIndex,
      currentStationIndex: sentenceReward.currentStationIndex,
      stageScore,
      lives
    });

    setSentenceReward(null);
    setFeedback(buildFeedbackForStation(level, sentenceReward.activeSentenceIndex, sentenceReward.currentStationIndex));
  }

  function handleAdvanceHelperStation() {
    if (!level || currentStation?.kind !== "helper" || stageResult || sentenceReward || wordReward) {
      return;
    }

    pronounceWord(currentStation.text);
    const nextPosition = getNextRoutePosition(level, activeSentenceIndex, currentStationIndex);

    if (nextPosition.finished) {
      if (pendingStageResult) {
        setStageResult(pendingStageResult);
        setPendingStageResult(null);
        setFeedback(`Stage complete. Final bonus +${STAGE_CLEAR_BONUS}.`);
      }
      return;
    }

    if (nextPosition.sentenceIndex > activeSentenceIndex) {
      handleAutoSaveRecord({
        currentWordIndex,
        activeSentenceIndex: nextPosition.sentenceIndex,
        currentStationIndex: nextPosition.stationIndex,
        stageScore,
        lives
      });
    }

    setActiveSentenceIndex(nextPosition.sentenceIndex);
    setCurrentStationIndex(nextPosition.stationIndex);
    setFeedback(buildFeedbackForStation(level, nextPosition.sentenceIndex, nextPosition.stationIndex));
  }

  function handleReplaySentence() {
    if (!level) {
      return;
    }

    clearTimers();
    const sentenceIndex = sentenceState.sentenceIndex;
    const sentenceWordStartIndex = getSentenceWordStartIndex(level, sentenceIndex);

    setCurrentWordIndex(sentenceWordStartIndex);
    setActiveSentenceIndex(sentenceIndex);
    setCurrentStationIndex(0);
    setRound(createWordRound(getRouteWordByIndex(level, sentenceWordStartIndex)));
    setLives(STARTING_LIVES);
    setStageResult(null);
    setSentenceReward(null);
    setPendingStageResult(null);
    setWordReward(null);
    setFeedback(buildFeedbackForStation(level, sentenceIndex, 0));
  }

  function handleReplayStage() {
    if (!level) {
      return;
    }

    clearTimers();
    const routeProgress = resolveRouteProgress(level, 0);
    setCurrentWordIndex(0);
    setActiveSentenceIndex(routeProgress.sentenceIndex);
    setCurrentStationIndex(routeProgress.stationIndex);
    setRound(createWordRound(getRouteWordByIndex(level, 0)));
    setLives(STARTING_LIVES);
    setStageScore(0);
    setStageResult(null);
    setSentenceReward(null);
    setPendingStageResult(null);
    setWordReward(null);
    setFeedback(buildFeedbackForStation(level, routeProgress.sentenceIndex, routeProgress.stationIndex));
  }

  function applyLoadedSlot(nextLevel, slot) {
    const loadedWordIndex = Math.max(0, Math.min(slot.currentWordIndex || 0, Math.max(nextLevel.words.length - 1, 0)));
    const loadedSentenceIndex = Math.max(0, Math.min(slot.activeSentenceIndex || 0, Math.max(nextLevel.sentences.length - 1, 0)));
    const loadedStations = getSentenceStations(nextLevel, nextLevel.sentences[loadedSentenceIndex]);
    const loadedStationIndex = Math.max(0, Math.min(slot.currentStationIndex || 0, Math.max(loadedStations.length - 1, 0)));
    const loadedWord = getRouteWordByIndex(nextLevel, loadedWordIndex);

    clearTimers();
    setLevel(nextLevel);
    setCurrentWordIndex(loadedWordIndex);
    setActiveSentenceIndex(loadedSentenceIndex);
    setCurrentStationIndex(loadedStationIndex);
    setRound(createWordRound(loadedWord));
    setLives(Math.max(0, Math.min(slot.lives || STARTING_LIVES, STARTING_LIVES)));
    setStageScore(Math.max(0, slot.stageScore || 0));
    setStageResult(null);
    setSentenceReward(null);
    setPendingStageResult(null);
    setWordReward(null);
    setSelectedCar(isValidCarOption(slot.selectedCar) ? slot.selectedCar : "lincoln-nautilus");
    setFeedback(buildFeedbackForStation(nextLevel, loadedSentenceIndex, loadedStationIndex));
    setError("");
  }

  async function handleSaveRecord() {
    if (!level) {
      return;
    }

    try {
      const nextSlots = await saveSlot({
        levelId: level.id,
        levelLabel: `${level.difficulty}: ${level.title}`,
        progressLabel: `${completedWordsCount}/${level.words.length}`,
        savedAtLabel: new Date().toLocaleString(),
        currentWordIndex,
        activeSentenceIndex,
        currentStationIndex,
        stageScore,
        lives,
        selectedCar
      });
      setSaveSlots(nextSlots);
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  async function handleAutoSaveRecord(nextState) {
    if (!level) {
      return;
    }

    const boundedWordIndex = Math.max(0, Math.min(nextState.currentWordIndex, level.words.length));
    try {
      const nextSlots = await saveSlot({
        levelId: level.id,
        levelLabel: `${level.difficulty}: ${level.title}`,
        progressLabel: `${boundedWordIndex}/${level.words.length}`,
        savedAtLabel: `Auto · ${new Date().toLocaleString()}`,
        currentWordIndex: boundedWordIndex,
        activeSentenceIndex: nextState.activeSentenceIndex,
        currentStationIndex: nextState.currentStationIndex,
        stageScore: nextState.stageScore,
        lives: nextState.lives,
        selectedCar
      });
      setSaveSlots(nextSlots);
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  async function handleLoadRecord(slotID) {
    const slot = saveSlots.find((item) => item.id === slotID) || null;
    if (!slot) {
      try {
        setSaveSlots(await fetchSaveSlots());
      } catch (loadError) {
        setError(loadError.message);
      }
      return;
    }

    if (level && slot.levelId === level.id) {
      applyLoadedSlot(level, slot);
      return;
    }

    setPendingLoadSlot(slot);
    setSelectedLevelId(slot.levelId);
  }

  async function handleDeleteRecord(slotID) {
    try {
      setSaveSlots(await deleteSaveSlot(slotID));
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  if (status === "loading") {
    return <div className="mx-auto flex min-h-screen max-w-3xl items-center justify-center p-6 text-center text-2xl font-black text-slate-700">{loadingMessage}</div>;
  }

  if (status === "error") {
    return <div className="mx-auto flex min-h-screen max-w-3xl items-center justify-center p-6 text-center text-2xl font-black text-rose-600">Failed to load: {error}</div>;
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 md:px-6 md:py-8">
      <div className="space-y-6 md:space-y-7">
        <Hero difficulty={level?.difficulty} />

        <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
          <StagePicker
            levels={levels}
            selectedLevelId={selectedLevelId}
            onChange={setSelectedLevelId}
            description={level?.description}
          />
          <Scoreboard
            stageScore={stageScore}
            lives={lives}
            progressLabel={`${completedWordsCount}/${level?.words?.length || 0}`}
            bestScore={savedStage?.bestScore || 0}
            stageProgress={stageProgress}
            wordProgress={wordProgress}
          />
        </div>
        <CarSwitchPanel selectedCar={selectedCar} onChange={setSelectedCar} />
        <SaveLoadPanel
          saves={saveSlots}
          onSave={handleSaveRecord}
          onLoad={handleLoadRecord}
          onDelete={handleDeleteRecord}
          disabled={!level}
        />

        {level && sentenceState.currentSentence ? (
          <section>
            <Card>
              <CardContent className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-3">
                    <p className="text-sm font-bold uppercase tracking-[0.22em] text-sky-500">Sentence Challenge</p>
                    <h2 className="text-3xl font-black text-slate-900">Build the sentence route</h2>
                    <p className="max-w-2xl text-base leading-7 text-slate-600">{feedback}</p>
                  </div>
                  <div className="ml-auto flex flex-col items-end gap-2">
                    {currentStation?.kind === "word" && currentWord ? (
                      <Badge className="bg-orange-100 text-orange-700 ring-orange-200">
                        {currentWord.letters.length} letters
                      </Badge>
                    ) : null}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button type="button" onClick={handleReplaySentence}>
                        Restart sentence
                      </Button>
                      <Button type="button" onClick={handleReplayStage}>
                        Restart stage
                      </Button>
                    </div>
                  </div>
                </div>

                <SentenceRibbon
                  level={level}
                  sentenceState={sentenceState}
                  wordReward={wordReward}
                  stageResult={stageResult}
                />
                <JourneyMap
                  sentenceState={sentenceState}
                  wordReward={wordReward}
                  sentenceReward={sentenceReward}
                  stageResult={stageResult}
                  selectedCar={selectedCar}
                  onActivateHelper={handleAdvanceHelperStation}
                  onPronounceWord={() => pronounceWord(getPronounceTargetWord())}
                  onContinueRoute={handleContinueRoute}
                  onContinueSentence={handleContinueSentence}
                  onReplaySentence={handleReplaySentence}
                  onReplayStage={handleReplayStage}
                />

                {currentStation?.kind === "word" && currentWord ? (
                  <>
                    <WordSlots currentWord={currentWord} round={round} />
                    <ScrambleBoard
                      currentWord={currentWord}
                      round={round}
                      locked={Boolean(stageResult || sentenceReward || wordReward)}
                      onPickLetter={handlePickLetter}
                    />
                  </>
                ) : null}

                {currentStation?.kind === "helper" ? (
                  <HelperStationCard station={currentStation} onAdvance={handleAdvanceHelperStation} />
                ) : null}

              </CardContent>
            </Card>
          </section>
        ) : null}

        {error ? (
          <div className="rounded-[22px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {error}
          </div>
        ) : null}
      </div>
    </main>
  );
}
