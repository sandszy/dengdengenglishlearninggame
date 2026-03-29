package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

//go:embed word_bank.json
var wordBankJSON []byte

//go:embed sentence_bank.json
var sentenceBankJSON []byte

type wordBankLevel struct {
	ID          string         `json:"id"`
	Difficulty  string         `json:"difficulty"`
	Title       string         `json:"title"`
	Description string         `json:"description"`
	Words       []wordBankWord `json:"words"`
}

type wordBankWord struct {
	ID               string   `json:"id"`
	TargetWord       string   `json:"targetWord"`
	WrongLetters     []string `json:"wrongLetters"`
	Prompt           string   `json:"prompt"`
	Hint             string   `json:"hint"`
	BusStops         []string `json:"busStops"`
	IllustrationHint string   `json:"illustrationHint"`
	Emoji            string   `json:"emoji"`
	Theme            string   `json:"theme"`
	RewardBadge      string   `json:"rewardBadge"`
	SourcePos        string   `json:"sourcePos"`
}

type sentenceBankLevel struct {
	LevelID    string         `json:"levelId"`
	Difficulty string         `json:"difficulty"`
	Sentences  []SentencePlan `json:"sentences"`
}

type SentencePlan struct {
	ID       string            `json:"id"`
	Text     string            `json:"text"`
	WordIDs  []string          `json:"wordIds"`
	Stations []SentenceStation `json:"stations"`
}

func loadWordBankLevels() []Level {
	var bank []wordBankLevel
	if err := json.Unmarshal(wordBankJSON, &bank); err != nil {
		panic(fmt.Sprintf("failed to load word bank: %v", err))
	}

	sentencePlans := loadSentenceBank()

	levels := make([]Level, 0, len(bank))
	for _, entry := range bank {
		words := make([]Word, 0, len(entry.Words))
		for _, rawWord := range entry.Words {
			letters := splitWord(rawWord.TargetWord)
			if len(rawWord.WrongLetters) != len(letters) {
				panic(fmt.Sprintf("word %s has mismatched wrong letters", rawWord.ID))
			}
			if len(rawWord.BusStops) != len(letters) {
				panic(fmt.Sprintf("word %s has mismatched bus stops", rawWord.ID))
			}

			words = append(words, Word{
				ID:               rawWord.ID,
				TargetWord:       rawWord.TargetWord,
				Letters:          letters,
				WrongLetters:     rawWord.WrongLetters,
				Prompt:           rawWord.Prompt,
				Hint:             rawWord.Hint,
				BusStops:         rawWord.BusStops,
				IllustrationHint: rawWord.IllustrationHint,
				Emoji:            rawWord.Emoji,
				Theme:            rawWord.Theme,
				RewardBadge:      rawWord.RewardBadge,
				SourcePos:        rawWord.SourcePos,
			})
		}

		words = enrichWordFamilies(words)
		sentences, words := applySentencePlans(entry.ID, words, sentencePlans[entry.ID])

		levels = append(levels, Level{
			ID:          entry.ID,
			Difficulty:  entry.Difficulty,
			Title:       entry.Title,
			Description: entry.Description,
			WordCount:   len(words),
			Words:       words,
			Sentences:   sentences,
		})
	}

	return levels
}

func loadSentenceBank() map[string][]SentencePlan {
	var bank []sentenceBankLevel
	if err := json.Unmarshal(sentenceBankJSON, &bank); err != nil {
		panic(fmt.Sprintf("failed to load sentence bank: %v", err))
	}

	plans := make(map[string][]SentencePlan, len(bank))
	for _, level := range bank {
		plans[level.LevelID] = level.Sentences
	}

	return plans
}

func splitWord(word string) []string {
	return strings.Split(word, "")
}

