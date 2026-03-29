#!/usr/bin/env python3
"""Generate backend/word_bank.json from the official Cambridge YLE PDF word list."""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

from pypdf import PdfReader

POS_PATTERN = r"(?:adj|adv|conj|det|dis|excl|int|n|poss|prep|pron|title|v)"
ENTRY_PATTERN = re.compile(
    rf"(?P<raw>.+?)\s(?P<pos>{POS_PATTERN}(?:\s*\+\s*{POS_PATTERN})*)\s(?P<level>[SMF])(?=\s|$)"
)
PAGE_HEADER_PATTERN = re.compile(r"^\d+")
ALPHA_HEADING_PATTERN = re.compile(r"^[A-Z]$")
WORD_PATTERN = re.compile(r"^[^\W\d_]+$", re.UNICODE)

GRAMMAR_KEY_LINES = {
    "adj adjective",
    "adv adverb",
    "conj conjunction",
    "det determiner",
    "dis discourse marker",
    "excl exclamation",
    "int interrogative",
    "n noun",
    "poss possessive",
    "prep preposition",
    "pron pronoun",
    "v verb",
}

LETTER_POOL = "abcdefghijklmnopqrstuvwxyz"
STOP_POOL = [
    "Gate",
    "Bridge",
    "Corner",
    "Lamp",
    "Tree",
    "Cloud",
    "Dock",
    "Bell",
    "Park",
    "Hill",
    "Path",
    "Shelf",
]

LEVELS = {
    "S": {
        "id": "starters",
        "difficulty": "Pre A1",
        "title": "Cambridge YLE Starters",
        "description": "Official single-word entries generated from word-list.pdf for the Cambridge Pre A1 Starters level.",
        "theme": "sunrise",
        "badgePrefix": "Starters",
    },
    "M": {
        "id": "movers",
        "difficulty": "A1",
        "title": "Cambridge YLE Movers",
        "description": "Official single-word entries generated from word-list.pdf for the Cambridge A1 Movers level.",
        "theme": "travel",
        "badgePrefix": "Movers",
    },
    "F": {
        "id": "flyers",
        "difficulty": "A2",
        "title": "Cambridge YLE Flyers",
        "description": "Official single-word entries generated from word-list.pdf for the Cambridge A2 Flyers level.",
        "theme": "adventure",
        "badgePrefix": "Flyers",
    },
}

EMOJI_BY_POS = {
    "n": "🖼️",
    "v": "🏃",
    "adj": "🎨",
    "adv": "💫",
}


def normalize_space(value: str) -> str:
    return " ".join(value.split())


