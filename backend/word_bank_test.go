package main

import "testing"

func TestDeriveRootFamily(t *testing.T) {
	if got := deriveRootFamily("playing"); got != "play" {
		t.Fatalf("expected play, got %s", got)
	}

	if got := deriveRootFamily("books"); got != "book" {
		t.Fatalf("expected book, got %s", got)
	}
}

func TestEnrichWordFamiliesAddsHintsAndRelatedWords(t *testing.T) {
	words := []Word{
		{TargetWord: "play"},
		{TargetWord: "player"},
		{TargetWord: "playing"},
		{TargetWord: "book"},
	}

	enriched := enrichWordFamilies(words)
	var playWord Word
	for _, word := range enriched {
		if word.TargetWord == "play" {
			playWord = word
			break
		}
	}

	if playWord.RootFamily != "play" {
		t.Fatalf("expected root family play, got %s", playWord.RootFamily)
	}

	if len(playWord.RelatedWords) == 0 {
		t.Fatal("expected related words for play")
	}

	if playWord.RootHint == "" {
		t.Fatal("expected root hint to be populated")
	}
}

func TestBuildSentencePlansCoversEveryWord(t *testing.T) {
	words := []Word{
		{ID: "ann", TargetWord: "ann", SourcePos: "n"},
		{ID: "and", TargetWord: "and", SourcePos: "conj"},
		{ID: "alex", TargetWord: "alex", SourcePos: "n"},
		{ID: "play", TargetWord: "play", SourcePos: "v"},
		{ID: "ball", TargetWord: "ball", SourcePos: "n"},
	}

	sentences, plannedWords := buildSentencePlans("starters", words)
	if len(sentences) == 0 {
		t.Fatal("expected at least one sentence")
	}

	covered := 0
	for _, sentence := range sentences {
		covered += len(sentence.WordIDs)
		if sentence.Text == "" {
			t.Fatal("expected sentence text")
		}
	}

	if covered != len(words) {
		t.Fatalf("expected %d covered words, got %d", len(words), covered)
	}

	for _, word := range plannedWords {
		if word.SentenceText == "" {
			t.Fatalf("expected sentence text on word %s", word.TargetWord)
		}
	}
}

func TestLoadWordBankLevelsUsesSentenceBankCoverage(t *testing.T) {
	levels := loadWordBankLevels()
	hasHelperStations := false

	for _, level := range levels {
		if len(level.Sentences) == 0 {
			t.Fatalf("expected sentences for level %s", level.ID)
		}

		covered := 0
		for _, sentence := range level.Sentences {
			if sentence.Text == "" {
				t.Fatalf("expected sentence text for level %s", level.ID)
			}

			if len(sentence.Stations) == 0 {
				t.Fatalf("expected stations for sentence %s", sentence.ID)
			}

			wordStations := 0
			for _, station := range sentence.Stations {
				switch station.Kind {
				case "word":
					wordStations++
				case "helper":
					hasHelperStations = true
				default:
					t.Fatalf("unexpected station kind %q", station.Kind)
				}
			}

			if wordStations != len(sentence.WordIDs) {
				t.Fatalf("expected %d word stations for sentence %s, got %d", len(sentence.WordIDs), sentence.ID, wordStations)
			}
			covered += len(sentence.WordIDs)
		}

		if covered != len(level.Words) {
			t.Fatalf("expected sentence coverage %d for level %s, got %d", len(level.Words), level.ID, covered)
		}
	}

	if !hasHelperStations {
		t.Fatal("expected sentence bank to include helper stations")
	}
}

func TestFallbackSentenceStationsUsesWordTargets(t *testing.T) {
	byID := map[string]Word{
		"book":  {ID: "book", TargetWord: "book"},
		"apple": {ID: "apple", TargetWord: "apple"},
	}

	stations := fallbackSentenceStations([]string{"book", "apple"}, byID)
	if len(stations) != 2 {
		t.Fatalf("expected 2 stations, got %d", len(stations))
	}

	if stations[0].Kind != "word" || stations[0].Text != "book" || stations[0].WordID != "book" {
		t.Fatalf("unexpected first station: %+v", stations[0])
	}

	if stations[1].Kind != "word" || stations[1].Text != "apple" || stations[1].WordID != "apple" {
		t.Fatalf("unexpected second station: %+v", stations[1])
	}
}