func enrichWordFamilies(words []Word) []Word {
	buckets := map[string][]int{}
	for index, word := range words {
		family := deriveRootFamily(word.TargetWord)
		buckets[family] = append(buckets[family], index)
	}

	seenFamily := map[string]bool{}
	order := make([]string, 0, len(words))
	for _, word := range words {
		family := deriveRootFamily(word.TargetWord)
		if seenFamily[family] {
			continue
		}
		seenFamily[family] = true
		order = append(order, family)
	}

	sort.SliceStable(words, func(i, j int) bool {
		leftFamily := deriveRootFamily(words[i].TargetWord)
		rightFamily := deriveRootFamily(words[j].TargetWord)
		leftGroupSize := len(buckets[leftFamily])
		rightGroupSize := len(buckets[rightFamily])

		if leftGroupSize != rightGroupSize {
			return leftGroupSize > rightGroupSize
		}

		leftOrder := indexOfFamily(order, leftFamily)
		rightOrder := indexOfFamily(order, rightFamily)
		if leftOrder != rightOrder {
			return leftOrder < rightOrder
		}

		return words[i].TargetWord < words[j].TargetWord
	})

	grouped := map[string][]string{}
	for _, word := range words {
		family := deriveRootFamily(word.TargetWord)
		grouped[family] = append(grouped[family], word.TargetWord)
	}

	for index := range words {
		family := deriveRootFamily(words[index].TargetWord)
		words[index].RootFamily = family
		words[index].RelatedWords = relatedFamilyWords(grouped[family], words[index].TargetWord)
		words[index].RootHint = buildRootHint(family, words[index].RelatedWords)
	}

	return words
}

func deriveRootFamily(word string) string {
	normalized := strings.ToLower(strings.TrimSpace(word))
	if normalized == "" {
		return ""
	}

	suffixes := []string{"ing", "ers", "er", "ed", "ly", "es", "s"}
	for _, suffix := range suffixes {
		if len(normalized)-len(suffix) >= 3 && strings.HasSuffix(normalized, suffix) {
			normalized = strings.TrimSuffix(normalized, suffix)
			break
		}
	}

	if len(normalized) > 5 {
		return normalized[:5]
	}

	return normalized
}

func relatedFamilyWords(words []string, current string) []string {
	related := make([]string, 0, 3)
	for _, word := range words {
		if word == current {
			continue
		}
		related = append(related, word)
		if len(related) == 3 {
			break
		}
	}

	return related
}

func buildRootHint(family string, related []string) string {
	if family == "" {
		return ""
	}

	if len(related) == 0 {
		return fmt.Sprintf("Look for the memory chunk \"%s\" while spelling this word.", family)
	}

	return fmt.Sprintf("Remember the family chunk \"%s\". Related words: %s.", family, strings.Join(related, ", "))
}

func indexOfFamily(order []string, target string) int {
	for index, item := range order {
		if item == target {
			return index
		}
	}

	return len(order)
}

func applySentencePlans(levelID string, words []Word, plans []SentencePlan) ([]Sentence, []Word) {
	if len(plans) == 0 {
		return buildSentencePlans(levelID, words)
	}

	byID := make(map[string]Word, len(words))
	for _, word := range words {
		byID[word.ID] = word
	}

	used := make(map[string]bool, len(words))
	ordered := make([]Word, 0, len(words))
	sentences := make([]Sentence, 0, len(plans))

	for sentenceIndex, plan := range plans {
		if len(plan.WordIDs) == 0 {
			continue
		}

		sentence := Sentence{
			ID:       plan.ID,
			Text:     plan.Text,
			WordIDs:  append([]string(nil), plan.WordIDs...),
			Stations: cloneSentenceStations(plan.Stations),
		}

		if len(sentence.Stations) == 0 {
			sentence.Stations = fallbackSentenceStations(plan.WordIDs, byID)
		}

		for position, wordID := range plan.WordIDs {
			word, ok := byID[wordID]
			if !ok {
				panic(fmt.Sprintf("sentence plan %s references unknown word %s", plan.ID, wordID))
			}
			if used[wordID] {
				panic(fmt.Sprintf("word %s is used more than once in sentence bank", wordID))
			}

			word.SentenceIndex = sentenceIndex
			word.SentencePosition = position
			word.SentenceText = plan.Text
			ordered = append(ordered, word)
			used[wordID] = true
		}

		sentences = append(sentences, sentence)
	}

	if len(ordered) != len(words) {
		panic(fmt.Sprintf("sentence bank coverage mismatch for %s: have %d words, planned %d", levelID, len(words), len(ordered)))
	}

	return sentences, ordered
}

func cloneSentenceStations(stations []SentenceStation) []SentenceStation {
	if len(stations) == 0 {
		return nil
	}

	cloned := make([]SentenceStation, len(stations))
	copy(cloned, stations)
	return cloned
}

func fallbackSentenceStations(wordIDs []string, byID map[string]Word) []SentenceStation {
	if len(wordIDs) == 0 {
		return nil
	}

	stations := make([]SentenceStation, 0, len(wordIDs))
	for _, wordID := range wordIDs {
		word, ok := byID[wordID]
		if !ok {
			panic(fmt.Sprintf("sentence fallback references unknown word %s", wordID))
		}

		stations = append(stations, SentenceStation{
			Kind:   "word",
			Text:   word.TargetWord,
			WordID: word.ID,
		})
	}

	return stations
}