def slugify(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii").lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_value).strip("-")
    return slug or "word"


def extract_source_text(pdf_path: Path) -> str:
    reader = PdfReader(str(pdf_path))
    chunks: list[str] = []

    for page_no in range(23, 31):
        lines = (reader.pages[page_no - 1].extract_text() or "").splitlines()
        for line in lines:
            text = normalize_space(line)
            if not text:
                continue
            if text.startswith("Pre A1 Starters, A1 Movers and A2 Flyers"):
                continue
            if "alphabetic vocabulary list" in text:
                continue
            if "First appears at" in text:
                continue
            if text == "Grammatical key":
                continue
            if text in GRAMMAR_KEY_LINES:
                continue
            if PAGE_HEADER_PATTERN.match(text):
                continue
            if ALPHA_HEADING_PATTERN.match(text):
                continue
            chunks.append(text)

    return normalize_space(" ".join(chunks))


def clean_target(raw: str) -> str:
    value = raw.replace("’", "'").replace("…", " ")
    value = re.sub(r"\([^)]*\)", "", value)
    value = normalize_space(value)
    if "/" in value:
        value = value.split("/")[0].strip()
    value = value.strip(" .,'\"")
    return value.lower()


def first_pos_tag(pos_text: str) -> str:
    return pos_text.split(" + ")[0]


def build_prompt(pos_tag: str) -> str:
    if pos_tag == "n":
        return "Spell the Cambridge YLE noun on this word card."
    if pos_tag == "v":
        return "Spell the Cambridge YLE action word on this word card."
    if pos_tag == "adj":
        return "Spell the Cambridge YLE describing word on this word card."
    if pos_tag == "adv":
        return "Spell the Cambridge YLE adverb on this word card."
    return "Spell the Cambridge YLE word on this word card."


def build_hint(level_title: str, target: str) -> str:
    return f'"{target}" comes from the official {level_title} list in word-list.pdf.'


def build_wrong_letters(target: str) -> list[str]:
    letters = list(target)
    wrong_letters: list[str] = []

    for index, letter in enumerate(letters):
        if letter in LETTER_POOL:
            start = (LETTER_POOL.index(letter) + index + 5) % len(LETTER_POOL)
            candidate = LETTER_POOL[start]
            if candidate == letter:
                candidate = LETTER_POOL[(start + 7) % len(LETTER_POOL)]
        else:
            candidate = LETTER_POOL[(index * 7 + 3) % len(LETTER_POOL)]
        wrong_letters.append(candidate)

    return wrong_letters


def build_bus_stops(target: str, level_id: str, offset: int) -> list[str]:
    stops: list[str] = []
    for index, _ in enumerate(target):
        label = STOP_POOL[(offset + index) % len(STOP_POOL)]
        if len(target) > len(STOP_POOL):
            label = f"{label} {index + 1}"
        elif target.count(target[index]) > 1:
            label = f"{label} {index + 1}"
        stops.append(label)
    return stops


def parse_entries(source_text: str) -> dict[str, list[dict[str, str]]]:
    source_text = source_text.replace("a.m. (for time) F", " ")
    source_text = source_text.replace("p.m. (for time) F", " ")
    entries: dict[str, list[dict[str, str]]] = {config["id"]: [] for config in LEVELS.values()}
    seen: dict[str, set[str]] = {config["id"]: set() for config in LEVELS.values()}

    for match in ENTRY_PATTERN.finditer(source_text):
        raw = normalize_space(match.group("raw"))
        level_key = match.group("level")
        pos_text = normalize_space(match.group("pos"))

        if raw.startswith("Pre A1 Starters, A1 Movers and A2 Flyers"):
            continue

        target = clean_target(raw)
        if not target or " " in target:
            continue
        if not WORD_PATTERN.fullmatch(target):
            continue

        level = LEVELS[level_key]
        level_id = level["id"]
        if target in seen[level_id]:
            continue

        seen[level_id].add(target)
        entries[level_id].append({"target": target, "pos": pos_text})

    return entries


def build_word(level: dict[str, str], target: str, pos_text: str, index: int) -> dict[str, object]:
    pos_tag = first_pos_tag(pos_text)
    emoji = EMOJI_BY_POS.get(pos_tag, "🔤")

    return {
        "id": f"{level['id']}-{slugify(target)}",
        "targetWord": target,
        "wrongLetters": build_wrong_letters(target),
        "prompt": build_prompt(pos_tag),
        "hint": build_hint(level["title"], target),
        "busStops": build_bus_stops(target, level["id"], index),
        "illustrationHint": f'Word card for "{target}" from the official {level["title"]} list.',
        "emoji": emoji,
        "theme": level["theme"],
        "rewardBadge": f"{level['badgePrefix']} Stop {index + 1}",
        "sourcePos": pos_text,
    }


def build_word_bank(pdf_path: Path) -> list[dict[str, object]]:
    source_text = extract_source_text(pdf_path)
    parsed_entries = parse_entries(source_text)
    word_bank: list[dict[str, object]] = []

    for level_key in ("S", "M", "F"):
        level = LEVELS[level_key]
        words = [
            build_word(level, entry["target"], entry["pos"], index)
            for index, entry in enumerate(parsed_entries[level["id"]])
        ]
        word_bank.append(
            {
                "id": level["id"],
                "difficulty": level["difficulty"],
                "title": level["title"],
                "description": level["description"],
                "words": words,
            }
        )

    return word_bank


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path, help="Path to word-list.pdf")
    parser.add_argument("output", type=Path, help="Path to backend/word_bank.json")
    args = parser.parse_args()

    word_bank = build_word_bank(args.pdf)
    args.output.write_text(json.dumps(word_bank, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