func buildSentencePlans(levelID string, words []Word) ([]Sentence, []Word) {
	if len(words) == 0 {
		return nil, words
	}

	remaining := append([]Word(nil), words...)
	plans := make([]Sentence, 0, len(words)/4+1)
	ordered := make([]Word, 0, len(words))

	for sentenceIndex := 0; len(remaining) > 0; sentenceIndex++ {
		draft, nextRemaining := buildNextSentenceDraft(remaining)
		plan := Sentence{
			ID:      fmt.Sprintf("%s-sentence-%d", levelID, sentenceIndex+1),
			Text:    draft.text,
			WordIDs: make([]string, 0, len(draft.words)),
		}

		for position, word := range draft.words {
			plan.WordIDs = append(plan.WordIDs, word.ID)
			word.SentenceIndex = sentenceIndex
			word.SentencePosition = position
			word.SentenceText = draft.text
			ordered = append(ordered, word)
		}

		plans = append(plans, plan)
		remaining = nextRemaining
	}

	return plans, ordered
}

type sentenceDraft struct {
	words []Word
	text  string
}

func buildNextSentenceDraft(words []Word) (sentenceDraft, []Word) {
	builders := []func([]Word) (sentenceDraft, bool){
		buildNamePairVerbNounSentence,
		buildSubjectVerbPrepNounSentence,
		buildSubjectVerbNounSentence,
		buildDetAdjNounSentence,
		buildAdjNounSentence,
		buildNounPairSentence,
		buildSubjectVerbSentence,
		buildSingleWordSentence,
	}

	for _, builder := range builders {
		if draft, ok := builder(words); ok {
			return draft, removeDraftWords(words, draft.words)
		}
	}

	return sentenceDraft{words: []Word{words[0]}, text: buildFallbackSentence(words[0])}, words[1:]
}

func buildNamePairVerbNounSentence(words []Word) (sentenceDraft, bool) {
	first, firstOk := takeWord(words, func(word Word) bool { return isNameWord(word) || isPronounWord(word) }, nil)
	if !firstOk {
		return sentenceDraft{}, false
	}

	second, secondOk := takeWord(words, func(word Word) bool { return isNameWord(word) }, map[string]bool{first.ID: true})
	verb, verbOk := takeWord(words, isVerbWord, map[string]bool{first.ID: true})
	noun, nounOk := takeWord(words, objectNounPredicate, map[string]bool{first.ID: true, second.ID: true, verb.ID: true})
	connector, connectorOk := takeWord(words, func(word Word) bool { return strings.ToLower(word.TargetWord) == "and" }, map[string]bool{first.ID: true, second.ID: true, verb.ID: true, noun.ID: true})
	if firstOk && secondOk && verbOk && nounOk && connectorOk {
		return sentenceDraft{
			words: []Word{first, connector, second, verb, noun},
			text:  fmt.Sprintf("%s %s %s can %s %s.", titleWord(first.TargetWord), strings.ToLower(connector.TargetWord), titleWord(second.TargetWord), strings.ToLower(verb.TargetWord), nounPhrase(noun, "")),
		}, true
	}

	return sentenceDraft{}, false
}

func buildSubjectVerbPrepNounSentence(words []Word) (sentenceDraft, bool) {
	subject, subjectOk := takeWord(words, subjectPredicate, nil)
	verb, verbOk := takeWord(words, isVerbWord, map[string]bool{subject.ID: true})
	prep, prepOk := takeWord(words, usefulPrepositionPredicate, map[string]bool{subject.ID: true, verb.ID: true})
	noun, nounOk := takeWord(words, objectNounPredicate, map[string]bool{subject.ID: true, verb.ID: true, prep.ID: true})
	if subjectOk && verbOk && prepOk && nounOk {
		return sentenceDraft{
			words: []Word{subject, verb, prep, noun},
			text:  fmt.Sprintf("%s can %s %s %s.", subjectPhrase(subject), strings.ToLower(verb.TargetWord), strings.ToLower(prep.TargetWord), nounPhrase(noun, "")),
		}, true
	}

	return sentenceDraft{}, false
}

func buildSubjectVerbNounSentence(words []Word) (sentenceDraft, bool) {
	subject, subjectOk := takeWord(words, subjectPredicate, nil)
	verb, verbOk := takeWord(words, isVerbWord, map[string]bool{subject.ID: true})
	noun, nounOk := takeWord(words, objectNounPredicate, map[string]bool{subject.ID: true, verb.ID: true})
	if subjectOk && verbOk && nounOk {
		return sentenceDraft{
			words: []Word{subject, verb, noun},
			text:  fmt.Sprintf("%s can %s %s.", subjectPhrase(subject), strings.ToLower(verb.TargetWord), nounPhrase(noun, "")),
		}, true
	}

	return sentenceDraft{}, false
}

func buildDetAdjNounSentence(words []Word) (sentenceDraft, bool) {
	det, detOk := takeWord(words, isDeterminerWord, nil)
	adj, adjOk := takeWord(words, isAdjectiveWord, map[string]bool{det.ID: true})
	noun, nounOk := takeWord(words, objectNounPredicate, map[string]bool{det.ID: true, adj.ID: true})
	if detOk && adjOk && nounOk {
		return sentenceDraft{
			words: []Word{det, adj, noun},
			text:  fmt.Sprintf("%s %s %s is here.", titleWord(strings.ToLower(det.TargetWord)), strings.ToLower(adj.TargetWord), strings.ToLower(noun.TargetWord)),
		}, true
	}

	return sentenceDraft{}, false
}

func buildAdjNounSentence(words []Word) (sentenceDraft, bool) {
	adj, adjOk := takeWord(words, isAdjectiveWord, nil)
	noun, nounOk := takeWord(words, objectNounPredicate, map[string]bool{adj.ID: true})
	if adjOk && nounOk {
		return sentenceDraft{
			words: []Word{adj, noun},
			text:  fmt.Sprintf("The %s %s is here.", strings.ToLower(adj.TargetWord), strings.ToLower(noun.TargetWord)),
		}, true
	}

	return sentenceDraft{}, false
}

func buildNounPairSentence(words []Word) (sentenceDraft, bool) {
	first, firstOk := takeWord(words, objectNounPredicate, nil)
	second, secondOk := takeWord(words, objectNounPredicate, map[string]bool{first.ID: true})
	connector, connectorOk := takeWord(words, func(word Word) bool { return strings.ToLower(word.TargetWord) == "and" }, map[string]bool{first.ID: true, second.ID: true})
	if firstOk && secondOk && connectorOk {
		return sentenceDraft{
			words: []Word{first, connector, second},
			text:  fmt.Sprintf("I can see %s %s %s.", strings.ToLower(first.TargetWord), strings.ToLower(connector.TargetWord), strings.ToLower(second.TargetWord)),
		}, true
	}

	if firstOk && secondOk {
		return sentenceDraft{
			words: []Word{first, second},
			text:  fmt.Sprintf("I can see %s and %s.", strings.ToLower(first.TargetWord), strings.ToLower(second.TargetWord)),
		}, true
	}

	return sentenceDraft{}, false
}

func buildSubjectVerbSentence(words []Word) (sentenceDraft, bool) {
	subject, subjectOk := takeWord(words, subjectPredicate, nil)
	verb, verbOk := takeWord(words, isVerbWord, map[string]bool{subject.ID: true})
	adverb, adverbOk := takeWord(words, isAdverbWord, map[string]bool{subject.ID: true, verb.ID: true})
	if subjectOk && verbOk && adverbOk {
		return sentenceDraft{
			words: []Word{subject, verb, adverb},
			text:  fmt.Sprintf("%s can %s %s.", subjectPhrase(subject), strings.ToLower(verb.TargetWord), strings.ToLower(adverb.TargetWord)),
		}, true
	}

	if subjectOk && verbOk {
		return sentenceDraft{
			words: []Word{subject, verb},
			text:  fmt.Sprintf("%s can %s.", subjectPhrase(subject), strings.ToLower(verb.TargetWord)),
		}, true
	}

	return sentenceDraft{}, false
}

func buildSingleWordSentence(words []Word) (sentenceDraft, bool) {
	return sentenceDraft{words: []Word{words[0]}, text: buildFallbackSentence(words[0])}, true
}

func buildFallbackSentence(word Word) string {
	switch {
	case isVerbWord(word):
		return fmt.Sprintf("Please %s.", strings.ToLower(word.TargetWord))
	case isAdjectiveWord(word):
		return fmt.Sprintf("It is %s.", strings.ToLower(word.TargetWord))
	case isAdverbWord(word):
		if strings.ToLower(word.TargetWord) == "again" {
			return "Please try again."
		}
		return fmt.Sprintf("Do it %s.", strings.ToLower(word.TargetWord))
	case isPrepositionWord(word):
		if strings.ToLower(word.TargetWord) == "about" {
			return "This story is about school."
		}
		return fmt.Sprintf("Look %s the picture.", strings.ToLower(word.TargetWord))
	case isConnectorWord(word):
		return fmt.Sprintf("You %s I can play.", strings.ToLower(word.TargetWord))
	case isDeterminerWord(word):
		return fmt.Sprintf("This is %s word.", strings.ToLower(word.TargetWord))
	default:
		return fmt.Sprintf("I can see %s.", nounPhrase(word, ""))
	}
}

func takeWord(words []Word, predicate func(Word) bool, excludedIDs map[string]bool) (Word, bool) {
	for _, word := range words {
		if excludedIDs != nil && excludedIDs[word.ID] {
			continue
		}
		if predicate(word) {
			return word, true
		}
	}

	return Word{}, false
}

func removeDraftWords(words []Word, selected []Word) []Word {
	selectedIDs := map[string]int{}
	for _, word := range selected {
		selectedIDs[word.ID]++
	}

	remaining := make([]Word, 0, len(words)-len(selected))
	for _, word := range words {
		if selectedIDs[word.ID] > 0 {
			selectedIDs[word.ID]--
			continue
		}
		remaining = append(remaining, word)
	}

	return remaining
}

func subjectPredicate(word Word) bool {
	return isNameWord(word) || isPronounWord(word) || (isNounWord(word) && !isAbstractNounWord(word))
}

func objectNounPredicate(word Word) bool {
	return isNounWord(word) && !isNameWord(word)
}

func usefulPrepositionPredicate(word Word) bool {
	if !isPrepositionWord(word) {
		return false
	}

	switch strings.ToLower(word.TargetWord) {
	case "in", "on", "under", "behind", "next", "at", "from", "to", "with", "about":
		return true
	default:
		return false
	}
}

func subjectPhrase(word Word) string {
	if isNameWord(word) {
		return titleWord(word.TargetWord)
	}
	if isPronounWord(word) {
		return titleWord(strings.ToLower(word.TargetWord))
	}

	return titleWord(nounPhrase(word, "the"))
}

func nounPhrase(word Word, article string) string {
	if article == "" {
		article = articleFor(word.TargetWord)
	}
	if isPluralLike(word.TargetWord) || isNameWord(word) {
		return strings.ToLower(word.TargetWord)
	}

	return article + " " + strings.ToLower(word.TargetWord)
}

func articleFor(word string) string {
	if word == "" {
		return "a"
	}

	first := strings.ToLower(word[:1])
	if strings.Contains("aeiou", first) {
		return "an"
	}

	return "a"
}

func isPluralLike(word string) bool {
	lower := strings.ToLower(word)
	return strings.HasSuffix(lower, "s") && !strings.HasSuffix(lower, "ss")
}

func isAbstractNounWord(word Word) bool {
	switch strings.ToLower(word.TargetWord) {
	case "afternoon", "again", "alphabet", "answer", "about":
		return true
	default:
		return false
	}
}

func titleWord(word string) string {
	if word == "" {
		return ""
	}

	return strings.ToUpper(word[:1]) + word[1:]
}

func isNameWord(word Word) bool {
	switch strings.ToLower(word.TargetWord) {
	case "alex", "alice", "ann", "ben", "bill", "jill", "kim", "lucy", "may", "nick", "pat", "sam", "sue", "tom":
		return true
	default:
		return false
	}
}

func isPronounWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "pron")
}

func isVerbWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "v")
}

func isNounWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "n") || isNameWord(word)
}

func isAdjectiveWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "adj")
}

func isPrepositionWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "prep")
}

func isAdverbWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "adv")
}

func isDeterminerWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "det")
}

func isConnectorWord(word Word) bool {
	return sourcePosHasTag(word.SourcePos, "conj") || sourcePosHasTag(word.SourcePos, "dis")
}

func sourcePosHasTag(sourcePos string, tag string) bool {
	for _, part := range strings.Split(sourcePos, "+") {
		if strings.TrimSpace(part) == tag {
			return true
		}
	}

	return false
}

func min(left int, right int) int {
	if left < right {
		return left
	}

	return right
}
